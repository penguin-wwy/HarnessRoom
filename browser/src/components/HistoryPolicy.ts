import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, type HistoryPolicy, type RoomAdmin } from '../types.js'
import { Field } from './primitives.js'

const choices = ['unlimited', 'messages', 'characters', 'both'] as const
type Choice = typeof choices[number]
interface Draft {
  choice: Choice
  messages: string
  characters: string
}

export function historyDraft(policy: HistoryPolicy = {}): Draft {
  const { maxMessages, maxCharacters } = policy
  return {
    choice: maxMessages ? (maxCharacters ? 'both' : 'messages') : maxCharacters ? 'characters' : 'unlimited',
    messages: String(maxMessages ?? 15),
    characters: String(maxCharacters ?? 14000),
  }
}

function positive(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
}

export function historyValues(draft: Draft): HistoryPolicy | undefined {
  const policy: HistoryPolicy = {}
  if (draft.choice === 'messages' || draft.choice === 'both') {
    if (!positive(draft.messages)) return undefined
    policy.maxMessages = Number(draft.messages)
  }
  if (draft.choice === 'characters' || draft.choice === 'both') {
    if (!positive(draft.characters)) return undefined
    policy.maxCharacters = Number(draft.characters)
  }
  return policy
}

export function historySummary(policy: HistoryPolicy): string {
  const limits = [
    policy.maxMessages && t('limits.count').replace('{n}', String(policy.maxMessages)),
    policy.maxCharacters && t('limits.length').replace('{n}', String(policy.maxCharacters)),
  ].filter(Boolean)
  return t('limits.label') + ' · ' + (limits.join(' / ') || t('limits.unlimited'))
}

export function HistoryFields({ draft, change, disabled }: {
  draft: Draft; change(next: Draft): void; disabled?: boolean
}): ReactElement {
  function numeric(field: 'messages' | 'characters') {
    if (draft.choice !== 'both' && draft.choice !== field) return null
    return h(Field, { label: t('limits.' + field + 'Label') }, el('input', {
      className: 'sqr-input', type: 'text', inputMode: 'numeric', autoComplete: 'off',
      'data-field': 'history-' + field, value: draft[field], disabled,
      'aria-invalid': !positive(draft[field]),
      onChange: event => change({ ...draft, [field]: event.target.value }),
    }))
  }
  return el('div', { className: 'sqr-limit-fields' },
    h(Field, { label: t('limits.label') }, el('select', {
      className: 'sqr-input', 'data-field': 'history-kind', value: draft.choice, disabled,
      onChange: event => change({ ...draft, choice: event.target.value as Choice }),
    }, ...choices.map(choice => el('option', { key: choice, value: choice }, t('limits.' + choice))))),
    numeric('messages'), numeric('characters'),
    historyValues(draft)
      ? el('span', { className: 'sqr-field-note' }, t('limits.' + draft.choice + 'Hint'))
      : el('span', { className: 'sqr-form-error', role: 'alert' }, t('limits.invalid')))
}

interface EditorProps {
  room: string
  policy: HistoryPolicy
  revision: number
  save: NonNullable<RoomAdmin['setHistoryPolicy']>
  close(): void
  reload(): void
}

export function HistoryPolicyEditor({ room, policy, revision, save, close, reload }: EditorProps): ReactElement {
  const { useState, useRef, useEffect } = hooks
  const [initial] = useState(revision)
  const [draft, change] = useState(() => historyDraft(policy))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  const saving = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const next = historyValues(draft)
  const stale = initial !== revision
  async function submit() {
    if (saving.current || stale || !next || !alive.current) return
    saving.current = true
    setBusy(true)
    setError('')
    try {
      await save({ room, expectedRevision: initial, historyPolicy: next })
      if (alive.current) close()
    } catch (cause) {
      if (!alive.current) return
      const code = errorCode(cause)
      setError(t(code === 'stale-configuration' ? 'limits.stale'
        : code === 'unauthenticated' || code === 'forbidden' ? 'action.denied' : 'limits.failed'))
    } finally {
      saving.current = false
      if (alive.current) { setBusy(false); reload() }
    }
  }
  return el('section', { className: 'sqr-permissions sqr-limit-editor', 'aria-label': t('limits.label') },
    h(HistoryFields, { draft, change, disabled: busy || stale }),
    el('div', { className: 'sqr-limit-footer' },
      stale || error ? el('span', { className: 'sqr-form-error', role: 'alert' }, stale ? t('limits.stale') : error)
        : el('span', { className: 'sqr-muted' }, t('limits.next')),
      el('div', { className: 'sqr-actions' },
        el('button', { type: 'button', className: 'sqr-ghost-button', onClick: close }, t('rooms.cancel')),
        el('button', { type: 'button', className: 'sqr-button', 'data-action': 'save-history-policy',
          disabled: busy || stale || !next, onClick: () => { void submit() } }, t('limits.save')))))
}
