import test from 'node:test'
import assert from 'node:assert/strict'
import type { Room, Snapshot } from '../../contracts/room-ui/v2.js'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { snapshotView } from '../../src/integrations/dsh/http.js'
import { mountHost } from './mount.js'

const endpoint = '/v2/room/history-policy'

test('full room settings are owner-only, versioned and shared by the room snapshot, SSE and history', async t => {
  const { request, plugin, fake, dir } = await mountHost(t)
  const create = await request('POST', '/v2/room', { name: 'limits', cwd: dir, contextMode: 'full', historyPolicy: { maxCharacters: 20 } })
  const room = create.payload.room as Room
  assert.equal(create.status, 200)
  assert.deepEqual(room.historyPolicy, { maxCharacters: 20 })
  assert.equal(room.historyRevision, 0)
  const feed = await request('GET', '/v2/events?room=' + room.id)
  t.after(() => feed.close())
  const update = { room: room.id, expectedRevision: 0, historyPolicy: { maxMessages: 10 } }
  const admin = new RoomApplication(plugin.runtime)
  await assert.rejects(admin.setHistoryPolicy({ agent: {} }, update), /forbidden/)
  assert.equal((await request('POST', endpoint, update, '203.0.113.1')).status, 403)
  assert.equal((await request('POST', endpoint, update, '127.0.0.1', {})).status, 401)
  assert.equal((await request('POST', endpoint + '?room=x', update)).status, 400)
  assert.equal((await request('POST', endpoint, { ...update, room: 'unknown' })).status, 404)
  for (const change of [
    { historyPolicy: null }, { historyPolicy: { maxCharacters: 0 } }, { expectedRevision: -1 },
    { historyPolicy: { maxMessages: '88' } }, { historyPolicy: { maxMessages: 1, unsafe: 'PRIVATE' } },
    { contextMode: 'direct' }, { expectedRevision: undefined }, { historyPolicy: undefined },
  ]) {
    const result = await request('POST', endpoint, { ...update, ...change })
    assert.equal(result.status, 400)
    assert.doesNotMatch(JSON.stringify(result.payload), /PRIVATE/)
  }
  assert.equal(feed.events.length, 0)
  const result = await request('POST', endpoint, update)
  assert.deepEqual(result.payload, { ok: true, version: 2, historyPolicy: update.historyPolicy, historyRevision: 1 })
  assert.equal((await request('POST', endpoint, update)).status, 409)
  assert.equal(feed.events.length, 1)
  assert.equal(feed.events[0]?.type, 'invalidate')
  const state = (await request('GET', '/v2/state?room=' + room.id)).payload as unknown as Snapshot
  assert.equal(state.cursor, feed.events[0]?.cursor)
  assert.equal(state.room.historyRevision, 1)
  assert.deepEqual(state.room.historyPolicy, update.historyPolicy)
  const timeline = await admin.getTimeline({ room: room.id })
  assert.equal(timeline.items.filter(row => row.kind === 'room.history-policy').length, 1)
  const reset = await request('POST', endpoint, { ...update, expectedRevision: 1, historyPolicy: {} })
  assert.deepEqual(reset.payload.historyPolicy, {})
  assert.equal(fake.dsh.followups, 0)
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('a capped full history marks the delivery, preserving the original messages and the complete current request', async t => {
  const { request, plugin, dir, fake } = await mountHost(t)
  const created = await request('POST', '/v2/room', { name: 'limits', cwd: dir, contextMode: 'full', historyPolicy: { maxCharacters: 4 } })
  const room = (created.payload.room as Room).id
  for (const name of ['A', 'B']) {
    assert.equal((await request('POST', '/v2/member', { room, name, kind: 'dsh' })).status, 200)
  }
  const feed = await request('GET', '/v2/events?room=' + room)
  t.after(() => feed.close())
  const live = plugin.runtime.rooms.open(room)
  await live.send('@a information')
  await live.waitForIdle()
  await live.send('@b current request')
  await live.waitForIdle()
  const state = (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  assert.equal(state.messages[1]?.text, 'native reply')
  assert.equal(state.deliveries[1]?.historyTruncated, true)
  assert.equal(state.deliveries[0]?.historyTruncated, undefined)
  assert(feed.events.some(e => e.type === 'delivery' && e.delivery.historyTruncated))
  assert.match(fake.dsh.inputs[1]!, /"text":"eply","truncated":true/)
  assert.match(fake.dsh.inputs[1]!, /current request$/)
  assert.doesNotMatch(fake.dsh.inputs[1]!, /information|native reply/)
})

test('direct and group rooms reject limits, and unsupported policy fields never cross the public boundary', async t => {
  const { request } = await mountHost(t)
  for (const contextMode of ['group', 'direct'] as const) {
    const input = { name: contextMode, contextMode }
    const historyPolicy = { maxMessages: 1 }
    assert.equal((await request('POST', '/v2/room', { ...input, historyPolicy })).status, 400)
    const room = (await request('POST', '/v2/room', input)).payload.room as Room
    assert.equal(room.historyPolicy, undefined)
    const result = await request('POST', endpoint, { room: room.id, expectedRevision: 0, historyPolicy })
    assert.equal(result.payload.code, 'invalid-history-policy')
  }
  assert.doesNotMatch(JSON.stringify(snapshotView({ room: {
    contextMode: 'full', historyPolicy: { maxMessages: 1, token: 'PRIVATE' }, historyRevision: 1,
  } })), /PRIVATE|historyPolicy/)
})
