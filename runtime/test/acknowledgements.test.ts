import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick, setTimeout as wait } from 'node:timers/promises'
import { Acknowledgements, createRuntime, type DispatchResult } from '../src/index.js'

const bounds = { timeout: 10_000 }
const entry = new URL('./fixtures/worker.js', import.meta.url)
const spec = { memberId: 'a', kind: 'kimi', cwd: process.cwd() } as const
const request = { taskId: 't', executionId: 'e', input: 'once' }

async function until(check: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (check()) return
    await wait(10)
  }
  assert.fail('ACK state was not observed')
}

test('a private post-commit callback confirms once, even when the first two acknowledgements fail', bounds, async t => {
  const log: string[] = []
  const target = {
    async ack(id: string) {
      log.push('ack ' + id)
      if (log.filter(event => event === 'ack ' + id).length < 3) throw new Error('lost')
    },
  }
  const queue = new Acknowledgements(target)
  t.after(() => queue.dispose())
  const result = { status: 'completed', text: '@peer next' } as const
  const confirm = queue.afterCommit('e1', result)
  const duplicate = queue.afterCommit('e1', result)
  assert.equal(JSON.stringify({ confirm, result }), JSON.stringify({ result }))
  assert.equal(JSON.stringify(queue), '{}')
  await tick()
  assert.equal(log.length, 0)
  assert.equal(queue.size, 0)
  log.push('append', 'settle')
  confirm()
  duplicate()
  assert.equal(queue.size, 1)
  await until(() => queue.size === 0)
  confirm()
  queue.commit('e1')
  assert.deepEqual(log, ['append', 'settle', 'ack e1', 'ack e1', 'ack e1'])
})

test('terminal outcomes are confirmable, an admission refusal is not', async () => {
  const replies: DispatchResult[] = [
    { status: 'completed', text: '' }, { status: 'cancelled' }, { status: 'refused', text: '' },
    { status: 'truncated', text: 'partial', reason: 'max_tokens' }, { status: 'failed', code: 'busy' },
    { status: 'interrupted' }, { status: 'busy' },
  ]
  const ids: string[] = []
  const queue = new Acknowledgements({ async ack(id) { ids.push(id) } })
  for (const [i, reply] of replies.entries()) queue.afterCommit('run' + i, reply)()
  await tick()
  assert.deepEqual(ids, ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'])
  queue.dispose()
})

test('busy or rejected submissions cannot acknowledge a different uncommitted worker result', bounds, async t => {
  const runtime = createRuntime({ entry })
  t.after(() => runtime.dispose())
  const adapter = runtime.adapters.register(spec)
  const queue = runtime.adapters.acknowledgements(spec.memberId)
  const first = await adapter.execute(request)
  const confirm = queue.afterCommit(request.executionId, first)
  const refused = await adapter.execute(request)
  assert.deepEqual(refused, { status: 'failed', code: 'invalid_request' })
  queue.afterCommit(request.executionId, refused)()
  queue.afterCommit('wrong-id', first)()
  assert.equal((await runtime.inspect())[0]?.worker?.awaitingAck, 1)
  confirm()
  await until(() => queue.size === 0)
  assert.equal((await runtime.inspect())[0]?.worker?.awaitingAck, 0)
  assert.equal((await runtime.inspect())[0]?.worker?.retiredExecutions, 1)
})

test('one full registry queue pauses admission until a real worker releases capacity', bounds, async t => {
  const runtime = createRuntime({ entry })
  t.after(() => runtime.dispose())
  const adapter = runtime.adapters.register({ ...spec, model: 'stress' })
  let wakeups = 0
  const queue = runtime.adapters.acknowledgements(spec.memberId, () => { wakeups++ })
  assert.equal(queue, runtime.adapters.acknowledgements(spec.memberId))
  const ack = adapter.ack.bind(adapter)
  let open!: () => void
  const gate = new Promise<void>(resolve => { open = resolve })
  adapter.ack = async id => { await gate; await ack(id) }
  for (let i = 1; i <= 256; i++) {
    const executionId = 'e' + i
    const reply = await adapter.execute({ ...request, executionId })
    assert.equal(reply.status, 'completed')
    queue.afterCommit(executionId, reply)()
  }
  assert.equal(queue.full, true)
  assert.equal(queue.size, 256)
  assert.equal((await runtime.inspect())[0]?.worker?.awaitingAck, 256)
  const busy = await adapter.execute(request)
  assert.equal(busy.status, 'busy')
  queue.afterCommit(request.executionId, busy)()
  assert.equal(queue.size, 256)
  const abort = new AbortController()
  const cancelled = queue.waitForCapacity(abort.signal)
  abort.abort()
  assert.equal(await cancelled, false)
  let ready = false
  const admission = queue.waitForCapacity().then(ok => { ready = ok })
  await tick()
  assert.equal(ready, false)
  open()
  await admission
  assert.ok(ready)
  assert.equal(wakeups, 1)
  await until(() => queue.size === 0)
  const retried = await adapter.execute(request)
  assert.deepEqual(retried, { status: 'completed', text: 'turn-257 once' })
  queue.afterCommit(request.executionId, retried)()
  await until(() => queue.size === 0)
  assert.equal((await runtime.inspect())[0]?.worker?.awaitingAck, 0)
})

test('late handles and failed ACKs cannot outlive disconnect, removal, or runtime shutdown', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const attempts: string[] = []
  const first = rt.adapters.register(spec)
  const old = rt.adapters.acknowledgements(spec.memberId)
  const early = old.afterCommit('early', await first.execute({ ...request, executionId: 'early' }))
  first.ack = async id => { attempts.push(id); throw new Error('lost') }
  old.afterCommit('original', await first.execute({ ...request, executionId: 'original' }))()
  await tick()
  assert.equal(old.size, 1)
  await first.disconnect()
  assert.equal(old.size, 0)
  early()
  await first.reconnect()
  old.afterCommit('removed', await first.execute({ ...request, executionId: 'removed' }))()
  await rt.adapters.remove(spec.memberId)
  assert.equal(old.size, 0)
  assert.equal(await old.waitForCapacity(), false)
  const second = rt.adapters.register(spec)
  second.ack = async id => { attempts.push(id); throw new Error('lost') }
  const fresh = rt.adapters.acknowledgements(spec.memberId)
  assert.notEqual(fresh, old)
  const delayed = fresh.afterCommit('late', await second.execute({ ...request, executionId: 'late' }))
  fresh.afterCommit('shutdown', await second.execute({ ...request, executionId: 'shutdown' }))()
  await rt.dispose()
  delayed()
  await wait(120)
  assert.equal(fresh.size, 0)
  assert.deepEqual(attempts, ['original', 'removed', 'shutdown'])
})

test('lost ACK responses retry the control without invoking the backend or repeating delegation', bounds, async t => {
  const rt = createRuntime({ entry })
  t.after(() => rt.dispose())
  const room = rt.rooms.create({ name: 'ack', cwd: process.cwd(), members: [
    { handle: 'a', kind: 'kimi', model: 'delegate' }, { handle: 'b', kind: 'codex', model: 'receiver' },
  ] })
  const member = room.getSessions()[0]!.memberId
  const adapter = rt.adapters.get(member)
  const ack = adapter.ack.bind(adapter)
  const order: string[] = []
  const ids: string[] = []
  room.subscribe(room.id, event => {
    if (event.type === 'message' && event.message.from.kind === 'member' && event.message.from.id === member) {
      order.push('append')
    }
    if (event.type === 'delivery' && event.delivery.memberId === member && event.delivery.state === 'replied') {
      assert.ok(event.delivery.replyMessageId)
      order.push('commit')
    }
  })
  adapter.ack = async id => {
    ids.push(id)
    order.push('ack')
    if (ids.length === 1) throw new Error('request dropped')
    await ack(id)
    if (ids.length === 2) throw new Error('response dropped')
  }
  await room.send('@a start')
  await room.waitForIdle()
  await until(() => room.getSessions().every(s => !s.pendingAcks))
  const snapshot = await room.getState(room.id)
  assert.deepEqual(order, ['append', 'commit', 'ack', 'ack', 'ack'])
  assert.deepEqual(ids, Array(3).fill(snapshot.deliveries[0]!.executionId))
  assert.deepEqual(snapshot.deliveries.map(d => d.handle), ['a', 'b'])
  assert.deepEqual(snapshot.messages.map(m => m.text), ['@a start', '@b task', 'received'])
  for (const server of await rt.inspect()) {
    assert.equal(server.worker?.retiredExecutions, 1)
    assert.equal(server.worker?.awaitingAck, 0)
  }
})

test('a failed reply write withholds ACK and prevents publication and peer execution', bounds, async t => {
  const rt = createRuntime({ entry, store: {
    load: () => [], close() {},
    save(record) { if (record.messages.length > 1) throw new Error('write failed') },
  } })
  t.after(() => rt.dispose())
  const room = rt.rooms.create({ name: 'disk', cwd: process.cwd(), members: [
    { handle: 'a', kind: 'kimi', model: 'delegate' }, { handle: 'b', kind: 'codex', model: 'receiver' },
  ] })
  const adapter = rt.adapters.get(room.getSessions()[0]!.memberId)
  let ackCount = 0
  adapter.ack = async () => { ackCount++ }
  const messages: string[] = []
  room.subscribe(room.id, event => { if (event.type === 'message') messages.push(event.message.text) })
  await room.send('@a one')
  await room.waitForIdle()
  assert.deepEqual(messages, ['@a one'])
  assert.equal(ackCount, 0)
  const servers = await rt.inspect()
  assert.equal(servers.length, 1)
  assert.equal(servers[0]!.worker?.awaitingAck, 1)
  assert.equal(servers[0]!.worker?.retiredExecutions, 0)
  await assert.rejects(room.getState(room.id), /storage-failed/)
})
