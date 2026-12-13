/** F3.3 merge rules: drafts follow their own execution, messages dedupe, labels stay per reply. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyEvent, applySnapshot, emptyFeed, DRAFT_LIMIT } from '../../browser/src/state/merge.js'
import { initialStream, streamReducer } from '../../browser/src/state/stream.js'
import type { DeliveryV2, Member, RoomEventV1, RoomEventV2 } from '../../browser/src/types.js'
import type { Snapshot as SnapshotV1 } from '../../contracts/room-ui/v1.js'
import type { Snapshot as SnapshotV2 } from '../../contracts/room-ui/v2.js'
import { delivery, member, message } from './fakes.js'

const roomV2 = { id: 'room-1', name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: 1, createdAt: new Date(0).toISOString() } as const
const roomV1 = { id: 'room-1', name: 'Compiler', policy: 'mention-only', cwd: '/example', nextSeq: 1, createdAt: new Date(0).toISOString() } as const

/** The single delivery of a v2 feed, typed with its v2 fields. */
function only(state: { deliveries: readonly unknown[] }): DeliveryV2 {
  return state.deliveries[0] as DeliveryV2
}

function snapshot(extra: Partial<SnapshotV2> = {}): SnapshotV2 {
  return { room: roomV2, members: [member('m1')], messages: [], deliveries: [], cursor: 0, ...extra }
}

type Body = { type: 'message'; message: ReturnType<typeof message> } | { type: 'delivery'; delivery: DeliveryV2 }
  | { type: 'member'; member: Member } | { type: 'delta'; deliveryId: string; executionId: string; text: string }

function event(cursor: number, body: Body): RoomEventV2 {
  return { version: 2, roomId: 'room-1', cursor, ...body } as RoomEventV2
}

test('a draft grows only for its own running execution, and a retry keeps the task with a new execution', () => {
  let state = applySnapshot(emptyFeed(2), snapshot({ deliveries: [delivery('d1', { state: 'running', executionId: 'exec-1' })], cursor: 3 }))
  state = applyEvent(state, event(4, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'old ' }))
  assert.equal(only(state).partial, 'old ')

  state = applyEvent(state, event(5, { type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-2' }) }))
  assert.equal(state.deliveries.length, 1)
  assert.equal(only(state).id, 'd1')
  assert.equal(only(state).executionId, 'exec-2')
  assert.equal(only(state).partial, '')

  // The old execution's late text is consumed, not appended to the new draft.
  state = applyEvent(state, event(6, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'LATE' }))
  assert.equal(only(state).partial, '')
  assert.equal(state.cursor, 6)
  state = applyEvent(state, event(7, { type: 'delta', deliveryId: 'd1', executionId: 'exec-2', text: 'new' }))
  assert.equal(only(state).partial, 'new')
})

test('a full delivery replaces the draft, a terminal delivery leaves none, and the tail stays bounded', () => {
  let state = applySnapshot(emptyFeed(2), snapshot({ deliveries: [delivery('d1', { state: 'running', executionId: 'exec-1' })], cursor: 1 }))
  state = applyEvent(state, event(2, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'a' }))
  state = applyEvent(state, event(3, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'b' }))
  assert.equal(only(state).partial, 'ab')
  state = applyEvent(state, event(4, { type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1', partial: 'replaced' }) }))
  assert.equal(only(state).partial, 'replaced')
  state = applyEvent(state, event(5, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'x'.repeat(DRAFT_LIMIT + 50) }))
  assert.equal(only(state).partial.length, DRAFT_LIMIT)

  state = applyEvent(state, event(6, { type: 'delivery', delivery: delivery('d1', { state: 'failed', executionId: 'exec-1', error: 'backend_failure' }) }))
  assert.equal(only(state).state, 'failed')
  assert.equal(only(state).partial, '')
  const before = only(state).partial
  state = applyEvent(state, event(7, { type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'ignored' }))
  assert.equal(only(state).partial, before)
})

test('messages upsert by id, stay ordered by seq, and a duplicate event changes nothing', () => {
  let state = applySnapshot(emptyFeed(2), snapshot({ cursor: 0 }))
  state = applyEvent(state, event(1, { type: 'message', message: message('msg-2', 2) }))
  state = applyEvent(state, event(2, { type: 'message', message: message('msg-1', 1) }))
  assert.deepEqual(state.messages.map(entry => entry.id), ['msg-1', 'msg-2'])
  state = applyEvent(state, event(3, { type: 'message', message: message('msg-2', 2, { text: 'edited' }) }))
  assert.deepEqual(state.messages.map(entry => entry.id), ['msg-1', 'msg-2'])
  assert.equal(state.messages[1]?.text, 'edited')
  const again = applyEvent(state, event(3, { type: 'message', message: message('msg-2', 2, { text: 'edited' }) }))
  assert.deepEqual(again, state)
})

test('v1 member events patch fields and v2 member events replace the member', () => {
  const v1: SnapshotV1 = {
    rooms: [roomV1], room: roomV1, members: [member('m1', { modelInfo: { model: 'A', reasoningEffort: null, source: 'reported' } })],
    messages: [], deliveries: [],
  }
  let state = applySnapshot(emptyFeed(1), v1)
  assert.equal(state.protocol, 1)
  const patch: RoomEventV1 = { version: 1, roomId: 'room-1', type: 'member', memberId: 'm1', status: 'running', lastError: null }
  state = applyEvent(state, patch)
  assert.equal(state.members[0]?.status, 'running')
  assert.equal(state.members[0]?.modelInfo, null, 'an absent v1 label clears the previous one')

  let v2 = applySnapshot(emptyFeed(2), snapshot({ members: [member('m1'), member('m2')], cursor: 0 }))
  v2 = applyEvent(v2, event(1, { type: 'member', member: member('m1', { status: 'running', role: 'changed' }) }))
  assert.equal(v2.members[0]?.role, 'changed')
  assert.equal(v2.members.length, 2)
  v2 = applyEvent(v2, event(2, { type: 'member', member: member('m3') }))
  assert.deepEqual(v2.members.map(entry => entry.id), ['m1', 'm2', 'm3'])
})

test('an event or snapshot for another room never enters the stream', () => {
  let stream = initialStream(2)
  stream = streamReducer(stream, { type: 'snapshot', snapshot: snapshot({ cursor: 4 }) })
  const foreign = { ...event(5, { type: 'message', message: message('msg-9', 9) }), roomId: 'room-2' } as RoomEventV2
  const afterEvent = streamReducer(stream, { type: 'event', event: foreign })
  assert.deepEqual(afterEvent, stream)
  const afterSnapshot = streamReducer(stream, { type: 'snapshot', snapshot: { ...snapshot({ cursor: 9 }), room: { ...roomV2, id: 'room-2' } } })
  assert.deepEqual(afterSnapshot, stream)
})
