/** v1 host over HTTP + SSE. Management and the v1 message stream share one entry. */
import type { MemberInput, RoomHostV1, RoomHostV2, SegmentInput } from '../types.js'

export const API = 'dsh-harness-room/api'

export interface HttpHostOptions {
  base?: string
  fetch?: typeof globalThis.fetch
  eventSource?: typeof EventSource
}

/** One JSON API call; a refusal throws its bounded sentence and keeps its code. */
async function call(base: string, doFetch: typeof globalThis.fetch, path: string, init?: RequestInit): Promise<never> {
  const response = await doFetch(`${base}${path}`, {
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    ...init,
  })
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new Error(`HTTP ${response.status}`)
  }
  const payload = body as { ok?: unknown; error?: unknown; code?: unknown } | null
  if (!response.ok || payload?.ok === false) {
    const message = typeof payload?.error === 'string' ? payload.error : `HTTP ${response.status}`
    throw Object.assign(new Error(message), typeof payload?.code === 'string' ? { code: payload.code } : {})
  }
  return body as never
}

export function createHttpHost(options: HttpHostOptions = {}): RoomHostV1 {
  const base = options.base ?? API
  const doFetch: typeof globalThis.fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const post = (path: string, input: unknown) => call(base, doFetch, path, { method: 'POST', body: JSON.stringify(input) })
  return {
    getState: room => call(base, doFetch, room == null ? '/state' : `/state?room=${encodeURIComponent(room)}`),
    getHistory: (room, since = 0) => call(base, doFetch, `/history?room=${encodeURIComponent(room)}&since=${since}`),
    createRoom: input => post('/room', input),
    removeRoom: input => post('/room/remove', input),
    addMember: (input: MemberInput) => post('/member', input),
    removeMember: input => post('/member/remove', input),
    say: input => post('/say', input),
    subscribe(room, onEvent, onConnection) {
      const Source = options.eventSource ?? globalThis.EventSource
      if (typeof Source === 'undefined') return () => {}
      const source = new Source(`${base}/events?room=${encodeURIComponent(room)}`)
      source.onopen = () => onConnection(true)
      source.onerror = () => onConnection(false)
      source.onmessage = (event: MessageEvent<string>) => {
        let payload: unknown
        try {
          payload = JSON.parse(event.data)
        } catch {
          return
        }
        onEvent(payload as Parameters<typeof onEvent>[0])
      }
      return () => source.close()
    },
  }
}

export const httpHost: RoomHostV1 = createHttpHost()

export interface HttpHostV2Options {
  base?: string
  fetch?: typeof globalThis.fetch
  eventSource?: typeof EventSource
}

/** RoomHost v2 over `/v2/*`. It never falls back to the v1 text endpoint. */
export function createHttpHostV2(options: HttpHostV2Options = {}): RoomHostV2 {
  const base = options.base ?? API
  const doFetch: typeof globalThis.fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  return {
    getState: room => call(base, doFetch, `/v2/state?room=${encodeURIComponent(room)}`),
    getHistory: (room, since = 0) => call(base, doFetch, `/v2/history?room=${encodeURIComponent(room)}&since=${since}`),
    say: (input: { room: string; segments: SegmentInput[] }) => call(base, doFetch, '/v2/say', { method: 'POST', body: JSON.stringify(input) }),
    subscribe(room, onEvent, onConnection) {
      const Source = options.eventSource ?? globalThis.EventSource
      if (typeof Source === 'undefined') return () => {}
      const source = new Source(`${base}/v2/events?room=${encodeURIComponent(room)}`)
      source.onopen = () => onConnection(true)
      source.onerror = () => onConnection(false)
      source.onmessage = (event: MessageEvent<string>) => {
        let payload: unknown
        try {
          payload = JSON.parse(event.data)
        } catch {
          return
        }
        onEvent(payload as Parameters<typeof onEvent>[0])
      }
      return () => source.close()
    },
  }
}
