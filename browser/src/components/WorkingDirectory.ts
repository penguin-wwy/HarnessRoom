import { el, h, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { Field } from './primitives.js'

/** The host may run on a different OS from the browser. Let it resolve the actual path. */
export function validWorkingDirectory(value: string): boolean {
  const path = value.trim()
  return !path || (path.length <= 4096 && !path.includes('\0') && /^(?:[A-Za-z]:)?[\\/]/.test(path))
}

interface Props {
  scope: 'room' | 'member'
  value: string
  roomCwd?: string
  change(value: string): void
  submit?(): void
}

export function WorkingDirectory({ scope, value, roomCwd, change, submit }: Props): ReactElement {
  const room = scope === 'room'
  const valid = validWorkingDirectory(value)
  return h(Field, { label: t(room ? 'rooms.cwd' : 'members.fieldCwd') },
    el('input', {
      className: 'sqr-input', 'data-field': scope + '-cwd', value, dir: 'ltr',
      spellCheck: false, autoCapitalize: 'none', autoComplete: 'off', autoCorrect: 'off',
      'aria-invalid': !valid, placeholder: roomCwd || t('rooms.cwdPlaceholder'),
      title: value.trim() || roomCwd,
      onChange: event => change(event.target.value),
      onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit?.() },
    }),
    valid
      ? el('span', { className: 'sqr-field-note' }, t(room ? 'rooms.cwdHint' : 'members.cwdHint'))
      : el('span', { className: 'sqr-form-error', role: 'alert' }, t('rooms.invalidCwd')))
}
