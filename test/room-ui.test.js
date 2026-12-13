import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createMockRoomHost } from '../contracts/room-ui/mock.js'
import { scenarios } from '../contracts/room-ui/scenarios.js'
import { createHub } from '../src/hub.js'
import { createStore } from '../src/store.js'
import { API_PREFIX, createRoomRoute } from '../src/routes.js'
import { waitUntil } from './helpers.js'

function assertSnapshot(state) {
  assert.equal(state.version, 1)
  assert.equal(state.ok, true)
  assert.ok(Array.isArray(state.rooms))
  if (state.room) assert.ok(state.rooms.some(r => r.id === state.room.id))
  else assert.deepEqual([...state.messages, ...state.members, ...state.deliveries], [])
  for (const member of state.members) {
    assert.equal(member.roomId, state.room.id)
    assert.ok(['idle', 'running', 'error'].includes(member.status))
    assert.ok(member.adapter.kind)
    for (const key of ['command', 'env', 'home', 'sessionId', 'args']) {
      assert.equal(key in member.adapter, false)
    }
  }
  for (const [i, m] of state.messages.entries()) {
    assert.ok(m.seq > (state.messages[i - 1]?.seq ?? 0))
    assert.ok(Number.isFinite(Date.parse(m.createdAt)))
    assert.ok(Array.isArray(m.mentions))
  }
  for (const d of state.deliveries) {
    assert.equal(d.roomId, state.room.id)
    assert.ok(['accepted', 'running', 'replied', 'failed', 'cancelled'].includes(d.state))
    assert.equal(typeof d.partial, 'string')
  }
}

// Check the observable projection a consumer can rebuild from the same SSE stream.
function assertReplay({ initial, events, final }) {
  assertSnapshot(initial)
  assertSnapshot(final)
  const messages = new Map(initial.messages.map(m => [m.id, m]))
  const receipts = new Map()
  const statuses = new Map(initial.members.map(m => [m.id, m.status]))
  for (const e of events) {
    assert.equal(e.version, 1)
    assert.equal(e.roomId, initial.room.id)
    switch (e.type) {
      case 'message': messages.set(e.message.id, e.message); break
      case 'delivery': receipts.set(e.delivery.id, { ...e.delivery }); break
      case 'member': statuses.set(e.memberId, e.status); break
      case 'delta': {
        const d = receipts.get(e.deliveryId)
        assert.equal(d.state, 'running')
        d.partial = (d.partial + e.text).slice(-4000)
        break
      }
      default: assert.fail(e.type)
    }
  }
  assert.deepEqual([...messages.values()], final.messages)
  assert.deepEqual([...receipts.values()].sort(byId), [...final.deliveries].sort(byId))
  for (const member of final.members) assert.equal(statuses.get(member.id), member.status)
}
const byId = (a, b) => a.id.localeCompare(b.id)

test('portable mock scenarios are deterministic and can be replayed from JSON', async () => {
  const examples = await scenarios()
  assert.deepEqual(examples, await scenarios())
  assertSnapshot(examples.empty)
  assert.equal(examples.empty.room, null)
  for (const name of ['streaming', 'multiple', 'failed', 'cancelled']) {
    assertReplay(JSON.parse(JSON.stringify(examples[name])))
  }
  assert.equal(examples.multiple.final.deliveries.length, 2)
  assert.ok(examples.streaming.events.some(e => e.type === 'delta'))
  assert.equal(examples.failed.final.deliveries[0].state, 'failed')
  assert.equal(examples.cancelled.final.deliveries[0].partial, '')
  assert.equal(examples.cancelled.final.messages.length, 1)
})

test('mock subscriptions isolate rooms, survive removal and detach cleanly', async () => {
  const host = createMockRoomHost({ empty: true })
  const { room: { id: room } } = await host.createRoom({ name: 'Test' })
  const { member } = await host.addMember({ room, kind: 'kimi', name: 'Alpha' })
  await assert.rejects(host.addMember({ room, kind: 'kimi', name: 'Alpha' }), { code: 'rejected' })
  const events = []
  const off = host.subscribe(room, e => events.push(e), connected => assert.ok(connected))
  const other = await host.createRoom({ name: 'Other' })
  await host.say({ room: other.room.id, text: 'quiet' })
  assert.equal(events.length, 0)
  const { message } = await host.say({ room, text: '@alpha hello' })
  host.advance()
  await host.removeMember({ room, member: member.id })
  while (host.advance()) { /* discarded */ }
  assert.equal((await host.getState(room)).deliveries[0].state, 'cancelled')
  assert.deepEqual((await host.getHistory(room, message.seq)).messages, [])
  off()
  off()
  const count = events.length
  await host.say({ room, text: 'no listener' })
  assert.equal(events.length, count)
  host.subscribe(room, e => events.push(e), () => {})
  await host.removeRoom({ room })
  assert.deepEqual(events.at(-1), { type: 'room-removed', version: 1, roomId: room })
  assert.equal((await host.getState(room)).room, null)
})

test('real HTTP and SSE conform to the same room view and omit private adapter settings', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ui-contract-'))
  const store = createStore(dir)
  const hub = createHub({ store, adapters: {
    async run({ onDelta, onReplace }) {
      onDelta('draft')
      onReplace('OK')
      return { text: 'OK', sessionId: 'PRIVATE_THREAD' }
    },
  } })
  const route = createRoomRoute(hub, store)
  const events = []
  t.after(() => {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  })
  async function call(path, body) {
    const req = Object.assign(new EventEmitter(), {
      url: API_PREFIX + path, method: body ? 'POST' : 'GET',
      headers: {}, socket: { remoteAddress: '127.0.0.1' },
    })
    let response
    const res = Object.assign(new EventEmitter(), {
      writeHead() {},
      end(text) { response = JSON.parse(text) },
      write(chunk) {
        if (chunk.startsWith('data: ')) events.push(JSON.parse(chunk.slice(6)))
        return true
      },
    })
    const pending = route.handler(req, res)
    if (body) {
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
    }
    await pending
    if (path.startsWith('/events')) t.after(() => res.emit('close'))
    else assert.equal(response.version, 1)
    return response
  }
  const { room: { id: room } } = await call('/room', { name: 'test' })
  const input = { room, name: 'Kimi', kind: 'kimi', transport: 'acp', permission: 'read-only',
    home: 'PRIVATE_HOME', command: 'PRIVATE_CMD', env: { KEY: 'PRIVATE_ENV' } }
  const added = await call('/member', input)
  assert.equal(added.member.adapter.permission, 'read-only')
  assert.equal((await call('/member', input)).ok, false)
  const initial = await call('/state?room=' + room)
  await call('/events?room=' + room)
  const { message } = await call('/say', { room, text: '@kimi hello' })
  await waitUntil(() => events.some(e => e.delivery?.state === 'replied'))
  const final = await call('/state?room=' + room)
  assertReplay({ initial, events, final })
  assert.doesNotMatch(JSON.stringify({ added, initial, events, final }), /PRIVATE_/)
  assert.equal(store.members(room)[0].adapter.sessionId, 'PRIVATE_THREAD')
  assert.deepEqual((await call('/history?room=' + room + '&since=' + message.seq)).messages, final.messages.slice(1))
  assert.equal((await call('/member/remove', { room, member: added.member.id })).removed, true)
  assert.equal((await call('/room/remove', { room })).removed, true)
  assert.deepEqual(events.at(-1), { version: 1, type: 'room-removed', roomId: room })
})

test('the member event announces the active model before the reply and historical tags stay fixed', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'room-model-tag-'))
  const store = createStore(dir)
  let n = 0
  const hub = createHub({ store, adapters: {
    async run({ onModel, context }) {
      assert.doesNotMatch(JSON.stringify(context), /reported-model|PRIVATE/)
      onModel({ model: 'reported-model-' + ++n, reasoningEffort: n === 1 ? 'high' : null, token: 'PRIVATE' })
      return { text: 'OK' }
    },
  } })
  t.after(() => {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  })
  const roomId = store.createRoom({ name: 'models' }).id
  const member = store.addMember(roomId, { name: 'Codex', kind: 'codex', transport: 'app-server', model: 'alias' })
  const events = []
  hub.subscribe(roomId, e => events.push(e))
  for (let i = 1; i <= 2; i++) {
    hub.post({ roomId, from: { kind: 'human' }, text: '@codex hello' })
    await waitUntil(() => store.messages(roomId).length === 2 * i)
  }
  const first = { model: 'reported-model-1', reasoningEffort: 'high', source: 'reported' }
  assert.deepEqual(events.find(e => e.type === 'member' && e.status === 'running' && e.modelInfo?.source === 'reported').modelInfo, first)
  assert.deepEqual(store.messages(roomId)[1].from.modelInfo, first)
  assert.deepEqual(member.modelInfo, { model: 'reported-model-2', reasoningEffort: null, source: 'reported' })
  assert.equal(member.adapter.model, 'alias')
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE/)
  await waitUntil(() => existsSync(join(dir, 'state.json')))
  const reopened = createStore(dir)
  assert.equal(reopened.members(roomId)[0].modelInfo, undefined)
  assert.deepEqual(reopened.messages(roomId)[1].from.modelInfo, first)
})
