/** F3.6: assembly, lifecycle and single-path execution against a fake Cordis context and the real Runtime. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveDataDirectory } from '../../src/integrations/dsh/directory.js'
import { Disposers } from '../../src/integrations/dsh/lifecycle.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, owner, workerEntry } from './fakes.js'
import { waitUntil } from './helpers.js'

const TOOLS = ['harness_room_create', 'harness_room_add_member', 'harness_room_remove_member',
  'harness_room_roster', 'harness_room_say', 'harness_room_history', 'harness_room_wait']

function workspace(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), 'room-plugin-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** Call the registered route the way the Web server does. */
async function call(route: { handler(req: unknown, res: unknown, peer?: unknown): unknown }, path: string) {
  const req = Object.assign(new EventEmitter(), { url: '/dsh-harness-room/api' + path, method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } })
  let body: unknown
  const res = Object.assign(new EventEmitter(), {
    writeHead() {},
    end(text: string) { body = JSON.parse(text) },
    write() { return true },
  })
  await route.handler(req, res, owner())
  res.emit('close')
  return body as { ok?: boolean; room?: { id: string } | null; members?: unknown[]; rooms?: Array<Record<string, unknown>>; capabilities?: Record<string, unknown> }
}

test('the data directory follows the explicit setting, DSH_HOME and the default', () => {
  assert.equal(resolveDataDirectory('/explicit', { DSH_HOME: '/home/x' }), '/explicit')
  assert.equal(resolveDataDirectory('   ', { DSH_HOME: '/home/x' }), join('/home/x', 'dsh-harness-room'))
  assert.equal(resolveDataDirectory(undefined, {}), join(homedir(), '.dsh', 'dsh-harness-room'))
})

test('disposers release newest first, roll back after a failure and share one completion', async () => {
  const order: string[] = []
  const disposers = new Disposers()
  disposers.add('a', () => { order.push('a') })
  disposers.add('b', async () => { order.push('b') })
  const first = disposers.dispose()
  assert.equal(disposers.dispose(), first, 'every call shares the same completion')
  await first
  assert.deepEqual(order, ['b', 'a'])
  assert.throws(() => disposers.add('c', () => {}), /already closing/)

  const failing = new Disposers()
  failing.add('x', () => { order.push('x') })
  failing.add('y', () => { throw new Error('boom') })
  failing.add('z', () => { order.push('z') })
  await assert.rejects(failing.rollback(), AggregateError)
  assert.deepEqual(order.slice(2), ['z', 'x'], 'a failing step does not stop the rest')
})

test('a successful mount has one route and seven unique tools, and releases them in reverse', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  assert.equal(plugin.directory, dir)
  assert.equal(fake.routes.length, 1)
  assert.deepEqual(fake.tools.map(tool => tool.name), TOOLS)
  assert.equal(new Set(fake.tools.map(tool => tool.name)).size, 7)

  const create = fake.tool('harness_room_create')
  const created = await create.execute({ name: 'R' }) as { room: { id: string; contextMode: string } }
  assert.equal(created.room.contextMode, 'group')
  assert.equal(plugin.runtime.rooms.list()[0]?.id, created.room.id)
  await plugin.dispose()
  await plugin.dispose()
  assert.equal(fake.routes.length, 0)
  assert.equal(fake.tools.length, 0)
  assert.deepEqual(fake.events.slice(-8), [
    'tool-harness_room_wait', 'tool-harness_room_history', 'tool-harness_room_say', 'tool-harness_room_roster',
    'tool-harness_room_remove_member', 'tool-harness_room_add_member', 'tool-harness_room_create', 'route-',
  ])
  assert.equal(existsSync(join(dir, 'state.json')), false)
  assert.equal(existsSync(join(dir, 'runtime-v2.json')), false)
  assert.equal(existsSync(join(dir, 'runtime-v3.sqlite')), true)
  assert.throws(() => plugin.runtime.rooms.list(), /directory-closed/, 'the Runtime is released with the plugin')
  await assert.rejects(create.execute({ name: 'late' }) as Promise<unknown>, /unloading/, 'a tool refuses work after unloading')
})

test('a failure at the fourth tool releases everything, and a remount succeeds', async t => {
  const dir = workspace(t)
  const failing = fakeContext({ failTool: 4 })
  assert.throws(() => assembleRoomPlugin({ ctx: failing.ctx, config: { dataDir: dir } }), /tool registration failed/)
  await waitUntil(() => failing.routes.length === 0 && failing.tools.length === 0)
  assert.deepEqual(failing.events, [
    'route+', 'tool+harness_room_create', 'tool+harness_room_add_member', 'tool+harness_room_remove_member',
    'tool-harness_room_remove_member', 'tool-harness_room_add_member', 'tool-harness_room_create', 'route-',
  ])

  const again = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: again.ctx, config: { dataDir: dir } })
  assert.deepEqual(again.tools.map(tool => tool.name), TOOLS)
  await plugin.runtime.ready
  await plugin.dispose()
})

test('reading state and events starts no worker and no conversation', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  t.after(() => plugin.dispose())
  const created = await fake.tool('harness_room_create').execute({ name: 'V2', contextMode: 'group' }) as { room: { id: string } }
  await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi' })
  await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })

  const state = await call(fake.routes[0]!, '/v2/state?room=' + created.room.id)
  assert.equal(state.ok, true)
  assert.equal(state.members?.length, 2)
  await call(fake.routes[0]!, '/v2/events?room=' + created.room.id)
  assert.deepEqual(plugin.runtime.servers(), [], 'no worker is started by reading')
  assert.equal(fake.dsh.creates, 0, 'no probe conversation is created')
  assert.equal(fake.dsh.followups, 0)
})

test('two v2 rooms share one worker per backend and keep separate member sessions', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  t.after(() => plugin.dispose())
  const rooms: string[] = []
  for (const name of ['A', 'B']) {
    const created = await fake.tool('harness_room_create').execute({ name, contextMode: 'group' }) as { room: { id: string } }
    rooms.push(created.room.id)
    await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi' })
    await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@kimi hi' })
  }
  await waitUntil(async () => (await plugin.runtime.rooms.get(rooms[1]!)!.getState()).messages.length === 2)

  assert.deepEqual(plugin.runtime.servers().map(server => server.key), ['kimi:persistent'], 'one worker serves both rooms')
  const members = await Promise.all(rooms.map(async room => (await plugin.runtime.rooms.get(room)!.getState()).members[0]!))
  const sessions = members.map(member => plugin.runtime.adapters.get(member.id).sessionId)
  assert.ok(sessions.every(session => typeof session === 'string' && session.length > 0))
  assert.notEqual(sessions[0], sessions[1], 'each member keeps its own session')
  const history = await fake.tool('harness_room_history').execute({ room: rooms[0]! }) as { messages: Array<{ text: string }> }
  assert.equal(history.messages.length, 2)
  assert.ok(history.messages[1]!.text.endsWith('hi'), 'the offline worker echoes the request')
})

test('an unavailable backend keeps the member, says so, and never leaks the raw error', async t => {
  const dir = workspace(t)
  const fake = fakeContext({ agents: false })
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  t.after(() => plugin.dispose())
  const created = await fake.tool('harness_room_create').execute({ name: 'V2', contextMode: 'group' }) as { room: { id: string } }
  await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
  await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@native hi' })
  await waitUntil(async () => (await plugin.runtime.rooms.get(created.room.id)!.getState()).deliveries[0]?.state === 'failed')

  const state = await plugin.runtime.rooms.get(created.room.id)!.getState()
  assert.equal(state.members.length, 1, 'the member is kept')
  assert.equal(state.members[0]?.status, 'error')
  assert.equal(state.members[0]?.lastError, 'unavailable')
  assert.doesNotMatch(JSON.stringify(state), /agent registry|no agent registry/)
})

test('DSH injects one identity and one current roster on the first turn, refreshes peers and resets cleanly', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  t.after(() => plugin.dispose())
  await plugin.runtime.ready
  const room = plugin.runtime.rooms.create({ name: 'Review', cwd: dir })
  const dev = room.addMember({ handle: 'dev', name: 'Dev', kind: 'dsh', role: 'developer',
    brief: 'Own the patch.\nRun the build.', provider: 'p', model: 'm' })
  const reviewer = room.addMember({ handle: 'review', kind: 'dsh', role: 'reviewer', brief: 'PRIVATE_REVIEW' })
  const send = async (body: string, singleRound = false) => {
    await room.send('@dev ' + body, { singleRound })
    await room.waitForIdle()
    const input = fake.dsh.inputs.at(-1)!
    assert.ok(input.endsWith('Current request from human:\n' + body))
    assert.equal(input.match(/Context policy \(group\)/g)?.length, 1)
    assert.doesNotMatch(input, /PRIVATE_REVIEW/)
    return input
  }
  const first = await send('introduce yourself', true)
  assert.equal(first.match(/# Identity/g)?.length, 1)
  assert.equal(first.match(/You are @dev \(Dev\)/g)?.length, 1)
  assert.match(first, /Role: developer\nResponsibilities:\n  Own the patch.\n  Run the build./)
  assert.equal(first.match(/# Delegation protocol/g)?.length, 1)
  assert.deepEqual(first.match(/^.*peers:.*$/gim), ['Peers: @review (reviewer)'])
  assert.match(first, /Single round only for this request/)
  const second = await send('continue')
  assert.doesNotMatch(second, /# Identity|# Delegation protocol|Single round only|[Pp]eers:|Own the patch/)
  await room.removeMember(reviewer.id)
  room.addMember({ handle: 'tester', kind: 'dsh', role: 'QA' })
  const update = await send('check peers')
  assert.match(update, /Updated peers: @tester \(QA\)/)
  assert.doesNotMatch(update, /@review|# Identity|# Delegation protocol/)
  await room.control(dev.id, 'reset')
  const reset = await send('fresh session')
  assert.equal(reset.match(/# Identity/g)?.length, 1)
  assert.equal(reset.match(/# Delegation protocol/g)?.length, 1)
  assert.deepEqual(reset.match(/^.*peers:.*$/gim)?.map(row => row.split(': ')[1]), ['@tester (QA)'])
  assert.doesNotMatch(reset, /@review|Room history \(JSONL\)|Updated room rules/)
})

test('a DSH Native member in a v2 room resumes its saved binding after a reload', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  const created = await fake.tool('harness_room_create').execute({ name: 'V2', contextMode: 'group' }) as { room: { id: string } }
  await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
  await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@native hi' })
  await waitUntil(async () => (await plugin.runtime.rooms.get(created.room.id)!.getState()).messages.length === 2)
  assert.equal(fake.dsh.creates, 1, 'the agent is created by the first execution only')
  assert.equal(fake.dsh.resumes, 0)
  const memberId = (await plugin.runtime.rooms.get(created.room.id)!.getState()).members[0]!.id
  const sessionId = plugin.runtime.adapters.get(memberId).sessionId
  assert.match(sessionId ?? '', /^harness-/)

  await plugin.dispose()
  assert.equal(fake.dsh.disposes, 1, 'the plugin releases only its own handle')
  assert.equal(existsSync(join(dir, 'runtime-v3.sqlite')), true)

  const again = fakeContext()
  const reloaded = assembleRoomPlugin({ ctx: again.ctx, config: { dataDir: dir } })
  t.after(() => reloaded.dispose())
  await again.tool('harness_room_say').execute({ room: created.room.id, text: '@native again' })
  await waitUntil(async () => (await reloaded.runtime.rooms.get(created.room.id)!.getState()).messages.length === 4)
  assert.equal(reloaded.runtime.adapters.get(memberId).sessionId, sessionId)
  assert.equal(again.dsh.creates, 0, 'a reload resumes the saved conversation')
  assert.equal(again.dsh.resumes, 1)
  assert.equal(again.dsh.inputs.length, 1)
  assert.doesNotMatch(again.dsh.inputs[0]!, /# Identity|# Delegation protocol|[Pp]eers:|Updated room rules/)
  assert.match(again.dsh.inputs[0]!, /Context policy \(group\)/)
})

test('an unsupported saved Native permission blocks only that member and preserves its binding', async t => {
  const dir = workspace(t)
  const original = assembleRoomPlugin({ ctx: fakeContext().ctx, config: { dataDir: dir, storage: 'json' } })
  t.after(() => original.dispose())
  const room = original.runtime.rooms.create({ name: 'Saved', cwd: dir, members: [
    { kind: 'dsh', handle: 'blocked' }, { kind: 'dsh', handle: 'peer' },
  ] })
  await room.send('@blocked first')
  await room.waitForIdle()
  const memberId = room.getSessions()[0]!.memberId
  const saved = original.runtime.adapters.get(memberId).sessionId
  assert.ok(saved)
  await original.dispose()

  // Reproduce a record accepted by the previous DSH host.
  const file = join(dir, 'runtime-v2.json')
  const stored = () => JSON.parse(readFileSync(file, 'utf8')) as {
    rooms: Array<{ members: Array<{ options: { permission?: string }; binding?: { sessionId?: string } }> }>
  }
  const data = stored()
  data.rooms[0]!.members[0]!.options.permission = 'PRIVATE_POLICY'
  writeFileSync(file, JSON.stringify(data))
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  t.after(() => plugin.dispose())
  const restored = plugin.runtime.rooms.open(room.id)
  const publicState = await call(fake.routes[0]!, '/v2/state?room=' + room.id)
  assert.equal(publicState.members?.length, 2)
  assert.doesNotMatch(JSON.stringify(publicState), /PRIVATE_POLICY/)
  assert.deepEqual((await restored.getState(room.id)).members.map(m => m.lastError), ['unsupported', null])
  const adapter = plugin.runtime.adapters.get(memberId)
  assert.equal(adapter.unavailable, 'unsupported')
  assert.equal(adapter.sessionId, saved)
  assert.equal(plugin.runtime.rooms.sessionMember(saved), undefined)
  await assert.rejects(adapter.connect())
  await assert.rejects(adapter.reconnect())
  assert.equal(await adapter.recover(), false)
  await restored.send('@blocked do not execute')
  await restored.waitForIdle()
  const state = await restored.getState(room.id)
  assert.equal(state.deliveries[0]?.error, 'unsupported')
  assert.equal(state.deliveries[0]?.replyMessageId, null)
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)

  await restored.send('@peer continue')
  await restored.waitForIdle()
  assert.equal((await restored.getState(room.id)).deliveries.at(-1)?.state, 'replied')
  assert.equal(fake.dsh.followups, 1)
  await plugin.dispose()
  const retained = stored().rooms[0]!.members[0]!
  assert.equal(retained.options.permission, 'PRIVATE_POLICY')
  assert.equal(retained.binding?.sessionId, saved)
})

test('removing a room member releases its backend session and its host handle', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  t.after(() => plugin.dispose())
  const created = await fake.tool('harness_room_create').execute({ name: 'Members' }) as { room: { id: string } }
  // The offline worker's receiver model answers without naming anyone, so no cascade starts.
  const kimi = (await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi', transport: 'acp', model: 'receiver' }) as { member: { id: string } }).member
  const native = (await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' }) as { member: { id: string } }).member
  await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@kimi @native hi' })
  await waitUntil(async () => (await fake.tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 3)
  await waitUntil(async () => (await plugin.runtime.inspect())[0]?.worker?.awaitingAck === 0)
  const before = (await plugin.runtime.inspect())[0]?.worker
  assert.equal(before?.sessions, 1, 'only the remote member lives in the worker')
  assert.equal(before?.awaitingAck, 0, 'the handled result was acknowledged')

  assert.equal((await fake.tool('harness_room_remove_member').execute({ room: created.room.id, member: kimi.id }) as { removed: boolean }).removed, true)
  assert.equal((await fake.tool('harness_room_remove_member').execute({ room: created.room.id, member: native.id }) as { removed: boolean }).removed, true)
  await waitUntil(() => fake.dsh.disposes === 1)
  await waitUntil(async () => ((await plugin.runtime.inspect())[0]?.worker?.sessions ?? 0) === 0)
  assert.throws(() => plugin.runtime.adapters.get(kimi.id), /Unknown member/)
  assert.throws(() => plugin.runtime.adapters.get(native.id), /Unknown member/)
})
