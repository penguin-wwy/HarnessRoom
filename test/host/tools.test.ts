/** The seven tools share the Runtime application with the room panel. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, workerEntry } from './fakes.js'

function workspace(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), 'room-tools-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

type Result = Record<string, unknown>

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
  const w = await v2(t, { say: '/delegate @beta please check' })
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

test('a single-round human tool message blocks member tool delegations before publication', async t => {
  const w = await v2(t, { say: '/delegate @beta forbidden' })
  const tool = w.fake.tool('harness_room_say')
  const body = { room: w.roomId, text: '@native introduce' }
  assert.equal((await tool.execute({ ...body, singleRound: 'true' }) as Result).code, 'invalid-message')
  assert.equal((await tool.execute({ ...body, singleRound: true }) as Result).ok, true)
  await w.idle()
  assert.equal((await w.memberSays[0])?.code, 'delegation-disabled')
  const state = await w.state()
  assert.equal(state.messages[0]?.singleRound, true)
  assert.equal(state.messages.length, 2)
  assert.equal(state.deliveries.length, 1)
})

test('an unaddressed v2 member message is refused and adds nothing', async t => {
  const w = await v2(t, { say: 'thinking out loud' })
  await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native hi' })
  await w.idle()
  const results = await Promise.all(w.memberSays)
  assert.equal(results[0]?.code, 'missing-delegation')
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

test('management stays human-only even if a caller supplies a forged role or room id', async t => {
  const w = await v2(t)
  const room = w.roomId
  await w.fake.tool('harness_room_say').execute({ room, text: '@native hello' })
  await w.idle()
  const native = (await w.state()).members.find(m => m.handle === 'native')!
  const sessionId = w.plugin.runtime.adapters.get(native.id).sessionId
  for (const exec of [{ agent: { session: { id: sessionId } } }, { agent: { session: { id: 'other' } } }, { agent: {} }]) {
    for (const name of ['harness_room_create', 'harness_room_add_member', 'harness_room_remove_member']) {
      const denied = await w.fake.tool(name).execute({ room, member: native.id, name: 'X', caller: 'human' }, exec) as Result
      assert.equal(denied.code, 'forbidden')
    }
  }
  assert.equal(w.plugin.runtime.rooms.list().length, 1)
  assert.equal((await w.state()).members.length, 2)
})

test('the same room supports only explicitly addressed messages and public member options', async t => {
  const w = await v2(t)
  const room = w.roomId
  const add = (input: object) => w.fake.tool('harness_room_add_member').execute({ room, name: 'Member', kind: 'kimi', ...input }) as Promise<Result>
  for (const key of ['command', 'env', 'profileRef', 'home', 'sessionId', 'bindingKey', 'args', 'timeoutMs']) {
    const result = await add({ [key]: 'PRIVATE_VALUE' })
    assert.equal(result.code, 'forbidden')
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_VALUE/)
  }
  assert.equal((await add({ handle: 'all' })).code, 'invalid-handle')
  assert.equal((await add({ handle: 'beta' })).code, 'invalid-handle')
  assert.equal((await add({ transport: 'app-server' })).code, 'unsupported-transport')
  const say = await w.fake.tool('harness_room_say').execute({ room, text: 'broadcast' }) as Result
  assert.equal(say.code, 'missing-address')
  const state = await w.state()
  assert.equal(state.members.length, 2)
  assert.deepEqual(state.messages, [])
  assert.deepEqual(w.plugin.runtime.servers(), [])
  assert.equal(w.fake.dsh.creates, 0)
})

test('membership changes reject ambiguous names and keep earlier room history', async t => {
  const w = await v2(t)
  const room = w.roomId
  const add = w.fake.tool('harness_room_add_member')
  for (const handle of ['left', 'right']) {
    const response = await add.execute({ room, name: 'Twin', handle, kind: 'dsh' }) as Result
    assert.equal(response.ok, true)
  }
  await w.fake.tool('harness_room_say').execute({ room, text: '@beta hello' })
  await w.idle()
  const previous = await w.state()
  const remove = (member: string) => w.fake.tool('harness_room_remove_member').execute({ room, member }) as Promise<Result>
  assert.equal((await remove('Twin')).code, 'ambiguous-member')
  assert.equal((await remove('absent')).code, 'unknown-member')
  assert.equal((await remove('@beta')).removed, true)
  assert.deepEqual((await w.state()).messages, previous.messages)
})

test('tool waits release on abort and on plugin unload, without waking agents', async t => {
  const w = await v2(t)
  const room = w.roomId
  const wait = w.fake.tool('harness_room_wait')
  const controller = new AbortController()
  const cancelled = wait.execute({ room, timeoutMs: 60_000 }, { signal: controller.signal })
  controller.abort()
  assert.deepEqual(await cancelled, { ok: true, messages: [] })
  const pending = wait.execute({ room, timeoutMs: 60_000 })
  await w.plugin.dispose()
  assert.deepEqual(await pending, { ok: true, messages: [] })
  assert.equal(w.fake.dsh.creates, 0)
})

test('unexpected errors pass through a bounded public category', async t => {
  const w = await v2(t)
  w.plugin.runtime.application.say = async () => { throw new Error('PRIVATE_RAW') }
  const result = await w.fake.tool('harness_room_say').execute({ room: w.roomId, text: '@native test' }) as Result
  assert.equal(result.code, 'internal')
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_RAW/)
})
