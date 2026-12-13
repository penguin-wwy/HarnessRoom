import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdapters } from '../src/adapters.js'
import { CodexSession } from '../src/codex-session.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-codex-app-server.js', import.meta.url))
const strictTimeoutScript = fileURLToPath(new URL('./fixtures/strict-codex-timeout.js', import.meta.url))

function member(overrides = {}) {
  return {
    id: 'member-2',
    roomId: 'room-1',
    handle: 'codex',
    name: 'Codex',
    adapter: {
      kind: 'codex',
      cwd: process.cwd(),
      transport: 'app-server',
      command: process.execPath,
      args: [fixture],
      timeoutMs: 10_000,
      permission: 'approve-for-me',
      ...overrides,
    },
  }
}

async function disposeAndWait(session) {
  const child = session.child
  session.dispose()
  if (child === undefined || child.exitCode !== null) return
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    delay(2000),
  ])
}

/** Run one prompt and return the captured thread parameters and answer. */
async function runPolicy(permission, overrides = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-codex-'))
  const capture = join(directory, 'capture.jsonl')
  const { env, ...rest } = overrides
  const target = member({
    permission,
    env: { CAPTURE_FILE: capture, ...(env ?? {}) },
    ...rest,
  })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    const events = readFileSync(capture, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    return { result, events }
  } finally {
    await disposeAndWait(session)
    rmSync(directory, { recursive: true, force: true })
  }
}

/** Pick the thread fields that decide sandbox and approval behavior. */
function threadConfig(events, method = 'thread/start') {
  const event = events.find(entry => entry.method === method)
  assert.ok(event !== undefined, `expected a ${method} request`)
  return {
    approvalPolicy: event.params.approvalPolicy,
    approvalsReviewer: event.params.approvalsReviewer,
    sandbox: event.params.sandbox,
  }
}

function capturingLogger() {
  const warnings = []
  const debugs = []
  return {
    warnings,
    debugs,
    info() {},
    warn(...args) {
      warnings.push(args)
    },
    debug(...args) {
      debugs.push(args)
    },
  }
}

/** Assert no synthetic marker reached any captured log argument. */
function assertNoMarkers(logger, markers) {
  const logged = JSON.stringify([...logger.warnings, ...logger.debugs])
  for (const marker of markers) assert.equal(logged.includes(marker), false)
}

test('runs two prompts on one Codex thread and process', async () => {
  const target = member()
  const session = new CodexSession({
    member: target,
    logger: silentLogger,
    onSessionId: (id) => { target.adapter.sessionId = id },
  })
  try {
    const first = await session.prompt('hi', 10_000)
    assert.equal(first.text, 'decision:accept resumed:false')
    assert.equal(target.adapter.sessionId, 'thread-1')
    const pid = session.child.pid
    const second = await session.prompt('again', 10_000)
    assert.equal(second.text, 'decision:accept resumed:false')
    assert.equal(session.child.pid, pid)
  } finally {
    await disposeAndWait(session)
  }
})

test('resumes a stored Codex thread', async () => {
  const target = member({ sessionId: 'thread-existing' })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.equal(result.text, 'decision:accept resumed:true')
    assert.equal(target.adapter.sessionId, 'thread-existing')
  } finally {
    await disposeAndWait(session)
  }
})

test('rejects a failed Codex turn', async () => {
  const target = member({ env: { FAKE_CODEX_FAIL: '1' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    await assert.rejects(session.prompt('hi', 10_000), /codex app-server 执行失败/)
  } finally {
    await disposeAndWait(session)
  }
})

test('declines approval requests unless auto-approval is configured', async () => {
  const { result, events } = await runPolicy(undefined)
  assert.equal(result.text, 'decision:decline resumed:false')
  assert.deepEqual(threadConfig(events), {
    approvalPolicy: 'never',
    approvalsReviewer: undefined,
    sandbox: 'workspace-write',
  })
})

test('does not auto-approve an on-request policy', async () => {
  const { result, events } = await runPolicy('on-request')
  assert.equal(result.text, 'decision:decline resumed:false')
  assert.deepEqual(threadConfig(events), {
    approvalPolicy: 'never',
    approvalsReviewer: undefined,
    sandbox: 'workspace-write',
  })
})

test('auto-approves only an explicit approve-for-me policy', async () => {
  const { result, events } = await runPolicy('approve-for-me')
  assert.equal(result.text, 'decision:accept resumed:false')
  assert.deepEqual(threadConfig(events), {
    approvalPolicy: 'on-request',
    approvalsReviewer: 'auto_review',
    sandbox: 'workspace-write',
  })
})

test('keeps read-only and danger-full-access sandboxes without auto review', async () => {
  const readOnly = await runPolicy('read-only')
  assert.equal(readOnly.result.text, 'decision:decline resumed:false')
  assert.deepEqual(threadConfig(readOnly.events), {
    approvalPolicy: 'never',
    approvalsReviewer: undefined,
    sandbox: 'read-only',
  })

  const danger = await runPolicy('danger-full-access')
  assert.equal(danger.result.text, 'decision:decline resumed:false')
  assert.deepEqual(threadConfig(danger.events), {
    approvalPolicy: 'never',
    approvalsReviewer: undefined,
    sandbox: 'danger-full-access',
  })
})

test('treats unknown and explicit workspace-write permissions as the default policy', async () => {
  for (const permission of ['unknown-mode', 'workspace-write']) {
    const { result, events } = await runPolicy(permission)
    assert.equal(result.text, 'decision:decline resumed:false')
    assert.deepEqual(threadConfig(events), {
      approvalPolicy: 'never',
      approvalsReviewer: undefined,
      sandbox: 'workspace-write',
    })
  }
})

test('applies the same policy when resuming a thread', async () => {
  const { result, events } = await runPolicy('approve-for-me', { sessionId: 'thread-existing' })
  assert.equal(result.text, 'decision:accept resumed:true')
  assert.deepEqual(threadConfig(events, 'thread/resume'), {
    approvalPolicy: 'on-request',
    approvalsReviewer: 'auto_review',
    sandbox: 'workspace-write',
  })
})

test('applies the same approval decision to command and file-change requests', async () => {
  const approved = await runPolicy('approve-for-me', { env: { FAKE_CODEX_APPROVALS: 'both' } })
  assert.equal(approved.result.text, 'command:accept file:accept resumed:false')
  const denied = await runPolicy('on-request', { env: { FAKE_CODEX_APPROVALS: 'both' } })
  assert.equal(denied.result.text, 'command:decline file:decline resumed:false')
})

test('times out before a delayed turn/start response without an unhandled rejection', async () => {
  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)
  const target = member({ env: { FAKE_CODEX_TURN_START_DELAY_MS: '2000' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const startedAt = Date.now()
    await assert.rejects(session.prompt('hi', 20), /codex app-server 执行超时/)
    assert.ok(Date.now() - startedAt < 1000)
    await delay(150)
    assert.deepEqual(unhandled, [])
    assert.equal(session.active, undefined)
  } finally {
    process.off('unhandledRejection', onUnhandled)
    await disposeAndWait(session)
  }
})

test('times out when turn/start never responds', async () => {
  const target = member({ env: { FAKE_CODEX_TURN_START_NEVER: '1' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const startedAt = Date.now()
    await assert.rejects(session.prompt('hi', 20), /codex app-server 执行超时/)
    assert.ok(Date.now() - startedAt < 1000)
    assert.equal(session.active, undefined)
  } finally {
    await disposeAndWait(session)
  }
})

test('times out after the turn id is known when completion never arrives', async () => {
  const target = member({ env: { FAKE_CODEX_TURN_NEVER: '1' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const startedAt = Date.now()
    await assert.rejects(session.prompt('hi', 30), /codex app-server 执行超时/)
    assert.ok(Date.now() - startedAt < 500)
    assert.equal(session.active, undefined)
  } finally {
    await disposeAndWait(session)
  }
})

test('ends a waiting turn when the app-server process exits', async () => {
  const target = member({ env: { FAKE_CODEX_EXIT_ON_TURN: '1' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const startedAt = Date.now()
    await assert.rejects(session.prompt('hi', 2000), /codex app-server 执行失败：连接中断/)
    assert.ok(Date.now() - startedAt < 1000)
    assert.equal(session.active, undefined)
  } finally {
    await disposeAndWait(session)
  }
})

test('fails a waiting turn when the protocol stream closes but the process lives', async () => {
  const target = member({ env: { FAKE_CODEX_CLOSE_STDOUT_ON_TURN: '1' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const startedAt = Date.now()
    await assert.rejects(session.prompt('hi', 5000), /codex app-server 执行失败：连接中断/)
    assert.ok(Date.now() - startedAt < 2000)
    assert.equal(session.active, undefined)
    const child = session.child
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([
        new Promise(resolve => child.once('exit', resolve)),
        delay(2000),
      ])
    }
    assert.ok(child.exitCode !== null || child.signalCode !== null)
  } finally {
    await disposeAndWait(session)
  }
})

test('cancels a turn that is still starting', async () => {
  const target = member({ env: { FAKE_CODEX_TURN_START_DELAY_MS: '500' } })
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const pending = session.prompt('hi', 2000)
    const rejected = assert.rejects(pending, /codex app-server 执行已取消/)
    await waitUntil(() => session.active !== undefined)
    session.dispose()
    await rejected
  } finally {
    await disposeAndWait(session)
  }
})

test('ends a starting Codex run when its member is removed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-codex-'))
  const started = join(directory, 'started.txt')
  const target = member({
    env: { FAKE_CODEX_STARTED_FILE: started, FAKE_CODEX_TURN_START_DELAY_MS: '500' },
  })
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const context = {
    room: { id: 'room-1', name: 'room' },
    member: { handle: target.handle, name: target.name, role: '', brief: '' },
    roster: [],
    history: '',
    request: '<room from="you">hi</room>',
  }
  try {
    const pending = adapters.run({ member: target, context, message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /已取消|连接中断/)
    await waitUntil(() => existsSync(started))
    const at = Date.now()
    adapters.disposeMember(target.id)
    await rejected
    assert.ok(Date.now() - at < 1000)
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('reconnects on the next run after a turn/start timeout', async () => {
  const target = member({
    timeoutMs: 20,
    env: { FAKE_CODEX_TURN_START_DELAY_MS: '150' },
  })
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const context = {
    room: { id: 'room-1', name: 'room' },
    member: { handle: target.handle, name: target.name, role: '', brief: '' },
    roster: [],
    history: '',
    request: '<room from="you">hi</room>',
  }
  try {
    await assert.rejects(
      adapters.run({ member: target, context, message: { id: 'msg-1' } }),
      /codex app-server 执行超时/,
    )
    target.adapter.env = {}
    target.adapter.timeoutMs = 10_000
    const result = await adapters.run({ member: target, context, message: { id: 'msg-2' } })
    assert.match(result.text, /^decision:(accept|decline) resumed:true$/)
  } finally {
    adapters.dispose()
  }
})

test('reconnects on the next run after a protocol stream close', async () => {
  const target = member({
    env: { FAKE_CODEX_CLOSE_STDOUT_ON_TURN: '1' },
  })
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const context = {
    room: { id: 'room-1', name: 'room' },
    member: { handle: target.handle, name: target.name, role: '', brief: '' },
    roster: [],
    history: '',
    request: '<room from="you">hi</room>',
  }
  try {
    await assert.rejects(
      adapters.run({ member: target, context, message: { id: 'msg-1' } }),
      /codex app-server 执行失败：连接中断/,
    )
    target.adapter.env = {}
    const result = await adapters.run({ member: target, context, message: { id: 'msg-2' } })
    assert.match(result.text, /^decision:(accept|decline) resumed:true$/)
  } finally {
    adapters.dispose()
  }
})

test('retires the child after an idle protocol disconnect', async () => {
  const target = member()
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    await session.prompt('hi', 10_000)
    const child = session.child
    child.stdout.destroy()
    await waitUntil(() => session.dead)
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([
        new Promise(resolve => child.once('exit', resolve)),
        delay(2000),
      ])
    }
    assert.ok(child.exitCode !== null || child.signalCode !== null)
  } finally {
    await disposeAndWait(session)
  }
})

test('ignores notifications from an older turn', async () => {
  const target = member()
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  session.threadId = 'thread-1'
  let settled = false
  const active = {
    turnId: 'turn-2',
    settled: false,
    final: '',
    partial: '',
    plain: '',
    buffered: [],
    resolve: () => { settled = true },
    reject: () => {},
  }
  session.active = active
  try {
    session.handleNotification('turn/completed', {
      threadId: 'thread-1',
      turn: { id: 'turn-1', status: 'completed' },
    })
    session.handleNotification('item/completed', {
      threadId: 'thread-1',
      turnId: 'turn-1',
      item: { type: 'agentMessage', phase: 'final_answer', text: 'OLD' },
    })
    assert.equal(settled, false)
    assert.equal(active.final, '')
    session.handleNotification('turn/completed', {
      threadId: 'thread-1',
      turn: { id: 'turn-2', status: 'completed' },
    })
    assert.equal(settled, true)
  } finally {
    session.dispose()
  }
})

test('buffers notifications that arrive before the turn id', async () => {
  const target = member()
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  session.threadId = 'thread-1'
  let settled = false
  const active = {
    turnId: undefined,
    settled: false,
    final: '',
    partial: '',
    plain: '',
    buffered: [],
    resolve: () => { settled = true },
    reject: () => {},
  }
  session.active = active
  try {
    session.handleNotification('turn/completed', {
      threadId: 'thread-1',
      turn: { id: 'turn-old', status: 'completed' },
    })
    assert.equal(active.buffered.length, 1)
    active.turnId = 'turn-new'
    session.drainNotifications(active)
    assert.equal(settled, false)
    session.handleNotification('turn/completed', {
      threadId: 'thread-1',
      turn: { id: 'turn-new', status: 'completed' },
    })
    assert.equal(settled, true)
  } finally {
    session.dispose()
  }
})

test('settles one turn only once', () => {
  const target = member()
  const session = new CodexSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  let resolved = 0
  let rejected = 0
  const active = {
    settled: false,
    resolve: () => { resolved += 1 },
    reject: () => { rejected += 1 },
  }
  try {
    assert.equal(session.settleActive(active, { turn: { status: 'completed' } }), true)
    assert.equal(session.settleActive(active, { error: new Error('late') }), false)
    assert.equal(resolved, 1)
    assert.equal(rejected, 0)
  } finally {
    session.dispose()
  }
})

test('exits cleanly under strict unhandled-rejection mode', () => {
  const result = spawnSync(process.execPath, ['--unhandled-rejections=strict', strictTimeoutScript], {
    env: { ...process.env, FAKE_CODEX_TURN_START_DELAY_MS: '110' },
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /codex app-server 执行超时/)
})

test('maps Codex RPC, turn and timeout failures without leaking raw text', async () => {
  const cases = [
    {
      env: { FAKE_CODEX_RPC_ERROR: 'initialize', FAKE_CODEX_RPC_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /codex app-server 启动失败：请求被拒绝/,
    },
    {
      env: { FAKE_CODEX_RPC_ERROR: 'thread-start', FAKE_CODEX_RPC_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /codex app-server 启动失败：请求被拒绝/,
    },
    {
      env: { FAKE_CODEX_RPC_ERROR: 'turn-start', FAKE_CODEX_RPC_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /codex app-server 执行失败：请求被拒绝/,
    },
    {
      env: { FAKE_CODEX_FAIL: '1', FAKE_CODEX_FAIL_MESSAGE: 'RPC_MARKER @beta' },
      expected: /codex app-server 执行失败/,
    },
    {
      env: { FAKE_CODEX_TURN_NEVER: '1' },
      expected: /codex app-server 执行超时/,
      timeoutMs: 40,
    },
    {
      env: { FAKE_CODEX_EXIT_ON_TURN: '1' },
      expected: /codex app-server 执行失败：连接中断/,
    },
  ]
  for (const entry of cases) {
    const target = member({ env: { FAKE_CODEX_STDERR: 'STDERR_MARKER', ...entry.env } })
    const logger = capturingLogger()
    const session = new CodexSession({ member: target, logger, onSessionId: () => {} })
    try {
      await assert.rejects(session.prompt('hi', entry.timeoutMs ?? 10_000), entry.expected)
      assertNoMarkers(logger, ['STDERR_MARKER', 'RPC_MARKER', '@beta'])
      for (const args of logger.warnings) {
        assert.equal(args.join(' ').includes('member-2'), true)
      }
    } finally {
      await disposeAndWait(session)
    }
  }
})

test('falls back to a new Codex thread without logging the raw resume error', async () => {
  const target = member({
    sessionId: 'thread-existing',
    env: {
      FAKE_CODEX_STDERR: 'STDERR_MARKER',
      FAKE_CODEX_RPC_ERROR: 'thread-resume',
      FAKE_CODEX_RPC_ERROR_MESSAGE: 'RPC_MARKER @beta',
    },
  })
  const logger = capturingLogger()
  const session = new CodexSession({ member: target, logger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.match(result.text, /decision:accept resumed:false/)
    assert.equal(logger.warnings.length, 1)
    assert.equal(logger.warnings[0].join(' ').includes('请求被拒绝'), true)
    assertNoMarkers(logger, ['STDERR_MARKER', 'RPC_MARKER', '@beta'])
  } finally {
    await disposeAndWait(session)
  }
})

test('passes arbitrary model IDs on start and resume while reporting the resolved selection', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'room-codex-model-'))
  const capture = join(dir, 'capture.jsonl')
  const custom = 'private/team.Model-v3:fast'
  try {
    for (const sessionId of [undefined, 'existing']) {
      const target = member({ sessionId, model: custom, env: { CAPTURE_FILE: capture, FAKE_RESOLVED_MODEL: 'actual-model' } })
      const session = new CodexSession({ member: target, logger: silentLogger, onSessionId() {} })
      const reported = []
      try {
        await session.prompt('hi', 5000, undefined, selection => reported.push(selection))
        assert.deepEqual(reported, [{ model: 'actual-model', reasoningEffort: 'high' }])
      } finally {
        await disposeAndWait(session)
      }
    }
    const requests = readFileSync(capture, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    assert.deepEqual(requests.map(e => [e.method, e.params.model]), [
      ['thread/start', custom], ['thread/resume', custom],
    ])
    const { events } = await runPolicy('read-only')
    assert.equal('model' in events.find(e => e.method === 'thread/start').params, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('updates the model tag for this thread and ignores other threads and turns', async () => {
  const session = new CodexSession({ member: member({ env: { FAKE_CODEX_TURN_NEVER: '1' } }),
    logger: silentLogger, onSessionId() {} })
  const reported = []
  try {
    const pending = session.prompt('hi', 5000, undefined, selection => reported.push(selection))
    await waitUntil(() => session.active?.turnId !== undefined)
    const threadId = session.threadId
    const turnId = session.active.turnId
    const threadSettings = { model: 'new-model', effort: 'medium', cwd: 'PRIVATE' }
    session.handleNotification('thread/settings/updated', { threadId: 'other', threadSettings })
    session.handleNotification('model/rerouted', { threadId, turnId: 'old', toModel: 'old' })
    session.handleNotification('thread/settings/updated', { threadId, threadSettings })
    session.handleNotification('model/rerouted', { threadId, turnId, toModel: 'routed' })
    session.handleNotification('item/completed', { threadId, turnId, item: { type: 'agentMessage', text: 'yes' } })
    session.handleNotification('turn/completed', { threadId, turn: { id: turnId, status: 'completed' } })
    await pending
    assert.deepEqual(reported, [
      { model: 'fixture-default', reasoningEffort: 'high' },
      { model: 'new-model', reasoningEffort: 'medium' },
      { model: 'routed' },
    ])
  } finally {
    await disposeAndWait(session)
  }
})
