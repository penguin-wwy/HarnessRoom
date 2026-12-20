import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { AdapterRegistry, RoomService, type AgentAdapter, type DispatchResult, type ExecutionRequest } from '../src/index.js'
import { AgentServer } from '../src/agent/server/agent-server.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { RemoteAdapter } from '../src/agent/host/remote-adapter.js'
import type { Command, Notice } from '../src/contracts/ipc.js'

const options = { timeout: 8000 }
const spec = { kind: 'kimi', memberId: 'a', cwd: process.cwd() } as const
const request = (n: number) => ({ input: 'test', executionId: 'exec-' + n, taskId: 'task-' + n })
const target = { memberId: spec.memberId, sessionGeneration: 'g' }

async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 500; attempt++) {
    if (condition()) return
    await wait(5)
  }
  assert.fail('Condition not observed')
}

async function serverFor(t: TestContext, retryMs = 60_000) {
  const results: Notice[] = []
  let calls = 0
  const server = new AgentServer('kimi', 'persistent', 'server', async () => ({
    id: 'acp', closed: false, async dispose() {},
    async execute() { calls++; return { status: 'completed', text: '@beta go' } },
  }), notice => { if (notice.type === 'task.result') results.push(notice) }, retryMs)
  await server.handle({ method: 'server.initialize', kind: 'kimi', mode: 'persistent' })
  t.after(() => server.dispose())
  const start = (n: number) => server.handle({
    method: 'task.execute', spec, sessionGeneration: target.sessionGeneration, request: request(n),
  })
  const ack = (n: number) => server.handle({ method: 'task.ack', ...target, executionId: request(n).executionId })
  return { server, start, ack, results, calls: () => calls }
}

test('an unconfirmed result repeats with the original identity, never reruns, and stops after ACK', options, async t => {
  const { start, ack, results, calls } = await serverFor(t, 10)
  await start(1)
  await until(() => results.length >= 2)
  assert.deepEqual(results[0], results[1])
  await ack(1)
  const size = results.length
  await wait(60)
  assert.equal(results.length, size)
  assert.equal(calls(), 1)
  assert.equal((await start(1)).status, 'rejected')
})

test('capacity pressure retains every result until it is acknowledged', options, async t => {
  const { start, ack, results, calls } = await serverFor(t)
  for (let i = 0; i < 256; i++) {
    assert.equal((await start(i)).status, 'accepted')
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  assert.equal(results.length, 256)
  assert.equal((await start(256)).status, 'busy')
  await start(0)
  assert.deepEqual(results[256], results[0])
  assert.equal(calls(), 256)
  await ack(0)
  assert.equal((await start(256)).status, 'accepted')
  await until(() => calls() === 257)
})

function withRoom(t: TestContext, execute: (req: ExecutionRequest) => Promise<DispatchResult>, ack: (id: string) => Promise<void>) {
  const registry = new AdapterRegistry(({ memberId }): AgentAdapter => ({
    memberId, status: 'ready', execute, ack, async cancel() { return false },
    async connect() {}, async dispose() {}, async snapshot() { return null }, subscribe() { return () => {} },
    async recover() { return false },
    async disconnect() {}, async reconnect() {}, async reset() {},
  }))
  const room = new RoomService({ name: 'room', cwd: spec.cwd, members: [
    { handle: 'alpha', kind: 'kimi' }, { handle: 'beta', kind: 'codex' },
  ] }, registry)
  t.after(() => room.dispose())
  return room
}

test('lost ACKs retry independently of execution, publication and downstream routing', options, async t => {
  const calls: ExecutionRequest[] = []
  const attempts = new Map<string, number>()
  const room = withRoom(t, async req => {
    calls.push(req)
    return { status: 'completed', text: calls.length === 1 ? '/delegate @beta go' : 'done' }
  }, async id => {
    const n = (attempts.get(id) ?? 0) + 1
    attempts.set(id, n)
    if (n <= 2) throw new Error('lost ACK')
  })
  await room.send('@alpha hi')
  await room.waitForIdle()
  await until(() => attempts.size === 2 && [...attempts.values()].every(n => n >= 3))
  assert.equal(calls.length, 2)
  const state = await room.getState(room.id)
  assert.equal(state.messages.length, 3)
  assert.deepEqual(state.deliveries.map(d => d.state), ['replied', 'replied'])
})

test('busy is a non-admission; preserve ID and ordering, and do not retry actual failures', options, async t => {
  const calls: ExecutionRequest[] = []
  const acks: string[] = []
  const room = withRoom(t, async req => {
    calls.push(req)
    if (calls.length < 3) return { status: 'busy' }
    if (calls.length === 3) return { status: 'completed', text: 'ok' }
    return { status: 'failed', code: 'busy' }
  }, async id => { acks.push(id) })
  await room.send('@alpha first')
  await room.send('@alpha second')
  await room.waitForIdle()
  assert.equal(calls.length, 4)
  assert.deepEqual(calls[0], calls[1])
  assert.deepEqual(calls[1], calls[2])
  assert.match(calls[3]!.input, /second$/)
  assert.deepEqual(acks, [calls[2]!.executionId, calls[3]!.executionId])
  assert.deepEqual((await room.getState(room.id)).deliveries.map(d => d.state), ['replied', 'failed'])
})

test('cancel during backoff immediately releases the head of the FIFO', options, async t => {
  const calls: string[] = []
  const room = withRoom(t, async req => {
    calls.push(req.input)
    return req.input.endsWith('first') ? { status: 'busy' } : { status: 'completed', text: 'ok' }
  }, async () => {})
  await room.send('@alpha first')
  await room.send('@alpha second')
  const [first] = (await room.getState(room.id)).deliveries
  assert.equal(first!.state, 'accepted')
  assert.equal(await room.cancel(first!.id), true)
  await room.waitForIdle()
  assert.equal(calls.length, 2)
  assert.deepEqual((await room.getState(room.id)).deliveries.map(d => d.state), ['cancelled', 'replied'])
})

test('missing admission reply is reconciled by snapshot without another execute', options, async t => {
  const supervisor = new Supervisor(new URL('./fixtures/worker.js', import.meta.url))
  t.after(() => supervisor.dispose())
  const connection = await supervisor.acquire('kimi')
  const call = connection.call.bind(connection)
  const methods: string[] = []
  connection.call = async (command: Command) => {
    methods.push(command.method)
    const response = await call(command)
    if (command.method === 'task.execute') throw new Error('lost admission')
    return response
  }
  const adapter = new RemoteAdapter(spec, supervisor)
  const pending = adapter.execute({ ...request(1), input: 'hold' })
  await until(() => methods.includes('task.snapshot'))
  await wait(20)
  assert.equal(adapter.status, 'running')
  await adapter.cancel('task-1')
  assert.equal((await pending).status, 'cancelled')
  await adapter.ack('exec-1')
  assert.equal(methods.filter(m => m === 'task.execute').length, 1)
})
