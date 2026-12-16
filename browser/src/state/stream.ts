/** Snapshot, cursor and buffering rules for one room stream. Pure reducer over one stream. */
import type { FeedEvent, FeedState } from '../types.js'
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
}

export type StreamAction =
  | { type: 'reset' }
  | { type: 'snapshot'; snapshot: FeedSnapshot }
  | { type: 'event'; event: FeedEvent }
  | { type: 'connection'; connected: boolean }

export function initialStream(): StreamState {
  return { feed: emptyFeed(), ready: false, pending: [], resync: 0 }
}

interface Drained {
  applied: FeedEvent[]
  /** Buffered events the base does not cover yet. A non-empty list means a hole remains. */
  rest: FeedEvent[]
}

/** The contiguous run after a base cursor. Anything past the first hole stays buffered. */
function drain(pending: readonly FeedEvent[], base: number): Drained {
  const applied: FeedEvent[] = []
  let cursor = base
  let index = 0
  for (; index < pending.length; index += 1) {
    const event = pending[index]!
    if (event.cursor <= cursor) continue
    if (event.cursor !== cursor + 1) break
    applied.push(event)
    cursor = event.cursor
  }
  const rest = pending.slice(index).filter(event => event.cursor > base)
  return { applied, rest }
}

function hold(state: StreamState, event: FeedEvent): StreamState {
  if (state.pending.length >= PENDING_LIMIT) return { ...state, pending: [], resync: state.resync + 1 }
  return { ...state, pending: [...state.pending, event] }
}

function adopt(state: StreamState, snapshot: FeedSnapshot): StreamState {
  let feed = applySnapshot(state.feed, snapshot)
  const matching = state.pending.filter(e => e.roomId === snapshot.room.id && e.streamId === snapshot.streamId)
  const { applied, rest } = drain(matching, snapshot.cursor)
  for (const event of applied) feed = applyEvent(feed, event)
  return {
    ...state,
    feed,
    ready: true,
    pending: rest,
    resync: rest.length || applied.some(e => e.type === 'invalidate') ? state.resync + 1 : state.resync,
  }
}

function receive(state: StreamState, event: FeedEvent): StreamState {
  if (!state.ready) return hold(state, event)
  if (event.streamId !== state.feed.streamId) return { ...state, ready: false, pending: [event], resync: state.resync + 1 }
  if (event.cursor <= state.feed.cursor) return state
  if (event.cursor !== state.feed.cursor + 1) {
    // One recheck covers a run of held events; a hole that survives it asks again.
    return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event)
  }
  const feed = applyEvent(state.feed, event)
  const { applied, rest } = drain(state.pending, feed.cursor)
  let next = feed
  for (const buffered of applied) next = applyEvent(next, buffered)
  const refresh = rest.length || event.type === 'invalidate' || applied.some(e => e.type === 'invalidate')
  return { ...state, feed: next, pending: rest, resync: refresh ? state.resync + 1 : state.resync }
}

export function streamReducer(state: StreamState, action: StreamAction): StreamState {
  switch (action.type) {
    case 'reset':
      return initialStream()
    case 'snapshot': {
      // An older snapshot of the same stream never rolls the feed back.
      if (state.ready && action.snapshot.streamId === state.feed.streamId && action.snapshot.cursor < state.feed.cursor) return state
      // A snapshot or event for another room never enters this stream.
      if (state.ready && action.snapshot.room.id !== state.feed.roomId) return state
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
