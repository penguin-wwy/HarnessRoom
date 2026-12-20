import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, type RoomRecord, type DirectoryEvent } from '../src/index.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const bounds = { timeout: 15_000 }
const reviewer = { kind: 'kimi', handle: 'a', model: 'stress', role: 'Review' } as const

function directory(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'room-store-'))
  const instances: ReturnType<typeof createRuntime>[] = []
  t.after(async () => {
    try { await Promise.all(instances.map(r => r.dispose())) }
    finally { rmSync(dataDir, { recursive: true, force: true }) }
  })
  const start = () => {
    const rt = createRuntime({ entry, dataDir, storage: 'json' })
    instances.push(rt)
    return rt
  }
  return { dataDir, start, file: join(dataDir, 'runtime-v2.json') }
}

async function until(predicate: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (predicate()) return
    await wait(10)
  }
  assert.fail('Expected room state not reached')
}

test('multiple rooms share a worker and restore IDs, history, bindings and model labels lazily', bounds, async t => {
  const { dataDir, start } = directory(t)
  const rt = start()
  const changes: DirectoryEvent[] = []
  rt.rooms.subscribe(change => changes.push(change))
  const a = rt.rooms.create({ name: 'one', cwd: dataDir, mode: 'direct' })
  const b = rt.rooms.create({ name: 'two', cwd: dataDir, members: [reviewer] })
  const member = rt.rooms.addMember(a.id, reviewer)
  const otherId = b.getSessions()[0]!.memberId
  assert.notEqual(otherId, member.id)
  assert.equal(rt.rooms.list().length, 2)
  assert.equal(rt.rooms.open(a.id), a)
  assert.throws(() => a.addMember({ ...reviewer, handle: 'A' }), /invalid-handle/)
  assert.throws(() => a.addMember({ ...reviewer, handle: 'all' }))
  assert.throws(() => a.addMember({ ...reviewer, handle: 'other', ...{ sessionId: 'foreign' } }))
  assert.equal(await rt.rooms.removeMember(a.id, otherId), false)
  await Promise.all([a.send('@a item'), b.send('@a other')])
  await Promise.all([a.waitForIdle(), b.waitForIdle()])
  assert.deepEqual(changes.map(c => c.type), ['created', 'created', 'roster'])
  const before = await a.getState(a.id)
  const binding = rt.adapters.get(member.id).sessionId
  assert.ok(binding && rt.adapters.get(otherId).sessionId !== binding)
  assert.equal(rt.servers().length, 1)
  assert.ok(!JSON.stringify(before).includes(binding))
  await rt.dispose()

  const next = start()
  assert.deepEqual(next.rooms.history(a.id), before.messages)
  assert.deepEqual(next.servers(), [])
  const room = next.rooms.open(a.id)
  const after = await room.getState(a.id)
  assert.deepEqual(after.room, before.room)
  assert.notEqual(after.streamId, before.streamId)
  assert.deepEqual(after.members, before.members.map(m => ({
    ...m, control: { ...m.control, revision: 0 },
  })))
  assert.deepEqual(after.messages, before.messages)
  assert.deepEqual(after.deliveries, [])
  assert.equal(next.adapters.get(member.id).sessionId, binding)
  assert.equal(next.servers().length, 0)
  await room.send('@a next')
  await room.waitForIdle()
  assert.equal(next.adapters.get(member.id).sessionId, binding)
  assert.deepEqual(next.rooms.history(a.id, 2).map(m => m.seq), [3, 4])
  assert.equal(next.rooms.history(b.id).length, 2)
  assert.ok(await next.rooms.archive(a.id))
  assert.equal(next.rooms.list().length, 1)
  assert.throws(() => next.rooms.open(a.id), /unknown-room/)
  await next.dispose()
  const third = start()
  assert.equal(third.rooms.list(true).length, 2)
  assert.equal(third.rooms.history(a.id).length, 4)
  assert.equal(third.servers().length, 0)
  assert.equal(await third.rooms.archive(a.id), false)
  assert.throws(() => third.rooms.create({ name: 'again', cwd: dataDir, id: a.id }), /duplicate-room/)
})

test('removing an active member retires its queue and stale replies, preserving other members', bounds, async t => {
  const { dataDir, start } = directory(t)
  const rt = start()
  const room = rt.rooms.create({ name: 'remove', cwd: dataDir, members: [reviewer] })
  const old = room.addMember({ kind: 'kimi', handle: 'b', model: 'slow-open' })
  const adapter = rt.adapters.get(old.id)
  await room.send('@b slow')
  await room.send('@b queued @a other')
  await until(() => adapter.lastSnapshot !== undefined)
  assert.ok(await room.removeMember(old.id))
  const replacement = room.addMember({ kind: 'kimi', handle: 'b', model: 'stress' })
  assert.notEqual(replacement.id, old.id)
  await room.waitForIdle()
  assert.equal(adapter.status, 'disposed')
  assert.equal(rt.adapters.get(replacement.id).sessionId, undefined)
  const state = await room.getState(room.id)
  assert.equal(state.messages.filter(m => m.from.kind === 'member').length, 1)
  assert.deepEqual(state.deliveries.filter(d => d.memberId === old.id).map(d => d.state), ['cancelled', 'cancelled'])
  assert.equal(room.getTasks().filter(d => d.retryable).length, 0)
  await assert.rejects(room.say({ room: room.id, segments: [{ to: [old.id], text: 'stale' }] }), /unknown-recipient/)
  await room.send('@b next')
  await room.waitForIdle()
  assert.equal(room.getTasks().at(-1)?.state, 'completed')
  await rt.rooms.close(room.id)
  const fresh = rt.rooms.open(room.id)
  assert.deepEqual(fresh.getSessions().map(s => s.memberId), state.members.map(m => m.id))
})

test('reopen mid-turn never replays a prompt and fences work until explicit recovery', bounds, async t => {
  const { dataDir, start, file } = directory(t)
  const rt = start()
  const room = rt.rooms.create({ name: 'mid-turn', cwd: dataDir,
    members: [{ kind: 'kimi', handle: 'a', model: 'hold-room' }] })
  const id = room.getSessions()[0]!.memberId
  const adapter = rt.adapters.get(id)
  await room.send('@a pause')
  await until(() => !!adapter.lastSnapshot?.preview)
  const binding = adapter.sessionId
  const original = room.getTasks()[0]!
  assert.ok(binding)
  assert.ok(!readFileSync(file, 'utf8').includes('Current request from'))
  await rt.dispose()
  const next = start()
  const restored = next.rooms.open(room.id)
  assert.equal(restored.getSessions()[0]?.interruptedTaskId, original.taskId)
  assert.equal(restored.getTasks()[0]?.executionId, original.executionId)
  assert.equal(restored.getTasks()[0]?.state, 'interrupted')
  assert.throws(() => restored.retry(original.taskId), /not-retryable/)
  await restored.send('@a continue')
  await restored.waitForIdle()
  assert.deepEqual(next.servers(), [])
  await restored.control(id, 'recover')
  await restored.waitForIdle()
  assert.equal(next.adapters.get(id).sessionId, binding)
  assert.equal(next.rooms.history(room.id).length, 3)
  assert.deepEqual(restored.getTasks().map(task => task.state), ['interrupted', 'completed'])
  assert.equal(restored.getTasks()[0]?.retryable, false)
})

test('only the runtime store is opened and unaddressed display history stays out of prompts', bounds, async t => {
  const { dataDir, start, file } = directory(t)
  const otherFile = join(dataDir, 'state.json')
  writeFileSync(otherFile, 'not a room store')
  const first = start()
  const room = first.rooms.create({ name: 'new', cwd: dataDir, mode: 'full', members: [reviewer] })
  await first.dispose()
  const data = JSON.parse(readFileSync(file, 'utf8')) as { rooms: RoomRecord[] }
  const record = data.rooms[0]!
  record.room.nextSeq = 2
  record.messages.push({
    id: 'display', seq: 1, kind: 'chat', from: { kind: 'human', name: 'User' },
    createdAt: new Date().toISOString(), text: 'display-only', segments: [], source: null, hop: 0,
  })
  writeFileSync(file, JSON.stringify(data))
  const second = start()
  assert.deepEqual(second.rooms.list().map(r => r.id), [room.id])
  assert.equal(second.rooms.history(room.id)[0]?.text, 'display-only')
  const opened = second.rooms.open(room.id)
  assert.deepEqual(opened.read(opened.getSessions()[0]!.memberId), [])
  assert.equal(second.servers().length, 0)
  await second.dispose()
  assert.equal(readFileSync(otherFile, 'utf8'), 'not a room store')
})

test('invalid stores are never overwritten and a failed intent write prevents dispatch', bounds, async t => {
  const { file, dataDir } = directory(t)
  writeFileSync(file, '{"version":1}')
  assert.throws(() => createRuntime({ dataDir, entry }), /Invalid room store/)
  assert.equal(readFileSync(file, 'utf8'), '{"version":1}')
  const records: RoomRecord[] = []
  const host = createRuntime({ entry, store: {
    load: () => [], close() {},
    save(record) {
      if (record.members.some(m => m.pending)) throw new Error('PRIVATE')
      records.push(record)
    },
  } })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'blocked', cwd: dataDir, members: [reviewer] })
  await room.send('@a one')
  await room.waitForIdle()
  assert.equal(host.servers().length, 0)
  assert.equal(records.at(-1)?.messages.length, 1)
  await assert.rejects(room.send('@a two'), /storage-failed/)
})

test('private bindings reject changed host identity, room and member substitutions before launch', bounds, async t => {
  const { dataDir, file } = directory(t)
  const original = createRuntime({ entry, dataDir, storage: 'json', identityRef: 'private-ref-A' })
  const room = original.rooms.create({ name: 'ownership', cwd: dataDir, members: [reviewer] })
  try {
    await room.send('@a original')
    await room.waitForIdle()
  } finally { await original.dispose() }
  const stored = readFileSync(file, 'utf8')
  assert.doesNotMatch(stored, /private-ref-A/)
  const other = createRuntime({ entry, dataDir, identityRef: 'private-ref-B' })
  try {
    assert.throws(() => other.rooms.open(room.id), /binding-owner-mismatch/)
    assert.equal(other.servers().length, 0)
  } finally { await other.dispose() }
  assert.equal(readFileSync(file, 'utf8'), stored)
  for (const key of ['memberId', 'roomId', 'cwd', 'kind']) {
    const raw = JSON.parse(stored)
    raw.rooms[0].members[0].binding[key] = key === 'kind' ? 'codex' : '/wrong'
    writeFileSync(file, JSON.stringify(raw))
    assert.throws(() => createRuntime({ entry, dataDir }), /Invalid room store/)
  }
})

test('archive releases subscribers and preserves only display history, never the active binding', bounds, async t => {
  const { dataDir, file, start } = directory(t)
  const host = start()
  const room = host.rooms.create({ name: 'closed', cwd: dataDir, members: [reviewer] })
  const states: boolean[] = []
  room.subscribe(room.id, () => {}, connected => states.push(connected))
  await room.send('@a check')
  await room.waitForIdle()
  const id = host.adapters.get(room.getSessions()[0]!.memberId).sessionId
  assert.ok(id)
  await host.rooms.archive(room.id)
  assert.deepEqual(states, [true, false])
  assert.ok(!readFileSync(file, 'utf8').includes(id))
  assert.equal(host.rooms.history(room.id).length, 2)
})

test('dynamic peers update the next admitted input once, without changing an existing session', bounds, async t => {
  const { dataDir, start } = directory(t)
  const host = start()
  const room = host.rooms.create({ name: 'roster', cwd: dataDir, members: [reviewer] })
  const a = host.adapters.get(room.getSessions()[0]!.memberId)
  const inputs: string[] = []
  const execute = a.execute.bind(a)
  a.execute = async request => { inputs.push(request.input); return execute(request) }
  const send = async () => { await room.send('@a check'); await room.waitForIdle() }
  await send()
  const original = a.sessionId
  const b = room.addMember({ kind: 'codex', handle: 'peer' })
  await send()
  await send()
  await room.removeMember(b.id)
  await send()
  assert.equal(a.sessionId, original)
  assert.doesNotMatch(inputs[0]!, /Updated peers/)
  assert.match(inputs[1]!, /Updated peers: @peer/)
  assert.doesNotMatch(inputs[2]!, /Updated peers/)
  assert.match(inputs[3]!, /Updated peers: \(none\)/)
})

test('direct room disposal and directory close retire precisely the same instance', bounds, async t => {
  const { dataDir, start } = directory(t)
  const runtime = start()
  const room = runtime.rooms.create({ name: 'direct', cwd: dataDir, members: [reviewer] })
  await room.send('@a before')
  await room.waitForIdle()
  const closing = room.dispose()
  assert.equal(closing, room.dispose())
  assert.equal(closing, runtime.rooms.close(room.id))
  assert.throws(() => runtime.rooms.open(room.id), /room-closing/)
  await closing
  const reopened = runtime.rooms.open(room.id)
  assert.notEqual(reopened, room)
  assert.equal((await reopened.getHistory(room.id)).messages.length, 2)
  await assert.rejects(room.send('@a stale'), /unknown-room/)
  await reopened.send('@a after')
  await reopened.waitForIdle()
  assert.deepEqual(runtime.rooms.history(room.id).map(m => m.seq), [1, 2, 3, 4])
})

for (const oldRules of [false, true]) {
  test((oldRules ? 'v1' : 'legacy') + ' sessions receive the revised rules once and retain their binding', bounds, async t => {
    const { dataDir, start, file } = directory(t)
    const host = start()
    const room = host.rooms.create({ name: 'v2', cwd: dataDir, members: [{ kind: 'kimi', handle: 'a' }] })
    await room.send('@a before')
    await room.waitForIdle()
    const id = room.getSessions()[0]!.memberId
    const session = host.adapters.get(id).sessionId
    assert.ok(session)
    await host.dispose()

    const data = JSON.parse(readFileSync(file, 'utf8')) as { rooms: RoomRecord[] }
    const saved = data.rooms[0]!.members[0]!
    delete saved.instructionVersion
    if (oldRules) saved.explicitDelegation = true
    writeFileSync(file, JSON.stringify(data))
    const next = start()
    const resumed = next.rooms.open(room.id)
    assert.equal((await resumed.getState(room.id)).messages.length, 2)
    await resumed.send('@a new rule', { singleRound: true })
    await resumed.waitForIdle()
    const updated = (await resumed.getState(room.id)).messages.at(-1)!.text
    assert.match(updated, /Updated room rules .*[\s\S]*\/delegate @handle task/)
    assert.equal(updated.match(/# Delegation protocol/g)?.length, 1)
    assert.doesNotMatch(updated, /# Identity/)
    assert.match(updated, /Context policy \(group\)/)
    assert.match(updated, /Single round only/)
    assert.equal(next.adapters.get(id).sessionId, session)
    await next.dispose()

    const again = start()
    const fresh = again.rooms.open(room.id)
    assert.equal((await fresh.getState(room.id)).messages[2]?.singleRound, true)
    await fresh.send('@a after')
    await fresh.waitForIdle()
    const input = (await fresh.getState(room.id)).messages.at(-1)!.text
    assert.doesNotMatch(input, /Updated room rule|Single round only/)
    assert.equal(again.adapters.get(id).sessionId, session)
  })
}

test('pre-opened Codex threads need a rule update while an unsent ACP first prompt still supplies its template', bounds, async t => {
  const { dataDir, start, file } = directory(t)
  const host = start()
  const room = host.rooms.create({ name: 'before first prompt', cwd: dataDir, members: [
    { kind: 'codex', handle: 'review' }, { kind: 'kimi', handle: 'dev' },
  ] })
  for (const member of room.getSessions()) await host.adapters.get(member.memberId).connect()
  await host.dispose()
  const data = JSON.parse(readFileSync(file, 'utf8')) as { rooms: RoomRecord[] }
  for (const saved of data.rooms[0]!.members) {
    assert.ok(saved.binding?.sessionId)
    assert.ok(saved.binding.firstTurnPending)
    delete saved.instructionVersion
    saved.explicitDelegation = true
  }
  writeFileSync(file, JSON.stringify(data))

  // The fixture echoes only the room input. The real ACP driver prefixes spec.instructions.
  const next = start()
  const resumed = next.rooms.open(room.id)
  await resumed.send('@all first')
  await resumed.waitForIdle()
  const { messages } = await resumed.getState(room.id)
  const reply = (handle: string) => messages.find(m => m.from.kind === 'member' && m.from.handle === handle)!.text
  assert.match(reply('review'), /Updated room rules/)
  assert.match(reply('review'), /Peers: @dev/)
  assert.doesNotMatch(reply('dev'), /Updated room rules|# Delegation protocol/)
  assert.match(reply('dev'), /Peers: @review/)
})
