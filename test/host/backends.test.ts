/** Host capability projection and shared panel/tool member validation. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { projectRemoteBackend } from '../../src/integrations/dsh/backends.js'
import { memberView } from '../../src/integrations/dsh/http.js'
import { mountHost } from './mount.js'
import { waitUntil } from './helpers.js'

const sample = (name: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'contracts/room-ui/m4', name), 'utf8')) as unknown

const privateFields = new Set([
  'ownership', 'workerKey', 'serverKey', 'command', 'env', 'home',
  'profileRef', 'sessionId', 'bindingKey', 'firstTurnPending',
])

// Public values such as room.cwd can contain words like "home".
function assertPublicPayload(value: unknown): void {
  if (typeof value === 'string') assert.ok(!value.includes('PRIVATE'), 'Private fixture value in response')
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!privateFields.has(key), `Private field in response: ${key}`)
    assertPublicPayload(child)
  }
}

test('the host lists Native plus the Runtime catalog without starting work or exposing private fields', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Catalog', cwd: dir })).room.id
  const result = await request('GET', '/v2/backends?room=' + room)
  assert.equal(result.status, 200)
  assert.deepEqual(result.payload, sample('backends.json'))
  const live = plugin.runtime.resolveRemoteBackend({ kind: 'kimi', transport: 'acp' })
  assert.equal(live.permissionFields[0]?.updateAt, 'immediate')
  assert.equal(projectRemoteBackend(live).permissionFields[0]?.updateAt, 'immediate')
  assert.equal(plugin.runtime.listRemoteBackends().some(backend => backend.kind === 'mcode'), true)
  assert.equal((result.payload.backends as unknown[]).length, 9)
  assertPublicPayload(result.payload)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)

  const missing = await request('GET', '/v2/backends')
  assert.equal(missing.status, 400)
  assert.equal(missing.payload.code, 'invalid-request')
  const unknown = await request('GET', '/v2/backends?room=absent')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.payload.code, 'unknown-room')
  const denied = await request('GET', '/v2/backends?room=' + room, undefined, '203.0.113.1')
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
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Auth', cwd: dir })).room.id
  const app = new RoomApplication(plugin.runtime)
  await assert.rejects(app.listBackends({ agent: { session: { id: 'external-session' } } }, { room }), { code: 'forbidden' })
  assert.equal((await request('GET', '/v2/backends?room=' + room)).status, 200)
  assert.equal(plugin.runtime.servers().length, 0)
  assert.equal(fake.dsh.creates, 0)
})

test('only the owner panel can check fork sources and native identifiers cannot be bound via member input', async t => {
  const { fake, plugin, request } = await mountHost(t)
  const room = (await request('POST', '/v2/room', { name: 'Fork' })).payload.room as { id: string }
  const basic = { room: room.id, kind: 'codex', transport: 'app-server' }
  const source = { ...basic, threadId: '01945ac2-c604-7201-9453-41e43acb0c97' }
  const member = { ...basic, name: 'review', fork: { previewId: crypto.randomUUID(), history: 'since-join', confirmed: true } }
  const preview = '/v2/member/fork/preview'
  const submit = '/v2/member/fork'
  for (const [path, body] of [[preview, source], [submit, member]] as const) {
    assert.equal((await request('POST', path, body, undefined, null)).status, 401)
    const denied = await request('POST', path, body, undefined, {
      principal: { kind: 'guest' }, signal: new AbortController().signal,
    })
    assert.equal(denied.status, 403)
    assert.equal((await request('POST', path + '?room=extra', body)).status, 400)
  }
  assert.equal((await request('POST', preview, { ...source, path: 'PRIVATE' })).status, 400)
  assert.equal((await request('POST', submit, { ...member, sessionId: 'PRIVATE' })).status, 403)
  assert.equal((await request('POST', submit, { ...member, fork: { ...member.fork, confirmed: false } })).status, 400)
  assert.equal((await request('POST', submit, { ...member, transport: 'cli' })).status, 400)
  assert.equal((await request('POST', submit, member)).payload.code, 'fork-expired')
  assert.equal((await request('POST', '/v2/member', member)).status, 400)
  const tool = await fake.tool('harness_room_add_member').execute(member) as { code?: string }
  assert.equal(tool.code, 'invalid-member')
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal((await plugin.runtime.rooms.open(room.id).getState(room.id)).members.length, 0)
})

test('HTTP and the add-member tool reject the same unsupported selections and private fields', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const cwd = join(dir, 'home', 'runner', 'work')
  mkdirSync(cwd, { recursive: true })
  const created = await request('POST', '/v2/room', { name: 'Inputs', cwd })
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
  assert.equal((state.payload.room as { cwd: string }).cwd, cwd)
  assert.equal((state.payload.members as unknown[]).length, 7)
  assertPublicPayload(state.payload)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates + fake.dsh.resumes + fake.dsh.followups, 0)
})

test('Antigravity member creation and edits validate all permission fields without starting a worker', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Agy', cwd: dir })
  await room.flush()
  const tool = fake.tool('harness_room_add_member')
  const triple = { permission: 'bypassPermissions', mode: 'accept-edits', terminalSandbox: 'enabled' }
  for (const transport of ['acp', 'cli']) {
    const input = { room: room.id, name: transport, kind: 'agy', transport, permissionValues: triple }
    const response = await request('POST', '/v2/member', input)
    assert.equal(response.status, 200)
    const member = response.payload.member as { id: string; permissions: { desired: unknown; effective: unknown } }
    assert.deepEqual(member.permissions.desired, triple)
    assert.equal(member.permissions.effective, null)
    const viaTool = await tool.execute({ ...input, name: transport + 'tool' }) as { member: typeof member }
    assert.deepEqual(viaTool.member.permissions.desired, triple)
    const settings = { room: room.id, memberId: member.id, action: 'set', expectedRevision: 0 }
    const invalid = await request('POST', '/v2/member/permissions', { ...settings, values: { terminalSandbox: true } })
    assert.equal(invalid.payload.code, 'unsupported-permission')
    const expected = { permission: transport === 'acp' ? 'ask' : 'default', mode: 'auto', terminalSandbox: 'enabled' }
    const changed = await request('POST', '/v2/member/permissions', { ...settings, values: expected })
    assert.deepEqual((changed.payload.permissions as { desired: unknown }).desired, expected)
    for (const fields of [{ ...triple, terminalSandbox: 'danger-full-access' }, { ...triple, mode: 'yolo' }, { approvalPolicy: 'never' },
      { permission: transport === 'acp' ? 'default' : 'ask' }, { terminalSandbox: '--sandbox' }]) {
      const result = await request('POST', '/v2/member', { ...input, name: 'invalid', permissionValues: fields })
      assert.equal(result.payload.code, 'unsupported-permission')
    }
  }
  const foreign = await request('POST', '/v2/member', { room: room.id, name: 'peer', kind: 'kimi', transport: 'acp',
    permissionValues: { terminalSandbox: 'enabled' } })
  assert.equal(foreign.payload.code, 'unsupported-permission')
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('CLI routes are explicit and the add-member tool uses the public catalog', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'CLI', cwd: dir })
  await room.flush()
  const tool = fake.tool('harness_room_add_member')
  const { properties } = tool.parameters as { properties: Record<string, { enum: string[], description: string }> }
  assert.deepEqual(properties.kind!.enum, ['dsh', 'kimi', 'codex', 'mcode', 'agy'])
  assert.deepEqual(properties.transport!.enum, ['acp', 'app-server', 'cli'])
  assert.match(properties.permission!.description, /mcode\/cli \(permission\) = smart, full, off/)
  assert.doesNotMatch(properties.permission!.description, /kimi\/cli/)
  for (const adapter of [
    { kind: 'mcode', transport: 'cli', permission: 'off' },
    { kind: 'agy', transport: 'cli' },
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

test('four persistent products keep independent sessions across two panel and tool turns', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Persistent', cwd: dir })
  await room.flush()
  const ids: string[] = []
  for (const [kind, transport] of [['mcode', 'acp'], ['codex', 'app-server'], ['kimi', 'acp'], ['agy', 'acp']]) {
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
  assert.equal(new Set(initial).size, 4)
  await fake.tool('harness_room_say').execute({ room: room.id, text: '@all second' })
  await room.waitForIdle()
  assert.deepEqual(sessions(), initial)
  const snapshot = await room.getState(room.id)
  assert.equal(snapshot.deliveries.length, 8)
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
  assertPublicPayload(projected)
})

test('only an opted-in host announces Kimi Web sharing, and only for Kimi ACP', async t => {
  const { dir, plugin, request } = await mountHost(t, true)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Share', cwd: dir })).room.id
  const catalog = (await request('GET', '/v2/backends?room=' + room)).payload.backends as Array<{
    kind: string; transport?: string; shareKimiWithWeb?: boolean
  }>
  assert.deepEqual(catalog.filter(r => r.shareKimiWithWeb).map(r => [r.kind, r.transport]), [['kimi', 'acp']])
  const link = { kind: 'kimi', transport: 'acp' }
  const valid = { room, ...link, name: 'Kimi' }
  for (const extra of [{ shareKimiWithWeb: true }, { kimiWebShared: true }, { token: 'PRIVATE' }]) {
    const reply = await request('POST', '/v2/member', { ...valid, ...extra })
    assert.equal(reply.status, 400)
    assert.doesNotMatch(JSON.stringify(reply.payload), /PRIVATE/)
  }
  assert.equal(plugin.runtime.servers().length, 0)
  const raw = { adapter: link, sessionId: 'PRIVATE', kimiWebShared: true }
  assert.equal(memberView(raw).kimiWebShared, true)
  assert.equal(memberView({ ...raw, kimiWebShared: false }).kimiWebShared, false)
  assert.equal(memberView({ ...raw, kimiWebShared: 'yes' }).kimiWebShared, undefined)
  assert.equal(memberView({ ...raw, adapter: { ...link, transport: 'cli' } }).kimiWebShared, undefined)
  assert.equal(memberView({ ...raw, adapter: { ...link, kind: 'mcode' } }).kimiWebShared, undefined)
  assert.doesNotMatch(JSON.stringify(memberView(raw)), /PRIVATE/)
})
