/** M4.1 host capability projection and the shared panel/tool member validation. */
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
import { fakeContext } from './fakes.js'

const sample = (name: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'contracts/room-ui/m4', name), 'utf8')) as unknown

function mountHost(t: { after(fn: () => void): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'room-m41-backends-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir, identityRef: 'offline' } })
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
  assert.equal((result.payload.backends as unknown[]).length, 3,
    'the M4.1 formal catalog keeps later Runtime drivers futureOnly')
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
  const state = await request('GET', '/v2/state?room=' + room)
  assert.equal((state.payload.members as unknown[]).length, 3)
  assert.doesNotMatch(JSON.stringify(state.payload), /PRIVATE|sessionId|bindingKey|profileRef|command|home/)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)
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
