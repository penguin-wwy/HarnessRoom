/** Room list and room creation. Only the choices the host declares are offered. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { HistoryFields, historyDraft, historyValues } from './HistoryPolicy.js'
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
  onCreate(input: CreateRoomInput): void
}

const MODES = ['full', 'group', 'direct'] as const

export function RoomSidebar({ rooms, selected, canCreate, canLimitHistory, onSelect, onCreate, onArchives, readingArchives, environment }: RoomSidebarProps): ReactElement {
  const { useState } = hooks
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [contextMode, setContextMode] = useState<ContextMode>('group')
  const [draft, change] = useState(() => historyDraft())
  const configurable = canLimitHistory && contextMode === 'full'
  const policy = configurable ? historyValues(draft) : undefined
  const submit = (): void => {
    const trimmed = name.trim()
    if (trimmed === '' || (configurable && !policy)) return
    onCreate({ name: trimmed, contextMode, ...(policy && { historyPolicy: policy }) })
    change(historyDraft())
    setName('')
    setCreating(false)
  }
  return el('aside', { className: 'sqr-sidebar' },
    el('div', { className: 'sqr-sidebar-head' },
      el('span', { className: 'sqr-sidebar-title' }, t('rooms.title')),
      canCreate
        ? el('button', {
          type: 'button',
          className: 'sqr-ghost-button',
          onClick: () => setCreating(value => !value),
        }, `＋ ${t('rooms.new')}`)
        : null,
    ),
    creating ? el('div', { className: 'sqr-create' },
      el('input', {
        className: 'sqr-input',
        value: name,
        placeholder: t('rooms.namePlaceholder'),
        onChange: event => setName(event.target.value),
        onKeyDown: event => { if (event.key === 'Enter') submit() },
        autoFocus: true,
      }),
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
        el('button', { type: 'button', className: 'sqr-button', disabled: configurable && !policy, onClick: submit }, t('rooms.create')),
        el('button', {
          type: 'button',
          className: 'sqr-ghost-button',
          onClick: () => { setCreating(false); setName(''); change(historyDraft()) },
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
