import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openRuntime, type RoomRecord } from '../src/index.js'
import { controlCommand } from '../src/standalone/controls.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const owner = { kind: 'human' } as const

test('each member keeps its creation directory and binding through repeated edits and a JSON restart', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'room-cwd-'))
  const project = join(dataDir, 'project A')
  mkdirSync(project)
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const options = { dataDir, storage: 'json' } as const
  const rt = await openRuntime(options)
  t.after(() => rt.dispose())
  const first = rt.rooms.create({ name: 'project', cwd: dataDir, mode: 'direct', members: [
    { handle: 'dev', kind: 'codex', permission: 'workspace-write', model: 'my-model' },
    { handle: 'custom', kind: 'agy', transport: 'acp', cwd: dataDir },
  ] })
  const second = rt.rooms.create({ name: 'other', cwd: dataDir, members: [{ handle: 'other', kind: 'kimi' }] })
  const read = () => (JSON.parse(readFileSync(join(dataDir, 'runtime-v2.json'), 'utf8')) as { rooms: RoomRecord[] }).rooms
  const before = read()
  const initial = before.find(r => r.room.id === first.id)!
  const [dev, custom] = initial.members
  assert.ok(dev && custom)
  const original = rt.adapters.get(dev.id)
  const oldCustom = rt.adapters.get(custom.id)
  const update = { room: first.id, expectedCwd: dataDir, cwd: project }
  await assert.rejects(rt.application.setRoomCwd({ kind: 'human', permissions: ['read'] }, update), /forbidden/)
  await assert.rejects(rt.application.setRoomCwd({ kind: 'human', roomIds: [second.id] }, update), /forbidden/)
  await assert.rejects(rt.application.setRoomCwd({ kind: 'external-agent' }, update), /forbidden/)
  assert.deepEqual(read(), before)
  await rt.application.setRoomCwd(owner, update)
  const changed = read()
  const edited = changed.find(r => r.room.id === first.id)!
  assert.deepEqual(changed.find(r => r.room.id === second.id), before.find(r => r.room.id === second.id))
  assert.deepEqual(edited.members[1], custom)
  assert.equal(rt.adapters.get(custom.id), oldCustom)
  assert.equal(rt.adapters.get(dev.id), original)
  assert.equal(dev.options.cwd, undefined)
  assert.deepEqual(edited.members[0], { ...dev, options: { ...dev.options, cwd: dataDir } })
  const later = first.addMember({ kind: 'kimi', handle: 'later' })
  assert.equal(rt.rooms.modelScope(first.id, later.id).cwd, project)
  assert.deepEqual(rt.servers(), [])
  await rt.dispose()
  const next = await openRuntime(options)
  t.after(() => next.dispose())
  const restored = next.rooms.open(first.id)
  assert.equal((await restored.getState(first.id)).room.cwd, project)
  assert.equal(next.rooms.modelScope(first.id, dev.id).cwd, dataDir)
  assert.equal(next.rooms.modelScope(first.id, custom.id).cwd, dataDir)
  assert.equal(next.adapters.get(dev.id).bindingKey, edited.members[0]?.binding?.bindingKey)
  const command = (arg: string) => controlCommand(restored, next, '/cwd', arg).then(text => JSON.parse(text))
  assert.deepEqual(await command(''), { cwd: project })
  await assert.rejects(command('./relative'), /invalid-workspace/)
  assert.deepEqual(await command(dataDir), { cwd: dataDir })
  assert.equal(next.adapters.get(dev.id).bindingKey, dev.binding?.bindingKey)
  assert.equal(next.rooms.modelScope(first.id, later.id).cwd, project)
  const newest = restored.addMember({ kind: 'agy', transport: 'acp', handle: 'new' })
  assert.equal(next.rooms.modelScope(first.id, newest.id).cwd, dataDir)
  assert.deepEqual(next.servers(), [])
})

test('active or queued work is never cancelled by an edit, and concurrent edits have one winner', async t => {
  const { rt, room, a, pending, finish, dataDir, calls, start } = await sqlRoom(t)
  const edit = { room: room.id, cwd: join(dataDir, 'next'), expectedCwd: dataDir }
  mkdirSync(edit.cwd)
  await room.send('@a first')
  await until(() => pending.has(a))
  await room.send('@a second')
  const prior = room.getSessions()
  const alternate = { ...edit, cwd: tmpdir() }
  const changes = await Promise.allSettled([room.setRoomCwd(edit), room.setRoomCwd(alternate)])
  assert.equal(changes.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(changes.find(r => r.status === 'rejected')?.reason.code, 'stale-configuration')
  const target = changes[0]?.status === 'fulfilled' ? edit.cwd : alternate.cwd
  assert.equal(rt.rooms.modelScope(room.id).cwd, target)
  assert.equal(rt.rooms.modelScope(room.id, a).cwd, dataDir)
  assert.deepEqual(room.getSessions(), prior)
  finish(a, { status: 'completed', text: 'first answered' })
  await until(() => calls.length === 2)
  finish(a, { status: 'completed', text: 'second answered' })
  await room.waitForIdle()
  const snapshot = await room.getState(room.id)
  await rt.dispose()
  const next = await start()
  const saved = await next.rooms.open(room.id).getState(room.id)
  assert.equal(saved.room.cwd, target)
  assert.deepEqual(saved.messages, snapshot.messages)
  assert.deepEqual(saved.deliveries.map(d => d.id), snapshot.deliveries.map(d => d.id))
  assert.equal(next.rooms.modelScope(room.id, a).cwd, dataDir)
  assert.equal(calls.length, 2)
})

test('an established coordinator resumes its private conversation in the original workspace', async t => {
  const f = await sqlRoom(t)
  const room = f.room.id
  const state = await f.room.getState(room)
  await f.room.orchestrate('owner', { room, streamId: state.streamId!, expectedRevision: 0, requestId: 'configure',
    action: 'configure', config: { kind: 'dsh' } })
  const query = { room, text: 'status?', requestId: 'first' }
  await f.rt.application.askCoordinator(owner, query)
  await until(() => f.calls.length === 1)
  const id = f.calls[0]!.member
  const edit = { room, expectedCwd: f.dataDir, cwd: tmpdir() }
  await f.room.setRoomCwd(edit)
  const reply = { status: 'completed' as const, text: 'OK\n\n```decision\n{"action":"reply"}\n```' }
  f.finish(id, reply)
  await f.room.waitForIdle()
  const previous = await f.room.getState(room)
  await f.rt.dispose()
  const next = await f.start()
  const restored = next.rooms.open(room)
  const current = await restored.getState(room)
  assert.equal(current.room.cwd, edit.cwd)
  assert.deepEqual(current.orchestration, previous.orchestration)
  assert.deepEqual(current.messages, previous.messages)
  await next.application.askCoordinator(owner, { ...query, requestId: 'second' })
  await until(() => f.pending.has(id))
  assert.equal(f.specs.get(id)?.cwd, f.dataDir)
  f.finish(id, reply)
  await restored.waitForIdle()
})
