/** F3.6d: the seven tools under five caller identities. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHub } from '../../src/hub.js'
import { createStore } from '../../src/store.js'
import { RoomApplication, type ExecutionLedger, type LegacyMember, type LegacyMessage, type LegacyRooms } from '../../src/integrations/dsh/application.js'
import type { V2Room, V2Rooms } from '../../src/integrations/dsh/http.js'
import { createRoomTools, storeIdentity, type RoomTool } from '../../src/integrations/dsh/tools.js'

const PRIVATE = /PRIVATE_/

interface TestStore {
  createRoom(spec: { name: string; policy?: string }): { id: string; name: string }
  addMember(roomId: string, spec: Record<string, unknown>): LegacyMember & { adapter: Record<string, unknown> }
  members(roomId: string): LegacyMember[]
  messages(roomId: string, since?: number): LegacyMessage[]
  listRooms(): Array<{ id: string; name: string }>
  appendMessage(roomId: string, spec: Record<string, unknown>): LegacyMessage
}

interface TestHub {
  post(input: { roomId: string; from: Record<string, unknown>; text: string }): LegacyMessage
  subscribe(roomId: string, listener: (event: unknown) => void): () => void
  state(roomId: string): { deliveries: unknown[] }
}

function world(t: { after(fn: () => void): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'room-tools-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = createStore(dir) as unknown as TestStore
  const hub = createHub({
    ctx: {}, store, logger: { info() {}, warn() {} },
    adapters: { async run({ member }: { member: { handle: string } }) { return { text: 'reply from ' + member.handle, sessionId: '' } } },
  }) as unknown as TestHub
  let listeners = 0
  const subscribe = hub.subscribe.bind(hub)
  const legacy = {
    ...store,
    ...hub,
    subscribe: (roomId: string, listener: (event: unknown) => void) => {
      listeners += 1
      const off = subscribe(roomId, listener)
      return () => { listeners -= 1; off() }
    },
  } as unknown as LegacyRooms
  const active = new Map<string, { taskId: string; executionId: string; remaining: number }>()
  const ledger: ExecutionLedger = { active: memberId => active.get(memberId) }
  const rooms: V2Rooms = { protocolOf: () => undefined, get: () => undefined }
  const app = new RoomApplication({ legacy, rooms, ledger })
  const tools = createRoomTools({ app, identity: storeIdentity(legacy, ledger), logger: { warn: () => {} } })
  const tool = (name: string): RoomTool => {
    const found = tools.find(entry => entry.name === name)
    if (found === undefined) throw new Error('no tool ' + name)
    return found
  }
  const human = { signal: new AbortController().signal }
  const agent = (sessionId: string) => ({ agent: { session: { id: sessionId } }, signal: new AbortController().signal })
  return { store, hub, legacy, active, app, tool, human, agent, listeners: () => listeners, dir }
}

type World = ReturnType<typeof world>
type Result = Record<string, unknown>

function seed(world: World) {
  const room = world.store.createRoom({ name: 'R', policy: 'broadcast' })
  const other = world.store.createRoom({ name: 'S' })
  const alpha = world.store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', home: 'PRIVATE_HOME', command: 'PRIVATE_CMD', env: { K: 'PRIVATE_ENV' } })
  alpha.adapter.sessionId = 'session-A'
  world.store.addMember(room.id, { name: 'Beta', kind: 'codex', transport: 'app-server' })
  const gamma = world.store.addMember(other.id, { name: 'Gamma', kind: 'dsh' })
  gamma.adapter.sessionId = 'session-C'
  return { room, other, alpha, beta: world.store.members(room.id)[1]!, gamma }
}

test('only the administrator changes rooms and members, and a refusal leaves the room count unchanged', async t => {
  const w = world(t)
  const created = await w.tool('harness_room_create').execute({ name: 'New' }, w.human) as Result
  assert.equal(created.ok, true)
  const count = w.store.listRooms().length
  for (const exec of [w.agent('session-A'), w.agent('session-C'), w.agent('session-external'), { agent: {}, signal: new AbortController().signal }]) {
    for (const [name, args] of [
      ['harness_room_create', { name: 'Denied' }],
      ['harness_room_add_member', { room: w.store.listRooms()[0]!.id, name: 'X', kind: 'dsh' }],
      ['harness_room_remove_member', { room: w.store.listRooms()[0]!.id, member: 'alpha' }],
    ] as Array<[string, Record<string, unknown>]>) {
      const result = await w.tool(name).execute(args, exec) as Result
      assert.equal(result.ok, false, name)
      assert.equal(result.code, 'forbidden', name)
    }
  }
  assert.equal(w.store.listRooms().length, count)
  // An argument cannot grant an identity.
  const forged = await w.tool('harness_room_create').execute({ name: 'Denied', caller: 'human', agent: { session: { id: 'session-A' } } }, w.agent('session-A')) as Result
  assert.equal(forged.code, 'forbidden')
})

test('the roster is scoped by identity and carries public settings only', async t => {
  const w = world(t)
  const { room, other, alpha } = seed(w)
  const human = await w.tool('harness_room_roster').execute({ room: room.id }, w.human) as Result
  assert.equal(human.ok, true)
  assert.doesNotMatch(JSON.stringify(human), PRIVATE)
  assert.deepEqual(Object.keys((human.members as Array<{ adapter: Record<string, unknown> }>)[0]!.adapter).sort(), ['kind', 'preset', 'transport'])

  assert.equal((await w.tool('harness_room_roster').execute({ room: room.id }, w.agent('session-A')) as Result).ok, true)
  assert.equal((await w.tool('harness_room_roster').execute({ room: other.id }, w.agent('session-A')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_roster').execute({ room: other.id }, w.agent('session-C')) as Result).ok, true)
  for (const exec of [w.agent('session-external'), { agent: {}, signal: new AbortController().signal }]) {
    assert.equal((await w.tool('harness_room_roster').execute({ room: room.id }, exec) as Result).code, 'forbidden')
  }
  assert.equal(alpha.adapter.kind, 'kimi')
})

test('history is scoped by identity, applies sinceSeq and limit, and strips display labels for models', async t => {
  const w = world(t)
  const { room, other, alpha } = seed(w)
  w.store.appendMessage(room.id, { from: { kind: 'human', name: 'user' }, text: 'first', mentions: [], hop: 0 })
  w.store.appendMessage(room.id, {
    from: { kind: 'member', id: alpha.id, handle: alpha.handle, name: alpha.name, role: '', modelInfo: { model: 'm', reasoningEffort: null, source: 'reported' } },
    text: 'labelled', mentions: [], hop: 1,
  })
  w.store.appendMessage(other.id, { from: { kind: 'human', name: 'user' }, text: 'elsewhere', mentions: [], hop: 0 })

  const human = await w.tool('harness_room_history').execute({ room: room.id }, w.human) as Result
  assert.equal((human.messages as unknown[]).length, 2)
  assert.equal(JSON.stringify(human).includes('"modelInfo"'), true)
  const member = await w.tool('harness_room_history').execute({ room: room.id }, w.agent('session-A')) as Result
  assert.equal((member.messages as unknown[]).length, 2)
  assert.doesNotMatch(JSON.stringify(member), /modelInfo/)
  assert.equal((await w.tool('harness_room_history').execute({ room: room.id, sinceSeq: 1 }, w.agent('session-A')) as Result & { messages: unknown[] }).messages.length, 1)
  assert.equal((await w.tool('harness_room_history').execute({ room: room.id, limit: 1 }, w.human) as Result & { messages: unknown[] }).messages.length, 1)
  assert.equal((await w.tool('harness_room_history').execute({ room: other.id }, w.agent('session-A')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_history').execute({ room: room.id }, w.agent('session-external')) as Result).code, 'forbidden')
})

test('a member speaks as itself under its own budget and never broadcasts', async t => {
  const w = world(t)
  const { room, alpha, beta } = seed(w)
  const before = w.hub.state(room.id).deliveries.length
  w.active.set(alpha.id, { taskId: 'task-1', executionId: 'exec-1', remaining: 2 })

  // No mention: a member message is not broadcast even in a broadcast room.
  const quiet = await w.tool('harness_room_say').execute({ room: room.id, text: 'thinking out loud' }, w.agent('session-A')) as Result
  assert.equal(quiet.ok, true)
  const message = w.store.messages(room.id).at(-1)!
  assert.equal(message.from.kind, 'member')
  assert.equal(message.from.id, alpha.id)
  assert.equal(w.hub.state(room.id).deliveries.length, before, 'an unaddressed member message wakes nobody')

  // An addressed member is woken, and the reply tree spends its budget.
  const handoff = await w.tool('harness_room_say').execute({ room: room.id, text: `@${beta.handle} please check` }, w.agent('session-A')) as Result
  assert.equal(handoff.ok, true)
  assert.equal(w.hub.state(room.id).deliveries.length, before + 1)

  w.active.set(alpha.id, { taskId: 'task-1', executionId: 'exec-1', remaining: 0 })
  const count = w.store.messages(room.id).length
  const exhausted = await w.tool('harness_room_say').execute({ room: room.id, text: `@${beta.handle} again` }, w.agent('session-A')) as Result
  assert.equal(exhausted.code, 'budget-exhausted')
  assert.equal(w.store.messages(room.id).length, count, 'an exhausted budget adds no message')

  w.active.delete(alpha.id)
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.agent('session-A')) as Result).code, 'budget-exhausted')
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.agent('session-C')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.agent('session-external')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, { agent: {} }) as Result).code, 'forbidden')

  // The human still broadcasts in a legacy broadcast room.
  const human = await w.tool('harness_room_say').execute({ room: room.id, text: 'everyone' }, w.human) as Result
  assert.equal(human.ok, true)
  assert.equal(w.hub.state(room.id).deliveries.length, before + 1 + w.store.members(room.id).length)
})

test('add_member validates its input and never accepts private process settings', async t => {
  const w = world(t)
  const { room } = seed(w)
  const add = (input: Record<string, unknown>) => w.tool('harness_room_add_member').execute({ room: room.id, ...input }, w.human) as Promise<Result>
  assert.equal((await add({ name: 'Alpha', kind: 'dsh' })).code, 'duplicate-handle')
  assert.equal((await add({ name: 'All', kind: 'dsh' })).code, 'reserved-handle')
  assert.equal((await add({ name: 'Bad Handle!', kind: 'dsh' })).code, 'invalid-handle')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'app-server' })).code, 'invalid-transport')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', home: '/tmp' })).code, 'forbidden-setting')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', env: { A: 'b' } })).code, 'forbidden-setting')
  assert.equal((await w.tool('harness_room_add_member').execute({ room: 'room_missing', name: 'K', kind: 'dsh' }, w.human) as Result).code, 'unknown-room')
  const added = await add({ name: 'Kimi', kind: 'kimi', transport: 'acp', model: 'kimi-k2', role: 'reviewer' })
  assert.equal(added.ok, true)
  assert.doesNotMatch(JSON.stringify(added), PRIVATE)
  assert.deepEqual((added.member as { adapter: Record<string, unknown> }).adapter, { kind: 'kimi', transport: 'acp', model: 'kimi-k2', preset: 'standard' })
})

test('remove_member resolves one member in one room, keeps the history, and refuses ambiguous or foreign targets', async t => {
  const w = world(t)
  const { room, other, alpha, beta } = seed(w)
  w.store.addMember(room.id, { name: 'Twin', handle: 'twin-a', kind: 'dsh' })
  w.store.addMember(room.id, { name: 'Twin', handle: 'twin-b', kind: 'dsh' })
  w.hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: `@${beta.handle} hello` })
  await new Promise(resolve => setImmediate(resolve))
  const history = w.store.messages(room.id).length

  const remove = (member: string, target = room.id) => w.tool('harness_room_remove_member').execute({ room: target, member }, w.human) as Promise<Result>
  assert.equal((await remove('Twin')).code, 'ambiguous-member')
  assert.equal((await remove(alpha.id, other.id)).code, 'unknown-member', 'a member of another room is not found here')
  assert.equal(w.store.members(room.id).length, 4)
  const removed = await remove(beta.handle)
  assert.equal(removed.removed, true)
  assert.equal(w.store.members(room.id).some(member => member.id === beta.id), false)
  assert.equal(w.store.messages(room.id).length, history, 'the history stays')
})

test('wait returns one reply, honours timeout, abort and unload, and leaves no listener', async t => {
  const w = world(t)
  const { alpha } = seed(w)
  const quiet = w.store.createRoom({ name: 'Quiet' })
  w.hub.post({ roomId: quiet.id, from: { kind: 'human', name: 'user' }, text: 'first' })
  const before = w.store.messages(quiet.id).at(-1)!.seq

  const waiting = w.tool('harness_room_wait').execute({ room: quiet.id, sinceSeq: before, timeoutMs: 5000 }, w.human) as Promise<Result>
  w.hub.post({ roomId: quiet.id, from: { kind: 'human', name: 'user' }, text: 'second' })
  const result = await waiting
  assert.equal(result.ok, true)
  assert.deepEqual((result.messages as Array<{ text: string }>).map(message => message.text), ['second'], 'only the new message is returned, once')
  assert.equal(w.listeners(), 0, 'the wait leaves no listener')

  const timedOut = await w.tool('harness_room_wait').execute({ room: quiet.id, sinceSeq: 99, timeoutMs: 20 }, w.human)
  assert.deepEqual((timedOut as Result).messages, [])
  assert.equal(w.listeners(), 0)

  const controller = new AbortController()
  const aborted = w.tool('harness_room_wait').execute({ room: quiet.id, timeoutMs: 5000 }, { signal: controller.signal })
  controller.abort()
  assert.deepEqual(((await aborted) as Result).messages, [])
  assert.equal(w.listeners(), 0)

  // A caller that may not read the room is refused, not merely left waiting.
  assert.equal((await w.tool('harness_room_wait').execute({ room: quiet.id }, w.agent('session-external')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_wait').execute({ room: quiet.id }, w.agent('session-A')) as Result).code, 'forbidden', 'a member waits only in its own room')
  assert.equal(w.listeners(), 0)

  const unloaded = w.tool('harness_room_wait').execute({ room: quiet.id, timeoutMs: 5000 }, w.human)
  w.app.close()
  assert.deepEqual(((await unloaded) as Result).messages, [])
  assert.equal(w.listeners(), 0)
  assert.equal(alpha.handle, 'alpha')
})

test('a v2 room scopes a member read and ignores messages it may not see', async t => {
  const w = world(t)
  const v2 = w.store.createRoom({ name: 'V2' })
  const delta = w.store.addMember(v2.id, { name: 'Delta', kind: 'kimi', transport: 'acp' })
  delta.adapter.sessionId = 'session-D'
  const visible = [{ id: 'msg-2', seq: 2, from: { kind: 'member', id: delta.id, handle: delta.handle, name: 'Delta', role: '' }, text: 'for delta', modelInfo: { model: 'm' } }]
  const listeners = new Set<(event: unknown) => void>()
  const room: V2Room = {
    id: v2.id,
    async getState() { return { room: { id: v2.id }, members: [], messages: [], deliveries: [], cursor: 0 } },
    async getHistory() { return { messages: [] } },
    async say() { return { message: { id: 'msg-1', seq: 1 } } },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    async historyFor(_memberId, since) { return { messages: visible.filter(message => message.seq > since) } },
  }
  const rooms: V2Rooms = { protocolOf: id => (id === v2.id ? 2 : undefined), get: id => (id === v2.id ? room : undefined) }
  const ledger: ExecutionLedger = { active: () => undefined }
  const app = new RoomApplication({ legacy: w.legacy, rooms, ledger })
  const tools = createRoomTools({ app, identity: storeIdentity(w.legacy, ledger) })
  const wait = tools.find(entry => entry.name === 'harness_room_wait')!
  const waiting = wait.execute({ room: v2.id, sinceSeq: 1, timeoutMs: 5000 }, w.agent('session-D')) as Promise<Result>
  await new Promise(resolve => setImmediate(resolve))
  // A message this member may not read does not wake it.
  for (const listener of listeners) listener({ type: 'message', message: { id: 'msg-2', seq: 2, from: { kind: 'member', id: 'other' }, text: 'not for delta' } })
  await new Promise(resolve => setImmediate(resolve))
  // The same sequence becomes visible to the scoped history, so the wait resolves once.
  for (const listener of listeners) listener({ type: 'message', message: { id: 'msg-2', seq: 2 } })
  const result = await waiting
  assert.deepEqual((result.messages as Array<{ text: string }>).map(message => message.text), ['for delta'])
  assert.doesNotMatch(JSON.stringify(result), /modelInfo/)
  assert.equal(listeners.size, 0)
  app.close()
})

test('an unexpected failure never leaks the backend sentence', async t => {
  const w = world(t)
  const { room } = seed(w)
  const post = w.legacy.post.bind(w.legacy)
  w.legacy.post = () => { throw new Error('PRIVATE_RAW backend exploded') }
  const result = await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.human) as Result
  assert.deepEqual(result, { ok: false, code: 'internal', error: 'the room could not process the request' })
  w.legacy.post = post
})
