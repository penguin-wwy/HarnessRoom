/** Plugin definition. The factory stays free of side effects; apply() registers and returns its cleanup. */
import { bindReact, h, type ReactModule } from './react.js'
import { registerLocale, t, type LocaleSeat } from './locale.js'
import { RoomIcon } from './components/primitives.js'
import { RoomPage, type RoomPageProps } from './components/RoomPage.js'
import { installRoomTools } from './components/RoomTools.js'
import { WorkspaceRooms, type SidebarProps } from './components/WorkspaceRooms.js'
import { RoomNavigation } from './state/roomNavigation.js'
import { createHttpHostV2 } from './host/http.js'
import { defaultSources } from './host/sources.js'

export interface SlotOptions {
  name: string
  id?: string
  key?: string
  order?: number
  label?: () => string
}

export interface SlotsSeat {
  inject(name: string, mount: () => () => void): () => void
  register(options: SlotOptions, component: unknown): () => void
  spec?(name: string): { kind: string } | undefined
}

export interface ClientContext {
  slots: SlotsSeat
  locale?: LocaleSeat
  get?(name: string): unknown
}

export type Require = (id: string) => unknown

export function defineRoomPlugin(require: Require): { inject: string[]; apply(ctx: ClientContext): () => void } {
  bindReact(require('react') as ReactModule)
  return {
    inject: ['slots'],
    apply(ctx) {
      const disposers: Array<() => void> = []
      disposers.push(registerLocale(ctx))
      const slots = ctx.slots
      const navigation = new RoomNavigation()
      const host = createHttpHostV2({ onRoomsChanged: () => navigation.refresh?.() })
      const sources = defaultSources(host)
      let portal: typeof import('react-dom').createPortal | undefined
      if (ctx.get) {
        try { portal = (require('react-dom') as typeof import('react-dom')).createPortal }
        catch { /* Optional on hosts without workspace or conversation portals. */ }
      }
      const tools = portal && installRoomTools(ctx, portal, { sources, navigation })
      if (tools) disposers.push(tools.dispose)
      function Main(props: Partial<RoomPageProps>) {
        return h(tools?.Main ?? RoomPage, { sources: props.sources ?? sources, navigation })
      }
      disposers.push(slots.inject('sidebar.panellist', () => slots.register({
        name: 'sidebar.panellist',
        id: 'harness-room',
        order: 35,
        label: () => t('entry.label'),
      }, RoomIcon)))
      disposers.push(slots.inject('main', () => slots.register({ name: 'main', key: 'harness-room' }, Main)))
      if (ctx.get && portal) disposers.push(slots.inject('sidebar.footer.action', () => {
        const layout = ctx.get?.('layout') as { selectPanel(id: string): void } | undefined
        if (!layout?.selectPanel) return () => {}
        const Sidebar = ({ wide, useWorkspaces }: SidebarProps) => {
          if (!wide || !useWorkspaces) return null
          return h(WorkspaceRooms, { useWorkspaces, portal, navigation, load: host.listWorkspaceRooms,
            open(id) { navigation.open(id); layout.selectPanel('harness-room') } })
        }
        return slots.register({ name: 'sidebar.footer.action', id: 'harness-room.workspaces' }, Sidebar)
      }))
      return () => {
        for (const dispose of disposers.splice(0)) {
          try {
            dispose()
          } catch {
            // The seat already collapsed.
          }
        }
      }
    },
  }
}
