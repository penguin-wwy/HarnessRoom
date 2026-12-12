import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { CodexSession } from '../src/codex-session.js'
import { delay, silentLogger } from './helpers.js'

const fixture = fileURLToPath(new URL('./fixtures/fake-codex-app-server.js', import.meta.url))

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
    await assert.rejects(session.prompt('hi', 10_000), /fake failure/)
  } finally {
    await disposeAndWait(session)
  }
})
