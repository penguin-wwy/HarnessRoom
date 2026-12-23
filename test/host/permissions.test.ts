/** Permission writes must be authorized, versioned, and visible on both feed paths. */
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Member, MemberPermissions, Snapshot } from '../../contracts/room-ui/v2.js'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { deliveryView, eventView, memberView } from '../../src/integrations/dsh/http.js'
import { mountHost } from './mount.js'

const endpoint = '/v2/member/permissions'

test('only an explicit Codex App Server selection stages full access for that member', async t => {
  const { dir, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Access', cwd: dir })).room.id
  const route = { room, kind: 'codex', transport: 'app-server' }
  const full = { sandbox: 'danger-full-access', approvalPolicy: 'never' }
  const add = await request('POST', '/v2/member', { ...route, name: 'Dev', permissionValues: full })
  assert.equal(add.status, 200)
  const dev = add.payload.member as Member
  assert.deepEqual(dev.permissions?.desired, full)
  assert.equal(dev.permissions?.effective, null)
  const reader = (await request('POST', '/v2/member', { ...route, name: 'Reader' })).payload.member as Member
  assert.deepEqual(reader.permissions?.desired, {})
  const edit = { room, memberId: dev.id, expectedRevision: 0, action: 'set' }
  assert.equal((await request('POST', endpoint, { ...edit, values: { ...full, sandbox: 'dangerFullAccess' } })).status, 400)
  assert.equal((await request('POST', endpoint, { ...edit, values: full }, undefined,
    { principal: { kind: 'member' }, signal: new AbortController().signal })).status, 403)
  const tightened = { sandbox: 'workspace-write', approvalPolicy: 'on-request' }
  assert.equal((await request('POST', endpoint, { ...edit, values: tightened })).status, 200)
  const updated = await request('POST', endpoint, { ...edit, expectedRevision: 1, values: full })
  assert.equal(updated.status, 200)
  assert.deepEqual((updated.payload.permissions as MemberPermissions).desired, full)
  await plugin.runtime.rooms.close(room)
  const saved = (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  assert.deepEqual(saved.members[0]!.permissions, updated.payload.permissions)
  assert.deepEqual(saved.members[1]!.permissions, reader.permissions)
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('permission conflicts expose only typed request and observation values on both feed paths', () => {
  const mismatch = {
    expected: { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
    actual: { approvalPolicy: 'never', sandbox: 'dangerFullAccess' },
  }
  const permissions = { memberId: 'one', configRevision: 1, desired: mismatch.expected, effective: null,
    effectiveRevision: null, applyState: 'rejected', error: 'permission-mismatch', mismatch }
  const member = { id: 'one', adapter: { kind: 'codex', transport: 'app-server' }, permissions }
  const delivery = { state: 'failed', error: 'permission_mismatch', permissionMismatch: mismatch }
  assert.deepEqual(memberView(member).permissions, permissions)
  assert.deepEqual(deliveryView(delivery).permissionMismatch, mismatch)
  assert.deepEqual(eventView({ type: 'delivery', delivery }).delivery, deliveryView(delivery))
  for (const actual of [{ ...mismatch.actual, sandbox: 'PRIVATE' }, { ...mismatch.actual, roots: ['/PRIVATE'] }]) {
    const conflict = { ...mismatch, actual }
    const event = eventView({ type: 'member', member: { ...member, permissions: { ...permissions, mismatch: conflict } } })
    assert.doesNotMatch(JSON.stringify(event), /PRIVATE/)
    assert.equal(deliveryView({ ...delivery, permissionMismatch: conflict }).permissionMismatch, undefined)
  }
})

test('an authorized edit is versioned and its pending and confirmed member events match the snapshot', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Local policy', cwd: dir })).room.id
  const stream = await request('GET', '/v2/events?room=' + room)
  t.after(() => { stream.close() })
  const added = await request('POST', '/v2/member', { room, kind: 'kimi', name: 'Kim', transport: 'acp' })
  const member = added.payload.member as Member
  const initial = { memberId: member.id, configRevision: 0, desired: {}, effective: { permission: 'reject' },
    effectiveRevision: 0, applyState: 'applied', error: null }
  assert.deepEqual(member.permissions, initial)
  const values = { permission: 'read-only' }
  const change = { room, memberId: member.id, expectedRevision: 0, action: 'set', values }
  const result = await request('POST', endpoint, change)
  const applied = { ...initial, desired: values, effective: values, configRevision: 1, effectiveRevision: 1 }
  assert.equal(result.status, 200)
  assert.deepEqual(result.payload, { version: 2, ok: true, permissions: applied })
  const stale = await request('POST', endpoint, change)
  assert.equal(stale.status, 409)
  assert.equal(stale.payload.code, 'stale-configuration')
  const snapshot = (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  assert.deepEqual(snapshot.members[0]?.permissions, applied)
  const events = stream.events.filter(event => event.type === 'member')
  assert.deepEqual(events.map(event => event.member.permissions?.applyState), ['applied', 'pending', 'applied'])
  assert.deepEqual(events.at(-1)?.member, snapshot.members[0])
  assert.equal(events.at(-1)?.cursor, snapshot.cursor)
  const reset = await request('POST', endpoint, { room, memberId: member.id, expectedRevision: 1, action: 'reset' })
  assert.deepEqual(reset.payload.permissions, { ...initial, configRevision: 2, effectiveRevision: 2 })
  assert.equal(stream.events.some(event => event.type === 'message'), false)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates, 0)
})

test('a deferred native update neither starts a session nor fabricates a confirmation', async t => {
  const { dir, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Staged permissions', cwd: dir })).room.id
  for (const [kind, transport, values] of [
    ['codex', 'app-server', { sandbox: 'workspace-write' }],
    ['mcode', 'acp', { permissionMode: 'bypassPermissions' }],
    ['codex', 'cli', { sandbox: 'danger-full-access' }],
    ['mcode', 'cli', { permission: 'off' }],
  ] as const) {
    const created = await request('POST', '/v2/member', { room, name: kind + transport, kind, transport })
    const member = created.payload.member as Member
    assert.equal(member.permissions?.applyState, 'unknown')
    const updated = await request('POST', endpoint, { room, memberId: member.id, expectedRevision: 0, action: 'set', values })
    assert.equal(updated.status, 200)
    assert.deepEqual(updated.payload.permissions, { memberId: member.id, configRevision: 1, desired: values,
      effective: null, effectiveRevision: null, applyState: 'pending', error: null })
    const members = (await request('GET', '/v2/state?room=' + room)).payload.members as Member[]
    assert.deepEqual(members.find(row => row.id === member.id)?.permissions, updated.payload.permissions)
  }
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('permissions refuse forged callers, invalid values, other rooms and unsupported members before work starts', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'One', cwd: dir })).room.id
  const other = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Two', cwd: dir })).room.id
  const selected = await request('POST', '/v2/member', { room, kind: 'kimi', name: 'Kim' })
  const member = selected.payload.member as Member
  const update = { room, memberId: member.id, action: 'set', expectedRevision: 0, values: { permission: 'allow' } }
  const app = new RoomApplication(plugin.runtime)
  await assert.rejects(app.setPermissions({ agent: { session: { id: 'outside' } } }, update), { code: 'forbidden' })
  assert.equal((await request('POST', endpoint, update, '203.0.113.1')).status, 403)
  for (const [patch, code] of [
    [{ room: other }, 'unknown-member'], [{ room: 'not-a-room' }, 'unknown-room'],
    [{ expectedRevision: -1 }, 'invalid-request'], [{ expectedRevision: 0.1 }, 'invalid-request'],
    [{ expectedRevision: '0' }, 'invalid-request'], [{ action: 'reset' }, 'invalid-request'],
    [{ values: {} }, 'invalid-request'], [{ role: 'admin' }, 'invalid-request'], [{ env: 'PRIVATE' }, 'forbidden'],
    [{ values: { Permission: 'allow' } }, 'unsupported-permission'], [{ values: { permission: 'ALLOW' } }, 'unsupported-permission'],
    [{ values: { permission: true } }, 'unsupported-permission'], [{ values: { permission: 'allow', env: 'PRIVATE' } }, 'unsupported-permission'],
  ] as const) {
    const rejected = await request('POST', endpoint, { ...update, ...patch })
    assert.equal(rejected.payload.code, code)
    assert.doesNotMatch(JSON.stringify(rejected.payload), /PRIVATE/)
  }
  for (const input of [{ name: 'Native', kind: 'dsh' }, { name: 'Once', kind: 'kimi', transport: 'cli' }]) {
    const created = (await request('POST', '/v2/member', { room, ...input })).payload.member as Member
    assert.equal(Object.hasOwn(created, 'permissions'), false)
    assert.equal((await request('POST', endpoint, { ...update, memberId: created.id })).payload.code, 'unsupported-permission')
  }
  const rows = (await request('GET', '/v2/state?room=' + room)).payload.members as Member[]
  assert.deepEqual(rows[0]?.permissions, member.permissions)
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.dsh.creates, 0)
  assert.equal(fake.tools.some(tool => /permission/.test(tool.name)), false)
})

test('permission projections only include declared fields, options and safe status codes', () => {
  const state: MemberPermissions = { memberId: 'one', configRevision: 1, desired: { sandbox: 'workspace-write' },
    effective: { sandbox: 'read-only' }, effectiveRevision: 0, applyState: 'rejected', error: 'unsupported-permission' }
  const raw = { id: 'one', adapter: { kind: 'codex', transport: 'app-server' }, permissions: { ...state, bindingKey: 'PRIVATE' } }
  assert.deepEqual(memberView(raw).permissions, state)
  assert.doesNotMatch(JSON.stringify(eventView({ type: 'member', member: raw })), /PRIVATE/)
  for (const patch of [{ memberId: 'another' }, { error: 'PRIVATE' }, { desired: { env: 'PRIVATE' } },
    { desired: { sandbox: 'dangerFullAccess' } }, { effective: { sandbox: { env: 'PRIVATE' } } }]) {
    assert.equal(memberView({ ...raw, permissions: { ...state, ...patch } }).permissions, undefined)
  }
  assert.equal(memberView({ ...raw, adapter: { kind: 'dsh' } }).permissions, undefined)
})

test('the panel stores Codex approval policy separately from the sandbox and rejects incompatible inputs',async t=>{
  const {dir,request,plugin}=await mountHost(t)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, {name:'Native fields',cwd:dir})).room.id
  const values={sandbox:'workspace-write',approvalPolicy:'on-request'}
  const spec={room,name:'Dev',kind:'codex',transport:'app-server',permissionValues:values,interactions:{input:true}}
  for(const input of [
    {...spec,permission:'read-only'}, {...spec,transport:'cli'}, {...spec,kind:'kimi',transport:'acp'},
    {...spec,permissionValues:{approvalPolicy:'allow'}},{...spec,permissionValues:{sandbox:'read-only',foreign:'x'}},
  ])assert.equal((await request('POST','/v2/member',input)).status,400)
  const added=await request('POST','/v2/member',spec)
  assert.equal(added.status,200)
  const m=added.payload.member as Member
  assert.deepEqual(m.permissions?.desired,values)
  assert.deepEqual(m.interactions,{input:true})
  assert.equal(m.permissions?.effective,null)
  await plugin.runtime.rooms.close(room)
  const state=(await request('GET','/v2/state?room='+room)).payload.members as Member[]
  assert.deepEqual(state[0]?.permissions?.desired,values)
  assert.deepEqual(state[0]?.interactions,m.interactions)
  assert.deepEqual(plugin.runtime.servers(),[])
  const malformed=await request('POST','/v2/interaction/respond',{ room,body:'approve' })
  assert.equal(malformed.status,400)
  assert.equal(malformed.payload.code,'invalid-request')
})
