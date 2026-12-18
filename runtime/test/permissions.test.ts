import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import {
  createRuntime, type MemberPermissions, type PermissionUpdate, type RoomCaller, type RoomService,
} from '../src/index.js'
import { cliWorld } from './fixtures/cli-world.js'

const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const bounds = { timeout: 15_000 }
const human = { kind: 'human' } as const
const a = { kind: 'kimi', handle: 'a' } as const
const b = { kind: 'mcode', handle: 'b', transport: 'acp' } as const
function setup(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'room-permissions-'))
  const create = () => createRuntime({ entry, dataDir: cwd, storage: 'json', identityRef: 'test' })
  const rt = create()
  t.after(async () => {
    try { await rt.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) }
  })
  const room = rt.rooms.create({ name: 'Options', cwd, members: [a, b] })
  const [kimi, mini] = room.getSessions().map(s => s.memberId) as [string, string]
  const trace = () => existsSync(join(cwd, 'trace')) ? readFileSync(join(cwd, 'trace'), 'utf8')
    .trim().split('\n').map(line => JSON.parse(line) as { method: string; params?: {value?: string} }) : []
  return { rt, room, kimi, mini, cwd, create, trace }
}
const state = async (room: RoomService, memberId: string) =>
  (await room.getState(room.id)).members.find(m => m.id === memberId)!.permissions!

function change(room: RoomService, memberId: string, expectedRevision: number,
  values?: Record<string, string | number | boolean>): PermissionUpdate {
  const target = { room: room.id, memberId, expectedRevision }
  return values ? { ...target, action: 'set', values } : { ...target, action: 'reset' }
}

test('only a managing human can edit declared options of this room and version', bounds, async t => {
  const { rt, room, kimi, mini } = setup(t)
  const input = change(room, kimi, 0, { permission: 'allow' })
  const callers: RoomCaller[] = [{ kind: 'unknown' }, { kind: 'external-agent' }, { kind: 'system' },
    { kind: 'member', roomId: room.id, memberId: kimi }, { kind: 'human', permissions: ['say', 'read'] },
    { kind: 'human', roomIds: ['other'] }]
  for (const caller of callers) await assert.rejects(rt.application.setPermissions(caller, input), { code: 'forbidden' })
  await assert.rejects(room.setPermissions(change(room, 'foreign', 0)), /unknown-member/)
  for (const fields of [{ Permission: 'allow' }, { permission: 'ALLOW' }, { permission: true },
    { permission: 1 }, { permission: 'reject', sandbox: 'read-only' }, { command: 'PRIVATE' }] as Array<Record<string, string | number | boolean>>) {
    await assert.rejects(room.setPermissions(change(room, kimi, 0, fields)), /unsupported-permission/)
  }
  await assert.rejects(room.setPermissions(change(room, mini, 0, { permission: 'smart' })), /unsupported-permission/)
  await assert.rejects(room.setPermissions(change(room, kimi, 0, {})), /invalid-configuration/)
  await assert.rejects(room.setPermissions({ ...input, ...{ serverGeneration: 'forged' } }), /invalid-configuration/)
  await assert.rejects(room.setPermissions(change(room, kimi, 1)), /stale-configuration/)
  assert.equal((await state(room, kimi)).configRevision, 0)
  const { permissions } = await rt.application.setPermissions(human, input)
  assert.equal(permissions.applyState, 'applied')
  assert.equal(permissions.configRevision, 1)
  assert.deepEqual(permissions.effective, { permission: 'allow' })
  await assert.rejects(rt.application.setPermissions(human, input), /stale-configuration/)
  assert.deepEqual(rt.servers(), [])
  assert.equal((await room.getState(room.id)).messages.length, 0)
})

test('local ACP policy updates live without changing the running task, and reset keeps the binding', bounds, async t => {
  const { rt, room, kimi, create, trace } = setup(t)
  const events: MemberPermissions[] = []
  room.subscribe(room.id, event => {
    if (event.type === 'member' && event.member.id === kimi) events.push(event.member.permissions!)
  })
  const adapter = rt.adapters.get(kimi)
  const preview = new Promise<void>(resolve => {
    const stop = adapter.subscribe(event => {
      if (event.name === 'text.delta') { stop(); resolve() }
    })
  })
  await room.send('@a hang')
  await preview
  const id = adapter.sessionId
  const key = adapter.bindingKey
  assert(id)
  const update = await room.setPermissions(change(room, kimi, 0, { permission: 'allow' }))
  assert.equal(update.applyState, 'applied')
  assert.equal(update.effectiveRevision, 1)
  assert.notEqual(adapter.bindingKey, key)
  assert.equal(adapter.sessionId, id)
  assert.equal(room.getTasks()[0]?.state, 'running')
  assert.equal(trace().filter(e => e.method === 'session/new').length, 1)
  assert.equal(trace().filter(e => e.method === 'session/cancel').length, 0)
  assert(events.some(v => v.applyState === 'pending' && v.configRevision === 1))
  await room.cancel(room.getTasks()[0]!.taskId)
  await room.waitForIdle()
  await room.send('@a check-profile')
  await room.waitForIdle()
  assert.match((await room.getState(room.id)).messages.at(-1)!.text, /,once,once,cancelled,cancelled$/)
  const reset = await room.setPermissions(change(room, kimi, 1))
  assert.deepEqual(reset.desired, {})
  assert.deepEqual(reset.effective, { permission: 'reject' })
  assert.equal(adapter.bindingKey, key)
  await room.send('@a check-profile')
  await room.waitForIdle()
  assert.match((await room.getState(room.id)).messages.at(-1)!.text, /,cancelled,cancelled,cancelled,cancelled$/)
  await rt.dispose()
  const restored = create()
  try {
    const same = restored.rooms.open(room.id)
    assert.equal(restored.adapters.get(kimi).sessionId, id)
    assert.deepEqual(await state(same, kimi), reset)
    assert.equal(restored.servers().length, 0)
  } finally { await restored.dispose() }
})

test('MiniMax queues a revision until the next turn and does not deliver under an unconfirmed option', bounds, async t => {
  const { rt, room, mini, cwd, trace, create } = setup(t)
  await room.send('@b settings')
  await room.waitForIdle()
  const previous = rt.adapters.get(mini)
  const id = previous.sessionId
  const key = previous.bindingKey
  const update = await room.setPermissions(change(room, mini, 0, { permissionMode: 'auto' }))
  assert.equal(update.applyState, 'pending')
  assert.deepEqual(update.effective, { permissionMode: 'default' })
  assert.equal(update.effectiveRevision, 0)
  assert.equal(previous.bindingKey, key)
  assert.equal(trace().filter(e => e.method === 'session/set_config_option').length, 0)
  await rt.dispose()
  const next = create()
  try {
    const active = next.rooms.open(room.id)
    assert.deepEqual(await state(active, mini), update)
    writeFileSync(join(cwd, 'reject-mode'), '')
    await active.send('@b settings')
    await active.waitForIdle()
    const failed = await state(active, mini)
    assert.equal(failed.applyState, 'rejected')
    assert.deepEqual(failed.effective, update.effective)
    assert.equal(next.adapters.get(mini).bindingKey, key)
    assert.equal(active.getTasks()[0]?.state, 'deferred')
    assert.equal(trace().filter(e => e.method === 'session/prompt').length, 1)
    await active.send('@a end_turn')
    await active.waitForIdle()
    assert.equal((await active.getState(room.id)).messages.at(-1)?.text, 'hello world')
    unlinkSync(join(cwd, 'reject-mode'))
    await active.setPermissions(change(active, mini, 1, { permissionMode: 'auto' }))
    await active.waitForIdle()
    const applied = await state(active, mini)
    assert.equal(applied.configRevision, 2)
    assert.equal(applied.effectiveRevision, 2)
    assert.deepEqual(applied.effective, { permissionMode: 'auto' })
    assert.equal(next.adapters.get(mini).sessionId, id)
    assert.notEqual(next.adapters.get(mini).bindingKey, key)
    assert.equal((await active.getState(room.id)).messages.at(-1)?.text, 'mock/minimax auto')
    assert.equal(active.getTasks()[0]?.state, 'completed')
    assert.equal(trace().filter(e => e.method === 'session/prompt').length, 3)
  } finally { await next.dispose() }
  const final = create()
  try {
    assert.equal((await state(final.rooms.open(room.id), mini)).effectiveRevision, 2)
    assert.equal(final.adapters.get(mini).sessionId, id)
  } finally { await final.dispose() }
})

test('CLI changes wait for an actual successful invocation and cannot silently reuse the old option',
  { ...bounds, skip: process.platform === 'win32' }, async t => {
    const { runtime, cwd, calls } = cliWorld(t)
    const room = runtime.rooms.create({ name: 'Flags', cwd, members: [
      { handle: 'dev', kind: 'codex', transport: 'cli', permission: 'read-only' },
      { handle: 'k', kind: 'kimi', transport: 'cli' },
    ] })
    const [dev, k] = room.getSessions().map(s => s.memberId) as [string, string]
    await assert.rejects(room.setPermissions(change(room, k, 0, { permission: 'reject' })), /unsupported-permission/)
    await room.send('@dev first')
    await room.waitForIdle()
    const old = runtime.adapters.get(dev).bindingKey
    const pending = await room.setPermissions(change(room, dev, 0, { sandbox: 'workspace-write' }))
    assert.equal(pending.applyState, 'pending')
    assert.deepEqual(pending.effective, { sandbox: 'read-only' })
    assert.equal(calls().length, 1)
    await room.send('@dev nonzero')
    await room.waitForIdle()
    assert.equal((await state(room, dev)).applyState, 'unknown')
    assert.deepEqual((await state(room, dev)).effective, pending.effective)
    await room.send('@dev after')
    await room.waitForIdle()
    assert.equal(calls().length, 2)
    assert(calls()[1]!.args.includes('workspace-write'))
    assert.equal(room.getTasks().at(-1)?.state, 'deferred')
    const snapshot = JSON.parse(readFileSync(join(cwd, 'runtime-v2.json'), 'utf8'))
    assert.equal(snapshot.rooms[0].members[0].binding.bindingKey, old)
    assert.equal(runtime.adapters.get(dev).bindingKey, old)
    await room.setPermissions(change(room, dev, 1))
    await room.waitForIdle()
    assert.equal(calls().length, 3)
    assert(!calls()[2]!.args.includes('--sandbox'))
    const final = await state(room, dev)
    assert.equal(final.applyState, 'applied')
    assert.deepEqual(final.effective, {})
    assert.equal(final.effectiveRevision, 2)
  })

test('a late configuration response cannot reattach a removed member or overwrite another member', bounds, async t => {
  const { rt, room, kimi } = setup(t)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let started = false
  const adapter = rt.adapters.get(kimi)
  adapter.applyPermissions = async update => {
    started = true
    await gate
    return { memberId: kimi, configRevision: update.configRevision, effective: update.values }
  }
  const request = room.setPermissions(change(room, kimi, 0, { permission: 'allow' }))
  await wait(10)
  assert(started)
  await assert.rejects(room.setPermissions(change(room, kimi, 0, { permission: 'allow' })), /stale-configuration/)
  await assert.rejects(room.setPermissions(change(room, kimi, 1)), /member-busy/)
  await room.removeMember(kimi)
  const fresh = room.addMember(a)
  release()
  await assert.rejects(request, /unknown-member/)
  assert.deepEqual((await state(room, fresh.id)).effective, { permission: 'reject' })
  assert.deepEqual(rt.servers(), [])
})

test('mismatched permission receipts leave the last confirmed option and block dispatch', bounds, async t => {
  const { rt, room, kimi } = setup(t)
  rt.adapters.get(kimi).applyPermissions = async update => ({
    memberId: kimi, configRevision: update.configRevision - 1, effective: update.values,
  })
  const result = await room.setPermissions(change(room, kimi, 0, { permission: 'allow' }))
  assert.equal(result.applyState, 'unknown')
  assert.equal(result.effectiveRevision, 0)
  assert.equal(result.error, 'confirmation-unavailable')
  await room.send('@a end_turn')
  await room.waitForIdle()
  assert.equal(room.getTasks()[0]?.state, 'deferred')
  assert(await room.cancel(room.getTasks()[0]!.taskId))
  assert.equal(room.getTasks()[0]?.state, 'cancelled')
  assert.deepEqual(rt.servers(), [])
})

test('superseded pending revisions persist once and cannot change the peer or create a probe', bounds, async t => {
  const { room, rt, mini, kimi, trace } = setup(t)
  const first = change(room, mini, 0, { permissionMode: 'auto' })
  const second = change(room, mini, 1, { permissionMode: 'default' })
  const old = await state(room, kimi)
  await room.setPermissions(first)
  const latest = await room.setPermissions(second)
  assert.equal(latest.configRevision, 2)
  await assert.rejects(room.setPermissions(first), /stale-configuration/)
  assert.deepEqual(rt.servers(), [])
  assert.deepEqual(trace(), [])
  await room.send('@b settings')
  await room.waitForIdle()
  const confirmed = await state(room, mini)
  assert.equal(confirmed.effectiveRevision, 2)
  assert.deepEqual(confirmed.effective, { permissionMode: 'default' })
  assert.equal(trace().filter(e => e.method === 'session/new').length, 1)
  assert.equal(trace().filter(e => e.method === 'session/prompt').length, 1)
  assert.equal(trace().some(e => e.params?.value === 'auto'), false)
  assert.deepEqual(await state(room, kimi), old)
})

test('cancelling pending work during configuration prevents submission even after confirmation', bounds, async t => {
  const { room, rt, mini, trace } = setup(t)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const adapter = rt.adapters.get(mini)
  const apply = adapter.applyPermissions!.bind(adapter)
  adapter.applyPermissions = async input => {
    await gate
    return apply(input)
  }
  await room.setPermissions(change(room, mini, 0, { permissionMode: 'auto' }))
  await room.send('@b settings')
  const queued = room.getTasks()[0]!
  assert.equal(queued.executionId, null)
  assert(await room.cancel(queued.taskId))
  release()
  await room.waitForIdle()
  assert.equal(trace().some(e => e.method === 'session/prompt'), false)
  assert.equal(room.getTasks()[0]?.state, 'cancelled')
  await room.send('@b settings')
  await room.waitForIdle()
  assert.equal(trace().filter(e => e.method === 'session/prompt').length, 1)
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'mock/minimax auto')
})

test('an immediate policy submitted before the first session binding applies without waiting for the turn', bounds, async t => {
  const { room, kimi, rt } = setup(t)
  const applied = new Promise<void>(resolve => {
    room.subscribe(room.id, event => {
      if (event.type === 'member' && event.member.id === kimi && event.member.permissions?.effectiveRevision === 1) resolve()
    })
  })
  await room.send('@a hang')
  assert.equal(rt.adapters.get(kimi).sessionId, undefined)
  await room.setPermissions(change(room, kimi, 0, { permission: 'read-only' }))
  await applied
  assert.equal(room.getTasks()[0]?.state, 'running')
  assert.deepEqual((await state(room, kimi)).effective, { permission: 'read-only' })
  assert(await room.cancel(room.getTasks()[0]!.taskId))
  await room.waitForIdle()
})
