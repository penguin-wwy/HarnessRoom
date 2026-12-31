import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { Room } from '../../contracts/room-ui/v2.js'
import { mountHost } from './mount.js'

const route = '/v2/workspace-rooms'

test('the workspace index only returns unique matches for committed room defaults, never member directories', async t => {
  const { request, plugin, fake, dir } = await mountHost(t)
  const other = join(dir, 'other')
  mkdirSync(other)
  const create = async (name: string, cwd: string) =>
    (await request('POST', '/v2/room', { name, cwd })).payload.room as Room
  const first = await create('Team', dir)
  const second = await create('Team', dir)
  await create('Missing', join(dir, 'missing'))
  await create('No match', join(dir, 'none'))
  await create('Ambiguous', join(dir, 'many'))
  await request('POST', '/v2/member', { room: first.id, name: 'dev', kind: 'dsh', cwd: other })
  await plugin.runtime.rooms.close(first.id)
  const get = fake.ctx.get
  const checked: string[] = []
  const registry = {
    async findByMainDirectory(cwd: string) {
      checked.push(cwd)
      if (cwd === dir) return [{ id: 'a' }]
      if (cwd === other) return [{ id: 'b' }]
      if (cwd.endsWith('many')) return [{ id: 'a' }, { id: 'b' }]
      if (cwd.endsWith('none')) return []
      throw new Error('directory no longer exists')
    },
    resolveByPath() { throw new Error('must not choose the first workspace') },
  }
  fake.ctx.get = name => name === 'workspaceRegistry' ? registry : get(name)
  assert.equal((await request('GET', route, undefined, '127.0.0.1', {})).status, 401)
  assert.equal((await request('GET', route, undefined, '203.0.113.1')).status, 403)
  assert.equal(checked.length, 0)
  const initial = await request('GET', route)
  const entry = (room: Room, workspaceId: string) => ({ id: room.id, name: room.name, workspaceId })
  assert.deepEqual(initial.payload, { version: 2, ok: true, rooms: initial.payload.rooms })
  assert.deepEqual(new Set(initial.payload.rooms as unknown[]), new Set([entry(second, 'a'), entry(first, 'a')]))
  assert.equal(checked.filter(cwd => cwd === dir).length, 1)
  assert(!checked.includes(other))
  assert.equal(fake.dsh.creates, 0)
  assert.equal(fake.dsh.resumes, 0)
  await request('POST', '/v2/room/cwd', { room: first.id, expectedCwd: dir, cwd: other })
  await request('POST', '/v2/room/archive', { room: second.id })
  assert.deepEqual((await request('GET', route)).payload.rooms, [entry(first, 'b')])
  assert.equal(fake.dsh.creates, 0)
})

test('older workspace registries can resolve a path and a late lookup cannot resurrect an archived room', async t => {
  const { request, fake, dir } = await mountHost(t)
  const room = (await request('POST', '/v2/room', { name: 'Old', cwd: dir })).payload.room as Room
  assert.deepEqual((await request('GET', route)).payload.rooms, [])
  const get = fake.ctx.get
  let archive = false
  const registry = {
    async resolveByPath(cwd: string) {
      assert.equal(cwd, dir)
      if (archive) await request('POST', '/v2/room/archive', { room: room.id })
      return { id: 'work' }
    },
  }
  fake.ctx.get = name => name === 'workspaceRegistry' ? registry : get(name)
  assert.deepEqual((await request('GET', route)).payload.rooms, [{ id: room.id, name: 'Old', workspaceId: 'work' }])
  archive = true
  assert.deepEqual((await request('GET', route)).payload.rooms, [])
  assert.deepEqual((await request('GET', '/v2/rooms')).payload.rooms, [])
})
