/** DSH's right sidebar belongs to the foreground Session. Global panels have no Session. */
import type { ClientContext } from '../plugin.js'
import { createRequestId } from '../request-id.js'

interface Snapshot<T> {
  getSnapshot(): T
  subscribe?(listener: () => void): () => void
}

interface Session {
  cwd?: string
  blank: boolean
  running: boolean
}

interface Services {
  layout: {
    panelInfo: Snapshot<{ activePanelId: string | null }>
    selectPanel(id: string): void
    beginNavigation(): AbortSignal
  }
  sessions: {
    create(input: { cwd: string; sessionId: string }): Promise<string>
    list: Snapshot<{ byId: Record<string, Session | undefined> }>
  }
  uiWorkspace: { openSession(id: string): void }
  sidebarRight: {
    mounted: Snapshot<string | undefined>
    isExpanded(): boolean
    toggleExpanded(): void
  }
}

// These optional services arrive independently of the room plugin. Never require them to use chat.
export function rightSidebarServices(ctx: ClientContext): Services | undefined {
  const layout = ctx.get?.('layout') as Services['layout'] | undefined
  const sessions = ctx.get?.('sessions') as Services['sessions'] | undefined
  const uiWorkspace = ctx.get?.('uiWorkspace') as Services['uiWorkspace'] | undefined
  const sidebarRight = ctx.get?.('sidebarRight') as Services['sidebarRight'] | undefined
  if (typeof layout?.beginNavigation === 'function' && typeof layout.selectPanel === 'function' &&
    typeof layout.panelInfo?.getSnapshot === 'function' && typeof sessions?.create === 'function' &&
    typeof sessions.list?.getSnapshot === 'function' && typeof uiWorkspace?.openSession === 'function' &&
    typeof sidebarRight?.mounted?.getSnapshot === 'function' && typeof sidebarRight.isExpanded === 'function' &&
    typeof sidebarRight.toggleExpanded === 'function') {
    return { layout, sessions, uiWorkspace, sidebarRight }
  }
  return undefined
}

export interface ToolScope { id: string; cwd: string }
export type ToolFailure = 'timeout' | 'unavailable'

interface Opening {
  scope: ToolScope
  fail(reason: ToolFailure): void
  signal: AbortSignal
  sessionId?: string
  mounted?: boolean
  timeout?: number
  stopList?: () => void
  stopMount?: () => void
}

export const ROOM_PANEL = 'harness-room'

/** One navigation at a time. Never adopt the last ordinary chat or a member's private Session. */
export class RoomTools {
  private readonly listeners = new Set<() => void>()
  private readonly ids = new Map<string, string>()
  private request?: Opening
  private state: { busy: boolean; sessionId?: string; mountedId?: string } = { busy: false }

  constructor(private readonly host: Services) {}

  readonly subscribe = (listen: () => void) => {
    this.listeners.add(listen)
    return () => { this.listeners.delete(listen) }
  }
  readonly snapshot = () => this.state

  private publish(busy: boolean) {
    const sessionId = this.request?.sessionId
    this.state = { busy, sessionId, mountedId: this.request?.mounted ? sessionId : undefined }
    for (const listen of this.listeners) listen()
  }

  private readonly release = () => {
    const request = this.request
    if (!request) return
    this.request = undefined
    request.signal.removeEventListener('abort', this.release)
    request.stopList?.()
    request.stopMount?.()
    window.clearTimeout(request.timeout)
    this.publish(false)
  }

  /** A directory edit, a different room or a history view must not show the previous tools. */
  sync(scope?: ToolScope) {
    const current = this.request?.scope
    if (current && (scope?.id !== current.id || scope.cwd !== current.cwd)) this.leave()
  }

  leave() {
    const { layout, sidebarRight } = this.host
    const id = this.request?.sessionId
    const opening = this.state.busy
    this.release()
    if (!id || layout.panelInfo.getSnapshot().activePanelId !== null) return
    const mounted = sidebarRight.mounted.getSnapshot()
    // A timed-out opening can leave the native panel selected with no session on screen.
    if (mounted === id || (opening && mounted === undefined)) layout.selectPanel(ROOM_PANEL)
  }

  private blank(id: string, cwd: string) {
    const summary = this.host.sessions.list.getSnapshot().byId[id]
    return summary?.blank && !summary.running && summary.cwd === cwd
  }

  private target(key: string, cwd: string) {
    let cached = this.ids.get(key)
    try { cached ??= window.localStorage.getItem(key) ?? undefined } catch { /* In-memory reuse only. */ }
    return cached?.startsWith('room-tools-') && this.blank(cached, cwd)
      ? cached : 'room-tools-' + createRequestId()
  }

  async open(scope: ToolScope, fail: (reason: ToolFailure) => void) {
    const { layout, sessions, sidebarRight, uiWorkspace } = this.host
    if (this.request || !scope.cwd) return
    let signal: AbortSignal
    try {
      if (layout.panelInfo.getSnapshot().activePanelId !== ROOM_PANEL) return
      signal = layout.beginNavigation()
    } catch { fail('unavailable'); return }
    const request: Opening = { scope, fail, signal }
    const failed = (reason: ToolFailure = 'unavailable') => {
      if (this.request === request) { this.leave(); fail(reason) }
    }
    this.request = request
    signal.addEventListener('abort', this.release, { once: true })
    this.publish(true)
    try {
      const key = 'dsh.harness-room.tools.' + scope.id
      const sessionId = this.target(key, scope.cwd)
      request.timeout = window.setTimeout(() => failed('timeout'), 30000)
      const id = await sessions.create({ cwd: scope.cwd, sessionId })
      if (this.request !== request || request.signal.aborted) return
      window.clearTimeout(request.timeout)
      // Never adopt a different Session, even if it also looks blank in the local list.
      if (id !== sessionId || !this.blank(id, scope.cwd)) {
        this.ids.delete(key)
        try { window.localStorage.removeItem(key) } catch { /* Storage is optional. */ }
        return failed()
      }
      this.ids.set(key, id)
      try { window.localStorage.setItem(key, id) } catch { /* Storage is optional. */ }
      // openSession selects the Conversation panel, which completes the pending navigation.
      request.signal.removeEventListener('abort', this.release)
      request.sessionId = id
      this.publish(true)
      // The frame can render before DSH publishes the selected session. Observe the entire
      // transition, including a switch away before our first animation frame runs.
      const onMount = () => {
        if (this.request !== request) return
        if (sidebarRight.mounted.getSnapshot() === id) {
          if (request.mounted) return
          request.mounted = true
          this.publish(true)
        } else if (request.mounted) this.release()
      }
      request.stopMount = sidebarRight.mounted.subscribe?.(onMount)
      uiWorkspace.openSession(id)
      onMount()
      if (this.request !== request) return
      request.signal = layout.beginNavigation()
      request.signal.addEventListener('abort', this.release, { once: true })
      request.stopList = sessions.list.subscribe?.(() => {
        if (this.request === request && !this.blank(id, scope.cwd)) this.leave()
      })
      if (this.state.busy) request.timeout = window.setTimeout(() => failed('timeout'), 5000)
    } catch { failed() }
  }

  /** The Session's own header takes over subsequent expand, collapse and fullscreen actions. */
  expand(id: string) {
    const current = this.request
    if (!current || !this.state.busy || this.state.mountedId !== id) return
    const { sidebarRight } = this.host
    try {
      if (sidebarRight.mounted.getSnapshot() !== id) return this.release()
      if (!sidebarRight.isExpanded()) sidebarRight.toggleExpanded()
      if (this.request !== current) return
      window.clearTimeout(current.timeout)
      this.publish(false)
    } catch {
      this.leave()
      current.fail('unavailable')
    }
  }
}
