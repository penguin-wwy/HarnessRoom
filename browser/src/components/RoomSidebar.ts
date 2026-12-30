/** Room list and room creation. Only the choices the host declares are offered. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { HistoryFields, historyDraft, historyValues } from './HistoryPolicy.js'
import { validWorkingDirectory, WorkingDirectory } from './WorkingDirectory.js'
import type { ContextMode, CreateRoomInput, RoomRef } from '../types.js'

export interface RoomSidebarProps {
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

export function RoomSidebar({ rooms, selected, canCreate, canLimitHistory, onSelect, onCreate, onArchives, readingArchives, environment }: RoomSidebarProps): ReactElement {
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
  return el('aside', { className: 'sqr-sidebar' },
    el('div', { className: 'sqr-sidebar-head' },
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
