import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, RoomService, type RoomOptions } from '../src/index.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const bounds = { timeout: 60_000 }
const members: RoomOptions['members'] = Array.from({ length: 8 }, (_, i) => ({
  handle: 'member' + i, kind: i % 2 === 0 ? 'kimi' : 'codex', model: 'stress',
}))

async function until(check: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (check()) return
    await wait(10)
  }
  assert.fail('Pending runtime resources did not drain')
}

function heap(): number {
  globalThis.gc?.()
  return process.memoryUsage().heapUsed
}

test('1,000 queued executions keep FIFO, identity and one reply per task across two workers', bounds, async t => {
  const rounds = 125
  const total = rounds * members.length
  const runtime = createRuntime({ entry })
  const room = new RoomService({ name: 'stress', cwd: process.cwd(), members, queueLimit: rounds }, runtime.adapters)
  t.after(async () => { await room.dispose(); await runtime.dispose() })
  assert.deepEqual(await runtime.inspect(), [])
  const settled = new Map<string, number>()
  const active = new Map<string, string>()
  let maxParallel = 0
  let overlap = false
  room.subscribe(room.id, event => {
    if (event.type !== 'delivery') return
    const d = event.delivery
    if (d.state === 'running') {
      // A member can publish many observations for the same running execution.
      assert.ok(d.executionId)
      if (active.has(d.memberId) && active.get(d.memberId) !== d.executionId) overlap = true
      active.set(d.memberId, d.executionId)
      maxParallel = Math.max(active.size, maxParallel)
    }
    if (d.completedAt) {
      active.delete(d.memberId)
      settled.set(d.id, (settled.get(d.id) ?? 0) + 1)
    }
  })
  const start = performance.now()
  for (let i = 1; i <= rounds; i++) await room.send('@all token-' + i)
  assert.ok(room.getSessions().every(s => s.queued === rounds - 1))
  await room.waitForIdle()
  await until(() => room.getSessions().every(s => !s.pendingAcks))
  const elapsed = Math.round(performance.now() - start)
  const state = await room.getState(room.id)
  assert.equal(maxParallel, members.length)
  assert.equal(overlap, false)
  assert.equal(active.size, 0)
  assert.equal(settled.size, total)
  assert.ok([...settled.values()].every(n => n === 1))
  assert.equal(state.deliveries.length, total)
  assert.equal(new Set(state.deliveries.map(d => d.executionId)).size, total)
  assert.equal(state.messages.length, rounds + total)
  const jobs = new Map(state.deliveries.map(d => [d.id, d]))
  const positions = new Map<string, number>()
  for (const msg of state.messages) {
    if (!msg.source) continue
    const receipt = jobs.get(msg.source.taskId)
    assert.ok(receipt && msg.from.kind === 'member')
    assert.equal(msg.from.id, receipt.memberId)
    assert.equal(receipt.outcome, 'completed')
    assert.equal(receipt.replyMessageId, msg.id)
    assert.equal(receipt.executionId, msg.source.executionId)
    assert.equal(receipt.groupId, msg.source.groupId)
    assert.equal(receipt.messageId, msg.source.messageId)
    const turn = (positions.get(msg.from.id) ?? 0) + 1
    positions.set(msg.from.id, turn)
    assert.equal(receipt.seq, turn)
    assert.equal(msg.text, 'turn-' + turn + ' token-' + turn)
    jobs.delete(receipt.id)
  }
  assert.equal(jobs.size, 0)
  assert.equal(positions.size, members.length)
  const servers = await runtime.inspect()
  assert.equal(servers.length, 2)
  for (const server of servers) {
    assert.equal(server.worker?.sessions, 4)
    assert.equal(server.worker?.running, 0)
    assert.equal(server.worker?.awaitingAck, 0)
    assert.equal(server.worker?.retiredExecutions, total / 2)
    assert.equal(server.pendingControls, 0)
    assert.equal(server.subscribers, 5)
  }
  await room.dispose()
  for (const server of await runtime.inspect()) {
    assert.equal(server.worker?.sessions, 0)
    assert.equal(server.worker?.retiredBindings, 4)
    assert.equal(server.subscribers, 1)
    assert.equal(server.ownedGroups, 0)
  }
  t.diagnostic(JSON.stringify({ total, elapsedMs: elapsed, maxParallel, replies: settled.size,
    pendingAcks: 0, workerHeapBytes: servers.map(s => s.worker?.heapUsedBytes) }))
})

test('worker retirement storage stays bounded after 2,100 unique executions', bounds, async t => {
  const runtime = createRuntime({ entry })
  t.after(() => runtime.dispose())
  const member = runtime.adapters.register({ memberId: 'single', kind: 'kimi', cwd: process.cwd(), model: 'stress' })
  for (let turn = 1; turn <= 2100; turn++) {
    const id = String(turn)
    const result = await member.execute({ taskId: id, executionId: id, input: 'load' })
    assert.deepEqual(result, { status: 'completed', text: 'turn-' + turn + ' load' })
    await member.ack(id)
  }
  const [server] = await runtime.inspect()
  assert.equal(server?.worker?.retiredExecutions, 2048)
  assert.equal(server?.worker?.running, 0)
  assert.equal(server?.worker?.awaitingAck, 0)
  assert.equal(server?.pendingControls, 0)
})

test('repeated two-worker startup, concurrent shutdown and room disposal release host resources', bounds, async t => {
  const processHandles = () => process.getActiveResourcesInfo().filter(r => r === 'ProcessWrap').length
  const baseline = processHandles()
  const cycles = 8
  const samples: number[] = []
  for (let cycle = 1; cycle <= cycles; cycle++) {
    const runtime = createRuntime({ entry, supervision: { heartbeatMs: 25 } })
    const room = new RoomService({ name: 'repeat', cwd: process.cwd(), members }, runtime.adapters)
    const pids: number[] = []
    try {
      await room.send('@all cycle-' + cycle)
      await room.waitForIdle()
      assert.equal(room.getTasks().filter(task => task.state === 'completed').length, members.length)
      for (const server of runtime.servers()) {
        assert.ok(server.pid)
        pids.push(server.pid)
      }
      assert.equal(pids.length, 2)
    } finally {
      await Promise.all([room.dispose(), room.dispose()])
      await Promise.all([runtime.dispose(), runtime.dispose()])
    }
    assert.equal(runtime.servers().length, 0)
    assert.equal(runtime.health().length, 0)
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    await until(() => processHandles() <= baseline)
    samples.push(heap())
  }
  const growth = samples.at(-1)! - samples[0]!
  // Compare after warm-up, with no live rooms retained. An explicit GC
  // makes this a coarse leak guard, not a platform-dependent RSS ceiling.
  if (globalThis.gc) assert.ok(growth < 16 * 1024 * 1024, 'unexpected retained host heap')
  t.diagnostic(JSON.stringify({ cycles, workers: cycles * 2, unreleasedWorkers: 0,
    forcedGC: !!globalThis.gc, hostHeapChangeBytes: growth }))
})

test('two managed rooms recover one shared worker without replaying either in-flight task', bounds, async t => {
  const runtime = createRuntime({ entry, supervision: { restartMs: 20 } })
  t.after(() => runtime.dispose())
  const rooms = ['red', 'blue'].map(name => runtime.rooms.create({
    name, cwd: process.cwd(), queueLimit: 80, members: [
      { kind: 'kimi', handle: 'review', model: 'hold-room' },
      { kind: 'codex', handle: 'dev', model: 'stress' },
    ],
  }))
  const reviewers = rooms.map(room => runtime.adapters.get(room.getSessions()[0]!.memberId))
  await Promise.all(rooms.map(room => room.send('@review pause')))
  await until(() => reviewers.every(adapter => adapter.lastSnapshot?.preview.endsWith('pause') === true))
  const references = reviewers.map(adapter => adapter.sessionId)
  assert.equal(new Set(references).size, 2)
  for (const room of rooms) {
    await room.send('@review queued')
    for (let i = 0; i < 50; i++) await room.send('@dev item-' + i)
  }
  const killed = runtime.servers().find(server => server.key === 'kimi:persistent')!
  const surviving = runtime.servers().find(server => server.key === 'codex:persistent')!
  process.kill(killed.pid!, 'SIGKILL')
  await Promise.all(rooms.map(room => room.waitForIdle()))
  for (const room of rooms) {
    assert.deepEqual(room.getTasks().slice(0, 2).map(task => task.state), ['interrupted', 'queued'])
    assert.equal(room.getTasks().filter(task => task.state === 'completed').length, 50)
  }
  await Promise.all(rooms.map((room, i) => room.control(reviewers[i]!.memberId, 'recover')))
  await Promise.all(rooms.map(room => room.waitForIdle()))
  assert.deepEqual(reviewers.map(adapter => adapter.sessionId), references)
  const workers = await runtime.inspect()
  assert.equal(workers.length, 2)
  assert.equal(workers.find(s => s.key === surviving.key)?.generation, surviving.generation)
  const replacement = workers.find(s => s.key === killed.key)!
  assert.notEqual(replacement.generation, killed.generation)
  assert.equal(replacement.worker?.retiredExecutions, 2)
  assert.equal(replacement.worker?.sessions, 2)
  for (const room of rooms) {
    assert.equal(room.getTasks().filter(task => task.state === 'interrupted').length, 1)
    assert.equal(room.getTasks().filter(task => task.state === 'completed').length, 51)
    const { messages } = await room.getState(room.id)
    assert.equal(messages.filter(m => m.from.kind === 'member').length, 51)
    await room.dispose()
  }
  for (const worker of await runtime.inspect()) {
    assert.equal(worker.worker?.sessions, 0)
    assert.equal(worker.worker?.awaitingAck, 0)
    assert.equal(worker.subscribers, 1)
  }
})
