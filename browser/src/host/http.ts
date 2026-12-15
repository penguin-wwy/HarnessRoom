/** HTTP administrative commands and the cursor-based room feed share one protocol. */
import type { PanelHost, RoomEventV2 } from '../types.js'

export const API = 'dsh-harness-room/api'

export interface HttpHostOptions {
  base?: string
  fetch?: typeof globalThis.fetch
  eventSource?: typeof EventSource
}

export function createHttpHostV2(options: HttpHostOptions = {}): PanelHost {
  const base = (options.base ?? API) + '/v2'
  const request = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  async function call<T>(path: string, body?: object): Promise<T> {
    const response = await request(base + path, {
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    })
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error(`HTTP ${response.status}`)
    }
    const envelope = payload as { version?: unknown; ok?: unknown; error?: unknown; code?: unknown } | null
    if (!response.ok || envelope?.ok === false) {
      const message = typeof envelope?.error === 'string' ? envelope.error : `HTTP ${response.status}`
      throw Object.assign(new Error(message), typeof envelope?.code === 'string' ? { code: envelope.code } : {})
    }
    if (envelope?.version !== 2 || envelope.ok !== true) throw new Error('Unsupported room response')
    return payload as T
  }
  return {
    listRooms: () => call('/rooms'),
    listBackends: input => call(`/backends?room=${encodeURIComponent(input.room)}`),
    createRoom: input => call('/room', input),
    archiveRoom: input => call('/room/archive', input),
    addMember: input => call('/member', input),
    setPermissions: input => call('/member/permissions', input),
    removeMember: input => call('/member/remove', input),
    getState: room => call(`/state?room=${encodeURIComponent(room)}`),
    getHistory: (room, since = 0) => call(`/history?room=${encodeURIComponent(room)}&since=${since}`),
    say: input => call('/say', input),
    subscribe(room, onEvent, onConnection) {
      const Source = options.eventSource ?? globalThis.EventSource
      if (typeof Source === 'undefined') return () => {}
      const source = new Source(`${base}/events?room=${encodeURIComponent(room)}`)
      source.onopen = () => onConnection(true)
      source.onerror = () => onConnection(false)
      source.onmessage = (event: MessageEvent<string>) => {
        let payload: RoomEventV2
        try {
          payload = JSON.parse(event.data) as RoomEventV2
        } catch {
          return
        }
        if (payload?.version === 2 && payload.roomId === room && Number.isSafeInteger(payload.cursor)) onEvent(payload)
      }
      return () => source.close()
    },
  }
}
