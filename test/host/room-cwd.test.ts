import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Member, Room, Snapshot } from '../../contracts/room-ui/v2.js'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { mountHost } from './mount.js'

const endpoint = '/v2/room/cwd'

test('only the owner can change an existing room directory and invalid edits leave the room untouched', async t => {
  const { request, plugin, dir } = await mountHost(t)
  const old = join(dir, 'old-missing')
  const { id: room } = (await request('POST', '/v2/room', { name: 'Old', cwd: old })).payload.room as Room
  const admin = new RoomApplication(plugin.runtime)
  const feed = await request('GET', '/v2/events?room=' + room)
  t.after(() => feed.close())
  const edit = { room, expectedCwd: old, cwd: dir }
  await assert.rejects(admin.setRoomCwd({ agent: {} }, edit), /forbidden/)
  assert.equal((await request('POST', endpoint, edit, '203.0.113.1')).status, 403)
  assert.equal((await request('POST', endpoint, edit, '127.0.0.1', {})).status, 401)
  assert.equal((await request('POST', endpoint + '?cwd=x', edit)).status, 400)
  assert.equal((await request('POST', endpoint, { ...edit, room: 'unknown' })).status, 404)
  const file = join(dir, 'PRIVATE-file')
  const missing = join(dir, 'PRIVATE-missing')
  writeFileSync(file, 'not a directory')
  for (const change of [{ cwd: '' }, { cwd: '  ' }, { cwd: './somewhere' }, { cwd: dir + '\0' },
    { cwd: '/' + 'a'.repeat(4096) }, { expectedCwd: undefined }, { cwd: null }, { members: [] }, { cwd: file }, { cwd: missing }]) {
    const result = await request('POST', endpoint, { ...edit, ...change })
    assert.equal(result.status, 400)
    assert.equal(result.payload.code, change.cwd === missing || change.cwd === file ? 'workspace-unavailable' : 'invalid-workspace')
    assert.doesNotMatch(JSON.stringify(result.payload), /PRIVATE/)
  }
  assert.equal(existsSync(missing), false)
  assert.equal(plugin.runtime.rooms.modelScope(room).cwd, old)
  assert.equal(feed.events.length, 0)
  assert.equal((await request('POST', endpoint, edit)).status, 200)
  assert.equal((await request('POST', endpoint, edit)).status, 409)
  assert.equal((await request('POST', endpoint, { ...edit, expectedCwd: dir })).status, 200)
  assert.deepEqual(feed.events.map(e => e.type), ['invalidate'])
  assert.doesNotMatch(JSON.stringify(feed.events), /old-missing/)
  const timeline = await admin.getTimeline({ room })
  assert.equal(timeline.items.filter(row => row.kind === 'room.cwd').length, 1)
  assert.doesNotMatch(JSON.stringify(timeline.items), /old-missing/)
})

test('a SQLite workspace edit preserves messages, deliveries, native sessions, overrides and unstarted members', async t => {
  const { request, plugin, fake, dir } = await mountHost(t)
  const { rooms, adapters } = plugin.runtime
  const project = join(dir, '项目 B')
  const docs = join(dir, 'PRIVATE-docs')
  mkdirSync(project)
  mkdirSync(docs)
  const created = await request('POST', '/v2/room', { name: 'Project', cwd: dir,
    contextMode: 'full', historyPolicy: { maxMessages: 7 } })
  const { id: room } = created.payload.room as Room
  const add = async (name: string, cwd?: string) => {
    const result = await request('POST', '/v2/member', { room, name, kind: 'dsh', cwd })
    assert.equal(result.status, 200)
    return (result.payload.member as Member).id
  }
  const dev = await add('dev')
  const writer = await add('writer', docs)
  const idle = await add('idle')
  const first = rooms.open(room)
  await first.send('@dev @writer original')
  await first.waitForIdle()
  const state = async () => (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  const before = await state()
  const sessions = () => [adapters.get(dev).sessionId, adapters.get(writer).sessionId]
  const original = sessions()
  assert.ok(original.every(Boolean))
  const oldIdle = adapters.get(idle)
  const result = await request('POST', endpoint, { room, cwd: '  ' + project + '  ', expectedCwd: dir })
  assert.deepEqual(result.payload, { ok: true, version: 2, cwd: project })
  const after = await state()
  assert.deepEqual(after.room, { ...before.room, cwd: project })
  assert.deepEqual(after.messages, before.messages)
  assert.deepEqual(after.deliveries, before.deliveries)
  assert.deepEqual(after.members, before.members)
  assert.equal(adapters.get(idle), oldIdle)
  assert.doesNotMatch(JSON.stringify(after), /PRIVATE-docs/)
  assert.deepEqual(sessions(), original)
  assert.equal(fake.dsh.creates, 2)
  assert.equal(fake.dsh.disposes, 0)
  await rooms.close(room)
  const reopened = rooms.open(room)
  const restored = await state()
  assert.deepEqual(restored.messages, before.messages)
  assert.deepEqual(restored.room, after.room)
  assert.equal(rooms.modelScope(room, dev).cwd, dir)
  assert.equal(rooms.modelScope(room, writer).cwd, docs)
  assert.equal(rooms.modelScope(room, idle).cwd, dir)
  const stale = await request('POST', '/v2/member', { room, kind: 'dsh', name: 'new', expectedCwd: dir })
  assert.equal(stale.status, 409)
  assert.equal(stale.payload.code, 'stale-configuration')
  assert.equal(rooms.modelScope(room, await add('new')).cwd, project)
  assert.equal(rooms.modelScope(room, await add('custom', docs)).cwd, docs)
  await reopened.send('@dev @writer @idle @new continue')
  await reopened.waitForIdle()
  assert.deepEqual(sessions(), original)
  assert.equal(fake.dsh.resumes, 2)
  assert.equal(fake.dsh.creates, 4)
  assert.equal(fake.dsh.followups, 6)
})
