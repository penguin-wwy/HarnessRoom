/** Member chips. Picking a member addresses it in the composer; removal needs management support. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { Member, TaskAction } from '../types.js'
import { memberLabel, ModelTags } from './primitives.js'
import { permissionStatus } from './PermissionPanel.js'

export interface MemberBarProps {
  members: readonly Member[]
  canRemove: boolean
  onPick(member: Member): void
  onRemove(member: Member): void
  editing?: string | null
  onPermissions?(member: Member): void
  modelMember?: string | null
  onModel?(member: Member): void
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
  const [confirming, setConfirming] = useState<Member | null>(null)
  return el('div', { className: 'sqr-members' },
    el('span', { className: 'sqr-members-title' }, t('members.title')),
    members.length === 0
      ? el('span', { className: 'sqr-muted' }, `${t('members.empty')} — ${t('members.emptyHint')}`)
      : members.map(member => el('span', {
        className: 'sqr-chip',
        key: member.id,
        'data-member': member.id,
        title: [member.name, member.adapter.kind, member.adapter.transport,
          member.permissions ? permissionStatus(member.permissions) : member.adapter.permission].filter(Boolean).join(' · '),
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
      member.forked ? el('span', { className: 'sqr-chip-role', 'data-forked': 'true', title: t('fork.badgeHint') },
        t('fork.badge')) : null,
      member.adapter.kind === 'agy' && member.permissions?.effective?.permission === 'bypassPermissions'
        ? el('span', { className: 'sqr-chip-bypass', title: t('permission.effective') + ' · ' + t('permission.agyBypass') },
          t('permission.agyBadge')) : null,
      member.adapter.kind === 'kimi' && member.adapter.transport === 'acp' && member.kimiWebShared !== undefined
        ? el('span', { className: 'sqr-chip-role', 'data-kimi-web': member.kimiWebShared ? 'visible' : 'unconfirmed',
          title: t(member.kimiWebShared ? 'members.kimiWebHint' : 'members.kimiWebFailed') },
          member.kimiWebShared ? 'Kimi Web' : t('members.kimiWebUnknown')) : null,
      member.role === '' ? null : el('span', { className: 'sqr-chip-role' }, member.role),
      ),
      props.onModel && member.modelSettings ? el('button', {
        type: 'button', className: 'sqr-chip-permission', 'data-action': 'edit-model',
        'aria-label': t('members.fieldModel') + ' @' + member.handle, 'aria-expanded': props.modelMember === member.id,
        onClick: () => props.onModel?.(member),
      }, t('members.fieldModel')) : null,
      props.onPermissions && member.permissions?.memberId === member.id
        ? el('button', {
          type: 'button',
          className: 'sqr-chip-permission',
          'data-action': 'permissions',
          'data-state': member.permissions.applyState,
          'aria-expanded': props.editing === member.id,
          'aria-label': `${t('members.fieldPermission')} @${member.handle} · ${permissionStatus(member.permissions)}`,
          onClick: () => props.onPermissions?.(member),
        }, t('members.fieldPermission'),
        member.permissions.applyState === 'pending' || member.permissions.error || member.permissions.mismatch
          ? ` · ${permissionStatus(member.permissions)}` : null)
        : null,
      canRemove
        ? el('button', {
          type: 'button',
          className: 'sqr-chip-remove',
          onClick: () => onRemove(member),
          title: t('members.removeHint'),
          'aria-label': `${t('members.remove')} @${member.handle}`,
        }, '×')
        : null,
      actions.includes('recover') && member.control?.allowedActions.includes('recover')
        ? el('button', {
          type: 'button',
          className: 'sqr-action',
          'data-action': 'recover',
          disabled: pending[member.id] !== undefined,
          onClick: () => onRecover?.(member),
        }, t('action.recover'))
        : null,
      actions.includes('reset') && member.control?.allowedActions.includes('reset')
        ? (confirming?.id === member.id && confirming.control?.revision === member.control.revision
          ? el('span', { className: 'sqr-confirm' },
            el('span', null, t('action.resetConfirm'), ' · ', t('action.queued'), ' ', member.control.queued,
              member.control.interruptedTaskId ? ' · ' + t('action.external') : null),
            el('button', {
              type: 'button',
              className: 'sqr-action',
              'data-action': 'confirm-reset',
              disabled: pending[member.id] !== undefined,
              onClick: () => { setConfirming(null); onReset?.(confirming) },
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
            onClick: () => setConfirming(member),
          }, t('action.reset')))
        : null,
      )),
  )
}
