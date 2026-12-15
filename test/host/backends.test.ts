/** Host capability projection and shared panel/tool member validation. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { projectRemoteBackend } from '../../src/integrations/dsh/backends.js'
import { API_PREFIX } from '../../src/integrations/dsh/http.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, workerEntry } from './fakes.js'
import { waitUntil } from './helpers.js'

const sample = (name: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'contracts/room-ui/m4', name), 'utf8')) as unknown

function mountHost(t: { after(fn: () => void): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'room-m41-backends-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir, identityRef: 'offline' }, entry: workerEntry })
  t.after(() => plugin.dispose())
  const request = async (method: string, path: string, body?: unknown, remote = '127.0.0.1') => {
    const req = Object.assign(new EventEmitter(), { url: API_PREFIX + path, method, headers: {}, socket: { remoteAddress: remote } })
    let status = 0
    let payload: Record<string, unknown> | undefined
    const res = Object.assign(new EventEmitter(), {
      writeHead(value: number) { status = value },
      end(text?: string) { if (text !== undefined) payload = JSON.parse(text) as Record<string, unknown> },
      write() { return true },
    })
    const done = fake.routes[0]!.handler(req, res)
    if (body !== undefined) {
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
    }
    await done
    return { status, payload: payload ?? {} }
  }
  return { dir, fake, plugin, request }
}

test('the host lists Native plus the Runtime catalog without starting work or exposing private fields', async t => {
  const { dir, fake, plugin, request } = mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Catalog', cwd: dir }).id
  const result = await request('GET', '/v2/backends?room=' + room)
  assert.equal(result.status, 200)
  assert.deepEqual(result.payload, sample('backends.json'))
  const live = plugin.runtime.resolveRemoteBackend({ kind: 'kimi', transport: 'acp' })
  assert.equal(live.permissionFields[0]?.updateAt, 'immediate')
  assert.equal(projectRemoteBackend(live).permissionFields[0]?.updateAt, null,
    'the host must not advertise updates it cannot accept')
  assert.equal(plugin.runtime.listRemoteBackends().some(backend => backend.kind === 'mcode'), true)
  assert.equal((result.payload.backends as unknown[]).length, 7)
  assert.doesNotMatch(JSON.stringify(result.payload),
    /\b(ownership|workerKey|serverKey|command|env|home|profileRef|sessionId|bindingKey|firstTurnPending)\b/)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)

  const missing = await request('GET', '/v2/backends')
  assert.equal(missing.status, 400)
  assert.equal(missing.payload.code, 'invalid-request')
  const unknown = await request('GET', '/v2/backends?room=absent')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.payload.code, 'unknown-room')
  const denied = await request('GET', '/v2/backends?room=' + room, undefined, '10.0.0.1')
  assert.equal(denied.status, 403)
  assert.doesNotMatch(JSON.stringify(denied.payload), /Catalog|backends/)

  const archived = await request('POST', '/v2/room', { name: 'Archived' })
  const archivedId = (archived.payload.room as { id: string }).id
  assert.equal((await request('POST', '/v2/room/archive', { room: archivedId })).status, 200)
  const gone = await request('GET', '/v2/backends?room=' + archivedId)
  assert.equal(gone.status, 404)
  assert.equal(gone.payload.code, 'unknown-room')
})

test('capability queries stay read-only and an unbound caller cannot list them', async t => {
  const { dir, fake, plugin, request } = mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Auth', cwd: dir }).id
  const app = new RoomApplication(plugin.runtime)
  await assert.rejects(app.listBackends({ agent: { session: { id: 'external-session' } } }, { room }), { code: 'forbidden' })
  assert.equal((await request('GET', '/v2/backends?room=' + room)).status, 200)
  assert.equal(plugin.runtime.servers().length, 0)
  assert.equal(fake.dsh.creates, 0)
})

test('HTTP and the add-member tool reject the same unsupported selections and private fields', async t => {
  const { fake, plugin, request } = mountHost(t)
  const created = await request('POST', '/v2/room', { name: 'Inputs' })
  const room = (created.payload.room as { id: string }).id
  const inputs = sample('inputs.json') as { rejected: Array<Record<string, unknown> & { code: string }> }
  for (const { code, ...selection } of inputs.rejected) {
    const input = { room, name: 'Rejected', ...selection }
    const http = await request('POST', '/v2/member', input)
    assert.equal(http.status, 400)
    assert.equal(http.payload.code, code)
    const tool = await fake.tool('harness_room_add_member').execute(input) as { code?: string }
    assert.equal(tool.code, code)
  }
  for (const selection of [
    { mode: 'native' }, { ownership: 'external' }, { workerKey: 'external' }, { serverKey: 'external' },
    { env: { K: 'PRIVATE' } }, { command: 'PRIVATE' }, { home: 'PRIVATE' }, { profileRef: 'PRIVATE' },
    { sessionId: 'PRIVATE' }, { bindingKey: 'PRIVATE' }, { firstTurnPending: true },
  ]) {
    const input = { room, name: 'Private', kind: 'dsh', ...selection }
    const http = await request('POST', '/v2/member', input)
    assert.equal(http.status, 403)
    assert.equal(http.payload.code, 'forbidden')
    const tool = await fake.tool('harness_room_add_member').execute(input) as { code?: string }
    assert.equal(tool.code, 'forbidden')
  }
  assert.equal((await request('POST', '/v2/member', { room, name: 'Native', kind: 'dsh' })).status, 200)
  const kimi = await fake.tool('harness_room_add_member').execute({
    room, name: 'Kimi', kind: 'kimi', transport: 'acp', permission: 'read-only',
  }) as { ok?: boolean; member?: { adapter?: { kind?: string; transport?: string; permission?: string } } }
  assert.equal(kimi.ok, true)
  assert.deepEqual(kimi.member?.adapter, { kind: 'kimi', transport: 'acp', permission: 'read-only' })
  assert.equal((await request('POST', '/v2/member', {
    room, name: 'Codex', kind: 'codex', transport: 'app-server', permission: 'read-only',
  })).status, 200)
  for (const permission of ['default', 'auto', 'bypassPermissions']) {
    const adapter = { kind: 'mcode', transport: 'acp', permission, model: 'MiniMax-Mock' }
    const added = await request('POST', '/v2/member', { room, name: permission, ...adapter })
    assert.equal(added.status, 200)
    assert.deepEqual((added.payload.member as { adapter: unknown }).adapter, adapter)
  }
  const mini = await fake.tool('harness_room_add_member').execute({
    room, name: 'Mini', kind: 'mcode', transport: 'acp',
  }) as { member?: { adapter?: unknown } }
  assert.deepEqual(mini.member?.adapter, { kind: 'mcode', transport: 'acp' })
  const state = await request('GET', '/v2/state?room=' + room)
  assert.equal((state.payload.members as unknown[]).length, 7)
  assert.doesNotMatch(JSON.stringify(state.payload), /PRIVATE|sessionId|bindingKey|profileRef|command|home/)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)
})

test('CLI routes are explicit and the add-member tool uses the public catalog', async t => {
  const { dir, fake, plugin, request } = mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'CLI', cwd: dir })
  const tool = fake.tool('harness_room_add_member')
  const { properties } = tool.parameters as { properties: Record<string, { enum: string[], description: string }> }
  assert.deepEqual(properties.kind!.enum, ['dsh', 'kimi', 'codex', 'mcode'])
  assert.deepEqual(properties.transport!.enum, ['acp', 'app-server', 'cli'])
  assert.match(properties.permission!.description, /mcode\/cli \(permission\) = smart, full, off/)
  assert.doesNotMatch(properties.permission!.description, /kimi\/cli/)
  for (const adapter of [
    { kind: 'mcode', transport: 'cli', permission: 'off' },
    { kind: 'codex', transport: 'cli', permission: 'danger-full-access' },
    { kind: 'kimi', transport: 'cli' },
  ]) {
    const http = await request('POST', '/v2/member', { ...adapter, room: room.id, name: adapter.kind })
    assert.equal(http.status, 200)
    assert.deepEqual((http.payload.member as { adapter: unknown }).adapter, adapter)
    const added = await tool.execute({ ...adapter, room: room.id, name: adapter.kind + 'tool' }) as { member?: { adapter: unknown } }
    assert.deepEqual(added.member?.adapter, adapter)
  }
  for (const [kind, expected] of [['codex', 'app-server'], ['kimi', 'acp']]) {
    const http = await request('POST', '/v2/member', { kind, room: room.id, name: kind + 'legacy' })
    assert.equal((http.payload.member as { adapter: { transport: string } }).adapter.transport, expected)
  }
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('three persistent products keep independent sessions across two panel and tool turns', async t => {
  const { dir, fake, plugin, request } = mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Persistent', cwd: dir })
  const ids: string[] = []
  for (const [kind, transport] of [['mcode', 'acp'], ['codex', 'app-server'], ['kimi', 'acp']]) {
    const result = await request('POST', '/v2/member', { room: room.id, name: kind, kind, transport, model: 'stress' })
    assert.equal(result.status, 200)
    ids.push((result.payload.member as { id: string }).id)
  }
  const sessions = () => ids.map(id => plugin.runtime.adapters.get(id).sessionId)
  const first = await request('POST', '/v2/say', { room: room.id, segments: [{ to: ['all'], text: 'first' }] })
  assert.equal(first.payload.ok, true)
  await room.waitForIdle()
  const initial = sessions()
  assert.ok(initial.every(Boolean))
  assert.equal(new Set(initial).size, 3)
  await fake.tool('harness_room_say').execute({ room: room.id, text: '@all second' })
  await room.waitForIdle()
  assert.deepEqual(sessions(), initial)
  const snapshot = await room.getState(room.id)
  assert.equal(snapshot.deliveries.length, 6)
  assert.ok(snapshot.deliveries.every(row => row.state === 'replied'))
  for (const id of ids) {
    const replies = snapshot.messages.filter(row => row.from.kind === 'member' && row.from.id === id)
    assert.deepEqual(replies.map(row => row.text.split(' ')[0]), ['turn-1', 'turn-2'])
  }
  await waitUntil(async () => (await plugin.runtime.inspect()).every(row => row.worker?.awaitingAck === 0))
  assert.equal(fake.dsh.creates, 0)
})

test('the public projection drops Runtime ownership and unknown permission fields', () => {
  const raw = {
    kind: 'kimi', mode: 'persistent', transport: 'acp', ownership: 'dedicated', streaming: true,
    workerKey: 'PRIVATE_WORKER', sessionId: 'PRIVATE_SESSION',
    permissionFields: [{
      name: 'permission', source: 'local-policy', onCreate: true, updateAt: null, defaultValue: 'reject',
      secret: 'PRIVATE_FIELD', options: [{ value: 'reject', secret: 'PRIVATE_OPTION' }],
    }],
  } as unknown as Parameters<typeof projectRemoteBackend>[0]
  const projected = projectRemoteBackend(raw)
  assert.deepEqual(projected, {
    kind: 'kimi', mode: 'persistent', transport: 'acp', streaming: true,
    permissionFields: [{
      name: 'permission', source: 'local-policy', options: [{ value: 'reject' }], onCreate: true, updateAt: null,
      defaultValue: 'reject',
    }],
  })
  assert.doesNotMatch(JSON.stringify(projected), /PRIVATE|ownership|workerKey|sessionId/)
})
