/** F3.5 merge rules as pure reducer steps: buffering, cursors, gaps and rebaseline. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { initialStream, PENDING_LIMIT, streamReducer, type StreamState } from '../../browser/src/state/stream.js'
import type { FeedEvent } from '../../browser/src/types.js'
import type { Snapshot as SnapshotV2 } from '../../contracts/room-ui/v2.js'
import { delivery, member, message } from './fakes.js'

const room = { id: 'room-1', name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: 1, createdAt: new Date(0).toISOString() } as const

function snapshot(cursor: number, extra: Partial<SnapshotV2> = {}): SnapshotV2 {
  return { room, members: [member('m1', { handle: 'kimi' })], messages: [], deliveries: [], cursor, ...extra }
}

type Body = { type: 'message'; message: ReturnType<typeof message> } | { type: 'delivery'; delivery: ReturnType<typeof delivery> }
  | { type: 'member'; member: ReturnType<typeof member> } | { type: 'delta'; deliveryId: string; executionId: string; text: string }

function at(cursor: number, body: Body): FeedEvent {
  return { version: 2, roomId: 'room-1', cursor, ...body } as FeedEvent
}

const texts = (state: StreamState): string[] => state.feed.messages.map(entry => entry.text)
const draft = (state: StreamState): string | undefined => state.feed.deliveries[0]?.partial

test('events before the first snapshot are buffered, and only a contiguous run after it is applied', () => {
  let state = initialStream()
  for (const cursor of [1, 2, 3]) state = streamReducer(state, { type: 'event', event: at(cursor, { type: 'message', message: message(`msg-${cursor}`, cursor) }) })
  assert.equal(state.ready, false)
  assert.equal(state.pending.length, 3)
  assert.deepEqual(texts(state), [])

  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(2) })
  assert.equal(state.ready, true)
  assert.deepEqual(texts(state), ['msg-3'], 'only events after the snapshot cursor are applied')
  assert.equal(state.resync, 0)
  assert.deepEqual(state.pending, [])
})

test('cursor 10, then 11, 11 again and 13: one application, one recheck, and no second application', () => {
  const running = delivery('d1', { state: 'running', executionId: 'exec-1' })
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(10, { deliveries: [running] }) })
  state = streamReducer(state, { type: 'event', event: at(11, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'a' }) })
  assert.equal(draft(state), 'a')
  const once = state
  state = streamReducer(state, { type: 'event', event: at(11, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'a' }) })
  assert.deepEqual(state, once, 'a duplicate cursor changes nothing')

  state = streamReducer(state, { type: 'event', event: at(13, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'b' }) })
  assert.equal(draft(state), 'a', 'the gap pauses appending')
  assert.equal(state.resync, 1, 'one recheck')
  assert.equal(state.pending.length, 1)

  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(12, { deliveries: [{ ...running, partial: 'a' }] }) })
  assert.equal(draft(state), 'ab')
  assert.equal(state.resync, 1)
  assert.deepEqual(state.pending, [])

  const applied = state
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(13, { deliveries: [{ ...running, partial: 'ab' }] }) })
  assert.deepEqual(state.feed, applied.feed, 'a later snapshot does not apply 13 twice')
})

test('a gap holds later events until the hole is filled, and a surviving hole asks again', () => {
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(0) })
  for (const cursor of [1, 3, 4]) state = streamReducer(state, { type: 'event', event: at(cursor, { type: 'message', message: message(`msg-${cursor}`, cursor) }) })
  assert.deepEqual(texts(state), ['msg-1'])
  assert.equal(state.pending.length, 2)
  assert.equal(state.resync, 1)

  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(2, { messages: [message('msg-1', 1)] }) })
  assert.deepEqual(texts(state), ['msg-1', 'msg-3', 'msg-4'])
  assert.equal(state.resync, 1)

  let hole = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(0) })
  for (const cursor of [2, 3]) hole = streamReducer(hole, { type: 'event', event: at(cursor, { type: 'message', message: message(`msg-${cursor}`, cursor) }) })
  hole = streamReducer(hole, { type: 'snapshot', snapshot: snapshot(0) })
  assert.equal(hole.resync, 2, 'the hole survives, so another check is due')
  assert.equal(hole.pending.length, 2)
})

test('a full buffer is dropped and reconciled', () => {
  let state = initialStream()
  for (let cursor = 1; cursor <= PENDING_LIMIT + 1; cursor += 1) {
    state = streamReducer(state, { type: 'event', event: at(cursor, { type: 'message', message: message(`msg-${cursor}`, cursor) }) })
  }
  assert.deepEqual(state.pending, [])
  assert.equal(state.resync, 1)
})

test('an older snapshot of the same epoch never rolls the feed back', () => {
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(5, { messages: [message('msg-1', 1)] }) })
  state = streamReducer(state, { type: 'event', event: at(6, { type: 'message', message: message('msg-2', 2) }) })
  const current = state
  assert.deepEqual(streamReducer(state, { type: 'snapshot', snapshot: snapshot(5, { messages: [message('msg-1', 1)] }) }), current)
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(6, { messages: [message('msg-1', 1), message('msg-2', 2)] }) })
  assert.deepEqual(texts(state), ['msg-1', 'msg-2'])
})

test('an invalidation in a gap rebases live deltas exactly once and rejects a read before the invalidation', () => {
  const running = delivery('d1', { state: 'running', executionId: 'exec-1' })
  const delta = (cursor: number, text: string) => at(cursor, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text })
  const invalidate = (cursor: number): FeedEvent =>
    ({ version: 2, roomId: room.id, cursor, type: 'invalidate', reason: 'actions' })
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(1, { deliveries: [running] }) })
  for (const event of [invalidate(3), delta(4, 'b'), delta(2, 'a'), invalidate(5), delta(6, 'c'), delta(7, 'd')]) {
    state = streamReducer(state, { type: 'event', event })
  }
  assert.equal(draft(state), 'abcd')
  const reads = state.resync
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(4) })
  assert.equal(draft(state), 'abcd')
  assert.equal(state.resync, reads + 1)
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(6, {
    room: { ...room, name: 'updated' }, deliveries: [{ ...running, partial: 'abc' }]
  }) })
  assert.equal(state.feed.room?.name, 'updated')
  assert.equal(state.feed.cursor, 7)
  assert.equal(draft(state), 'abcd')
  assert.deepEqual(state.replay, [])
  assert.equal(state.resync, reads + 1)
})

test('an outstanding refresh has a bounded replay window and cannot leak into a new connection', () => {
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(0) })
  state = streamReducer(state, { type: 'event', event: { version: 2, roomId: room.id, cursor: 1, type: 'invalidate', reason: 'roster' } })
  for (let cursor = 2; cursor <= PENDING_LIMIT + 2; cursor++) {
    state = streamReducer(state, { type: 'event', event: at(cursor, { type: 'message', message: message('m', cursor) }) })
  }
  assert.equal(state.replay.length, PENDING_LIMIT)
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(1) })
  assert.equal(state.resync, 2)
  assert.equal(state.feed.cursor, PENDING_LIMIT + 2)
  state = streamReducer(state, { type: 'connection', connected: true })
  assert.deepEqual(state.replay, [])
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(0) })
  assert.equal(state.feed.cursor, 0)
  assert.deepEqual(state.feed.messages, [])
})

test('a reconnect makes the next snapshot the baseline even when the cursor starts over', () => {
  let state = streamReducer(initialStream(), { type: 'snapshot', snapshot: snapshot(10, { messages: [message('msg-1', 1)] }) })
  state = streamReducer(state, { type: 'event', event: at(11, { type: 'message', message: message('msg-2', 2) }) })
  state = streamReducer(state, { type: 'connection', connected: false })
  assert.equal(state.feed.connected, false)
  state = streamReducer(state, { type: 'connection', connected: true })
  assert.equal(state.ready, false)
  assert.deepEqual(texts(state), ['msg-1', 'msg-2'], 'the last known state stays visible')

  state = streamReducer(state, { type: 'event', event: at(1, { type: 'message', message: message('msg-9', 1, { text: 'fresh' }) }) })
  assert.deepEqual(texts(state), ['msg-1', 'msg-2'], 'the restarted epoch buffers until its snapshot')
  state = streamReducer(state, { type: 'snapshot', snapshot: snapshot(0, { messages: [message('msg-9', 1, { text: 'fresh' })] }) })
  assert.deepEqual(texts(state), ['fresh'])
  state = streamReducer(state, { type: 'event', event: at(2, { type: 'message', message: message('msg-10', 2, { text: 'later' }) }) })
  assert.deepEqual(texts(state), ['fresh', 'later'])
})

test('identical text at different cursors both count, and a stale execution only consumes its cursor', () => {
  let state = streamReducer(initialStream(), {
    type: 'snapshot',
    snapshot: snapshot(0, { deliveries: [delivery('d1', { state: 'running', executionId: 'exec-1' })] }),
  })
  state = streamReducer(state, { type: 'event', event: at(1, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'x' }) })
  state = streamReducer(state, { type: 'event', event: at(2, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'x' }) })
  assert.equal(draft(state), 'xx')
  state = streamReducer(state, { type: 'event', event: at(3, { type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-2' }) }) })
  state = streamReducer(state, { type: 'event', event: at(4, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'old' }) })
  assert.equal(draft(state), '')
  assert.equal(state.feed.cursor, 4)
})

test('a new stream cannot inherit old emission cursors or pending controls', () => {
  let state = streamReducer(initialStream(), { type:'snapshot', snapshot:snapshot(17,{streamId:'old'}) })
  state = streamReducer(state,{type:'event',event:{...at(1,{type:'message',message:message('n',1)}),streamId:'new'}})
  assert.equal(state.ready,false)
  assert.equal(state.resync,1)
  state = streamReducer(state,{type:'snapshot',snapshot:snapshot(0,{streamId:'new'})})
  assert.equal(state.feed.cursor,1)
  assert.equal(state.feed.streamId,'new')
  state = streamReducer(state,{type:'event',event:{type:'invalidate',roomId:'room-1',version:2,streamId:'new',cursor:2,reason:'roster'}})
  assert.equal(state.resync,2)
})
