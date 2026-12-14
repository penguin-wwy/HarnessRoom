import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdapters, verifyProcessTreeGone } from '../src/adapters.js'
import { createHub } from '../src/hub.js'
import { createStore } from '../src/store.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

const codexFixture = fileURLToPath(new URL('./fixtures/fake-codex-cli.js', import.meta.url))
const slowFixture = fileURLToPath(new URL('./fixtures/fake-slow-cli.js', import.meta.url))
const failureFixture = fileURLToPath(new URL('./fixtures/fake-cli-failure.js', import.meta.url))

function fakeContext() {
  return { on() {}, get() { return undefined } }
}

function codexMember(directory, capture, overrides = {}) {
  const { env, ...rest } = overrides
  return {
    id: 'codex-member',
    roomId: 'room-1',
    handle: 'codex',
    name: 'Codex',
    role: '',
    adapter: {
      kind: 'codex',
      cwd: directory,
      transport: 'cli',
      command: process.execPath,
      args: [codexFixture],
      permission: 'workspace-write',
      sessionId: 'thread-existing',
      timeoutMs: 10_000,
      env: { CAPTURE_FILE: capture, ...(env ?? {}) },
      ...rest,
    },
  }
}

function cliMember(directory, kind, overrides = {}) {
  const { env, ...rest } = overrides
  return {
    id: `${kind}-member`,
    roomId: 'room-1',
    handle: kind,
    name: kind,
    role: '',
    adapter: {
      kind,
      cwd: directory,
      transport: 'cli',
      command: process.execPath,
      args: [failureFixture],
      timeoutMs: 10_000,
      env: env ?? {},
      ...rest,
    },
  }
}

function context(overrides = {}) {
  return {
    room: { id: 'room-1', name: 'room' },
    member: { handle: 'alpha', name: 'Alpha', role: '', brief: '' },
    roster: [],
    history: 'earlier room message',
    request: '<room from="you">TRIGGER-END</room>',
    ...overrides,
  }
}

/** One slow CLI member whose tree writes start and (if not killed) done markers. */
function slowMember(directory, id, overrides = {}) {
  const name = id.replace(/[^a-z0-9]/gi, '') || 'slow'
  const { env, ...rest } = overrides
  return {
    id,
    roomId: 'room-1',
    handle: name.toLowerCase(),
    name,
    role: '',
    adapter: {
      kind: 'kimi',
      cwd: directory,
      transport: 'cli',
      command: process.execPath,
      args: [slowFixture],
      timeoutMs: 10_000,
      env: {
        START_FILE: join(directory, 'started.txt'),
        GRANDCHILD_START_FILE: join(directory, 'grandchild-started.txt'),
        GRANDCHILD_PID_FILE: join(directory, 'grandchild.pid'),
        DONE_FILE: join(directory, 'done.txt'),
        ...(env ?? {}),
      },
      ...rest,
    },
  }
}

/** Whether a process is still visible to the current user. */
function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function fakeProcessRecord() {
  return {
    child: {},
    memberId: 'member-verify',
    pgid: 4242,
    detached: true,
    childExited: true,
    groupGone: false,
    unconfirmed: false,
    cleanupFailed: false,
    lastProbe: undefined,
    verifyTimer: undefined,
    forceTimer: undefined,
  }
}

function fakeLogger() {
  const warnings = []
  return {
    warnings,
    warn(...args) {
      warnings.push(args)
    },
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

test('puts Codex sandbox options before resume and keeps the request in the prompt', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const capture = join(directory, 'capture.json')
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    const result = await adapters.run({
      member: codexMember(directory, capture),
      context: context(),
      message: { id: 'msg-1' },
    })
    assert.equal(result.text, 'fake answer')
    const captured = JSON.parse(readFileSync(capture, 'utf8'))
    const sandbox = captured.args.indexOf('-s')
    const resume = captured.args.indexOf('resume')
    assert.ok(sandbox >= 0)
    assert.ok(resume > sandbox)
    assert.match(captured.input, /TRIGGER-END/)
    assert.ok(captured.input.endsWith('请以你的角色直接回复（纯文本；要通知队友时写 @handle）。'))
    assert.ok(captured.input.length <= 20_000)
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('maps approval-only Codex permissions to a valid CLI sandbox', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const capture = join(directory, 'capture.json')
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    await adapters.run({
      member: codexMember(directory, capture, { permission: 'approve-for-me', sessionId: undefined }),
      context: context(),
      message: { id: 'msg-1' },
    })
    const captured = JSON.parse(readFileSync(capture, 'utf8'))
    const sandbox = captured.args.indexOf('-s')
    assert.equal(captured.args[sandbox + 1], 'workspace-write')
    assert.equal(captured.args.includes('approve-for-me'), false)
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('reserves identity, rules and the complete request under the prompt budget', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const capture = join(directory, 'capture.json')
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  const request = `REQUEST-START ${'Q'.repeat(7800)} REQUEST-END`
  const bigContext = context({
    member: { handle: 'alpha', name: 'Alpha', role: 'r'.repeat(60), brief: 'B'.repeat(4000) },
    roster: Array.from({ length: 32 }, (_, index) => ({ handle: `mate${index}`, role: 'x'.repeat(60) })),
    history: 'H'.repeat(5900),
    request,
  })
  try {
    await adapters.run({
      member: codexMember(directory, capture, { sessionId: undefined }),
      context: bigContext,
      message: { id: 'msg-1' },
    })
    const captured = JSON.parse(readFileSync(capture, 'utf8'))
    assert.match(captured.input, /你是 @alpha（Alpha，角色：r{60}）。/)
    assert.match(captured.input, /规则：只回复与你相关的内容/)
    assert.ok(captured.input.includes(request), 'the complete current request must be present')
    assert.ok(captured.input.length <= 20_000)
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('kills the per-turn CLI process tree when its member is removed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const member = slowMember(directory, 'slow-member')
  const grandchildStarted = member.adapter.env.GRANDCHILD_START_FILE
  const done = member.adapter.env.DONE_FILE
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    const pending = adapters.run({ member, context: context(), message: { id: 'msg-1' } })
    const settled = pending.then(() => 'resolved', () => 'rejected')
    await waitUntil(() => existsSync(grandchildStarted))
    adapters.disposeMember(member.id)
    await settled
    await delay(1200)
    assert.equal(existsSync(done), false)
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('keeps cleaning the process group after the CLI leader exits', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const member = slowMember(directory, 'ignore-term-member', {
    env: { IGNORE_SIGTERM: '1', GRANDCHILD_DONE_MS: '1550' },
  })
  const { GRANDCHILD_START_FILE: started, GRANDCHILD_PID_FILE: pidFile, DONE_FILE: done } = member.adapter.env
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  let pid
  try {
    const pending = adapters.run({ member, context: context(), message: { id: 'msg-1' } })
    const settled = pending.then(() => 'resolved', () => 'rejected')
    await waitUntil(() => existsSync(started) && existsSync(pidFile))
    pid = Number(readFileSync(pidFile, 'utf8'))
    adapters.disposeMember(member.id)
    await settled
    await delay(2200)
    assert.equal(existsSync(done), false)
    assert.equal(isAlive(pid), false)
  } finally {
    adapters.dispose()
    if (pid !== undefined && isAlive(pid)) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // Already gone.
      }
    }
    rmSync(directory, { recursive: true, force: true })
  }
})

test('kills the CLI process tree when a turn times out', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const member = slowMember(directory, 'timeout-member', {
    timeoutMs: 3000,
    env: { PARENT_LIFETIME_MS: '10000', GRANDCHILD_DONE_MS: '10000' },
  })
  const grandchildStarted = member.adapter.env.GRANDCHILD_START_FILE
  const pidFile = member.adapter.env.GRANDCHILD_PID_FILE
  const done = member.adapter.env.DONE_FILE
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  let pid
  try {
    const pending = adapters.run({ member, context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /超时/)
    await waitUntil(() => existsSync(grandchildStarted) && existsSync(pidFile))
    pid = Number(readFileSync(pidFile, 'utf8'))
    await rejected
    await delay(1200)
    assert.equal(isAlive(pid), false)
    assert.equal(existsSync(done), false)
  } finally {
    adapters.dispose()
    if (pid !== undefined && isAlive(pid)) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // Already gone.
      }
    }
    rmSync(directory, { recursive: true, force: true })
  }
})

test('kills the CLI process tree when the plugin unloads', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const member = slowMember(directory, 'unload-member')
  const grandchildStarted = member.adapter.env.GRANDCHILD_START_FILE
  const done = member.adapter.env.DONE_FILE
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    const pending = adapters.run({ member, context: context(), message: { id: 'msg-1' } })
    const settled = pending.then(() => 'resolved', () => 'rejected')
    await waitUntil(() => existsSync(grandchildStarted))
    adapters.dispose()
    await settled
    await delay(1200)
    assert.equal(existsSync(done), false)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('kills the CLI process tree when its room is removed', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(directory, silentLogger)
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'remove-room', cwd: directory })
  const member = store.addMember(room.id, { name: 'Slow', kind: 'kimi', transport: 'cli' })
  const files = {
    START_FILE: join(directory, 'started.txt'),
    GRANDCHILD_START_FILE: join(directory, 'grandchild-started.txt'),
    DONE_FILE: join(directory, 'done.txt'),
  }
  member.adapter.command = process.execPath
  member.adapter.args = [slowFixture]
  member.adapter.env = files
  member.adapter.timeoutMs = 10_000
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@slow go' })
    await waitUntil(() => existsSync(files.GRANDCHILD_START_FILE))
    hub.removeRoom(room.id)
    await delay(1200)
    assert.equal(existsSync(files.DONE_FILE), false)
  } finally {
    hub.dispose()
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('cancelling one member leaves another member process untouched', async () => {
  const firstDirectory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const secondDirectory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const first = slowMember(firstDirectory, 'first-member')
  const second = slowMember(secondDirectory, 'second-member')
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    const firstPending = adapters.run({ member: first, context: context(), message: { id: 'msg-1' } })
    const firstSettled = firstPending.then(() => 'resolved', () => 'rejected')
    const secondPending = adapters.run({ member: second, context: context(), message: { id: 'msg-2' } })
    await waitUntil(() => existsSync(first.adapter.env.GRANDCHILD_START_FILE)
      && existsSync(second.adapter.env.GRANDCHILD_START_FILE))
    adapters.disposeMember(first.id)
    adapters.disposeMember(first.id)
    await firstSettled
    await secondPending
    await delay(1200)
    assert.equal(existsSync(first.adapter.env.DONE_FILE), false)
    assert.equal(existsSync(second.adapter.env.DONE_FILE), true)
  } finally {
    adapters.dispose()
    rmSync(firstDirectory, { recursive: true, force: true })
    rmSync(secondDirectory, { recursive: true, force: true })
  }
})

test('rejects Codex, Kimi and mcode output when the CLI later fails', async () => {
  const modes = [
    ['timeout', /超时/],
    ['fail', /失败/],
    ['signal', /失败/],
  ]
  const outputs = {
    kimi: '{"role":"assistant","content":"partial @beta"}\n',
    mcode: '{"output":"partial @beta","sessionId":"session-1"}\n',
  }
  for (const [mode, expected] of modes) {
    for (const kind of ['codex', 'kimi', 'mcode']) {
      const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
      const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
      try {
        const member = kind === 'codex'
          ? codexMember(directory, join(directory, 'capture.json'), {
            sessionId: undefined,
            timeoutMs: mode === 'timeout' ? 300 : 10_000,
            env: { FAKE_CODEX_MODE: mode, FAKE_CODEX_TEXT: 'partial @beta' },
          })
          : cliMember(directory, kind, {
            timeoutMs: mode === 'timeout' ? 300 : 10_000,
            env: { FAKE_CLI_MODE: mode, FAKE_OUTPUT: outputs[kind] },
          })
        await assert.rejects(
          adapters.run({ member, context: context(), message: { id: 'msg-1' } }),
          expected,
        )
      } finally {
        adapters.dispose()
        rmSync(directory, { recursive: true, force: true })
      }
    }
  }
})

test('does not turn Kimi progress or session metadata into a reply', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    const member = cliMember(directory, 'kimi', {
      env: {
        FAKE_OUTPUT: 'Session ID: abc\nThinking...\n{"type":"progress","message":"working"}\n',
      },
    })
    const result = await adapters.run({ member, context: context(), message: { id: 'msg-1' } })
    assert.equal(result.text, '')
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('keeps every CLI output marker out of Host log arguments', async () => {
  const markers = {
    stdout: 'STDOUT_JSON_MARKER',
    quoted: 'QUOTED_FIELD_MARKER',
    nested: 'NESTED_FIELD_MARKER',
    array: 'ARRAY_FIELD_MARKER',
    line: 'LINE_JSON_MARKER',
    text: 'UNPARSABLE_TEXT_MARKER',
  }
  const stdout = `{"role":"assistant","content":"${markers.stdout}"}\n`
  const stderr = [
    `{"password":"${markers.quoted}","api_key":"${markers.quoted}"}`,
    `{"nested":{"secret":"${markers.nested}"},"list":["${markers.array}"]}`,
    `{"error":{"code":"${markers.line}"}}`,
    `unparsable ${markers.text}`,
  ].join('\n') + '\n'
  for (const mode of ['timeout', 'fail', 'signal']) {
    const directory = mkdtempSync(join(tmpdir(), 'harness-room-cli-'))
    const logger = capturingLogger()
    const adapters = createAdapters({ ctx: fakeContext(), logger })
    try {
      const member = cliMember(directory, 'kimi', {
        timeoutMs: mode === 'timeout' ? 300 : 10_000,
        env: { FAKE_CLI_MODE: mode, FAKE_OUTPUT: stdout, FAKE_STDERR: stderr },
      })
      await assert.rejects(
        adapters.run({ member, context: context(), message: { id: 'msg-1' } }),
        /超时|失败/,
      )
      const logged = JSON.stringify([...logger.warnings, ...logger.debugs])
      for (const marker of Object.values(markers)) {
        assert.equal(logged.includes(marker), false)
      }
      const warningText = logger.warnings.map(args => args.join(' ')).join(' ')
      assert.match(warningText, /kimi (超时|失败)/)
      assert.match(warningText, /kimi-member/)
    } finally {
      adapters.dispose()
      rmSync(directory, { recursive: true, force: true })
    }
  }
})

test('removes a task record once a later process-group probe confirms cleanup', async () => {
  const record = fakeProcessRecord()
  const processes = new Map([[record.child, record]])
  const logger = fakeLogger()
  const states = ['present', 'gone']
  let calls = 0
  verifyProcessTreeGone(record, logger, processes, {
    delays: [0, 0],
    probe: () => ({ state: states[calls++] }),
  })
  await waitUntil(() => processes.size === 0)
  assert.equal(calls, 2)
  assert.equal(record.groupGone, true)
  assert.equal(record.unconfirmed, false)
  assert.equal(record.verifyTimer, undefined)
  assert.equal(logger.warnings.length, 0)
})

test('marks a still-visible process group unconfirmed after bounded retries', async () => {
  const record = fakeProcessRecord()
  const processes = new Map([[record.child, record]])
  const logger = fakeLogger()
  let calls = 0
  verifyProcessTreeGone(record, logger, processes, {
    delays: [0, 0, 0],
    probe: () => {
      calls += 1
      return { state: 'present' }
    },
  })
  await waitUntil(() => processes.size === 0)
  assert.equal(calls, 3)
  assert.equal(record.groupGone, false)
  assert.equal(record.unconfirmed, true)
  assert.equal(record.verifyTimer, undefined)
  assert.equal(logger.warnings.length, 1)
  const probesBefore = calls
  verifyProcessTreeGone(record, logger, processes, {
    delays: [0],
    probe: () => {
      calls += 1
      return { state: 'present' }
    },
  })
  await delay(20)
  assert.equal(calls, probesBefore)
  assert.equal(logger.warnings.length, 1)
})

test('treats a permission error as an unconfirmed cleanup', async () => {
  const record = fakeProcessRecord()
  const processes = new Map([[record.child, record]])
  const logger = fakeLogger()
  verifyProcessTreeGone(record, logger, processes, {
    delays: [0, 0],
    probe: () => ({ state: 'error', error: new Error('EPERM') }),
  })
  await waitUntil(() => processes.size === 0)
  assert.equal(record.groupGone, false)
  assert.equal(record.unconfirmed, true)
  assert.equal(record.verifyTimer, undefined)
  assert.equal(logger.warnings.length, 1)
})

test('Codex CLI forwards a custom model ID for new and resumed sessions', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'room-cli-model-'))
  const capture = join(directory, 'capture.json')
  const adapters = createAdapters({ ctx: fakeContext(), logger: silentLogger })
  try {
    for (const sessionId of [undefined, 'thread-existing']) {
      const model = 'private/team.Model-v3:fast'
      const member = codexMember(directory, capture, { model, sessionId })
      await adapters.run({ member, context: context() })
      const { args } = JSON.parse(readFileSync(capture, 'utf8'))
      assert.deepEqual(args.slice(0, 3), ['exec', '-m', model])
      assert.equal(args.includes('resume'), sessionId !== undefined)
    }
  } finally {
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})
