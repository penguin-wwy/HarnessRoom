/** v2 composer: an ordered list of recipient tokens and literal text. Only tokens address. */
import { el, hooks, type ReactElement, type RefObject } from '../react.js'
import { t } from '../locale.js'
import type { Member, SegmentInput } from '../types.js'
import {
  ALL, caretRange, caretText, createToken, filterRoster, hasStaleRecipient, ignoredPrefix, insertText, insertToken,
  mentionQuery, readTokens, removeAdjacentToken, renderTokens, toSegments, TOKEN_SELECTOR,
  type EditorToken, type MentionQuery, type RosterEntry,
} from './tokens.js'

export interface SegmentEditorHandle {
  insertMember(member: Member): void
  focus(): void
}

export interface SegmentEditorProps {
  members: readonly Member[]
  initialTokens: readonly EditorToken[]
  /** Bumped by the parent after a committed send; the editor then empties. */
  clearSignal: number
  busy: boolean
  singleRound: boolean
  supportsSingleRound: boolean
  onSingleRoundChange(checked: boolean): void
  controller: RefObject<SegmentEditorHandle | null>
  onChange(tokens: EditorToken[]): void
  onSubmit(segments: SegmentInput[]): void
  onAsk?(text: string): void
}

function plainRequest(tokens: readonly EditorToken[]): string {
  if (tokens.some(token => token.kind === 'member')) return ''
  const text = tokens.map(token => token.kind === 'text' ? token.text : '').join('').trim()
  // A partially typed address must not silently become a coordinator request.
  return text.startsWith('@') ? '' : text
}

let instances = 0

export function SegmentEditor(props: SegmentEditorProps): ReactElement {
  const { members, initialTokens, clearSignal, busy, controller, onChange, onSubmit } = props
  const { useEffect, useRef, useState } = hooks
  const root = useRef<HTMLDivElement | null>(null)
  const composing = useRef(false)
  const cleared = useRef(false)
  /** The last caret the user left inside the editor; picking a member returns to it. */
  const lastCaret = useRef<Range | null>(null)
  const [draft, setDraft] = useState<EditorToken[]>([...initialTokens])
  const [notice, setNotice] = useState<string | null>(null)
  const [options, setOptions] = useState<RosterEntry[]>([])
  const [active, setActive] = useState(0)
  const query = useRef<MentionQuery | null>(null)
  const choices = useRef<RosterEntry[]>([])
  const index = useRef(0)
  const listId = useRef(`sqr-options-${++instances}`)
  const ids = new Set([ALL, ...members.map(member => member.id)])
  const staleHint = t('composer.staleRecipient')
  const roster: RosterEntry[] = [
    { id: ALL, handle: ALL, name: t('composer.everyone'), role: '' },
    ...members.map(member => ({ id: member.id, handle: member.handle, name: member.name, role: member.role })),
  ]

  const rememberCaret = (): void => {
    const element = root.current
    if (element === null) return
    const range = caretRange(element.ownerDocument.getSelection(), element)
    if (range !== null) lastCaret.current = range.cloneRange()
  }

  const closeList = (): void => {
    query.current = null
    choices.current = []
    index.current = 0
    setOptions([])
    setActive(0)
  }

  /** Open the candidate list when the caret ends a typed `@query`. */
  const updateQuery = (): void => {
    const element = root.current
    if (element === null) return
    const found = mentionQuery(element, element.ownerDocument.getSelection())
    const matches = found === null ? [] : filterRoster(roster, found.text)
    if (found === null || matches.length === 0) {
      closeList()
      return
    }
    query.current = found
    choices.current = matches
    index.current = 0
    setOptions(matches)
    setActive(0)
  }

  const refresh = (): void => {
    const element = root.current
    if (element === null) return
    rememberCaret()
    const tokens = readTokens(element)
    setDraft(tokens)
    onChange(tokens)
    updateQuery()
  }

  // Recipient chips live in the editable DOM. Updating their titles must not replace the draft or move the caret.
  hooks.useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    for (const chip of element.querySelectorAll<HTMLElement>(TOKEN_SELECTOR)) {
      const stale = !ids.has(chip.dataset.memberId ?? '')
      chip.classList.toggle('sqr-token-stale', stale)
      chip.title = stale ? staleHint : ''
    }
  }, [draft, members, staleHint])

  useEffect(() => {
    const element = root.current
    if (element !== null) element.replaceChildren(...renderTokens(element.ownerDocument, initialTokens))
    refresh()
    return () => { controller.current = null }
    // The parent remounts the editor with a key to load another draft.
  }, [])

  useEffect(() => {
    if (!cleared.current) {
      cleared.current = true
      return
    }
    const element = root.current
    if (element !== null) {
      element.replaceChildren()
      lastCaret.current = null
      element.focus()
    }
    setNotice(null)
    closeList()
    refresh()
  }, [clearSignal])

  useEffect(() => {
    controller.current = {
      insertMember(member) {
        const element = root.current
        if (element === null) return
        const selection = element.ownerDocument.getSelection()
        // Focusing elsewhere drops the live caret; the remembered one keeps the token in place.
        insertToken(element, createToken(element.ownerDocument, member.id, member.handle), selection, lastCaret.current)
        element.focus()
        closeList()
        refresh()
      },
      focus() { root.current?.focus() },
    }
  })

  /** Replace the typed `@query` with one atomic token. */
  const confirm = (entry: RosterEntry): void => {
    const element = root.current
    const found = query.current
    if (element === null || found === null) return
    const range = element.ownerDocument.createRange()
    range.setStart(found.node, found.start)
    range.setEnd(found.node, found.end)
    insertToken(element, createToken(element.ownerDocument, entry.id, entry.handle), element.ownerDocument.getSelection(), range)
    setNotice(null)
    closeList()
    refresh()
  }

  // Never silently downgrade a checked draft after a host change.
  const unsupported = props.singleRound && !props.supportsSingleRound
  const submit = (): void => {
    const element = root.current
    if (element === null || busy || unsupported) return
    const tokens = readTokens(element)
    // A stale recipient rejects the whole message here; the host validates again.
    if (hasStaleRecipient(tokens, ids)) {
      setNotice('composer.staleRecipient')
      return
    }
    const segments = toSegments(tokens)
    if (segments.length === 0) {
      const text = plainRequest(tokens)
      if (props.onAsk && text) {
        setNotice(null)
        props.onAsk(text)
        return
      }
      setNotice('composer.empty')
      return
    }
    setNotice(null)
    onSubmit(segments)
  }

  const move = (step: number): void => {
    const total = choices.current.length
    if (total === 0) return
    index.current = (index.current + step + total) % total
    setActive(index.current)
  }

  const ignored = ignoredPrefix(draft)
  const segments = toSegments(draft)
  const canAsk = !!props.onAsk && !!plainRequest(draft)
  const stale = hasStaleRecipient(draft, ids)
  // A stale token and an ignored prefix are both visible before the user tries to send.
  const hint = unsupported ? t('composer.singleRoundUnsupported') : notice ? t(notice) : (stale
    ? staleHint
    : ignored === '' ? t(props.singleRound ? 'composer.singleRoundHint' : props.onAsk ? 'coord.hint' : 'composer.segmentsHint') : `${t('composer.ignoredPrefix')}「${ignored.slice(0, 40)}」`)
  const current = options[active]
  return el('div', { className: 'sqr-editor-wrap' },
    options.length === 0 ? null : el('ul', {
      className: 'sqr-options',
      id: listId.current,
      role: 'listbox',
      'aria-label': t('composer.candidates'),
      onMouseDown: event => event.preventDefault(),
    },
    options.map((option, position) => el('li', {
      key: option.id,
      id: `${listId.current}-${option.id}`,
      role: 'option',
      'aria-selected': position === active,
      className: 'sqr-option' + (position === active ? ' sqr-option-active' : ''),
      onClick: () => confirm(option),
    },
    el('span', { className: 'sqr-option-handle' }, '@' + option.handle),
    option.id === ALL ? null : el('span', { className: 'sqr-option-name' }, option.name),
    option.role === '' ? null : el('span', { className: 'sqr-option-role' }, option.role),
    ))),
    el('div', {
      ref: root,
      className: 'sqr-editor',
      contentEditable: true,
      suppressContentEditableWarning: true,
      role: 'textbox',
      'aria-multiline': true,
      'aria-label': t('composer.segmentsPlaceholder'),
      'aria-expanded': options.length > 0,
      'aria-controls': options.length === 0 ? undefined : listId.current,
      'aria-activedescendant': current === undefined ? undefined : `${listId.current}-${current.id}`,
      'data-placeholder': t(props.onAsk ? 'coord.placeholder' : 'composer.segmentsPlaceholder'),
      onInput: () => { if (!composing.current) refresh() },
      onCompositionStart: () => { composing.current = true },
      onCompositionEnd: () => { composing.current = false; refresh() },
      onKeyUp: () => rememberCaret(),
      onClick: () => { rememberCaret(); updateQuery() },
      onKeyDown: event => {
        // An input method owns Enter until its composition ends.
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
        if (options.length > 0) {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            move(event.key === 'ArrowUp' ? -1 : 1)
            return
          }
          // While candidates are open, Enter and Tab only confirm; they never send.
          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault()
            const entry = choices.current[index.current]
            if (entry !== undefined) confirm(entry)
            return
          }
          if (['Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            closeList()
            return
          }
        }
        if (event.key === 'Backspace' || event.key === 'Delete') {
          const element = root.current
          if (element !== null && removeAdjacentToken(element, element.ownerDocument.getSelection(), event.key === 'Backspace' ? 'backward' : 'forward')) {
            event.preventDefault()
            setNotice(null)
            refresh()
          }
          return
        }
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (!event.shiftKey) {
          submit()
          return
        }
        const element = root.current
        if (element !== null) {
          insertText(element, '\n', element.ownerDocument.getSelection())
          refresh()
        }
      },
      onPaste: event => {
        event.preventDefault()
        const element = root.current
        if (element === null) return
        // Pasted text is literal: it never creates a recipient.
        insertText(element, event.clipboardData.getData('text/plain'), element.ownerDocument.getSelection())
        refresh()
      },
      onDrop: event => event.preventDefault(),
    }),
    el('div', { className: 'sqr-composer-actions' },
      el('span', { className: 'sqr-hint' + (notice === null && !stale && ignored === '' && !unsupported ? '' : ' sqr-warn') }, hint),
      el('div', { className: 'sqr-send-actions' },
        props.supportsSingleRound || props.singleRound
          ? el('label', { className: 'sqr-single-round', title: t('composer.singleRoundHint') },
              el('input', { type: 'checkbox', checked: props.singleRound, disabled: busy,
                onChange: event => props.onSingleRoundChange(event.currentTarget.checked) }),
              t('composer.singleRound'))
          : null,
        el('button', {
          type: 'button',
          className: 'sqr-button',
          disabled: busy || unsupported || (!canAsk && segments.length === 0),
          onClick: submit,
        }, busy ? t('composer.sending') : t(canAsk ? 'coord.ask' : 'composer.send')),
      ),
    ),
  )
}

/** Exposed for tests that drive the caret directly. */
export { caretText }
