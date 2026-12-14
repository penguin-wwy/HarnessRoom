/** F3.6d: the seven tools under five caller identities, in v1 and v2 rooms. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHub } from '../../src/hub.js'
import { createStore } from '../../src/store.js'
import { RoomApplication, type LegacyMember, type LegacyMessage, type LegacyRooms, type ToolExec } from '../../src/integrations/dsh/application.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { createRoomTools, type RoomTool } from '../../src/integrations/dsh/tools.js'
import { fakeContext, offlineRuntime, workerEntry } from './fakes.js'
import { waitUntil } from '../helpers.js'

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

function workspace(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), 'room-tools-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

type Result = Record<string, unknown>

/** A v1 world: the legacy store and hub, plus the real Runtime for the room directory. */
function world(t: { after(fn: () => void): void }) {
  const dir = workspace(t)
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
  const runtime = offlineRuntime(join(dir, 'runtime'))
  t.after(() => runtime.dispose())
  const app = new RoomApplication({ legacy, runtime })
  t.after(() => app.close())
  const tools = createRoomTools({ app, logger: { warn: () => {} } })
  const tool = (name: string): RoomTool => {
    const found = tools.find(entry => entry.name === name)
    if (found === undefined) throw new Error('no tool ' + name)
    return found
  }
  const human = { signal: new AbortController().signal }
  const agent = (sessionId: string): ToolExec => ({ agent: { session: { id: sessionId } }, signal: new AbortController().signal })
  return { store, hub, legacy, runtime, app, tool, human, agent, listeners: () => listeners }
}

function seed(w: ReturnType<typeof world>) {
  const room = w.store.createRoom({ name: 'R', policy: 'broadcast' })
  const other = w.store.createRoom({ name: 'S' })
  const alpha = w.store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', home: 'PRIVATE_HOME', command: 'PRIVATE_CMD', env: { K: 'PRIVATE_ENV' } })
  alpha.adapter.sessionId = 'session-A'
  w.store.addMember(room.id, { name: 'Beta', kind: 'codex', transport: 'app-server' })
  const gamma = w.store.addMember(other.id, { name: 'Gamma', kind: 'dsh' })
  gamma.adapter.sessionId = 'session-C'
  return { room, other, alpha, beta: w.store.members(room.id)[1]!, gamma }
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

test('a v1 room refuses a member tool message instead of giving it a fresh budget', async t => {
  const w = world(t)
  const { room, alpha } = seed(w)
  const before = w.store.messages(room.id).length
  const refused = await w.tool('harness_room_say').execute({ room: room.id, text: '@beta please check' }, w.agent('session-A')) as Result
  assert.equal(refused.code, 'unsupported-backend')
  assert.equal(w.store.messages(room.id).length, before)
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.agent('session-C')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.agent('session-external')) as Result).code, 'forbidden')
  assert.equal((await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, { agent: {} }) as Result).code, 'forbidden')
  // The human still broadcasts in a legacy broadcast room.
  const human = await w.tool('harness_room_say').execute({ room: room.id, text: 'everyone' }, w.human) as Result
  assert.equal(human.ok, true)
  await waitUntil(() => w.hub.state(room.id).deliveries.length === w.store.members(room.id).length)
  assert.equal(alpha.handle, 'alpha')
})

test('add_member validates its input and never accepts private process settings', async t => {
  const w = world(t)
  const { room } = seed(w)
  const add = (input: Record<string, unknown>) => w.tool('harness_room_add_member').execute({ room: room.id, ...input }, w.human) as Promise<Result>
  assert.equal((await add({ name: 'Alpha', kind: 'dsh' })).code, 'invalid-handle')
  assert.equal((await add({ name: 'All', kind: 'dsh' })).code, 'invalid-handle')
  assert.equal((await add({ name: 'Bad Handle!', kind: 'dsh' })).code, 'invalid-handle')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'app-server' })).code, 'invalid-member')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', home: '/tmp' })).code, 'forbidden')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', env: { A: 'b' } })).code, 'forbidden')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', profileRef: 'reviewer' })).code, 'forbidden')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', bindingKey: 'PRIVATE_KEY' })).code, 'forbidden')
  assert.equal((await add({ name: 'K', kind: 'kimi', transport: 'acp', sessionId: 'PRIVATE_SESSION' })).code, 'forbidden')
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

test('an unexpected failure never leaks the backend sentence', async t => {
  const w = world(t)
  const { room } = seed(w)
  const post = w.legacy.post.bind(w.legacy)
  w.legacy.post = () => { throw new Error('PRIVATE_RAW backend exploded') }
  const result = await w.tool('harness_room_say').execute({ room: room.id, text: 'hello' }, w.human) as Result
  assert.deepEqual(result, { ok: false, code: 'internal', error: 'the room could not process the request' })
  w.legacy.post = post
})

/** A v2 world through the mounted plugin: the real Runtime, the fixture worker and fake DSH agents. */
async function v2(t: { after(fn: () => void): void }, options: { say?: string } = {}) {
  const dir = workspace(t)
  let roomId = ''
  const memberSays: Array<Promise<Result>> = []
  const fake = fakeContext({
    onFollowup: agent => {
      if (options.say === undefined) return
      // The member calls the tool during its own turn.
      memberSays.push(fake.tool('harness_room_say').execute({ room: roomId, text: options.say }, { agent: { session: { id: agent.session.id } } }) as Promise<Result>)
    },
  })
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  t.after(() => plugin.dispose())
  const created = await fake.tool('harness_room_create').execute({ name: 'V2', contextMode: 'group' }) as { room: { id: string } }
  roomId = created.room.id
  await fake.tool('harness_room_add_member').execute({ room: roomId, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
  // The offline worker's receiver model answers without naming anyone, so no cascade starts.
  await fake.tool('harness_room_add_member').execute({ room: roomId, name: 'Beta', kind: 'kimi', model: 'receiver' })
  const state = async () => await plugin.runtime.rooms.get(roomId)!.getState()
  const idle = () => plugin.runtime.rooms.open(roomId).waitForIdle()
  return { fake, plugin, roomId, state, idle, memberSays }
}

test('a v2 member speaks as itself, bound to its own execution, and its result returns to the group', async t => {
  const w = await v2(t, { say: '@beta please check' })
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native hi' })
  await w.idle()
  const results = await Promise.all(w.memberSays)
  assert.deepEqual(results.map(result => result.ok), [true], 'the member spoke once, during its own turn')
  const state = await w.state()
  const native = state.members.find(member => member.handle === 'native')!
  const handoff = state.messages.find(message => message.text === '@beta please check')!
  assert.equal(handoff.from.kind, 'member')
  assert.equal(handoff.from.kind === 'member' ? handoff.from.id : null, native.id, 'the member never speaks as the user')
  const tasks = state.deliveries.filter(delivery => delivery.memberId === native.id)
  assert.equal(tasks.length, 1, 'the member keeps one task for its own turn')
  assert.equal(handoff.source?.taskId, tasks[0]?.id, 'the message is bound to the execution that produced it')
  assert.equal(handoff.source?.executionId, tasks[0]?.executionId)
  assert.ok(state.deliveries.some(delivery => delivery.memberId !== native.id && delivery.messageId === handoff.id), 'the delegate was woken')
  assert.ok(state.deliveries.every(delivery => delivery.state === 'replied'))
  assert.ok(state.messages.some(message => message.text === 'native reply'))
})

test('an unaddressed v2 member message is refused and adds nothing', async t => {
  const w = await v2(t, { say: 'thinking out loud' })
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native hi' })
  await w.idle()
  const results = await Promise.all(w.memberSays)
  assert.equal(results[0]?.code, 'missing-address')
  const state = await w.state()
  assert.equal(state.deliveries.length, 1, 'only the original task exists')
  assert.equal(state.messages.some(message => message.text === 'thinking out loud'), false)
})

test('a v2 member reads only its own visible fragments, and other callers are refused', async t => {
  const w = await v2(t)
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native hi' })
  await w.idle()
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@beta secret' })
  await w.idle()
  const state = await w.state()
  const native = state.members.find(member => member.handle === 'native')!
  const sessionId = w.plugin.runtime.adapters.get(native.id).sessionId!
  const memberExec = { agent: { session: { id: sessionId } }, signal: new AbortController().signal }

  const human = await w.fake.tool('harness_room_history').execute({ room: w.roomId }) as Result
  assert.ok((human.messages as unknown[]).length >= 4, 'the human reads the whole room')
  const member = await w.fake.tool('harness_room_history').execute({ room: w.roomId }, memberExec) as Result
  assert.deepEqual((member.messages as Array<{ text: string }>).map(message => message.text), ['hi'], 'only its own segment is visible, without the address label')
  assert.equal((await w.fake.tool('harness_room_roster').execute({ room: w.roomId }, memberExec) as Result).ok, true)

  for (const exec of [{ agent: { session: { id: 'session-elsewhere' } } }, { agent: {} }]) {
    for (const name of ['harness_room_roster', 'harness_room_history', 'harness_room_wait', 'harness_room_say']) {
      const result = await w.fake.tool(name).execute({ room: w.roomId, text: 'hello', timeoutMs: 10 }, exec) as Result
      assert.equal(result.code, 'forbidden', name)
    }
  }
  assert.equal((await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: 'hello' }, memberExec) as Result).code, 'stale-execution',
    'outside its turn a member has no execution to speak from')
})

test('a v2 wait ignores messages the caller may not see', async t => {
  const w = await v2(t)
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native hi' })
  await w.idle()
  const native = (await w.state()).members.find(member => member.handle === 'native')!
  const memberExec = { agent: { session: { id: w.plugin.runtime.adapters.get(native.id).sessionId! } }, signal: new AbortController().signal }
  const since = (await w.state()).messages.at(-1)!.seq

  const waiting = w.fake.tool('harness_room_wait').execute({ room: w.roomId, sinceSeq: since, timeoutMs: 5000 }, memberExec) as Promise<Result>
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@beta not for native' })
  await w.idle()
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native ping' })
  const result = await waiting
  assert.deepEqual((result.messages as Array<{ text: string }>).map(message => message.text), ['ping'])
  const timedOut = await w.fake.tool('harness_room_wait').execute({ room: w.roomId, sinceSeq: 999, timeoutMs: 20 }, memberExec) as Result
  assert.deepEqual(timedOut.messages, [])
})
