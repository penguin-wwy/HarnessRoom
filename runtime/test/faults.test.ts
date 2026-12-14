import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { AdapterRegistry, RoomService, type AgentEvent } from '../src/index.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { RemoteAdapter } from '../src/agent/host/remote-adapter.js'
import type { Command, Notice } from '../src/contracts/ipc.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const bounds = { timeout: 15_000 }
const spec = { kind: 'kimi', memberId: 'one', cwd: process.cwd() } as const
const hold = { taskId: 'task', executionId: 'attempt', input: 'hold' }

async function until(condition: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (condition()) return
    await wait(10)
  }
  assert.fail('Expected fault state did not occur')
}

async function setup(t: TestContext) {
  const supervisor = new Supervisor(entry, { restartMs: 10 })
  const connection = await supervisor.acquire('kimi')
  const registry = new AdapterRegistry(config => {
    if (config.kind === 'dsh') assert.fail('Native member routed to remote worker')
    return new RemoteAdapter(config, supervisor)
  })
  const room = new RoomService({ name: 'chaos', cwd: process.cwd(), members: [
    { handle: 'a', kind: 'kimi', model: 'delegate' }, { handle: 'b', kind: 'codex', model: 'receiver' },
  ], queueLimit: 100 }, registry)
  t.after(async () => {
    try { await room.dispose(); await registry.dispose() } finally { await supervisor.dispose() }
  })
  return { supervisor, connection, registry, room }
}

test('reordered, repeated and stale frames cannot contaminate the next binding or reply', bounds, async t => {
  const { connection, registry } = await setup(t)
  const adapter = registry.register(spec)
  const events: AgentEvent[] = []
  const notices: Notice[] = []
  adapter.subscribe(event => events.push(event))
  connection.subscribe(frame => { if (frame) notices.push(frame) })
  const first = adapter.execute(hold)
  await until(() => adapter.lastSnapshot?.preview === 'hold')
  const event = notices.find(n => n.type === 'event' && n.sequence === 2)
  assert.ok(event && event.type === 'event')
  const emit = (frame: unknown) => connection.child.emit('message', frame)
  emit(event)
  emit({ ...event, sequence: 1, update: { name: 'text.replace', text: 'stale' } })
  emit({ ...event, sequence: 3, serverGeneration: 'old-worker' })
  emit({ ...event, sequence: 3, sessionGeneration: 'old-session' })
  emit({ ...event, sequence: 3, executionId: 'other' })
  emit({ ...event, sequence: 3, taskId: 'other' })
  emit({ ...event, sequence: 3, memberId: 'other' })
  assert.deepEqual(events.map(e => e.sequence), [1, 2])
  assert.equal(adapter.lastSnapshot?.preview, 'hold')
  const oldId = adapter.sessionId
  await adapter.cancel(hold.taskId)
  assert.equal((await first).status, 'cancelled')
  await adapter.ack(hold.executionId)
  const stale = notices.slice()
  const originalCount = notices.length
  await adapter.reset()
  const nextId = adapter.sessionId
  assert.notEqual(nextId, oldId)
  const next = { ...hold, executionId: 'next' }
  const second = adapter.execute(next)
  await until(() => adapter.lastSnapshot?.executionId === 'next' && adapter.lastSnapshot.preview === 'hold')
  for (const frame of stale.reverse()) {
    if ('sessionId' in frame) emit(frame)
    else emit({ ...frame, executionId: 'next', sequence: 3 })
  }
  assert.ok(notices.length > originalCount)
  assert.equal(adapter.sessionId, nextId)
  assert.equal(adapter.status, 'running')
  assert.deepEqual(events.map(e => e.sequence), [1, 2, 1, 2])
  await adapter.cancel(next.taskId)
  assert.equal((await second).status, 'cancelled')
  await adapter.ack(next.executionId)
})

test('duplicate results before and after ACK dispatch each delegation exactly once', bounds, async t => {
  const { connection, room, supervisor } = await setup(t)
  const subscribe = connection.subscribe.bind(connection)
  const duplicates: Notice[] = []
  let injecting = true
  connection.subscribe = fn => subscribe(frame => {
    fn(frame)
    if (injecting && frame?.type === 'task.result') {
      duplicates.push(frame)
      fn(frame)
    }
  })
  for (let i = 0; i < 40; i++) await room.send('@a do work')
  await room.waitForIdle()
  await until(() => room.getSessions().every(s => !s.pendingAcks))
  assert.equal(duplicates.length, 40)
  injecting = false
  for (const frame of duplicates.slice().reverse()) connection.child.emit('message', frame)
  const { messages, deliveries } = await room.getState(room.id)
  assert.equal(deliveries.length, 80)
  assert.equal(messages.length, 120)
  assert.equal(messages.filter(m => m.text === 'received').length, 40)
  assert.equal(new Set(messages.filter(m => m.source).map(m => m.source!.executionId)).size, 80)
  for (const worker of await supervisor.inspect()) {
    assert.equal(worker.worker?.awaitingAck, 0)
    assert.equal(worker.worker?.retiredExecutions, 40)
  }
})

test('cancellation just before each final reply suppresses its text and all peer wakeups', bounds, async t => {
  const { connection, room } = await setup(t)
  const subscribe = connection.subscribe.bind(connection)
  const requests: Promise<boolean>[] = []
  connection.subscribe = fn => subscribe(frame => {
    if (frame?.type === 'task.result') requests.push(room.cancel(frame.taskId))
    fn(frame)
  })
  for (let i = 0; i < 64; i++) await room.send('@a delegate')
  await room.waitForIdle()
  assert.equal(requests.length, 64)
  assert.ok((await Promise.all(requests)).every(Boolean))
  const state = await room.getState(room.id)
  assert.equal(state.messages.length, 64)
  assert.equal(state.deliveries.length, 64)
  assert.ok(state.deliveries.every(d => d.outcome === 'cancelled' && !d.replyMessageId))
  assert.equal(await room.cancel(state.deliveries[0]!.id), false)
})

test('an unconfirmed cancellation remains fenced while the original execution is still active', bounds, async t => {
  const { connection, registry, supervisor } = await setup(t)
  const adapter = registry.register(spec)
  const original = connection.call.bind(connection)
  const cancels: Command[] = []
  let accepted = 0
  let acknowledgements = 0
  let probes = 0
  connection.call = async (command, timeout) => {
    if (command.method === 'task.execute') accepted++
    if (command.method === 'task.ack') acknowledgements++
    if (command.method === 'task.snapshot') probes++
    if (command.method === 'task.cancel') {
      cancels.push(command)
      throw new Error('dropped cancel')
    }
    return original(command, timeout)
  }
  const pending = adapter.execute(hold)
  await until(() => adapter.lastSnapshot?.preview === 'hold')
  assert.equal(await adapter.cancel(hold.taskId), false)
  assert.deepEqual(await pending, { status: 'interrupted' })
  await assert.rejects(adapter.ack(hold.executionId), /ACK/)
  assert.equal(probes, 1)
  assert.equal(acknowledgements, 0)
  assert.equal(await adapter.recover(), false)
  assert.equal(adapter.status, 'interrupted')
  assert.equal((await supervisor.inspect())[0]?.worker?.running, 1)
  assert.equal(accepted, 1)
  let ended = false
  connection.subscribe(frame => { if (frame?.type === 'task.result') ended = true })
  assert.equal((await original(cancels[0]!)).status, 'ok')
  await until(() => ended)
  await adapter.ack(hold.executionId)
  assert.equal(acknowledgements, 1)
  assert.equal(await adapter.recover(), true)
  assert.equal(accepted, 1)
  assert.equal((await supervisor.inspect())[0]?.worker?.awaitingAck, 0)
})

test('a lost submission with no worker record is never acknowledged or re-executed', bounds, async t => {
  const { connection, registry } = await setup(t)
  const member = registry.register(spec)
  const queue = registry.acknowledgements(spec.memberId)
  const original = connection.call.bind(connection)
  const methods: string[] = []
  connection.call = async (command, timeout) => {
    methods.push(command.method)
    if (command.method === 'task.execute') throw new Error('lost before admission')
    return original(command, timeout)
  }
  const outcome = await member.execute(hold)
  assert.equal(outcome.status, 'interrupted')
  const confirm = queue.afterCommit(hold.executionId, outcome)
  assert.deepEqual(methods, ['task.execute', 'task.snapshot'])
  confirm()
  await until(() => queue.size === 0)
  assert.deepEqual(methods, ['task.execute', 'task.snapshot', 'task.snapshot'])
  assert.equal(member.requiresAck?.(hold.executionId), false)
})

test('malformed IPC quarantines only the offending generation and retains the other worker', bounds, async t => {
  const { connection, registry, supervisor } = await setup(t)
  const adapter = registry.register(spec)
  const other = registry.register({ ...spec, memberId: 'other', kind: 'codex' })
  const pending = adapter.execute(hold)
  await other.connect()
  const id = other.sessionId
  await until(() => adapter.lastSnapshot?.preview === 'hold')
  connection.child.emit('message', { version: 999, type: 'unknown', serverGeneration: connection.generation })
  assert.equal((await pending).status, 'interrupted')
  assert.equal(supervisor.list().length, 1)
  const next = await other.execute({ ...hold, input: 'ok' })
  assert.deepEqual(next, { status: 'completed', text: 'ok' })
  assert.equal(other.sessionId, id)
  await other.ack(hold.executionId)
  assert.equal(await adapter.recover(), true)
  assert.notEqual(supervisor.list().find(s => s.key === 'kimi:persistent')?.generation, connection.generation)
  assert.deepEqual(await adapter.execute({ ...hold, input: 'duplicate after recovery' }),
    { status: 'failed', code: 'invalid_request' })
})

test('an ACKed execution identity remains retired across worker replacement and reset', bounds, async t => {
  const { connection, registry } = await setup(t)
  const member = registry.register(spec)
  const req = { ...hold, input: 'a single side effect' }
  assert.equal((await member.execute(req)).status, 'completed')
  await member.ack(req.executionId)
  connection.child.kill('SIGKILL')
  await until(() => member.status === 'disconnected')
  await member.reconnect()
  assert.deepEqual(await member.execute(req), { status: 'failed', code: 'invalid_request' })
  await member.reset()
  assert.deepEqual(await member.execute(req), { status: 'failed', code: 'invalid_request' })
  const retry = { ...req, executionId: 'explicit-retry' }
  assert.equal((await member.execute(retry)).status, 'completed')
  await member.ack(retry.executionId)
})
