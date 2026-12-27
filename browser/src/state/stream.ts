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
  /** Already displayed events since the last invalidation, for rebasing an in-flight read. */
  replay: FeedEvent[]
  /** Incremented whenever the host must send a fresh snapshot. */
  resync: number
}

export type StreamAction =
  | { type: 'reset' }
  | { type: 'snapshot'; snapshot: FeedSnapshot }
  | { type: 'event'; event: FeedEvent }
  | { type: 'connection'; connected: boolean }

export function initialStream(): StreamState {
  return { feed: emptyFeed(), ready: false, pending: [], replay: [], resync: 0 }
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

function advance(state: StreamState, base: FeedState, { applied, rest }: Drained): StreamState {
  // A snapshot must cover the latest invalidation. Later events can keep rendering
  // while it is fetched, then be applied once on top of that snapshot.
  const invalidation = applied.findLastIndex(event => event.type === 'invalidate')
  const replay = invalidation >= 0 ? applied.slice(invalidation)
    : state.replay.length ? state.replay.concat(applied) : []
  return {
    ...state,
    feed: applied.reduce(applyEvent, base),
    ready: true,
    pending: rest,
    replay: replay.length > PENDING_LIMIT ? replay.slice(-PENDING_LIMIT) : replay,
    resync: rest.length || invalidation >= 0 ? state.resync + 1 : state.resync,
  }
}

function adopt(state: StreamState, snapshot: FeedSnapshot): StreamState {
  if (state.ready && snapshot.room.id !== state.feed.roomId) return state
  let events = state.pending
  if (state.ready && snapshot.streamId === state.feed.streamId && snapshot.cursor < state.feed.cursor) {
    const first = state.replay[0]
    if (!first) return state
    // An earlier read or an overflow left a hole. Keep the live view and request a newer base.
    if (snapshot.cursor < first.cursor) return { ...state, resync: state.resync + 1 }
    events = state.replay.concat(events)
  }
  const matching = events.filter(e => e.roomId === snapshot.room.id && e.streamId === snapshot.streamId)
  return advance({ ...state, replay: [] }, applySnapshot(state.feed, snapshot), drain(matching, snapshot.cursor))
}

function receive(state: StreamState, event: FeedEvent): StreamState {
  if (!state.ready) return hold(state, event)
  if (event.roomId !== state.feed.roomId) return state
  if (event.streamId !== state.feed.streamId) return { ...state, ready: false, pending: [event], replay: [], resync: state.resync + 1 }
  if (event.cursor <= state.feed.cursor) return state
  if (event.cursor !== state.feed.cursor + 1) {
    // One recheck covers a run of held events; a hole that survives it asks again.
    return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event)
  }
  const { applied, rest } = drain(state.pending, event.cursor)
  return advance(state, state.feed, { applied: [event, ...applied], rest })
}

export function streamReducer(state: StreamState, action: StreamAction): StreamState {
  switch (action.type) {
    case 'reset':
      return initialStream()
    case 'snapshot':
      return adopt(state, action.snapshot)
    case 'event':
      return receive(state, action.event)
    case 'connection':
      // A reconnect may face a restarted host whose cursor starts over. The next
      // snapshot is then the authoritative baseline, so events are buffered again.
      return action.connected
        ? { ...state, feed: { ...state.feed, connected: true }, ready: false, pending: [], replay: [] }
        : { ...state, feed: { ...state.feed, connected: false } }
  }
}
