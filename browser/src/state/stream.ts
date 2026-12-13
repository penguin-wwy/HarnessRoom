/** Snapshot, cursor and buffering rules for one room stream. Pure reducer over one stream. */
import type { FeedEvent, FeedState, Protocol } from '../types.js'
import { applyEvent, applySnapshot, emptyFeed, type FeedSnapshot } from './merge.js'

/** v2 events held while a snapshot is pending or a gap is being reconciled. */
export const PENDING_LIMIT = 512

export interface StreamState {
  feed: FeedState
  /** A snapshot for the current room has been adopted. */
  ready: boolean
  pending: FeedEvent[]
  /** Incremented whenever the host must send a fresh snapshot. */
  resync: number
  /** v1 only: the host reported that the room no longer exists. */
  removed: boolean
}

export type StreamAction =
  | { type: 'reset'; protocol: Protocol }
  | { type: 'snapshot'; snapshot: FeedSnapshot }
  | { type: 'event'; event: FeedEvent }
  | { type: 'connection'; connected: boolean }

export function initialStream(protocol: Protocol): StreamState {
  return { feed: emptyFeed(protocol), ready: false, pending: [], resync: 0, removed: false }
}

interface Drained {
  applied: FeedEvent[]
  /** Buffered events the base does not cover yet. A non-empty list means a hole remains. */
  rest: FeedEvent[]
}

function isV2(event: FeedEvent): event is Extract<FeedEvent, { cursor: number }> {
  return 'cursor' in event
}

/** The contiguous run after a base cursor. Anything past the first hole stays buffered. */
function drain(pending: readonly FeedEvent[], base: number): Drained {
  const applied: FeedEvent[] = []
  let cursor = base
  let index = 0
  for (; index < pending.length; index += 1) {
    const event = pending[index]!
    if (!isV2(event)) continue
    if (event.cursor <= cursor) continue
    if (event.cursor !== cursor + 1) break
    applied.push(event)
    cursor = event.cursor
  }
  const rest = pending.slice(index).filter(event => isV2(event) && event.cursor > base)
  return { applied, rest }
}

function hold(state: StreamState, event: FeedEvent): StreamState {
  if (state.pending.length >= PENDING_LIMIT) return { ...state, pending: [], resync: state.resync + 1 }
  return { ...state, pending: [...state.pending, event] }
}

function adopt(state: StreamState, snapshot: FeedSnapshot): StreamState {
  let feed = applySnapshot(state.feed, snapshot)
  if (!('cursor' in snapshot)) return { ...state, feed, ready: true, pending: [] }
  const { applied, rest } = drain(state.pending, snapshot.cursor)
  for (const event of applied) feed = applyEvent(feed, event)
  return {
    ...state,
    feed,
    ready: true,
    pending: rest,
    resync: rest.length > 0 ? state.resync + 1 : state.resync,
  }
}

function receive(state: StreamState, event: FeedEvent): StreamState {
  if (event.type === 'room-removed') return { ...state, removed: true }
  // v1 has no cursor: apply at once and let the next snapshot replace the feed.
  if (!isV2(event)) return { ...state, feed: applyEvent(state.feed, event) }
  if (!state.ready) return hold(state, event)
  if (event.cursor <= state.feed.cursor) return state
  if (event.cursor !== state.feed.cursor + 1) {
    // One recheck covers a run of held events; a hole that survives it asks again.
    return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event)
  }
  const feed = applyEvent(state.feed, event)
  const { applied, rest } = drain(state.pending, feed.cursor)
  let next = feed
  for (const buffered of applied) next = applyEvent(next, buffered)
  return { ...state, feed: next, pending: rest, resync: rest.length > 0 ? state.resync + 1 : state.resync }
}

export function streamReducer(state: StreamState, action: StreamAction): StreamState {
  switch (action.type) {
    case 'reset':
      return initialStream(action.protocol)
    case 'snapshot': {
      // An older snapshot of the same stream never rolls the feed back.
      if (state.ready && 'cursor' in action.snapshot && action.snapshot.cursor < state.feed.cursor) return state
      // A snapshot or event for another room never enters this stream.
      if (state.ready && action.snapshot.room?.id !== state.feed.roomId) return state
      return adopt(state, action.snapshot)
    }
    case 'event':
      if (state.ready && action.event.roomId !== state.feed.roomId) return state
      return receive(state, action.event)
    case 'connection':
      // A reconnect may face a restarted host whose cursor starts over. The next
      // snapshot is then the authoritative baseline, so events are buffered again.
      return action.connected
        ? { ...state, feed: { ...state.feed, connected: true }, ready: false, pending: [] }
        : { ...state, feed: { ...state.feed, connected: false } }
  }
}
