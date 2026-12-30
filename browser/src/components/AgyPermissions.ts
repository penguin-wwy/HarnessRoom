import { el, type ReactElement } from '../react.js'
import { t } from '../locale.js'

export function AgyBypassWarning({ checked, disabled, onChange }: {
  checked: boolean
  disabled?: boolean
  onChange(value: boolean): void
}): ReactElement {
  return el('div', { className: 'sqr-full-access' },
    el('strong', null, t('permission.agyBypass') + ' · --dangerously-skip-permissions'),
    el('div', { role: 'alert' }, t('permission.agyRisk')),
    el('label', { className: 'sqr-check' },
      el('input', { type: 'checkbox', checked, disabled, 'data-action': 'confirm-agy-bypass',
        onChange: event => onChange(event.target.checked) }),
      t('permission.confirmAgy')))
}
