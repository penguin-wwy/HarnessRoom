/** Member chips. Picking a member addresses it in the composer; removal needs management support. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { isInterruptedMember, type Member, type TaskAction } from '../types.js'
import { memberLabel, ModelTags } from './primitives.js'

export interface MemberBarProps {
  members: readonly Member[]
  canRemove: boolean
  onPick(member: Member): void
  onRemove(member: Member): void
  /** Session actions the current user may take. Omit for none. */
  actions?: readonly TaskAction[]
  /** Member IDs with a session request in flight. */
  pending?: Readonly<Record<string, 'recover' | 'reset'>>
  onRecover?(member: Member): void
  onReset?(member: Member): void
}

export function MemberBar(props: MemberBarProps): ReactElement {
  const { members, canRemove, onPick, onRemove, actions = [], pending = {}, onRecover, onReset } = props
  const { useState } = hooks
  // Reset abandons the old conversation binding, so it always asks first.
  const [confirming, setConfirming] = useState<string | null>(null)
  return el('div', { className: 'sqr-members' },
    el('span', { className: 'sqr-members-title' }, t('members.title')),
    members.length === 0
      ? el('span', { className: 'sqr-muted' }, `${t('members.empty')} — ${t('members.emptyHint')}`)
      : members.map(member => el('span', {
        className: 'sqr-chip',
        key: member.id,
        'data-member': member.id,
        title: `${member.name} · ${member.adapter?.kind ?? 'dsh'}${member.adapter?.transport === undefined ? '' : ` · ${member.adapter.transport}`}${member.adapter?.permission === undefined ? '' : ` · ${member.adapter.permission}`}`,
      },
      el('button', {
        type: 'button',
        className: 'sqr-chip-name',
        onClick: () => onPick(member),
        title: `@${member.handle}`,
      },
      el('span', { className: `sqr-dot sqr-dot-${member.status ?? 'idle'}` }),
      el('span', null, memberLabel(member)),
      member.adapter.transport === 'cli'
        ? el('span', { className: 'sqr-chip-role', title: t('backend.resultOnly') }, t('transport.cli'))
        : null,
      h(ModelTags, { info: member.modelInfo }),
      member.role === '' ? null : el('span', { className: 'sqr-chip-role' }, member.role),
      ),
      canRemove
        ? el('button', {
          type: 'button',
          className: 'sqr-chip-remove',
          onClick: () => onRemove(member),
          title: t('members.removeHint'),
          'aria-label': `${t('members.remove')} @${member.handle}`,
        }, '×')
        : null,
      actions.includes('recover') && isInterruptedMember(member)
        ? el('button', {
          type: 'button',
          className: 'sqr-action',
          'data-action': 'recover',
          disabled: pending[member.id] !== undefined,
          onClick: () => onRecover?.(member),
        }, t('action.recover'))
        : null,
      actions.includes('reset')
        ? (confirming === member.id
          ? el('span', { className: 'sqr-confirm' },
            el('span', null, t('action.resetConfirm')),
            el('button', {
              type: 'button',
              className: 'sqr-action',
              'data-action': 'confirm-reset',
              disabled: pending[member.id] !== undefined,
              onClick: () => { setConfirming(null); onReset?.(member) },
            }, t('action.confirm')),
            el('button', {
              type: 'button',
              className: 'sqr-action',
              'data-action': 'cancel-reset',
              onClick: () => setConfirming(null),
            }, t('action.cancel')))
          : el('button', {
            type: 'button',
            className: 'sqr-action',
            'data-action': 'reset',
            disabled: pending[member.id] !== undefined,
            onClick: () => setConfirming(member.id),
          }, t('action.reset')))
        : null,
      )),
  )
}
