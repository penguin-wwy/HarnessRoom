/** One room's snapshot and live subscription. Room switches and unmounts release everything. */
import { hooks } from '../react.js'
import { errorCode, errorText, type FeedState, type PanelSources, type RoomRef } from '../types.js'
import { initialStream, streamReducer, type StreamState } from './stream.js'

export interface RoomFeed {
  state: FeedState
  loading: boolean
  synchronized: boolean
  error: string | null
  reload(): void
}

export function useRoomFeed(sources: PanelSources, selected: RoomRef | null): RoomFeed {
  const { useCallback, useEffect, useReducer, useRef, useState } = hooks
  const roomId = selected?.id ?? null
  const [stream, dispatch] = useReducer(streamReducer, undefined, initialStream)
  const [status, setStatus] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null })
  const load = useRef<(force?: boolean) => void>(() => {})
  const { resync } = stream

  useEffect(() => {
    dispatch({ type: 'reset' })
    load.current = () => {}
    if (roomId === null) {
      setStatus({ loading: false, error: null })
      return
    }
    const host = sources.stream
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
        // A late answer for an earlier request or room is discarded.
        if (!live || id !== request) return
        loading = false
        dispatch({ type: 'snapshot', snapshot })
        setStatus({ loading: false, error: null })
      }).catch((cause: unknown) => {
        if (!live || id !== request) return
        loading = false
        if (['unauthenticated', 'forbidden'].includes(errorCode(cause) ?? '')) dispatch({ type: 'reset' })
        setStatus({ loading: false, error: errorText(cause) })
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
  }, [roomId, sources])

  useEffect(() => {
    if (resync > 0) load.current()
  }, [resync])

  // A read begun before an administrative write cannot confirm that write.
  const reload = useCallback(() => load.current(true), [])
  return { state: stream.feed, synchronized: stream.ready && stream.feed.connected && !stream.pending.length, loading: status.loading, error: status.error, reload }
}

/** Exposed for tests that assert release behaviour without rendering. */
export type { StreamState }
