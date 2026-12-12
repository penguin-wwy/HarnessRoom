import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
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
