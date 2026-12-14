/** M3.6.1: legacy v1 members keep their identity, permissions and private bindings. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from '../../src/store.js'
import { assembleRoomPlugin, type PluginConfig } from '../../src/integrations/dsh/plugin.js'
import { createRoutingAdapters, type LegacyAdapters } from '../../src/integrations/dsh/routing.js'
import { createRuntime } from '../../src/integrations/dsh/runtime.js'
import { fakeContext, workerEntry } from './fakes.js'
import { silentLogger, waitUntil } from '../helpers.js'

const PRIVATE = /PRIVATE_/

interface StoredAdapter {
  kind: string
  transport?: string
  cwd?: string
  model?: string
  permission?: string
  command?: string
  home?: string
  env?: Record<string, string>
  sessionId?: string
  bindingKey?: string
  firstTurnPending?: boolean
}

interface StoredMember {
  id: string
  handle: string
  name: string
  adapter: StoredAdapter
  lastError?: string | null
}

interface StoredState {
  rooms: Record<string, { id: string; cwd: string }>
  members: Record<string, StoredMember[]>
  messages: Record<string, Array<{ from: { kind: string; handle?: string }; text: string }>>
}

interface LegacyStore {
  createRoom(spec: { name: string; cwd?: string; policy?: string }): { id: string }
  addMember(roomId: string, spec: Record<string, unknown>): StoredMember
  close(): void
}

interface SeedMember {
  name: string
  handle: string
  kind: string
  transport?: string
  model?: string
  permission?: string
  command?: string
  home?: string
  env?: Record<string, string>
  sessionId?: string
  bindingKey?: string
  firstTurnPending?: boolean
}

interface TraceEntry {
  method?: string
  profile?: string
  bound?: string
  model?: string
  check?: boolean
}

interface RouteAdapter {
  kind: string
  transport?: string
  cwd?: string
  model?: string
  permission?: string
  sessionId?: string
  bindingKey?: string
  firstTurnPending?: boolean
  home?: string
  env?: Readonly<Record<string, unknown>>
  command?: string
  args?: readonly string[]
  profileRef?: string
}

interface RouteMember {
  id: string
  handle: string
  adapter: RouteAdapter
}

type Fake = ReturnType<typeof fakeContext>

function workspace(t: { after(fn: () => void): void }): string {
  const dir = mkdtempSync(join(tmpdir(), 'room-compat-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function readState(dir: string): StoredState {
  return JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as StoredState
}

function storedMember(dir: string, roomId: string, handle: string): StoredMember | undefined {
  return (readState(dir).members[roomId] ?? []).find(member => member.handle === handle)
}

function seed(dir: string, members: SeedMember[]): { roomId: string; members: StoredMember[] } {
  const store = createStore(dir, silentLogger) as unknown as LegacyStore
  const room = store.createRoom({ name: 'Legacy', cwd: dir })
  const created = members.map(spec => {
    const member = store.addMember(room.id, {
      name: spec.name, handle: spec.handle, kind: spec.kind, transport: spec.transport,
      model: spec.model, permission: spec.permission, command: spec.command, home: spec.home, env: spec.env,
    })
    if (spec.sessionId !== undefined) member.adapter.sessionId = spec.sessionId
    if (spec.bindingKey !== undefined) member.adapter.bindingKey = spec.bindingKey
    if (spec.firstTurnPending !== undefined) member.adapter.firstTurnPending = spec.firstTurnPending
    return member
  })
  store.close()
  return { roomId: room.id, members: created }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function kimiCommand(dir: string, name: 'red' | 'blue', home: string): string {
  const command = join(dir, `${name}-kimi`)
  const fixture = fileURLToPath(new URL('./fixtures/fake-kimi-profile.js', import.meta.url))
  writeFileSync(command, [
    '#!/bin/sh',
    `export KIMI_FAKE_PROFILE=${name}`,
    `export KIMI_FAKE_HOME=${shellQuote(home)}`,
    `exec ${shellQuote(process.execPath)} ${shellQuote(fixture)} "$@"`,
  ].join('\n') + '\n', { mode: 0o700 })
  chmodSync(command, 0o700)
  return command
}

function traceEntries(dir: string): TraceEntry[] {
  const file = join(dir, 'trace')
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trim().split('\n').filter(line => line !== '').map(line => JSON.parse(line) as TraceEntry)
}

function clearTrace(dir: string): void {
  rmSync(join(dir, 'trace'), { force: true })
}

async function memberReplies(fake: Fake, roomId: string): Promise<Array<{ handle?: string; text: string }>> {
  const history = await fake.tool('harness_room_history').execute({ room: roomId, limit: 200 }) as {
    messages?: Array<{ from: { kind: string; handle?: string }; text: string }>
  }
  return (history.messages ?? []).filter(message => message.from.kind === 'member')
    .map(message => ({ handle: message.from.handle, text: message.text }))
}

function byHandle(replies: Array<{ handle?: string; text: string }>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const reply of replies) if (reply.handle !== undefined) result[reply.handle] = reply.text
  return result
}

async function post(fake: Fake, roomId: string, text: string): Promise<void> {
  const result = await fake.tool('harness_room_say').execute({ room: roomId, text }) as { ok?: boolean }
  assert.equal(result.ok, true)
}

async function exchange(fake: Fake, roomId: string, text: string, count: number, timeoutMs = 30_000):
  Promise<Array<{ handle?: string; text: string }>> {
  const before = (await memberReplies(fake, roomId)).length
  await post(fake, roomId, text)
  await waitUntil(async () => (await memberReplies(fake, roomId)).length >= before + count, timeoutMs)
  return (await memberReplies(fake, roomId)).slice(before)
}

function failureMessage(messages: Array<{ from: { kind: string }; text: string }>, code: string): boolean {
  return messages.some(message => message.from.kind === 'system' && message.text.includes(code))
}

async function historyMessages(fake: Fake, roomId: string): Promise<Array<{ from: { kind: string }; text: string }>> {
  const history = await fake.tool('harness_room_history').execute({ room: roomId, limit: 200 }) as {
    messages?: Array<{ from: { kind: string }; text: string }>
  }
  return history.messages ?? []
}

async function callRoute(fake: Fake, path: string): Promise<Record<string, unknown>> {
  const req = Object.assign(new EventEmitter(), {
    url: '/dsh-harness-room/api' + path, method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' },
  })
  let body: Record<string, unknown> = {}
  const res = Object.assign(new EventEmitter(), {
    writeHead() {},
    end(text: string) { body = JSON.parse(text) as Record<string, unknown> },
    write() { return true },
  })
  await fake.routes[0]!.handler(req, res)
  res.emit('close')
  return body
}

function openStream(fake: Fake, path: string) {
  const chunks: string[] = []
  const req = Object.assign(new EventEmitter(), {
    url: '/dsh-harness-room/api' + path, method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' },
  })
  const res = Object.assign(new EventEmitter(), {
    chunks,
    writeHead() {},
    write(chunk: string) { chunks.push(chunk); return true },
    end() {},
  })
  return { req, res, chunks, ready: fake.routes[0]!.handler(req, res) }
}

function captureLogger(fake: Fake): string[] {
  const logs: string[] = []
  fake.ctx.logger = {
    info: (...args: unknown[]) => { logs.push(args.map(String).join(' ')) },
    warn: (...args: unknown[]) => { logs.push(args.map(String).join(' ')) },
  }
  return logs
}

function ownershipAvailable(): boolean {
  return process.platform !== 'win32'
    && spawnSync('/bin/ps', ['-o', 'ppid=,pgid=', '-p', String(process.pid)]).error === undefined
}

test('a v1 pair keeps its profiles, permissions and sessions across reconnect and reload', { timeout: 120_000 }, async t => {
  if (!ownershipAvailable()) {
    t.skip('process ownership checks are unavailable in this environment')
    return
  }
  const dir = workspace(t)
  const make = (name: 'red' | 'blue') => {
    const home = join(dir, `PRIVATE_HOME_${name}`)
    const command = kimiCommand(dir, name, home)
    return {
      identityRef: `PRIVATE_ACCOUNT_${name}`,
      home,
      command,
      env: { ROOM_TEST_NAME: name, [`ONLY_${name}`]: `PRIVATE_VALUE_${name}` },
    }
  }
  const red = make('red')
  const blue = make('blue')
  const room = seed(dir, [
    { name: 'Red', handle: 'red', kind: 'kimi', transport: 'acp', model: 'red-model', permission: 'read-only',
      command: red.command, home: red.home, env: red.env },
    { name: 'Blue', handle: 'blue', kind: 'kimi', transport: 'acp', model: 'blue-model', permission: 'reject',
      command: blue.command, home: blue.home, env: blue.env },
  ])
  const config: PluginConfig = {
    dataDir: dir,
    identityRef: 'PRIVATE_HOST',
    kimiProfiles: {
      red: { identityRef: red.identityRef, home: red.home, command: red.command, env: red.env },
      blue: { identityRef: blue.identityRef, home: blue.home, command: blue.command, env: blue.env },
    },
  }
  const expected: Record<string, string> = {
    red: 'red,once,cancelled,cancelled,cancelled',
    blue: 'blue,cancelled,cancelled,cancelled,cancelled',
  }
  let fake = fakeContext()
  let plugin = assembleRoomPlugin({ ctx: fake.ctx, config })
  try {
    const first = byHandle(await exchange(fake, room.roomId, '@red @blue check-profile', 2))
    assert.deepEqual(first, expected)

    const firstTrace = traceEntries(dir)
    const redBound = firstTrace.find(entry => entry.method === 'session/new' && entry.profile === 'red')?.bound
    const blueBound = firstTrace.find(entry => entry.method === 'session/new' && entry.profile === 'blue')?.bound
    assert.ok(redBound !== undefined && blueBound !== undefined && redBound !== blueBound)
    for (const name of ['red', 'blue'] as const) {
      assert.equal(firstTrace.some(entry => entry.method === 'session/set_model'
        && entry.profile === name && entry.model === `${name}-model`), true)
      assert.equal(firstTrace.some(entry => entry.method === 'session/load' && entry.profile === name), false)
    }

    const redId = room.members.find(member => member.handle === 'red')!.id
    const blueId = room.members.find(member => member.handle === 'blue')!.id
    const redAdapter = plugin.runtime.adapters.get(redId)
    const blueAdapter = plugin.runtime.adapters.get(blueId)
    assert.equal(redAdapter.sessionId, redBound)
    assert.equal(blueAdapter.sessionId, blueBound)
    await waitUntil(() => {
      const stored = readState(dir).members[room.roomId] ?? []
      return stored.length === 2 && stored.every(member =>
        typeof member.adapter.sessionId === 'string' && typeof member.adapter.bindingKey === 'string')
    }, 10_000)
    const storedPair = readState(dir).members[room.roomId] ?? []
    for (const name of ['red', 'blue']) {
      const member = storedPair.find(entry => entry.handle === name)
      assert.equal(member?.adapter.bindingKey?.length, 64)
      assert.equal(member?.adapter.firstTurnPending, false)
    }

    clearTrace(dir)
    await Promise.all([redAdapter.reconnect(), blueAdapter.reconnect()])
    assert.deepEqual(byHandle(await exchange(fake, room.roomId, '@red @blue check-profile', 2)), expected)
    const reconnected = traceEntries(dir)
    for (const name of ['red', 'blue'] as const) {
      assert.equal(reconnected.some(entry => entry.method === 'session/new' && entry.profile === name), false)
      assert.equal(reconnected.some(entry => entry.method === 'session/load' && entry.profile === name
        && entry.bound === (name === 'red' ? redBound : blueBound)), true)
    }

    await plugin.dispose()
    const beforeReload = readState(dir).members[room.roomId] ?? []
    clearTrace(dir)
    fake = fakeContext()
    plugin = assembleRoomPlugin({ ctx: fake.ctx, config })
    assert.deepEqual(byHandle(await exchange(fake, room.roomId, '@red @blue check-profile', 2)), expected)
    const reloaded = traceEntries(dir)
    for (const name of ['red', 'blue'] as const) {
      assert.equal(reloaded.some(entry => entry.method === 'session/new' && entry.profile === name), false)
      assert.equal(reloaded.some(entry => entry.method === 'session/load' && entry.profile === name
        && entry.bound === (name === 'red' ? redBound : blueBound)), true)
      assert.equal(reloaded.some(entry => entry.method === 'session/set_model'
        && entry.profile === name && entry.model === `${name}-model`), true)
    }
    await plugin.dispose()
    for (const name of ['red', 'blue']) {
      const before = beforeReload.find(member => member.handle === name)!
      const after = storedMember(dir, room.roomId, name)!
      assert.equal(after.adapter.sessionId, before.adapter.sessionId)
      assert.equal(after.adapter.bindingKey, before.adapter.bindingKey)
      assert.equal(after.adapter.home, before.adapter.home)
      assert.equal(after.adapter.command, before.adapter.command)
      assert.deepEqual(after.adapter.env, before.adapter.env)
    }
  } finally {
    await plugin.dispose().catch(() => {})
  }
})

test('a changed host identity refuses the saved v1 session before starting a backend', async t => {
  const dir = workspace(t)
  const room = seed(dir, [{ name: 'Kimi', handle: 'kimi', kind: 'kimi', transport: 'acp' }])
  const config: PluginConfig = { dataDir: dir, identityRef: 'host-a' }
  let fake = fakeContext()
  let plugin = assembleRoomPlugin({ ctx: fake.ctx, config, entry: workerEntry })
  try {
    await exchange(fake, room.roomId, '@kimi hi', 1)
    await plugin.dispose()
    const saved = storedMember(dir, room.roomId, 'kimi')!
    assert.ok(typeof saved.adapter.sessionId === 'string' && saved.adapter.sessionId !== '')
    assert.equal(saved.adapter.bindingKey?.length, 64)

    fake = fakeContext()
    plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { ...config, identityRef: 'host-b' }, entry: workerEntry })
    await post(fake, room.roomId, '@kimi hi')
    await waitUntil(async () => failureMessage(await historyMessages(fake, room.roomId), 'binding-mismatch'), 20_000)
    assert.deepEqual(plugin.runtime.servers(), [])
    const history = JSON.stringify(await historyMessages(fake, room.roomId))
    assert.equal(history.includes(saved.adapter.sessionId!), false)
    assert.equal(history.includes(saved.adapter.bindingKey!), false)
    await plugin.dispose()
    const after = storedMember(dir, room.roomId, 'kimi')!
    assert.equal(after.adapter.sessionId, saved.adapter.sessionId)
    assert.equal(after.adapter.bindingKey, saved.adapter.bindingKey)
  } finally {
    await plugin.dispose().catch(() => {})
  }
})

test('incompatible v1 remote configurations refuse before registering an adapter', async t => {
  const dir = workspace(t)
  const runtime = createRuntime({
    entry: workerEntry,
    dataDir: join(dir, 'runtime'),
    identityRef: 'host',
    kimiProfiles: { approved: { identityRef: 'PRIVATE_ACCOUNT', home: join(dir, 'PRIVATE_HOME'), env: { ONLY: 'PRIVATE_VALUE' } } },
  })
  const profileConfig = { home: join(dir, 'PRIVATE_HOME'), env: { ONLY: 'PRIVATE_VALUE' } }
  const calls: string[] = []
  const legacy: LegacyAdapters = {
    async run(spec) { calls.push(spec.member.id); return { text: 'legacy', sessionId: '' } },
    prompt: () => 'legacy prompt',
    dispose() {},
  }
  const routing = createRoutingAdapters({ legacy, runtime })
  const cases: Array<{ code: string; member: RouteMember }> = [
    {
      code: 'unsupported-permission',
      member: { id: 'permission', handle: 'permission',
        adapter: { kind: 'kimi', transport: 'acp', cwd: dir, permission: 'full' } },
    },
    {
      code: 'external-override',
      member: { id: 'codex', handle: 'codex',
        adapter: { kind: 'codex', transport: 'app-server', cwd: dir, home: '/PRIVATE_HOME', sessionId: 'PRIVATE_SESSION' } },
    },
    {
      code: 'unmatched-profile',
      member: { id: 'profile', handle: 'profile',
        adapter: { kind: 'kimi', transport: 'acp', cwd: dir, home: join(dir, 'PRIVATE_HOME_other'),
          env: { ONLY: 'PRIVATE_VALUE' } } },
    },
    {
      code: 'binding-key-required',
      member: { id: 'old-session', handle: 'old-session',
        adapter: { kind: 'kimi', transport: 'acp', cwd: dir, ...profileConfig, sessionId: 'PRIVATE_SESSION' } },
    },
    {
      code: 'binding-mismatch',
      member: { id: 'wrong-key', handle: 'wrong-key',
        adapter: { kind: 'kimi', transport: 'acp', cwd: dir, ...profileConfig,
          sessionId: 'PRIVATE_SESSION', bindingKey: '0'.repeat(64) } },
    },
    {
      code: 'invalid-configuration',
      member: { id: 'relative', handle: 'relative', adapter: { kind: 'kimi', transport: 'acp', cwd: 'relative/path' } },
    },
  ]
  try {
    for (const entry of cases) {
      const before = structuredClone(entry.member.adapter)
      await assert.rejects(routing.run({ member: entry.member, context: {} }), (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.equal((error as { code?: string }).code, entry.code)
        assert.match(error.message, new RegExp(entry.code))
        assert.doesNotMatch(error.message, PRIVATE)
        return true
      })
      assert.deepEqual(entry.member.adapter, before, `${entry.code}: the original record is preserved`)
      assert.equal(calls.length, 0, `${entry.code}: no legacy fallback`)
      assert.deepEqual(runtime.servers(), [], `${entry.code}: no backend started`)
      assert.throws(() => runtime.adapters.get(entry.member.id), /Unknown member/)
    }
    assert.deepEqual(routing.counts(), { runtime: cases.length, compat: 0, unavailable: 0 })
  } finally {
    await routing.dispose()
    await runtime.dispose()
  }
})

test('a changed backend environment refuses the member without starting a backend', async t => {
  const dir = workspace(t)
  const runtime = createRuntime({ entry: workerEntry, dataDir: join(dir, 'runtime') })
  const calls: string[] = []
  const legacy: LegacyAdapters = {
    async run(spec) { calls.push(spec.member.id); return { text: 'legacy', sessionId: '' } },
    prompt: () => 'legacy prompt',
    dispose() {},
  }
  const routing = createRoutingAdapters({ legacy, runtime })
  const original = process.env.KIMI_CODE_HOME
  try {
    process.env.KIMI_CODE_HOME = join(dir, 'PRIVATE_OTHER_HOME')
    const member = { id: 'environment', handle: 'environment', adapter: { kind: 'kimi', transport: 'acp', cwd: dir } }
    const before = structuredClone(member.adapter)
    await assert.rejects(routing.run({ member, context: {} }), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal((error as { code?: string }).code, 'binding-mismatch')
      assert.doesNotMatch(error.message, PRIVATE)
      return true
    })
    assert.deepEqual(member.adapter, before)
    assert.equal(calls.length, 0)
    assert.deepEqual(runtime.servers(), [])
  } finally {
    if (original === undefined) delete process.env.KIMI_CODE_HOME
    else process.env.KIMI_CODE_HOME = original
    await routing.dispose()
    await runtime.dispose()
  }
})

test('a cached v1 adapter is revalidated and replaced when a non-binding setting changes', async t => {
  const dir = workspace(t)
  const runtime = createRuntime({ entry: workerEntry, dataDir: join(dir, 'runtime'), identityRef: 'host' })
  const calls: string[] = []
  const legacy: LegacyAdapters = {
    async run(spec) { calls.push(spec.member.id); return { text: 'legacy', sessionId: '' } },
    prompt: () => 'legacy prompt',
    dispose() {},
  }
  const routing = createRoutingAdapters({ legacy, runtime })
    const member: RouteMember = { id: 'revalidate', handle: 'revalidate',
      adapter: { kind: 'kimi', transport: 'acp', cwd: dir, model: 'first-model' } }
  try {
    const first = await routing.run({ member, context: {} })
    const firstAdapter = runtime.adapters.get(member.id)
    assert.ok(typeof member.adapter.sessionId === 'string' && member.adapter.sessionId !== '')
    assert.equal(member.adapter.bindingKey?.length, 64)
    assert.equal(first.status, 'ok')
    assert.equal(calls.length, 0)

    member.adapter.model = 'second-model'
    const second = await routing.run({ member, context: {} })
    const nextAdapter = runtime.adapters.get(member.id)
    assert.notEqual(nextAdapter, firstAdapter)
    assert.equal(second.sessionId, first.sessionId)
    assert.equal(calls.length, 0)

    member.adapter.permission = 'read-only'
    await assert.rejects(routing.run({ member, context: {} }), (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal((error as { code?: string }).code, 'binding-mismatch')
      return true
    })
    assert.equal(runtime.adapters.get(member.id), nextAdapter, 'the stale adapter is not reused')
    assert.equal(calls.length, 0)
  } finally {
    await routing.dispose()
    await runtime.dispose()
  }
})

test('default v1 members run, old sessions are not stamped, and private settings stay private', async t => {
  const dir = workspace(t)
  const room = seed(dir, [
    { name: 'Default', handle: 'default', kind: 'kimi', transport: 'acp', sessionId: 'PRIVATE_SESSION_default' },
    { name: 'Legacy', handle: 'legacy', kind: 'kimi', transport: 'acp', permission: 'allow',
      home: '/PRIVATE_HOME', command: '/PRIVATE_COMMAND', env: { TOKEN: 'PRIVATE_TOKEN' },
      sessionId: 'PRIVATE_SESSION_legacy' },
  ])
  const fake = fakeContext()
  const logs = captureLogger(fake)
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, entry: workerEntry })
  const stream = openStream(fake, '/events?room=' + room.roomId)
  try {
    await stream.ready
    await post(fake, room.roomId, '@default @legacy check')
    await waitUntil(async () => {
      const replies = await memberReplies(fake, room.roomId)
      return replies.length === 1 && failureMessage(await historyMessages(fake, room.roomId), 'unmatched-profile')
    }, 20_000)
    await waitUntil(() => stream.chunks.join('').includes('unmatched-profile'), 10_000)
    assert.doesNotMatch(stream.chunks.join(''), PRIVATE)

    const snapshot = await callRoute(fake, '/state?room=' + room.roomId)
    assert.equal(snapshot.ok, true)
    assert.doesNotMatch(JSON.stringify(snapshot), PRIVATE)
    const tools = {
      roster: await fake.tool('harness_room_roster').execute({ room: room.roomId }),
      history: await fake.tool('harness_room_history').execute({ room: room.roomId, limit: 200 }),
      said: await fake.tool('harness_room_say').execute({ room: room.roomId, text: 'hello' }),
    }
    assert.doesNotMatch(JSON.stringify(tools), PRIVATE)
    assert.doesNotMatch(logs.join('\n'), PRIVATE)

    await plugin.dispose()
    const defaultMember = storedMember(dir, room.roomId, 'default')!
    const legacyMember = storedMember(dir, room.roomId, 'legacy')!
    assert.equal(defaultMember.adapter.sessionId, 'PRIVATE_SESSION_default')
    assert.equal(defaultMember.adapter.bindingKey, undefined, 'an old session is never stamped with a new fingerprint')
    assert.equal(legacyMember.adapter.sessionId, 'PRIVATE_SESSION_legacy')
    assert.equal(legacyMember.adapter.bindingKey, undefined)
    assert.equal(legacyMember.adapter.home, '/PRIVATE_HOME')
    assert.equal(legacyMember.adapter.command, '/PRIVATE_COMMAND')
    assert.deepEqual(legacyMember.adapter.env, { TOKEN: 'PRIVATE_TOKEN' })
  } finally {
    stream.req.emit('close')
    stream.res.emit('close')
    await plugin.dispose().catch(() => {})
  }
})
