/** The browser side of `/v2/*`: routes, payload and refusal codes. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHttpHostV2 } from '../../browser/src/host/http.js'

test('the v2 HTTP host calls the v2 routes, posts room and segments, and keeps refusal codes', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    const refused = String(url).includes('/v2/say')
    return {
      ok: !refused,
      status: refused ? 400 : 200,
      json: async () => refused
        ? { version: 2, ok: false, code: 'unknown-recipient', error: 'a recipient is no longer in this room' }
        : { version: 2, ok: true, room: { id: 'room-1' }, members: [], messages: [], deliveries: [], cursor: 3 },
    } as Response
  }) as unknown as typeof globalThis.fetch
  const host = createHttpHostV2({ base: 'api', fetch })

  assert.equal((await host.getState('room-1')).cursor, 3)
  assert.equal(calls[0]?.url, 'api/v2/state?room=room-1')
  await host.getHistory('room-1', 2)
  assert.equal(calls[1]?.url, 'api/v2/history?room=room-1&since=2')
  await assert.rejects(host.say({ room: 'room-1', segments: [{ to: ['ghost'], text: 'x' }] }), { code: 'unknown-recipient' })
  assert.equal(calls[2]?.url, 'api/v2/say')
  assert.equal(calls[2]?.init?.method, 'POST')
  assert.deepEqual(JSON.parse(String(calls[2]?.init?.body)), { room: 'room-1', segments: [{ to: ['ghost'], text: 'x' }] })
  const edit = { room: 'room-1', expectedCwd: '/before', cwd: '/after' }
  await host.setRoomCwd!(edit)
  assert.equal(calls[3]?.url, 'api/v2/room/cwd')
  assert.equal(calls[3]?.init?.method, 'POST')
  assert.deepEqual(JSON.parse(String(calls[3]?.init?.body)), edit)
})

test('the v2 subscription reads the SSE route and closes with the returned function', () => {
  class FakeSource {
    static last: FakeSource | undefined
    onopen: (() => void) | undefined
    onerror: (() => void) | undefined
    onmessage: ((event: { data: string }) => void) | undefined
    invalidated?: () => void
    addEventListener(name: string, listener: () => void) {
      if (name === 'models-changed') this.invalidated = listener
    }
    removeEventListener(name: string, listener: () => void) {
      if (name === 'models-changed' && listener === this.invalidated) this.invalidated = undefined
    }
    closed = false
    constructor(readonly url: string) { FakeSource.last = this }
    close() { this.closed = true }
  }
  const host = createHttpHostV2({ base: 'api', eventSource: FakeSource as unknown as typeof EventSource })
  const events: unknown[] = []
  let connected = false
  const stop = host.subscribe('room-1', event => events.push(event), value => { connected = value })
  const source = FakeSource.last!
  assert.equal(source.url, 'api/v2/events?room=room-1')
  source.onopen?.()
  assert.equal(connected, true)
  source.onmessage?.({ data: JSON.stringify({ version: 2, roomId: 'room-1', cursor: 4, type: 'delta' }) })
  source.onmessage?.({ data: 'not json' })
  source.onmessage?.({ data: JSON.stringify({ version: 1, roomId: 'room-1', type: 'delta' }) })
  source.onmessage?.({ data: JSON.stringify({ version: 2, roomId: 'other', type: 'message', cursor: 5 }) })
  assert.equal(events.length, 1, 'a malformed frame is ignored')
  let refreshes = 0
  const off = host.onModelsChanged!(() => { refreshes++ })
  source.invalidated!()
  off()
  source.invalidated!()
  assert.equal(refreshes, 1)
  assert.equal(events.length, 1, 'catalog hints are independent of the room cursor')
  source.onerror?.()
  assert.equal(connected, false)
  stop()
  assert.equal(source.closed, true)
  assert.equal(source.invalidated, undefined)
})

test('all directory and administration requests use the v2 routes and refuse older envelopes', async () => {
  const calls: Array<[string, string, unknown]> = []
  let version = 2
  const fetch: typeof globalThis.fetch = async (url, init) => {
    calls.push([String(url), init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : null])
    return Response.json({ ok: true, version, rooms: [] })
  }
  const host = createHttpHostV2({ base: 'api', fetch })
  await host.listRooms()
  await host.listBackends({ room: 'r' })
  await host.createRoom({ name: 'R', contextMode: 'direct' })
  await host.addMember({ room: 'r', name: 'Kimi', kind: 'kimi', transport: 'acp' })
  const change = { room: 'r', memberId: 'm', action: 'set', values: { permission: 'read-only' }, expectedRevision: 0 } as const
  await host.setPermissions(change)
  await host.removeMember({ room: 'r', member: 'm' })
  await host.archiveRoom({ room: 'r' })
  assert.deepEqual(calls, [
    ['api/v2/rooms', 'GET', null],
    ['api/v2/backends?room=r', 'GET', null],
    ['api/v2/room', 'POST', { name: 'R', contextMode: 'direct' }],
    ['api/v2/member', 'POST', { room: 'r', name: 'Kimi', kind: 'kimi', transport: 'acp' }],
    ['api/v2/member/permissions', 'POST', change],
    ['api/v2/member/remove', 'POST', { room: 'r', member: 'm' }],
    ['api/v2/room/archive', 'POST', { room: 'r' }],
  ])
  version = 1
  await assert.rejects(host.listRooms(), /Unsupported room response/)
  assert.equal(calls.length, 8)
})
