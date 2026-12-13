/** F3.6a: assembly, lifecycle and single-path execution against a fake Cordis context and Runtime. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveDataDirectory } from '../../src/integrations/dsh/directory.js'
import { Disposers } from '../../src/integrations/dsh/lifecycle.js'
import { mountRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { createRoutingAdapters, routeFor } from '../../src/integrations/dsh/routing.js'
import { fakeContext, fakeRuntime } from './fakes.js'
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
  return body as { ok?: boolean; room?: { id: string } | null; members?: unknown[] }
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
  const runtime = fakeRuntime()
  const mounted = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  assert.equal(mounted.directory, dir)
  assert.equal(fake.routes.length, 1)
  assert.deepEqual(fake.tools.map(tool => tool.name), TOOLS)
  assert.equal(new Set(fake.tools.map(tool => tool.name)).size, 7)

  const create = fake.tools[0]!
  await create.execute({ name: 'R' })
  await mounted.dispose()
  await mounted.dispose()
  assert.equal(fake.routes.length, 0)
  assert.equal(fake.tools.length, 0)
  assert.equal(runtime.disposed(), 1, 'the Runtime is released once')
  assert.deepEqual(fake.events.slice(-8), [
    'tool-harness_room_wait', 'tool-harness_room_history', 'tool-harness_room_say', 'tool-harness_room_roster',
    'tool-harness_room_remove_member', 'tool-harness_room_add_member', 'tool-harness_room_create', 'route-',
  ])
  assert.equal(existsSync(join(dir, 'state.json')), true, 'storage is flushed before the Runtime goes')
  await assert.rejects(create.execute({ name: 'late' }) as Promise<unknown>, /unloading/, 'a tool refuses work after unloading')
})

test('a failure at the fourth tool releases everything, and a remount succeeds', async t => {
  const dir = workspace(t)
  const runtime = fakeRuntime()
  const failing = fakeContext(4)
  await assert.rejects(mountRoomPlugin({ ctx: failing.ctx, config: { dataDir: dir }, runtime: runtime.runtime }), /tool registration failed/)
  assert.equal(failing.routes.length, 0)
  assert.equal(failing.tools.length, 0)
  assert.equal(runtime.disposed(), 1)
  assert.deepEqual(failing.events, [
    'route+', 'tool+harness_room_create', 'tool+harness_room_add_member', 'tool+harness_room_remove_member',
    'tool-harness_room_remove_member', 'tool-harness_room_add_member', 'tool-harness_room_create', 'route-',
  ])

  const again = fakeContext()
  const mounted = await mountRoomPlugin({ ctx: again.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  assert.deepEqual(again.tools.map(tool => tool.name), TOOLS)
  await mounted.dispose()
})

test('reading state and events starts no model work', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const runtime = fakeRuntime()
  const mounted = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  t.after(() => mounted.dispose())
  const created = await fake.tools[0]!.execute({ name: 'R' }) as { room: { id: string } }
  const state = await call(fake.routes[0]!, '/state?room=' + created.room.id)
  assert.equal(state.ok, true)
  await call(fake.routes[0]!, '/events?room=' + created.room.id)
  assert.deepEqual(runtime.specs, [], 'no adapter is registered by reading')
  assert.deepEqual(runtime.requests, [], 'no turn and no probe conversation is started')
})

test('two rooms share one worker per backend and keep separate member sessions', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const runtime = fakeRuntime()
  const mounted = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  t.after(() => mounted.dispose())
  const tool = (name: string) => fake.tools.find(entry => entry.name === name)!
  const rooms: string[] = []
  for (const name of ['A', 'B']) {
    const created = await tool('harness_room_create').execute({ name }) as { room: { id: string } }
    rooms.push(created.room.id)
    await tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi', transport: 'acp' })
    await tool('harness_room_say').execute({ room: created.room.id, text: '@kimi hi' })
  }
  await waitUntil(async () => (await tool('harness_room_history').execute({ room: rooms[1]! }) as { messages: unknown[] }).messages.length === 2)

  assert.equal(runtime.specs.length, 2)
  assert.deepEqual(runtime.specs.map(spec => spec.kind), ['kimi', 'kimi'])
  assert.notEqual(runtime.specs[0]?.memberId, runtime.specs[1]?.memberId)
  assert.equal(runtime.workers.size, 1, 'one worker serves both rooms')
  assert.equal(runtime.sessions.size, 2, 'each member keeps its own session')
  const first = await tool('harness_room_history').execute({ room: rooms[0]! }) as { messages: Array<{ from: { id?: string }; text: string }> }
  assert.equal(first.messages[1]?.text, 'hello world')
})

test('an unavailable backend keeps the member, says so, and never leaks the raw error', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const runtime = fakeRuntime()
  runtime.setUnavailable('backend unavailable: PRIVATE_DETAIL')
  const mounted = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  t.after(() => mounted.dispose())
  const tool = (name: string) => fake.tools.find(entry => entry.name === name)!
  const created = await tool('harness_room_create').execute({ name: 'R' }) as { room: { id: string } }
  await tool('harness_room_add_member').execute({ room: created.room.id, name: 'Kimi', kind: 'kimi', transport: 'acp' })
  await tool('harness_room_say').execute({ room: created.room.id, text: '@kimi hi' })
  await waitUntil(async () => (await tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 2)

  const roster = await tool('harness_room_roster').execute({ room: created.room.id }) as { members: Array<{ status: string; lastError: string | null }> }
  assert.equal(roster.members.length, 1, 'the member is kept')
  assert.equal(roster.members[0]?.status, 'error')
  assert.equal(roster.members[0]?.lastError, 'kimi ACP 启动失败')
  const history = await tool('harness_room_history').execute({ room: created.room.id }) as { messages: Array<{ text: string }> }
  assert.doesNotMatch(JSON.stringify(history), /PRIVATE_DETAIL/)
  assert.equal(runtime.requests.length, 0)
})

test('each execution takes exactly one path, and a refusal never falls back', async () => {
  const legacyCalls: string[] = []
  const legacy = {
    async run(spec: { member: { id: string } }) { legacyCalls.push(spec.member.id); return { text: 'legacy', sessionId: 's' } },
    prompt: () => 'PROMPT',
    dispose() {},
  }
  const runtime = fakeRuntime()
  const routing = createRoutingAdapters({ legacy, runtime: runtime.runtime, native: () => {} })
  const member = (kind: string, transport?: string) => ({ id: `${kind}:${transport ?? ''}`, handle: 'h', adapter: { kind, transport } })

  assert.equal(routeFor(member('kimi', 'acp')), 'runtime')
  assert.equal(routeFor(member('kimi', 'cli')), 'compat')
  assert.equal(routeFor(member('codex', 'app-server')), 'runtime')
  assert.equal(routeFor(member('mcode', 'acp')), 'compat')
  assert.equal(routeFor(member('dsh')), 'runtime')
  assert.equal(routeFor(member('gemini')), 'unavailable')

  assert.deepEqual(await routing.run({ member: member('kimi', 'acp'), context: {} }), { text: 'hello world', sessionId: 'session-kimi:acp', status: 'ok' })
  await routing.run({ member: member('kimi', 'cli'), context: {} })
  await routing.run({ member: member('mcode', 'acp'), context: {} })
  await routing.run({ member: member('dsh'), context: {} })
  assert.deepEqual(routing.counts(), { runtime: 2, compat: 2, unavailable: 0 })
  assert.deepEqual(legacyCalls, ['kimi:cli', 'mcode:acp'])
  assert.equal(runtime.requests[0]?.input, 'PROMPT')

  runtime.setUnavailable('backend unavailable')
  await assert.rejects(routing.run({ member: member('codex', 'app-server'), context: {} }), /^Error: Codex app-server 启动失败$/)
  await assert.rejects(routing.run({ member: member('gemini'), context: {} }), /后端不可用/)
  assert.equal(legacyCalls.length, 2, 'a refusal on one path never enters the other')
  assert.deepEqual(routing.counts(), { runtime: 3, compat: 2, unavailable: 1 })

  // Without the native factory a DSH member is refused, never run on the legacy path.
  const unwired = createRoutingAdapters({ legacy, runtime: runtime.runtime })
  await assert.rejects(unwired.run({ member: member('dsh'), context: {} }), /DSH Native is not wired/)
  assert.equal(legacyCalls.length, 2)
  await routing.dispose()
  await unwired.dispose()
})

test('a DSH Native member runs through the injected factory and keeps its binding', async t => {
  const dir = workspace(t)
  const fake = fakeContext()
  const runtime = fakeRuntime()
  const mounted = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime })
  const tool = (name: string) => fake.tools.find(entry => entry.name === name)!
  const created = await tool('harness_room_create').execute({ name: 'N' }) as { room: { id: string } }
  await tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
  await tool('harness_room_say').execute({ room: created.room.id, text: '@native hi' })
  await waitUntil(async () => (await tool('harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 2)
  const history = await tool('harness_room_history').execute({ room: created.room.id }) as { messages: Array<{ text: string }> }
  assert.equal(history.messages[1]?.text, 'native reply')
  assert.equal(fake.dsh.creates, 1, 'the agent is created by the first execution only')
  assert.equal(fake.dsh.followups, 1)
  assert.deepEqual(runtime.specs.map(spec => spec.kind), ['dsh'])

  await mounted.dispose()
  assert.equal(fake.dsh.disposes, 1, 'the plugin releases only its own handle')
  const saved = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as { members: Record<string, Array<{ adapter: { sessionId?: string } }>> }
  assert.match(saved.members[created.room.id]?.[0]?.adapter.sessionId ?? '', /^harness-/)
})
