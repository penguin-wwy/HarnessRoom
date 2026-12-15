/** M4.1 public catalog, sample fixtures and Mock administration. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import {
  futureBackends, futureCatalog, permissionStates, permissionUpdates, sampleAdds, sampleRejects,
  todayBackends, todayCatalog,
} from '../../contracts/room-ui/m4-catalog.js'
import type { Backend, MemberInput } from '../../contracts/room-ui/v2.js'

const sample = (name: string): unknown =>
  JSON.parse(readFileSync(join(process.cwd(), 'contracts/room-ui/m4', name), 'utf8')) as unknown

test('the current catalog and its JSON sample agree, and future-only products stay out of it', () => {
  assert.deepEqual(todayCatalog, sample('backends.json'))
  assert.deepEqual(futureCatalog, sample('future-backends.json'))
  const inputs = sample('inputs.json') as { add?: unknown; rejected?: unknown }
  assert.deepEqual({ add: sampleAdds, rejected: sampleRejects }, { add: inputs.add, rejected: inputs.rejected })
  const permissions = sample('permissions.json') as { updates?: unknown; states?: unknown }
  assert.deepEqual({ updates: permissionUpdates, states: permissionStates },
    { updates: permissions.updates, states: permissions.states })
  assert.deepEqual(todayBackends.map(backend => backend.kind), ['dsh', 'kimi', 'codex'])
  assert.equal(todayBackends.some(backend => backend.kind === 'mcode' || backend.mode === 'oneshot'), false)
  assert.equal(futureBackends.some(backend => backend.kind === 'mcode' && backend.transport === 'cli'), true)
  assert.equal(futureBackends.some(backend => backend.kind === 'codex' && backend.mode === 'persistent'
    && backend.permissionFields[0]?.updateAt === 'next-session'), true)
  const mcodeMode = futureBackends.find(backend => backend.kind === 'mcode' && backend.mode === 'persistent')!
  assert.equal(mcodeMode.permissionFields[0]?.name, 'permissionMode')
  assert.equal(mcodeMode.permissionFields[0]?.defaultValue, undefined)
  assert.deepEqual(mcodeMode.permissionFields[0]?.options.map(option => option.value),
    ['default', 'auto', 'bypassPermissions'])
  assert.equal(futureBackends.find(backend => backend.kind === 'codex' && backend.mode === 'oneshot')
    ?.permissionFields[0]?.options.some(option => option.value === 'danger-full-access'), true)
  assert.deepEqual(futureBackends.find(backend => backend.kind === 'kimi' && backend.mode === 'oneshot')?.permissionFields, [])
  assert.equal(todayBackends.find(backend => backend.kind === 'kimi')?.permissionFields[0]?.source, 'local-policy')
  assert.equal(todayBackends.find(backend => backend.kind === 'codex')?.permissionFields[0]?.source, 'native')
  assert.deepEqual(todayBackends.find(backend => backend.kind === 'codex')?.permissionFields[0]?.options,
    [{ value: 'read-only' }, { value: 'workspace-write' }])
})

test('the Mock catalog is room-scoped, read-only and rejects undeclared selections', async () => {
  const host = createMockPanelHost({ empty: true })
  const room = (await host.createRoom({ name: 'Catalog' })).room.id
  assert.deepEqual(await host.listBackends({ room }), todayCatalog)
  await assert.rejects(host.listBackends({ room: 'absent' }), { code: 'unknown-room' })

  const before = await host.getState(room)
  for (const input of sampleAdds) {
    const { room: _sampleRoom, ...member } = input
    const { member: added } = await host.addMember({ ...member, room })
    assert.equal(added.adapter.kind, member.kind)
    if (member.kind !== 'dsh') assert.equal(added.adapter.transport, member.transport)
  }
  for (const { kind, transport, permission, code } of sampleRejects) {
    await assert.rejects(host.addMember({
      room, name: 'Rejected', kind, ...(transport === undefined ? {} : { transport }),
      ...(permission === undefined ? {} : { permission }),
    } as unknown as MemberInput), { code })
  }
  assert.equal((await host.listBackends({ room })).backends.length, todayBackends.length)
  assert.deepEqual((await host.getState(room)).messages, before.messages, 'capability queries and refusals add no messages')
  assert.equal((await host.getState(room)).members.length, sampleAdds.length)
})

test('a future fixture can select mcode and one-shot transports without changing the default catalog', async () => {
  const host = createMockPanelHost({ empty: true, backends: futureBackends })
  const room = (await host.createRoom({ name: 'Future' })).room.id
  for (const input of [
    { room, name: 'MiniMax', kind: 'mcode', transport: 'acp' },
    { room, name: 'MiniMax CLI', kind: 'mcode', transport: 'cli' },
    { room, name: 'Codex CLI', kind: 'codex', transport: 'cli' },
    { room, name: 'Kimi CLI', kind: 'kimi', transport: 'cli' },
  ] as const) {
    const { member } = await host.addMember(input)
    assert.equal(member.adapter.kind, input.kind)
    assert.equal(member.adapter.transport, input.transport)
  }
  assert.deepEqual((await host.listBackends({ room })).backends.map(backend => backend.mode + ':' + backend.kind),
    ['native:dsh', 'persistent:kimi', 'persistent:codex', 'persistent:mcode', 'oneshot:codex', 'oneshot:kimi', 'oneshot:mcode'])
})

test('native permission names and JSON value types survive the public projection', async () => {
  const custom: Backend = {
    kind: 'codex', mode: 'persistent', transport: 'app-server', streaming: true,
    permissionFields: [{
      name: 'ExampleSetting', source: 'native', onCreate: true, updateAt: 'next-turn',
      defaultValue: { Scope: ['Read'], enabled: false },
      options: [{ value: false }, { value: 0 }, { value: { Scope: ['Read', 'Check'], enabled: true } }],
    }],
  }
  const host = createMockPanelHost({ empty: true, backends: [custom] })
  const room = (await host.createRoom({ name: 'Types' })).room.id
  assert.deepEqual((await host.listBackends({ room })).backends, [custom])
  assert.deepEqual(permissionStates.initial.desired, { sandbox: 'workspace-write' })
  assert.equal(permissionStates.resetPending.effectiveRevision, 4)
  assert.equal('values' in permissionUpdates[1]!, false, 'reset is distinct from an empty set')
})
