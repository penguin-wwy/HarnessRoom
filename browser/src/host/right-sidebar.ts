/** DSH's right sidebar belongs to the foreground Session. Global panels have no Session. */
import type { ClientContext } from '../plugin.js'
import { createRequestId } from '../request-id.js'
import { fileAddress, type RoomFile } from './room-files.js'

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
    openResource?(address: string, options?: { params: { line: number } }): void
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

export interface ToolScope { id: string; cwd: string; history?: boolean }
export type ToolFailure = 'timeout' | 'unavailable' | 'preview'

function sameScope(a: ToolScope, b?: ToolScope) {
  return a.id === b?.id && a.cwd === b.cwd && a.history === b.history
}

interface Opening {
  scope: ToolScope
  fail(reason: ToolFailure): void
  signal: AbortSignal
  file?: RoomFile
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

  get canPreview() { return typeof this.host.sidebarRight.openResource === 'function' }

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
    if (current && !sameScope(current, scope)) this.leave()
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

  async open(scope: ToolScope, fail: (reason: ToolFailure) => void, file?: RoomFile) {
    const { layout, sessions, sidebarRight, uiWorkspace } = this.host
    if (!scope.cwd) return
    if (file && !this.canPreview) return fail('preview')
    const current = this.request
    if (current) {
      if (!file || !sameScope(current.scope, scope)) return
      // While DSH mounts the sidebar only the most recent click should open a tab.
      current.file = file
      current.fail = fail
      if (!this.state.busy && current.sessionId) this.expand(current.sessionId)
      return
    }
    let signal: AbortSignal
    try {
      if (layout.panelInfo.getSnapshot().activePanelId !== ROOM_PANEL) return
      signal = layout.beginNavigation()
    } catch { fail('unavailable'); return }
    const request: Opening = { scope, fail, signal, file }
    const failed = (reason: ToolFailure = 'unavailable') => {
      if (this.request === request) { this.leave(); request.fail(reason) }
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

  /** Called after the native frame mounts and again when a later file click needs the same sidebar. */
  expand(id: string) {
    const current = this.request
    if (!current || (!this.state.busy && !current.file) || this.state.mountedId !== id) return
    const { sidebarRight } = this.host
    try {
      if (sidebarRight.mounted.getSnapshot() !== id) return this.release()
      if (!this.blank(id, current.scope.cwd)) return this.leave()
      if (!sidebarRight.isExpanded()) sidebarRight.toggleExpanded()
      if (this.request !== current) return
      window.clearTimeout(current.timeout)
      if (this.state.busy) this.publish(false)
    } catch {
      this.leave()
      current.fail('unavailable')
      return
    }
    const file = current.file
    if (!file || this.request !== current) return
    current.file = undefined
    try {
      // openResource always targets the foreground session. Never send a path to a different one.
      if (sidebarRight.mounted.getSnapshot() !== id) return this.release()
      const address = fileAddress(id, file)
      if (file.line === undefined) sidebarRight.openResource!(address)
      else sidebarRight.openResource!(address, { params: { line: file.line } })
    } catch {
      if (this.request === current) current.fail('preview')
    }
  }
}
