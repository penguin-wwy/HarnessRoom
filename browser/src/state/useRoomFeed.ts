/** One room's snapshot, subscription and polling. Room switches and unmounts release everything. */
import { hooks } from '../react.js'
import { errorText, type FeedState, type PanelSources, type RoomRef } from '../types.js'
import { initialStream, streamReducer, type StreamState } from './stream.js'

export interface RoomFeed {
  state: FeedState
  loading: boolean
  error: string | null
  removed: boolean
  reload(): void
}

export function useRoomFeed(sources: PanelSources, selected: RoomRef | null): RoomFeed {
  const { useCallback, useEffect, useReducer, useRef, useState } = hooks
  const protocol = selected?.protocol ?? 1
  const roomId = selected?.id ?? null
  const [stream, dispatch] = useReducer(streamReducer, protocol, initialStream)
  const [status, setStatus] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null })
  const load = useRef<() => void>(() => {})
  const { resync, removed } = stream
  const { connected } = stream.feed

  useEffect(() => {
    dispatch({ type: 'reset', protocol })
    load.current = () => {}
    if (roomId === null) {
      setStatus({ loading: false, error: null })
      return
    }
    const host = protocol === 2 ? sources.stream.v2 : sources.stream.v1
    if (host === undefined) {
      setStatus({ loading: false, error: 'This room speaks v2, but no v2 stream was provided.' })
      return
    }
    let live = true
    let request = 0
    let requested = false
    let loading = false
    const loadSnapshot = (force = false): void => {
      requested = true
      // Gap reconciliations merge into the request already in flight.
      if (loading && !force) return
      loading = true
      const id = ++request
      host.getState(roomId).then(snapshot => {
        loading = false
        // A late answer for an earlier request or room is discarded.
        if (!live || id !== request) return
        dispatch({ type: 'snapshot', snapshot })
        setStatus({ loading: false, error: null })
      }).catch((cause: unknown) => {
        loading = false
        if (live && id === request) setStatus({ loading: false, error: errorText(cause) })
      })
    }
    load.current = loadSnapshot
    const unsubscribe = host.subscribe(roomId, event => {
      if (live) dispatch({ type: 'event', event })
    }, online => {
      if (!live) return
      dispatch({ type: 'connection', connected: online })
      // The first notification accompanies subscribe(); only a later reconnect reloads.
      if (online && requested) loadSnapshot(true)
    })
    loadSnapshot()
    return () => {
      live = false
      load.current = () => {}
      unsubscribe()
    }
  }, [roomId, protocol, sources])

  // v1 has no cursor and may lose events across a reconnect; polling heals the gap.
  useEffect(() => {
    if (roomId === null || protocol !== 1) return
    const timer = window.setInterval(() => load.current(), connected ? 15000 : 2500)
    return () => window.clearInterval(timer)
  }, [roomId, protocol, connected])

  useEffect(() => {
    if (resync > 0) load.current()
  }, [resync])

  const reload = useCallback(() => load.current(), [])
  return { state: stream.feed, loading: status.loading, error: status.error, removed, reload }
}

/** Exposed for tests that assert release behaviour without rendering. */
export type { StreamState }
