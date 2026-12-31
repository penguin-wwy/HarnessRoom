/** Room list and room creation. Only the choices the host declares are offered. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { HistoryFields, historyDraft, historyValues } from './HistoryPolicy.js'
import { validWorkingDirectory, WorkingDirectory } from './WorkingDirectory.js'
import { SidebarIcon } from './primitives.js'
import type { ContextMode, CreateRoomInput, RoomRef } from '../types.js'

const SIDEBAR_KEY = 'dsh.harness-room.sidebar.collapsed'

function readSidebarCollapsed(): boolean {
  try { return window.localStorage.getItem(SIDEBAR_KEY) === 'true' }
  catch { return false }
}

/** Move the control into the current view when the room list is hidden. */
export function useRoomSidebar() {
  const id = hooks.useId()
  const [collapsed, setCollapsed] = hooks.useState(readSidebarCollapsed)
  const button = hooks.useRef<HTMLButtonElement>(null)
  const restoreFocus = hooks.useRef(false)
  hooks.useLayoutEffect(() => {
    if (restoreFocus.current) button.current?.focus({ preventScroll: true })
    restoreFocus.current = false
  }, [collapsed])
  const label = t(collapsed ? 'rooms.expandSidebar' : 'rooms.collapseSidebar')
  const toggle = el('button', {
    type: 'button', className: 'sqr-sidebar-toggle', ref: button,
    title: label, 'aria-label': label, 'aria-expanded': !collapsed, 'aria-controls': id,
    onClick: event => {
      restoreFocus.current = event.currentTarget === document.activeElement
      setCollapsed(!collapsed)
      try { window.localStorage.setItem(SIDEBAR_KEY, String(!collapsed)) }
      catch { /* Private browsing can restrict storage. The panel still works in memory. */ }
    },
  }, h(SidebarIcon, { side: 'left', collapsed }))
  return { id, collapsed, toggle }
}

export interface RoomSidebarProps {
  sidebar: ReturnType<typeof useRoomSidebar>
  rooms: readonly RoomRef[]
  selected: string | null
  canCreate: boolean
  canLimitHistory?: boolean
  onArchives?(): void
  readingArchives?: boolean
  environment?: ReactElement
  onSelect(id: string): void
  onCreate(input: CreateRoomInput): Promise<boolean>
}

const MODES = ['full', 'group', 'direct'] as const

export function RoomSidebar({
  sidebar, rooms, selected, canCreate, canLimitHistory, onSelect, onCreate, onArchives, readingArchives, environment,
}: RoomSidebarProps): ReactElement {
  const { useState } = hooks
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [cwd, setCwd] = useState('')
  const [contextMode, setContextMode] = useState<ContextMode>('group')
  const [draft, change] = useState(() => historyDraft())
  const configurable = canLimitHistory && contextMode === 'full'
  const policy = configurable ? historyValues(draft) : undefined
  const close = (): void => {
    change(historyDraft())
    setName('')
    setCwd('')
    setCreating(false)
  }
  const directory = cwd.trim()
  const canCreateRoom = !saving && !!name.trim() && validWorkingDirectory(directory) && (!configurable || !!policy)
  const submit = async (): Promise<void> => {
    if (!canCreateRoom) return
    setSaving(true)
    try {
      const created = await onCreate({
        name: name.trim(), contextMode,
        ...(directory && { cwd: directory }),
        ...(policy && { historyPolicy: policy }),
      })
      if (created) close()
    } finally {
      setSaving(false)
    }
  }
  return el('aside', { className: 'sqr-sidebar', id: sidebar.id, hidden: sidebar.collapsed, 'aria-label': t('rooms.title') },
    el('div', { className: 'sqr-sidebar-head' },
      sidebar.collapsed ? null : sidebar.toggle,
      el('span', { className: 'sqr-sidebar-title' }, t('rooms.title')),
      canCreate
        ? el('button', {
          type: 'button',
          className: 'sqr-ghost-button',
          disabled: saving,
          onClick: () => creating ? close() : setCreating(true),
        }, `＋ ${t('rooms.new')}`)
        : null,
    ),
    creating ? el('fieldset', { className: 'sqr-create', disabled: saving, 'aria-busy': saving },
      el('input', {
        className: 'sqr-input',
        value: name,
        placeholder: t('rooms.namePlaceholder'),
        onChange: event => setName(event.target.value),
        onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) void submit() },
        autoFocus: true,
      }),
      h(WorkingDirectory, { scope: 'room', value: cwd, change: setCwd, submit }),
      el('label', { className: 'sqr-field' },
        el('span', { className: 'sqr-field-label' }, t('rooms.contextMode')),
        el('select', {
          className: 'sqr-input',
          value: contextMode,
          onChange: event => setContextMode(event.target.value as ContextMode),
        }, MODES.map(value => el('option', { key: value, value }, t(`context.${value}`)))),
      ),
      configurable ? h(HistoryFields, { draft, change }) : null,
      el('div', { className: 'sqr-create-actions' },
        el('button', { type: 'button', className: 'sqr-button', disabled: !canCreateRoom, onClick: submit }, t('rooms.create')),
        el('button', {
          type: 'button',
          className: 'sqr-ghost-button',
          onClick: close,
        }, t('rooms.cancel')),
      ),
    ) : null,
    el('div', { className: 'sqr-room-list' },
      onArchives ? el('button', {type:'button',className:'sqr-archives-button', 'data-action':'archives',
        'aria-pressed':!!readingArchives, onClick:onArchives},t('history.list')) : null,
      rooms.length === 0
        ? el('div', { className: 'sqr-empty' }, t('rooms.empty'), el('br'), el('span', { className: 'sqr-muted' }, t('rooms.emptyHint')))
        : rooms.map(entry => el('button', {
          key: entry.id,
          type: 'button',
          className: `sqr-room ${entry.id === selected ? 'sqr-room-active' : ''}`,
          'aria-current': entry.id === selected ? 'true' : undefined,
          onClick: () => onSelect(entry.id),
        }, entry.name)),
    ),
    environment,
  )
}
