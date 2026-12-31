import type { createPortal } from 'react-dom'
import { t, useLocaleUpdates } from '../locale.js'
import { el, Fragment, h, hooks, type ReactElement } from '../react.js'
import type { WorkspaceRoom } from '../host/http.js'
import type { RoomNavigation } from '../state/roomNavigation.js'
import { RoomIcon } from './primitives.js'

interface WorkspaceSnapshot {
  items: readonly { workspaceId: string; path: string }[]
}

export interface SidebarProps {
  wide: boolean
  useWorkspaces?: (selector: (snapshot: WorkspaceSnapshot) => string) => string
}

interface Props {
  useWorkspaces: NonNullable<SidebarProps['useWorkspaces']>
  portal: typeof createPortal
  navigation: RoomNavigation
  load(signal: AbortSignal): Promise<WorkspaceRoom[]>
  open(id: string): void
}

const css = `
.sqr-workspace-room {
  display:flex; align-items:center; box-sizing:border-box; width:100%; height:32px;
  gap:var(--dsh-sidebar-label-gap,8px); padding:0 8px;
  padding-inline-start:calc(var(--dsh-sidebar-row-padding,16px) - var(--dsh-sidebar-paint-inset,4px) + var(--dsh-workspace-indent,0px));
  border:0; border-inline:var(--dsh-sidebar-paint-inset,4px) solid transparent;
  border-radius:var(--dsw-radius-md,8px); background:transparent; background-clip:padding-box;
  color:var(--dsw-alias-label-primary,inherit); cursor:pointer; font:inherit; font-size:14px; text-align:start;
}
.sqr-workspace-room + .sqr-workspace-room { margin-top:2px }
.sqr-workspace-room:is(:hover,:focus-visible,[aria-selected=true]) {
  background-color:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.15));
}
.sqr-workspace-room svg { flex:none; color:var(--dsw-alias-state-business-primary,currentColor) }
.sqr-workspace-room span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
`

// The DSH view filter belongs to the browser, separate from the workspace registry.
function archivedOnly(): boolean {
  try {
    return JSON.parse(window.localStorage.getItem('dsh.workspace.view.v5') ?? 'null')?.archivedFilter === 'only'
  } catch { return false }
}

// DSH exposes actions on existing sessions, but no child slot for a workspace.
// Only insert our own portal containers. Leave native rows, ordering and drag keys alone.
function watchGroups(root: Element, groups: Map<string, WorkspaceRoom[]>, update: (targets: Map<string, HTMLElement>) => void) {
  const targets = new Map<string, HTMLElement>()
  const sync = (initial = false) => {
    const visible = new Set<string>()
    let changed = initial
    const headers = archivedOnly() ? [] : root.querySelectorAll<HTMLElement>(
      '[data-sidebar-list-area] [role="tree"] [role="treeitem"][data-row-key^="workspace:"][aria-expanded="true"]',
    )
    for (const row of headers) {
      const id = row.dataset.rowKey!.slice('workspace:'.length)
      if (!groups.has(id) || visible.has(id) || row.closest('[data-dsh-ssh-remote-projects-host]')) continue
      visible.add(id)
      let target = targets.get(id)
      if (!target) {
        target = row.ownerDocument.createElement('div')
        target.className = 'sqr-workspace-rooms'
        targets.set(id, target)
        changed = true
      }
      if (row.nextElementSibling !== target) row.after(target)
    }
    for (const [id, target] of targets) {
      if (visible.has(id)) continue
      target.remove()
      targets.delete(id)
      changed = true
    }
    if (changed) update(new Map(targets))
  }
  const observer = new window.MutationObserver(changes => {
    // A live session can change its badges many times without moving any workspace.
    if (changes.some(change => !(change.target as Element).closest('[data-row-key^="session:"],.sqr-workspace-rooms'))) sync()
  })
  observer.observe(root, { childList: true, subtree: true, attributeFilter: ['aria-expanded', 'data-row-key'] })
  sync(true)
  return () => {
    observer.disconnect()
    for (const target of targets.values()) target.remove()
  }
}

/** The footer is mounted with its sidebar, even when the panel shortcut is unpinned. */
export function WorkspaceRooms({ useWorkspaces, portal, navigation, load, open }: Props): ReactElement {
  useLocaleUpdates()
  const { useEffect, useMemo, useRef, useState } = hooks
  const anchor = useRef<HTMLStyleElement>(null)
  const [active, setActive] = useState(navigation.current)
  const [rooms, setRooms] = useState<WorkspaceRoom[]>([])
  const [targets, setTargets] = useState(new Map<string, HTMLElement>())
  // Session activity also updates the host store. Only watch workspace membership and paths.
  const directories = useWorkspaces(s => s.items.length
    ? JSON.stringify(s.items.map(w => [w.workspaceId, w.path])) : '')
  useEffect(() => {
    navigation.highlight = setActive
    return () => { navigation.highlight = undefined }
  }, [navigation])
  useEffect(() => {
    if (!directories) { setRooms([]); return }
    let request: AbortController | undefined
    const refresh = () => {
      request?.abort()
      request = new AbortController()
      const { signal } = request
      void load(signal).then(rows => {
        // Preserve focused buttons when a refresh returns the same list.
        if (!signal.aborted) setRooms(current => current.length === rows.length && current.every((room, i) =>
          room.id === rows[i]?.id && room.workspaceId === rows[i]?.workspaceId && room.name === rows[i]?.name)
          ? current : rows)
      }).catch(() => { if (!signal.aborted) setRooms([]) })
    }
    navigation.refresh = refresh
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      request?.abort()
      navigation.refresh = undefined
      window.removeEventListener('focus', refresh)
    }
  }, [directories, load, navigation])

  const groups = useMemo(() => {
    const result = new Map<string, WorkspaceRoom[]>()
    for (const room of rooms) {
      const group = result.get(room.workspaceId) ?? []
      group.push(room)
      result.set(room.workspaceId, group)
    }
    return result
  }, [rooms])
  useEffect(() => {
    const root = anchor.current?.closest('[data-slot="sidebar"]')?.querySelector('[data-slot="sidebar.workspaces"]')
    if (!root || !groups.size) {
      setTargets(current => current.size ? new Map() : current)
      return
    }
    return watchGroups(root, groups, setTargets)
  }, [groups])

  return h(Fragment, null,
    el('style', { ref: anchor }, css),
    ...Array.from(targets, ([id, target]) => portal(groups.get(id)?.map(room => {
      const title = t('entry.label') + ' · ' + room.name
      return el('button', {
        type: 'button', key: room.id, className: 'sqr-workspace-room', role: 'treeitem',
        'aria-selected': room.id === active, 'aria-label': title, title, onClick: () => open(room.id),
      }, h(RoomIcon, { size: 16 }), el('span', { dir: 'auto' }, room.name))
    }), target, id)))
}
