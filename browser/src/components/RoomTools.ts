import type { ClientContext } from '../plugin.js'
import { el, h, hooks, type ReactNode } from '../react.js'
import { ROOM_PANEL, RoomTools, rightSidebarServices } from '../host/right-sidebar.js'
import { RoomPage, type RoomPageProps } from './RoomPage.js'

type PanelProps = { usePanelInfo: (read: (panel: { activePanelId: string | null }) => string | null) => string | null }
type FrameProps = { hero: boolean; children: ReactNode }
const idleState = { busy: false, sessionId: undefined, mountedId: undefined }
const idle = { subscribe: () => () => {}, snapshot: () => idleState }

/**
 * DSH hides its native right column on global panels. Only for a room's explicit tool request,
 * put the same room view inside the blank Conversation frame. A portal owned by the persistent
 * shell keeps the feed, approvals, forms and composer alive across the change of main slot.
 */
export function installRoomTools(ctx: ClientContext, portal: typeof import('react-dom').createPortal, page: RoomPageProps) {
  const { slots } = ctx
  if (!ctx.get || !slots.spec) return

  const container = document.createElement('div')
  container.style.height = '100%'
  const positions = new WeakMap<HTMLElement, number>()
  let tools: RoomTools | undefined
  function available() {
    if (tools) return tools
    try {
      if (!slots.spec?.('rightbar.session') || !slots.spec('conversation.session.header.corner')) return
      const services = rightSidebarServices(ctx)
      if (services) tools = new RoomTools(services)
    } catch { return }
    return tools
  }

  function Mount({ sessionId }: { sessionId?: string }) {
    const parent = hooks.useRef<HTMLDivElement>(null)
    hooks.useLayoutEffect(() => {
      parent.current!.append(container)
      // A DOM move resets scrollTop in Chromium. Restore only nodes from this exact room view.
      const lists = () => container.querySelectorAll<HTMLElement>('.sqr-messages, .sqr-nav-track, .sqr-room-list, .sqr-history-scroll')
      for (const node of lists()) {
        const top = positions.get(node)
        if (top !== undefined) node.scrollTop = top
      }
      return () => {
        for (const node of lists()) positions.set(node, node.scrollTop)
      }
    }, [])
    hooks.useEffect(() => {
      if (!sessionId) return
      // The native right column initializes its store in the same commit.
      const frame = window.requestAnimationFrame(() => tools?.expand(sessionId))
      return () => window.cancelAnimationFrame(frame)
    }, [sessionId])
    return el('div', { ref: parent, className: 'sqr-room-mount', style: { height: '100%', minHeight: 0, width: '100%' } })
  }

  // The main slot and the shell can commit in either order. Wait for their layout effects
  // before mounting a fallback, so exactly one RoomPage owns the feed on first entry.
  let portalReady = false
  let notifyMain: ((ready: boolean) => void) | undefined
  function ready(value: boolean) {
    portalReady = value
    notifyMain?.(value)
  }

  function Main(props: RoomPageProps) {
    const [attached, setAttached] = hooks.useState<boolean>()
    hooks.useLayoutEffect(() => {
      notifyMain = setAttached
      setAttached(portalReady)
      return () => { notifyMain = undefined }
    }, [])
    if (attached === undefined) return null
    return attached ? h(Mount) : h(RoomPage, props)
  }

  function Shell({ usePanelInfo }: PanelProps) {
    const panel = usePanelInfo(info => info.activePanelId)
    const controller = panel === ROOM_PANEL ? available() : tools
    const store = controller ?? idle
    const { sessionId } = hooks.useSyncExternalStore(store.subscribe, store.snapshot)
    const active = panel === ROOM_PANEL || (panel === null && !!sessionId)
    hooks.useLayoutEffect(() => {
      if (!active) return
      ready(true)
      return () => ready(false)
    }, [active])
    return active ? portal(h(RoomPage, { ...page, tools: controller }), container) : null
  }

  function Frame({ hero, children }: FrameProps) {
    // Always return native children at the same depth, even when the conversation stops being blank.
    const controller = hero && tools ? tools : idle
    const { mountedId } = hooks.useSyncExternalStore(controller.subscribe, controller.snapshot)
    return mountedId ? h(Mount, { sessionId: mountedId }) : children
  }

  const dispose = slots.inject('conversation.hero.frame', () => {
    if (slots.spec?.('conversation.hero.frame')?.kind !== 'hoc') return () => {}
    return slots.inject('shell.overlay', () => {
      const frame = slots.register({ name: 'conversation.hero.frame', id: 'harness-room.tools', order: -100 }, Frame)
      const shell = slots.register({ name: 'shell.overlay', id: 'harness-room.view' }, Shell)
      return () => {
        try { tools?.leave() } finally {
          tools = undefined
          shell()
          frame()
        }
      }
    })
  })
  return { Main, dispose }
}
