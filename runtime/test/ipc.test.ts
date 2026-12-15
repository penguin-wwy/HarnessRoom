import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, type AgentAdapter, type AgentSpec } from '../src/index.js'
import { AgentServer } from '../src/agent/server/agent-server.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { version, incoming, type Command, type Notice } from '../src/contracts/ipc.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const spec: AgentSpec = { memberId: 'alpha', kind: 'kimi', cwd: process.cwd() }
const request = (input: string) => ({ input, taskId: randomUUID(), executionId: randomUUID() })
const bounds = { timeout: 8000 }

async function until(predicate: () => boolean) {
  for (let i = 0; i < 300; i++) {
    if (predicate()) return
    await wait(10)
  }
  assert.fail('Expected state was not reached')
}

async function run(adapter: AgentAdapter, input: string) {
  const req = request(input)
  const result = await adapter.execute(req)
  await adapter.ack(req.executionId)
  return result
}

test('validates version, operation, identity and field allowlists', () => {
  const frame = { version, type: 'request', requestId: 'r', serverGeneration: 'g',
    command: { method: 'task.execute', request: request('test'), sessionGeneration: 's', spec } }
  assert.equal(incoming.safeParse(frame).success, true)
  for (const change of [{ version: 1 }, { requestId: '' }, { command: { method: 'unknown' } },
    { command: { ...frame.command, spec: { ...spec, command: 'forbidden' } } }]) {
    assert.equal(incoming.safeParse({ ...frame, ...change }).success, false)
  }
})

test('task acceptance, idempotency, replay before ACK and dedupe after ACK', bounds, async () => {
  let calls = 0
  const notices: Notice[] = []
  const server = new AgentServer('kimi', 'persistent', 'g', async () => ({
    id: 'session',
    closed: false,
    async execute() { calls++; return { status: 'completed', text: 'OK' } },
    async dispose() {},
  }), e => notices.push(e))
  await server.handle({ method: 'server.initialize', kind: 'kimi', mode: 'persistent' })
  const command: Command = { method: 'task.execute', spec, sessionGeneration: 's', request: request('hello') }
  assert.equal((await server.handle(command)).status, 'accepted')
  assert.equal((await server.handle(command)).status, 'accepted')
  assert.equal((await server.handle({ ...command, request: { ...command.request, input: 'other' } })).status, 'rejected')
  await until(() => notices.some(e => e.type === 'task.result'))
  await server.handle(command)
  assert.equal(notices.filter(n => n.type === 'task.result').length, 2)
  const ack: Command = { method: 'task.ack', sessionGeneration: 's', memberId: spec.memberId, executionId: command.request.executionId }
  assert.equal((await server.handle({ ...ack, memberId: 'other' })).status, 'rejected')
  await server.handle(ack)
  await server.handle(ack)
  assert.equal((await server.handle(command)).status, 'rejected')
  assert.equal(calls, 1)
  await server.dispose()
})

test('concurrent acquire starts one worker, ping and shutdown use real IPC', bounds, async t => {
  const supervisor = new Supervisor(entry)
  t.after(() => supervisor.dispose())
  const [a, b] = await Promise.all([supervisor.acquire('kimi'), supervisor.acquire('kimi')])
  assert.equal(a, b)
  assert.notEqual(a.child.pid, process.pid)
  assert.deepEqual(await a.call({ method: 'server.ping' }), { status: 'ok' })
  const exited = once(a.child, 'exit')
  await supervisor.dispose()
  assert.deepEqual(await exited, [0, null])
})

test('member sessions stay distinct and control calls run during a blocked task', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const a = rt.adapters.register(spec)
  const b = rt.adapters.register({ ...spec, memberId: 'beta' })
  await Promise.all([a.connect(), b.connect()])
  assert.equal(rt.servers().length, 1)
  assert.ok(a.sessionId && b.sessionId && a.sessionId !== b.sessionId)
  const events: number[] = []
  a.subscribe(e => events.push(e.sequence))
  a.subscribe(() => { throw new Error('observer failed') })
  const req = request('hold')
  const pending = a.execute(req)
  await until(() => events.length === 2)
  assert.equal((await a.snapshot())?.preview, 'hold')
  assert.deepEqual(await run(a, 'unexpected'), { status: 'failed', code: 'busy' })
  assert.deepEqual(await run(b, 'independent'), { status: 'completed', text: 'independent' })
  assert.equal(await a.cancel('wrong'), false)
  assert.equal(await a.cancel(req.taskId), true)
  assert.deepEqual(await pending, { status: 'cancelled' })
  await a.ack(req.executionId)
  assert.deepEqual(events, [1, 2])
  assert.equal(await a.snapshot(), null)
  assert.equal(await a.cancel(req.taskId), false)
})

test('cancel before dispatch, during session initialization and on removal', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const a = rt.adapters.register({ ...spec, model: 'slow-open' })
  const early = request('early')
  const pending = a.execute(early)
  assert.equal(await a.cancel(early.taskId), true)
  assert.deepEqual(await pending, { status: 'cancelled' })
  let started = 0
  a.subscribe(() => { started++ })
  const late = request('later')
  const second = a.execute(late)
  await until(() => started > 0)
  assert.equal(await a.cancel(late.taskId), true)
  assert.deepEqual(await second, { status: 'cancelled' })
  const third = a.execute(request('removed'))
  await until(() => started > 1)
  await rt.adapters.remove(a.memberId)
  assert.deepEqual(await third, { status: 'cancelled' })
  assert.equal(a.status, 'disposed')
  assert.equal(a.sessionId, undefined)
})

test('a server crash interrupts the running member and leaves the other kind alive', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const a = rt.adapters.register(spec)
  const b = rt.adapters.register({ ...spec, memberId: 'beta', kind: 'codex' })
  const idle = rt.adapters.register({ ...spec, memberId: 'idle' })
  await Promise.all([a.connect(), b.connect(), idle.connect()])
  const before = rt.servers()
  const resume = idle.sessionId
  assert.equal(before.length, 2)
  assert.deepEqual(await run(a, 'crash'), { status: 'interrupted' })
  assert.equal(a.status, 'interrupted')
  assert.deepEqual(await run(a, 'do not replay'), { status: 'interrupted' })
  assert.equal(idle.status, 'disconnected')
  assert.deepEqual(await run(b, 'still alive'), { status: 'completed', text: 'still alive' })
  assert.equal((await run(idle, 'resume')).status, 'completed')
  assert.equal(idle.sessionId, resume)
  const after = rt.servers()
  assert.equal(after.find(s => s.key === 'codex:persistent')?.pid, before.find(s => s.key === 'codex:persistent')?.pid)
  assert.notEqual(after.find(s => s.key === 'kimi:persistent')?.pid, before.find(s => s.key === 'kimi:persistent')?.pid)
})

test('a stale dispose cannot tear down a replacement session', bounds, async () => {
  let disposals = 0
  const server = new AgentServer('kimi', 'persistent', 'g', async () => ({
    id: randomUUID(), closed: false,
    async execute() { return { status: 'completed', text: 'OK' } },
    async dispose() { disposals++ },
  }), () => {})
  await server.handle({ method: 'server.initialize', kind: 'kimi', mode: 'persistent' })
  const old = { method: 'session.dispose', memberId: spec.memberId, sessionGeneration: 'old' } as const
  await server.handle({ method: 'session.ensure', spec, sessionGeneration: 'old' })
  await server.handle(old)
  assert.deepEqual(await server.handle({ method: 'session.ensure', spec, sessionGeneration: 'old' }),
    { status: 'rejected', code: 'disposed' })
  await server.handle({ method: 'session.ensure', spec, sessionGeneration: 'replacement' })
  await server.handle(old)
  assert.equal(disposals, 1)
  await server.dispose()
  assert.equal(disposals, 2)
})
