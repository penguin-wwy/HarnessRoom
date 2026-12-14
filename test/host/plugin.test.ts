/** F3.6: assembly, lifecycle and single-path execution against a fake Cordis context and the real Runtime. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveDataDirectory } from '../../src/integrations/dsh/directory.js'
import { Disposers } from '../../src/integrations/dsh/lifecycle.js'
import { createNativeAdapter } from '../../src/integrations/dsh/native-adapter.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { createRoutingAdapters, routeFor } from '../../src/integrations/dsh/routing.js'
import { fakeContext, offlineRuntime, workerEntry } from './fakes.js'
import { waitUntil } from '../helpers.js'

const TOOLS = ['harness_room_create', 'harness_room_add_member', 'harness_room_remove_member',
  'harness_room_roster', 'harness_room_say', 'harness_room_history', 'harness_room_wait']

function workspace(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), 'room-plugin-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** Call the registered route the way the Web server does. */
async function call(route: { handler(req: unknown, res: unknown): unknown }, path: string) {
  const req = Object.assign(new EventEmitter(), { url: '/dsh-harness-room/api' + path, method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } })
  let body: unknown
  const res = Object.assign(new EventEmitter(), {
    writeHead() {},
    end(text: string) { body = JSON.parse(text) },
    write() { return true },
  })
  await route.handler(req, res)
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
  await create.execute({ name: 'R' })
  await plugin.dispose()
  await plugin.dispose()
  assert.equal(fake.routes.length, 0)
  assert.equal(fake.tools.length, 0)
  assert.deepEqual(fake.events.slice(-8), [
    'tool-harness_room_wait', 'tool-harness_room_history', 'tool-harness_room_say', 'tool-harness_room_roster',
    'tool-harness_room_remove_member', 'tool-harness_room_add_member', 'tool-harness_room_create', 'route-',
  ])
  assert.equal(existsSync(join(dir, 'state.json')), true, 'storage is flushed before the Runtime goes')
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

test('each execution takes exactly one path, and a refusal never falls back', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const runtime = offlineRuntime(dir)
  t.after(() => runtime.dispose())
  runtime.useNative((spec, binding) => createNativeAdapter({ ctx: fake.ctx }, spec, binding))
  const legacyCalls: string[] = []
  const legacy = {
    async run(spec: { member: { id: string } }) { legacyCalls.push(spec.member.id); return { text: 'legacy', sessionId: 's' } },
    prompt: () => 'PROMPT',
    dispose() {},
  }
  const routing = createRoutingAdapters({ legacy, runtime })
  const member = (kind: string, transport?: string) => ({ id: `${kind}:${transport ?? ''}`, handle: 'h', adapter: { kind, transport } })

  assert.equal(routeFor(member('kimi', 'acp')), 'runtime')
  assert.equal(routeFor(member('kimi', 'cli')), 'compat')
  assert.equal(routeFor(member('codex', 'app-server')), 'runtime')
  assert.equal(routeFor(member('mcode', 'acp')), 'compat')
  assert.equal(routeFor(member('dsh')), 'runtime')
  assert.equal(routeFor(member('gemini')), 'unavailable')

  const remote = await routing.run({ member: member('kimi', 'acp'), context: {} })
  assert.equal(remote.status, 'ok')
  assert.equal(remote.text, 'PROMPT')
  assert.match(remote.sessionId, /^[0-9a-f-]{36}$/)
  await routing.run({ member: member('kimi', 'cli'), context: {} })
  await routing.run({ member: member('mcode', 'acp'), context: {} })
  const native = await routing.run({ member: { ...member('dsh'), roomId: 'room-1' }, context: {} })
  assert.equal(native.text, 'native reply')
  assert.deepEqual(routing.counts(), { runtime: 2, compat: 2, unavailable: 0 })
  assert.deepEqual(legacyCalls, ['kimi:cli', 'mcode:acp'])

  await assert.rejects(routing.run({ member: member('gemini'), context: {} }), /后端不可用/)
  assert.equal(legacyCalls.length, 2, 'a refusal on one path never enters the other')
  await routing.dispose()

  // A native member whose backend is unavailable fails on the Runtime path alone.
  const bare = fakeContext({ agents: false })
  const second = offlineRuntime(join(dir, 'second'))
  t.after(() => second.dispose())
  second.useNative((spec, binding) => createNativeAdapter({ ctx: bare.ctx }, spec, binding))
  const routing2 = createRoutingAdapters({ legacy, runtime: second })
  const unavailable = await routing2.run({ member: member('dsh'), context: {} })
  assert.equal(unavailable.status, 'failed')
  assert.match(unavailable.error ?? '', /DSH Native 执行失败/)
  assert.equal(legacyCalls.length, 2, 'the unavailable native member never enters the legacy path')
  await routing2.dispose()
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
  const saved = JSON.parse(readFileSync(join(dir, 'runtime-v2.json'), 'utf8')) as { rooms: Array<{ members: Array<{ binding?: { sessionId?: string } }> }> }
  assert.equal(saved.rooms[0]?.members[0]?.binding?.sessionId, sessionId)

  const again = fakeContext()
  const reloaded = assembleRoomPlugin({ ctx: again.ctx, config: { dataDir: dir } })
  t.after(() => reloaded.dispose())
  await again.tool('harness_room_say').execute({ room: created.room.id, text: '@native again' })
  await waitUntil(async () => (await reloaded.runtime.rooms.get(created.room.id)!.getState()).messages.length === 4)
  assert.equal(again.dsh.creates, 0, 'a reload resumes the saved conversation')
  assert.equal(again.dsh.resumes, 1)
})

test('a v1 member on the Runtime path resumes its conversation after a reload', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  const created = await fake.tool('harness_room_create').execute({ name: 'Legacy' }) as { room: { id: string } }
  const added = await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi', transport: 'acp' }) as { member: { id: string } }
  await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@kimi hi' })
  await waitUntil(async () => (await fake.tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 2)
  const first = plugin.runtime.adapters.get(added.member.id).sessionId
  assert.match(first ?? '', /^[0-9a-f-]{36}$/, 'the worker opened a session')
  await plugin.dispose()

  const again = fakeContext()
  const reloaded = assembleRoomPlugin({ ctx: again.ctx, config: { dataDir: dir }, entry: workerEntry })
  t.after(() => reloaded.dispose())
  await again.tool('harness_room_say').execute({ room: created.room.id, text: '@kimi again' })
  await waitUntil(async () => (await again.tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 4)
  assert.equal(reloaded.runtime.adapters.get(added.member.id).sessionId, first, 'the saved binding is resumed, not replaced')
})

test('removing a v1 member releases its backend session and its host handle', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  t.after(() => plugin.dispose())
  const created = await fake.tool('harness_room_create').execute({ name: 'Legacy' }) as { room: { id: string } }
  // The offline worker's receiver model answers without naming anyone, so no cascade starts.
  const kimi = (await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi', transport: 'acp', model: 'receiver' }) as { member: { id: string } }).member
  const native = (await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' }) as { member: { id: string } }).member
  await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@kimi @native hi' })
  await waitUntil(async () => (await fake.tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 3)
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
