/** Room list and room creation. Only the choices the host declares are offered. */
import { el, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { ContextMode, CreateRoomInput, Protocol, RoomRef } from '../types.js'

export interface RoomSidebarProps {
  rooms: readonly RoomRef[]
  selected: string | null
  /** What the host can create. An empty protocol list hides room creation. */
  create: { protocols: readonly Protocol[]; contextModes: readonly ContextMode[] }
  onSelect(id: string): void
  onCreate(input: CreateRoomInput): void
}

const POLICIES = ['mention-only', 'broadcast'] as const

export function RoomSidebar({ rooms, selected, create, onSelect, onCreate }: RoomSidebarProps): ReactElement {
  const { useState } = hooks
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [protocol, setProtocol] = useState<Protocol>(create.protocols.includes(1) ? 1 : create.protocols[0] ?? 1)
  const [policy, setPolicy] = useState<typeof POLICIES[number]>('mention-only')
  const [contextMode, setContextMode] = useState<ContextMode>('group')
  const canCreate = create.protocols.length > 0
  const submit = (): void => {
    const trimmed = name.trim()
    if (trimmed === '') return
    // Legacy policy stays inside v1; a v2 room carries a context mode instead.
    onCreate(protocol === 1
      ? { name: trimmed, protocol, policy }
      : { name: trimmed, protocol, ...(create.contextModes.length === 0 ? {} : { contextMode }) })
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
      create.protocols.length > 1
        ? el('label', { className: 'sqr-field' },
          el('span', { className: 'sqr-field-label' }, t('rooms.protocol')),
          el('select', {
            className: 'sqr-input',
            value: protocol,
            onChange: event => setProtocol(Number(event.target.value) === 2 ? 2 : 1),
          },
          create.protocols.map(value => el('option', { key: value, value }, t(`rooms.protocol.v${value}`))),
          ))
        : null,
      protocol === 1
        ? el('label', { className: 'sqr-field' },
          el('span', { className: 'sqr-field-label' }, t('rooms.policy')),
          el('select', {
            className: 'sqr-input',
            value: policy,
            onChange: event => setPolicy(event.target.value === 'broadcast' ? 'broadcast' : 'mention-only'),
          },
          POLICIES.map(value => el('option', { key: value, value }, t(`rooms.policy.${value}`))),
          ))
        : create.contextModes.length === 0
          ? null
          : el('label', { className: 'sqr-field' },
            el('span', { className: 'sqr-field-label' }, t('rooms.contextMode')),
            el('select', {
              className: 'sqr-input',
              value: contextMode,
              onChange: event => setContextMode(event.target.value as ContextMode),
            },
            create.contextModes.map(value => el('option', { key: value, value }, t(`context.${value}`))),
            )),
      el('div', { className: 'sqr-create-actions' },
        el('button', { type: 'button', className: 'sqr-button', onClick: submit }, t('rooms.create')),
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
