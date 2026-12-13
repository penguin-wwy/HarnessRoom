import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, type AgentEvent } from '../src/index.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { RemoteAdapter } from '../src/agent/host/remote-adapter.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const spec = { memberId: 'a', kind: 'kimi', cwd: process.cwd() } as const
const req = { input: 'hold', taskId: 'task', executionId: 'exec' }
const bounds = { timeout: 12_000 }

async function until(condition: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (condition()) return
    await wait(10)
  }
  assert.fail('Expected worker state was not reached')
}

test('heartbeat loss and recovery leave silent work running on the same generation',
  { ...bounds, skip: process.platform === 'win32' }, async t => {
    const rt = createRuntime({ entry, supervision: { heartbeatMs: 20, heartbeatTimeoutMs: 50 } })
    t.after(() => rt.dispose())
    const adapter = rt.adapters.register(spec)
    const work = adapter.execute(req)
    await until(() => adapter.lastSnapshot?.preview === 'hold')
    const { pid, generation } = rt.health()[0]!
    assert.ok(pid)
    process.kill(pid, 'SIGSTOP')
    try {
      await until(() => rt.health()[0]!.misses >= 2)
      const status = rt.health()[0]!
      assert.equal(status.state, 'unresponsive')
      status.misses = 0
      assert.ok(rt.health()[0]!.misses >= 2)
      assert.equal(adapter.status, 'running')
      assert.equal(adapter.lastSnapshot?.preview, 'hold')
    } finally {
      process.kill(pid, 'SIGCONT')
    }
    await until(() => rt.health()[0]?.state === 'healthy')
    assert.equal(rt.health()[0]!.generation, generation)
    assert.equal(rt.health()[0]!.misses, 0)
    assert.equal(adapter.status, 'running')
    assert.equal(await adapter.cancel(req.taskId), true)
    assert.deepEqual(await work, { status: 'cancelled' })
    await adapter.ack(req.executionId)
  })

test('restart backoff is shared, capped, on demand and abortable during shutdown', bounds, async t => {
  const supervisor = new Supervisor(entry, { restartMs: 100, maxRestartMs: 150 })
  t.after(() => supervisor.dispose())
  const a = await supervisor.acquire('kimi')
  a.child.kill('SIGKILL')
  await until(() => supervisor.health()[0]?.state === 'disconnected')
  const first = supervisor.health()[0]!
  assert.equal(first.failures, 1)
  assert.equal(supervisor.list().length, 0)
  const pending = Array.from({ length: 8 }, () => supervisor.acquire('kimi'))
  assert.equal(new Set(pending).size, 1)
  const [b] = await Promise.all(pending)
  assert.ok(b)
  assert.ok(Date.now() >= first.retryAt!)
  assert.notEqual(b.generation, a.generation)
  const killed = Date.now()
  b.child.kill('SIGKILL')
  await until(() => supervisor.health()[0]?.state === 'disconnected')
  const second = supervisor.health()[0]!
  assert.equal(second.failures, 2)
  assert.ok(second.retryAt! >= killed + 150 && second.retryAt! <= Date.now() + 150)
  const aborted = assert.rejects(supervisor.acquire('kimi'), /abort/i)
  await supervisor.dispose()
  await aborted
  assert.deepEqual(supervisor.health(), [])
})

test('gaps coalesce into a verified preview replacement, including activity', bounds, async t => {
  const supervisor = new Supervisor(entry)
  t.after(() => supervisor.dispose())
  const connection = await supervisor.acquire('kimi')
  const subscribe = connection.subscribe.bind(connection)
  connection.subscribe = fn => subscribe(frame => {
    if (frame?.type === 'event' && frame.sequence === 2) return
    fn(frame)
  })
  const adapter = new RemoteAdapter(spec, supervisor)
  const events: AgentEvent[] = []
  adapter.subscribe(e => events.push(e))
  const work = adapter.execute({ ...req, input: 'gap' })
  await until(() => adapter.lastSnapshot?.preview === 'missed-gap')
  assert.equal(adapter.lastSnapshot?.activity, 'retrying')
  assert.equal(adapter.lastSnapshot?.sequence, 5)
  assert.deepEqual(adapter.lastSnapshot?.modelInfo, { model: 'restored', reasoningEffort: 'off', source: 'reported' })
  assert.equal(events[1]?.restoredModel?.model, 'restored')
  assert.deepEqual(events.map(e => e.name), ['task.started', 'text.replace'])
  const snapshot = adapter.lastSnapshot!
  snapshot.preview = 'changed'
  assert.equal(adapter.lastSnapshot?.preview, 'missed-gap')
  await adapter.cancel(req.taskId)
  assert.deepEqual(await work, { status: 'cancelled' })
  await adapter.ack(req.executionId)
  assert.equal(adapter.lastSnapshot, undefined)
})

test('recovery only reopens a known binding, never the interrupted input', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const adapter = rt.adapters.register(spec)
  const events: AgentEvent[] = []
  adapter.subscribe(e => events.push(e))
  assert.equal(await adapter.recover(), false)
  const pending = adapter.execute(req)
  await until(() => adapter.lastSnapshot?.preview === 'hold')
  const id = adapter.sessionId
  process.kill(rt.servers()[0]!.pid!, 'SIGKILL')
  assert.deepEqual(await pending, { status: 'interrupted' })
  await adapter.ack(req.executionId)
  assert.equal(adapter.lastSnapshot?.preview, 'hold')
  await assert.rejects(adapter.connect(), /interrupted/)
  assert.deepEqual(await Promise.all([adapter.recover(), adapter.recover()]), [true, true])
  assert.equal(adapter.status, 'ready')
  assert.equal(adapter.sessionId, id)
  assert.equal(events.filter(e => e.name === 'task.started').length, 1)
  assert.equal(adapter.lastSnapshot, undefined)
  assert.deepEqual(await adapter.execute({ ...req, input: 'new', executionId: 'next' }),
    { status: 'completed', text: 'new' })
  await adapter.ack('next')
})
