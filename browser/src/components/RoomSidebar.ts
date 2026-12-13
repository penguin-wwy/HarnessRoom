/** Room list and room creation. Creation is hidden when the host offers no management. */
import { el, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { RoomRef } from '../types.js'

export interface RoomSidebarProps {
  rooms: readonly RoomRef[]
  selected: string | null
  canCreate: boolean
  onSelect(id: string): void
  onCreate(name: string): void
}

export function RoomSidebar({ rooms, selected, canCreate, onSelect, onCreate }: RoomSidebarProps): ReactElement {
  const { useState } = hooks
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const create = (): void => {
    const trimmed = name.trim()
    if (trimmed === '') return
    onCreate(trimmed)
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
        onKeyDown: event => { if (event.key === 'Enter') create() },
        autoFocus: true,
      }),
      el('div', { className: 'sqr-create-actions' },
        el('button', { type: 'button', className: 'sqr-button', onClick: create }, t('rooms.create')),
        el('button', {
          type: 'button',
          className: 'sqr-ghost-button',
          onClick: () => { setCreating(false); setName('') },
        }, t('rooms.cancel')),
      ),
    ) : null,
    el('div', { className: 'sqr-room-list' },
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
  )
}
