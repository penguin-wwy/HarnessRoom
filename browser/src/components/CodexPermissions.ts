import { el, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { MemberPermissions } from '../types.js'

/** Consent is local to one edit. Never derive it from a saved or observed thread. */
export function FullAccessWarning({ policy, checked, disabled, onChange }: {
  policy: string
  checked: boolean
  disabled?: boolean
  onChange(value: boolean): void
}): ReactElement {
  return el('div', { className: 'sqr-full-access' },
    el('strong', null, t('permission.fullAccess') + ' · danger-full-access'),
    el('div', { role: 'alert' }, t('permission.fullRisk'), ' ',
      policy === 'never' ? t('permission.neverRisk') : t('permission.requestRisk')),
    el('label', { className: 'sqr-check' },
      el('input', { type: 'checkbox', checked, disabled, 'data-action': 'confirm-full-access',
        onChange: event => onChange(event.target.checked) }),
      t('permission.confirmFull'), ' (approvalPolicy = ' + policy + ')'))
}

export function PermissionConflict({ mismatch, blocked, interrupted }: {
  mismatch: NonNullable<MemberPermissions['mismatch']>
  blocked: boolean
  interrupted?: boolean
}): ReactElement {
  const { expected, actual } = mismatch
  const unknown = t('permission.unconfirmed')
  return el('span', { className: 'sqr-permission-conflict', role: 'alert' },
    el('strong', null, t('permission.mismatch')),
    el('span', null, t('permission.desired'), ' · approvalPolicy = ', expected.approvalPolicy, ' · sandbox = ', expected.sandbox),
    el('span', null, t('permission.observed'), ' · approvalPolicy = ', actual.approvalPolicy ?? unknown,
      ' · sandbox.type = ', actual.sandbox ?? unknown),
    el('span', null, t(interrupted ? 'permission.noReplay' : 'permission.noTurn'), ' ', t('permission.detach'), ' ',
      t(interrupted ? 'permission.retryRecovery' : blocked ? 'permission.resave' : 'permission.retryTurn')))
}
