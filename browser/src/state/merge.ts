/** Pure feed projection. Every rule here is unit-testable without a DOM or a host. */
import type { Snapshot as SnapshotV1 } from '../../../contracts/room-ui/v1.js'
import type { Snapshot as SnapshotV2 } from '../../../contracts/room-ui/v2.js'
import type { FeedDelivery, FeedEvent, FeedMessage, FeedState, Member, Protocol } from '../types.js'

export type FeedSnapshot = SnapshotV1 | SnapshotV2

/** Characters kept from a streaming draft. */
export const DRAFT_LIMIT = 4000

export function emptyFeed(protocol: Protocol): FeedState {
  return { roomId: null, protocol, room: null, members: [], messages: [], deliveries: [], cursor: 0, connected: false }
}

function bySeq(left: FeedMessage, right: FeedMessage): number {
  return left.seq - right.seq
}

function upsert<T extends { id: string }>(list: readonly T[], item: T): T[] {
  const index = list.findIndex(entry => entry.id === item.id)
  if (index < 0) return [...list, item]
  const next = [...list]
  next[index] = item
  return next
}

/** A snapshot is authoritative for the room's content. Connection state is local. */
export function applySnapshot(previous: FeedState, snapshot: FeedSnapshot): FeedState {
  const v2 = 'cursor' in snapshot
  return {
    roomId: snapshot.room?.id ?? null,
    protocol: v2 ? 2 : 1,
    room: snapshot.room,
    members: [...snapshot.members],
    messages: [...snapshot.messages].sort(bySeq),
    deliveries: [...snapshot.deliveries],
    cursor: v2 ? snapshot.cursor : 0,
    connected: previous.connected,
  }
}

/** A draft only grows while its own execution is running. */
function acceptsDelta(entry: FeedDelivery, event: { deliveryId: string }): boolean {
  if (entry.id !== event.deliveryId || entry.state !== 'running') return false
  if (!('executionId' in event)) return true
  return 'executionId' in entry && entry.executionId === event.executionId
}

function applyMember(members: readonly Member[], event: Extract<FeedEvent, { type: 'member' }>): Member[] {
  if ('member' in event) return upsert(members, event.member)
  // v1 sends partial fields; an absent model label clears the previous one.
  return members.map(entry => entry.id === event.memberId
    ? { ...entry, status: event.status, lastError: event.lastError ?? null, modelInfo: event.modelInfo ?? null }
    : entry)
}

export function applyEvent(state: FeedState, event: FeedEvent): FeedState {
  const cursor = 'cursor' in event ? Math.max(state.cursor, event.cursor) : state.cursor
  switch (event.type) {
    case 'message':
      return { ...state, cursor, messages: upsert(state.messages, event.message).sort(bySeq) }
    case 'delivery':
      return { ...state, cursor, deliveries: upsert(state.deliveries, event.delivery) }
    case 'member':
      return { ...state, cursor, members: applyMember(state.members, event) }
    case 'delta':
      return {
        ...state,
        cursor,
        deliveries: state.deliveries.map(entry => acceptsDelta(entry, event)
          ? { ...entry, partial: `${entry.partial}${event.text}`.slice(-DRAFT_LIMIT) }
          : entry),
      }
    default:
      return { ...state, cursor }
  }
}
