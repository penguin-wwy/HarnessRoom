/** Member chips. Picking a member addresses it in the composer; removal needs management support. */
import { el, h, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { Member } from '../types.js'
import { memberLabel, ModelTags } from './primitives.js'

export interface MemberBarProps {
  members: readonly Member[]
  canRemove: boolean
  onPick(member: Member): void
  onRemove(member: Member): void
}

export function MemberBar({ members, canRemove, onPick, onRemove }: MemberBarProps): ReactElement {
  return el('div', { className: 'sqr-members' },
    el('span', { className: 'sqr-members-title' }, t('members.title')),
    members.length === 0
      ? el('span', { className: 'sqr-muted' }, `${t('members.empty')} — ${t('members.emptyHint')}`)
      : members.map(member => el('span', {
        className: 'sqr-chip',
        key: member.id,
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
      h(ModelTags, { info: member.modelInfo }),
      member.role === '' ? null : el('span', { className: 'sqr-chip-role' }, member.role),
      ),
      canRemove
        ? el('button', {
          type: 'button',
          className: 'sqr-chip-remove',
          onClick: () => onRemove(member),
          title: t('members.remove'),
          'aria-label': `${t('members.remove')} @${member.handle}`,
        }, '×')
        : null,
      )),
  )
}
