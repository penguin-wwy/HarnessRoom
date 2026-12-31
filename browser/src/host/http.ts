/** HTTP administrative commands and the cursor-based room feed share one protocol. */
import type { PanelHost, RoomEventV2 } from '../types.js'

export const API = 'dsh-harness-room/api'

export interface HttpHostOptions {
  base?: string
  fetch?: typeof globalThis.fetch
  eventSource?: typeof EventSource
  onRoomsChanged?(): void
}

export interface WorkspaceRoom { id: string; name: string; workspaceId: string }

export function createHttpHostV2(options: HttpHostOptions = {}): PanelHost & {
  listWorkspaceRooms(signal: AbortSignal): Promise<WorkspaceRoom[]>
} {
  const catalogListeners = new Set<() => void>()
  const base = (options.base ?? API) + '/v2'
  const request = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  async function call<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const response = await request(base + path, {
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      ...(signal && { signal }),
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    })
    // A host or proxy may reject a session before the plugin can return its own error envelope.
    const accessError = response.status === 401 ? 'unauthenticated' : response.status === 403 ? 'forbidden' : undefined
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw Object.assign(new Error(`HTTP ${response.status}`), { code: accessError })
    }
    const envelope = payload as { version?: unknown; ok?: unknown; error?: unknown; code?: unknown } | null
    if (!response.ok || envelope?.ok === false) {
      const message = typeof envelope?.error === 'string' ? envelope.error : `HTTP ${response.status}`
      const code = accessError ?? (typeof envelope?.code === 'string' ? envelope.code : undefined)
      throw Object.assign(new Error(message), { code })
    }
    if (envelope?.version !== 2 || envelope.ok !== true) throw new Error('Unsupported room response')
    if (path === '/room' || path === '/room/cwd' || path === '/room/archive') options.onRoomsChanged?.()
    return payload as T
  }
  const search = (args: object) => {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries(args)) if (value !== undefined) params.set(name, String(value))
    return params.toString()
  }
  return {
    listRooms: () => call('/rooms'),
    async listWorkspaceRooms(signal) {
      const result = await call<{ rooms: WorkspaceRoom[] }>('/workspace-rooms', undefined, signal)
      return result.rooms
    },
    checkEnvironment: () => call('/environment', {}),
    onModelsChanged(listener) {
      catalogListeners.add(listener)
      return () => { catalogListeners.delete(listener) }
    },
    listModels: input => call('/models', input),
    setModel: input => call('/member/model', input),
    listArchives: input => call('/archives?' + search(input)),
    getTimeline: input => call('/timeline?' + search(input)),
    listBackends: input => call(`/backends?room=${encodeURIComponent(input.room)}`),
    createRoom: input => call('/room', input),
    setHistoryPolicy: input => call('/room/history-policy', input),
    setRoomCwd: input => call('/room/cwd', input),
    archiveRoom: input => call('/room/archive', input),
    addMember: input => call('/member', input),
    previewMemberFork: input => call('/member/fork/preview', input),
    addForkedMember: input => call('/member/fork', input),
    setPermissions: input => call('/member/permissions', input),
    respond: input => call('/interaction/respond', input),
    inspect: input => {
      const params = new URLSearchParams({ room: input.room, streamId: input.streamId, taskId: input.taskId })
      if (input.executionId !== null) params.set('executionId', input.executionId)
      return call('/task?' + params.toString())
    },
    cancel: input => call('/task/cancel', input),
    retry: input => call('/task/retry', input),
    continueQueue: input => call('/member/continue', input),
    recover: input => call('/member/recover', input),
    reset: input => call('/member/reset', input),
    removeMember: input => call('/member/remove', input),
    getState: room => call(`/state?room=${encodeURIComponent(room)}`),
    getHistory: (room, since = 0) => call(`/history?room=${encodeURIComponent(room)}&since=${since}`),
    say: input => call('/say', input),
    askCoordinator: input => call('/coordinator/ask', input),
    orchestrate: input => call('/orchestration', input),
    getSendReceipt: input => call('/send-receipt?' + new URLSearchParams(input).toString()),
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
      const invalidate = () => { for (const listener of catalogListeners) listener() }
      source.addEventListener?.('models-changed', invalidate)
      return () => {
        source.removeEventListener?.('models-changed', invalidate)
        source.close()
      }
    },
  }
}
