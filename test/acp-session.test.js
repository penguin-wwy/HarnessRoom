import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createAdapters } from '../src/adapters.js'
import { AcpSession } from '../src/acp-session.js'
import { delay, silentLogger } from './helpers.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-acp-agent.js', import.meta.url))

function member(overrides = {}) {
  return {
    id: 'member-1',
    roomId: 'room-1',
    handle: 'fake',
    name: 'Fake',
    adapter: {
      kind: 'kimi',
      cwd: process.cwd(),
      transport: 'acp',
      command: process.execPath,
      args: [fixture],
      timeoutMs: 10_000,
      permission: 'allow',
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

function promptContext() {
  return {
    room: { id: 'room-1', name: 'room' },
    member: { handle: 'fake', name: 'Fake', role: '', brief: '' },
    roster: [],
    history: '',
    request: '<room from="you">hi</room>',
  }
}

test('runs two prompts over one ACP process and one session', async () => {
  const target = member()
  const session = new AcpSession({
    member: target,
    logger: silentLogger,
    onSessionId: (id) => { target.adapter.sessionId = id },
  })
  try {
    const chunks = []
    const first = await session.prompt('hi', 10_000, (chunk) => chunks.push(chunk))
    assert.equal(first.text, 'hello allowed world')
    assert.equal(chunks.join(''), 'hello allowed world')
    assert.equal(target.adapter.sessionId, 'sess-1')
    const pid = session.child.pid
    const second = await session.prompt('again', 10_000)
    assert.equal(second.text, 'hello allowed world')
    assert.equal(session.child.pid, pid)
  } finally {
    await disposeAndWait(session)
  }
})

test('loads a stored ACP session after a restart', async () => {
  const target = member({ sessionId: 'sess-existing' })
  const session = new AcpSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.equal(result.text, 'hello loaded allowed world')
  } finally {
    await disposeAndWait(session)
  }
})

test('denies a tool the read-only policy does not allow', async () => {
  const target = member({ permission: 'read-only' })
  const session = new AcpSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.equal(result.text, 'hello denied world')
  } finally {
    await disposeAndWait(session)
  }
})

test('denies tool requests when no permission is configured', async () => {
  const target = member({ permission: undefined })
  const session = new AcpSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.equal(result.text, 'hello denied world')
  } finally {
    await disposeAndWait(session)
  }
})

test('rejects when the ACP executable cannot start', async () => {
  const target = member({ command: 'definitely-not-a-real-command-for-harness-room' })
  const session = new AcpSession({ member: target, logger: silentLogger, onSessionId: () => {} })
  try {
    await assert.rejects(session.prompt('hi', 5000))
    assert.equal(session.dead, true)
  } finally {
    await disposeAndWait(session)
  }
})

test('maps ACP RPC, timeout and exit failures without leaking raw text', async () => {
  const cases = [
    {
      env: { FAKE_ACP_RPC_ERROR: 'session-prompt', FAKE_ACP_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /kimi ACP 执行失败：请求被拒绝/,
    },
    {
      env: { FAKE_ACP_RPC_ERROR: 'initialize', FAKE_ACP_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /kimi ACP 启动失败：请求被拒绝/,
    },
    {
      env: { FAKE_ACP_RPC_ERROR: 'session-new', FAKE_ACP_ERROR_MESSAGE: 'RPC_MARKER @beta' },
      expected: /kimi ACP 启动失败：请求被拒绝/,
    },
    {
      env: { FAKE_ACP_PROMPT_NEVER: '1' },
      expected: /kimi ACP 执行超时/,
      timeoutMs: 40,
    },
    {
      env: { FAKE_ACP_EXIT_ON_PROMPT: '1' },
      expected: /kimi ACP 执行失败：连接中断/,
    },
  ]
  for (const entry of cases) {
    const target = member({ env: { FAKE_ACP_STDERR: 'STDERR_MARKER', ...entry.env } })
    const logger = capturingLogger()
    const session = new AcpSession({
      member: target,
      logger,
      onSessionId: (id) => { target.adapter.sessionId = id },
    })
    try {
      await assert.rejects(session.prompt('hi', entry.timeoutMs ?? 10_000), entry.expected)
      assertNoMarkers(logger, ['STDERR_MARKER', 'RPC_MARKER', '@beta'])
      for (const args of logger.warnings) {
        assert.equal(args.join(' ').includes('member-1'), true)
      }
    } finally {
      await disposeAndWait(session)
    }
  }
})

test('falls back to a new ACP session without logging the raw load error', async () => {
  const target = member({
    sessionId: 'sess-existing',
    env: {
      FAKE_ACP_STDERR: 'STDERR_MARKER',
      FAKE_ACP_RPC_ERROR: 'session-load',
      FAKE_ACP_ERROR_MESSAGE: 'RPC_MARKER @beta',
    },
  })
  const logger = capturingLogger()
  const session = new AcpSession({
    member: target,
    logger,
    onSessionId: (id) => { target.adapter.sessionId = id },
  })
  try {
    const result = await session.prompt('hi', 10_000)
    assert.equal(result.text, 'hello allowed world')
    assert.equal(logger.warnings.length, 1)
    assert.equal(logger.warnings[0].join(' ').includes('请求被拒绝'), true)
    assertNoMarkers(logger, ['STDERR_MARKER', 'RPC_MARKER', '@beta'])
  } finally {
    await disposeAndWait(session)
  }
})

test('maps ACP stop reasons to adapter statuses', async () => {
  const cases = [
    { env: {}, status: 'ok', stopReason: 'end_turn' },
    { env: { FAKE_ACP_STOP_REASON: 'cancelled' }, status: 'cancelled', stopReason: 'cancelled' },
    { env: { FAKE_ACP_STOP_REASON: 'max_tokens' }, status: 'truncated', stopReason: 'max_tokens' },
    { env: { FAKE_ACP_STOP_REASON: 'max_turn_requests' }, status: 'limited', stopReason: 'max_turn_requests' },
    { env: { FAKE_ACP_STOP_REASON: 'refusal' }, status: 'refused', stopReason: 'refusal' },
  ]
  for (const entry of cases) {
    const target = member({ env: entry.env })
    const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
    try {
      const result = await adapters.run({
        member: target,
        context: promptContext(),
        message: { id: 'msg-1' },
      })
      assert.equal(result.status, entry.status)
      assert.equal(result.stopReason, entry.stopReason)
      if (entry.status === 'cancelled') assert.equal(result.text, '')
    } finally {
      adapters.dispose()
    }
  }
})

test('rejects an unknown ACP stop reason as a controlled failure', async () => {
  const target = member({ env: { FAKE_ACP_STOP_REASON: 'unexpected-reason' } })
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  try {
    await assert.rejects(
      adapters.run({ member: target, context: promptContext(), message: { id: 'msg-1' } }),
      /kimi ACP 执行失败/,
    )
  } finally {
    adapters.dispose()
  }
})

test('reports model and reasoning from ACP config options or a restored model catalog', async () => {
  for (const sessionId of [undefined, 'previous']) {
    const session = new AcpSession({ member: member({ sessionId }), logger: silentLogger, onSessionId() {} })
    const reports = []
    try {
      await session.prompt('hi', 5000, undefined, value => reports.push(value))
      assert.deepEqual(reports, [sessionId
        ? { model: 'provider/fixture-resumed', reasoningEffort: 'high' }
        : { model: 'fixture-kimi', reasoningEffort: 'medium' }])
      session.handleNotification('session/update', { sessionId: session.sessionId, update: {
        sessionUpdate: 'config_option_update',
        configOptions: [{ id: 'model', currentValue: 'next-model' }, { id: 'thinking', currentValue: 'off' }],
      } })
      await session.prompt('again', 5000, undefined, value => reports.push(value))
      assert.deepEqual(reports[1], { model: 'next-model', reasoningEffort: 'off' })
    } finally {
      await disposeAndWait(session)
    }
  }
})
