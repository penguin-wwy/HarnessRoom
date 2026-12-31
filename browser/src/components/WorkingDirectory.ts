import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, type RoomAdmin } from '../types.js'
import { Field } from './primitives.js'

/** The host may run on a different OS from the browser. Let it resolve the actual path. */
export function validWorkingDirectory(value: string): boolean {
  const path = value.trim()
  return !path || (path.length <= 4096 && !path.includes('\0') && /^(?:[A-Za-z]:)?[\\/]/.test(path))
}

interface Props {
  scope: 'room' | 'member' | 'edit'
  value: string
  roomCwd?: string
  disabled?: boolean
  change(value: string): void
  submit?(): void
}

export function WorkingDirectory({ scope, value, roomCwd, change, submit, disabled }: Props): ReactElement {
  const room = scope !== 'member'
  const editing = scope === 'edit'
  const valid = validWorkingDirectory(value) && (!editing || !!value.trim())
  return h(Field, { label: t(room ? 'rooms.cwd' : 'members.fieldCwd') },
    el('input', {
      className: 'sqr-input', 'data-field': scope + '-cwd', value, dir: 'ltr',
      autoFocus: editing, disabled,
      spellCheck: false, autoCapitalize: 'none', autoComplete: 'off', autoCorrect: 'off',
      'aria-invalid': !valid, placeholder: roomCwd || t('rooms.cwdPlaceholder'),
      title: value.trim() || roomCwd,
      onChange: event => change(event.target.value),
      onKeyDown: event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit?.() },
    }),
    valid
      ? el('span', { className: 'sqr-field-note' }, t(editing ? 'rooms.editCwdHint' : room ? 'rooms.cwdHint' : 'members.cwdHint'))
      : el('span', { className: 'sqr-form-error', role: 'alert' }, t(editing ? 'rooms.requiredCwd' : 'rooms.invalidCwd')))
}

interface EditorProps {
  room: string
  cwd: string
  online: boolean
  save: NonNullable<RoomAdmin['setRoomCwd']>
  close(): void
  reload(): void
}

export function WorkingDirectoryEditor({ room, cwd, online, save, close, reload }: EditorProps): ReactElement {
  const { useState, useRef, useEffect } = hooks
  const [initial] = useState(cwd)
  const [value, setValue] = useState(cwd)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  const saving = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const stale = initial !== cwd || failure === 'stale-configuration'
  const next = value.trim()
  const disabled = !online || busy || stale || !next || next === initial || !validWorkingDirectory(next)
  async function submit() {
    if (disabled || saving.current || !alive.current) return
    saving.current = true
    setBusy(true)
    setFailure('')
    try {
      await save({ room, expectedCwd: initial, cwd: next })
      if (alive.current) { close(); reload() }
    } catch (cause) {
      if (!alive.current) return
      const code = errorCode(cause) || 'unknown'
      setFailure(code)
      if (code === 'stale-configuration') reload()
    } finally {
      saving.current = false
      if (alive.current) setBusy(false)
    }
  }
  const error = stale ? 'rooms.cwdStale' : failure === 'workspace-unavailable' ? 'rooms.cwdUnavailable'
    : failure === 'invalid-workspace' ? 'rooms.requiredCwd'
    : failure === 'forbidden' || failure === 'unauthenticated' ? 'action.denied' : failure ? 'rooms.cwdFailed' : ''
  return el('section', { className: 'sqr-permissions sqr-cwd-editor', 'aria-label': t('rooms.editCwd'),
    onKeyDown: event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) close() },
  },
  h(WorkingDirectory, { scope: 'edit', value, disabled: busy || stale,
    change: text => { setValue(text); setFailure('') }, submit: () => { void submit() } }),
  el('div', { className: 'sqr-limit-footer' },
    error ? el('span', { className: 'sqr-form-error', role: 'alert' }, t(error)) : null,
    el('div', { className: 'sqr-actions' },
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: close, disabled: busy }, t('rooms.cancel')),
      el('button', { type: 'button', className: 'sqr-button', 'data-action': 'save-room-cwd',
        disabled, onClick: () => { void submit() } }, t('rooms.saveCwd')))))
}
