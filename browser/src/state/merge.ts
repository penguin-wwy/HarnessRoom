/** Pure feed projection. Every rule here is unit-testable without a DOM or a host. */
import type { Snapshot as FeedSnapshot } from '../../../contracts/room-ui/v2.js'
import type { FeedDelivery, FeedEvent, FeedMessage, FeedState } from '../types.js'
export type { FeedSnapshot }

/** Characters kept from a streaming draft. */
export const DRAFT_LIMIT = 4000

export function emptyFeed(): FeedState {
  return { roomId: null, room: null, members: [], messages: [], deliveries: [], cursor: 0, connected: false }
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
  return {
    roomId: snapshot.room.id,
    ...(snapshot.serverTime !== undefined && { serverTime: snapshot.serverTime }),
    ...(snapshot.streamId && { streamId: snapshot.streamId }),
    ...(snapshot.capabilities && { allowed: snapshot.capabilities.actions }),
    ...(snapshot.capabilities?.continueQueue && {continueQueue:true as const}),
    ...(snapshot.capabilities?.sendReceipts && {sendReceipts:true as const}),
    ...(snapshot.capabilities?.singleRound === true && { singleRound: true as const }),
    ...(snapshot.capabilities?.orchestration && snapshot.room.contextMode !== 'direct' &&
      snapshot.orchestration && { orchestration: snapshot.orchestration }),
    room: snapshot.room,
    members: [...snapshot.members],
    messages: [...snapshot.messages].sort(bySeq),
    deliveries: [...snapshot.deliveries],
    cursor: snapshot.cursor,
    connected: previous.connected,
  }
}

/** A draft only grows while its own execution is running. */
function acceptsDelta(entry: FeedDelivery, event: Extract<FeedEvent, { type: 'delta' }>): boolean {
  return entry.id === event.deliveryId && entry.state === 'running' && entry.executionId === event.executionId
}

export function applyEvent(state: FeedState, event: FeedEvent): FeedState {
  const cursor = Math.max(state.cursor, event.cursor)
  switch (event.type) {
    case 'orchestration':
      return state.orchestration && event.orchestration.revision >= state.orchestration.revision
        ? { ...state, cursor, orchestration: event.orchestration } : { ...state, cursor }
    case 'coordination-preview':
      return state.orchestration?.requests.some(r => r.id === event.requestId && r.state === 'running')
        ? { ...state, cursor, orchestration: { ...state.orchestration, preview: event.text.slice(-DRAFT_LIMIT) } }
        : { ...state, cursor }
    case 'message':
      return { ...state, cursor, messages: upsert(state.messages, event.message).sort(bySeq) }
    case 'delivery':
      return { ...state, cursor, deliveries: upsert(state.deliveries, event.delivery) }
    case 'member':
      return { ...state, cursor, members: upsert(state.members, event.member) }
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
