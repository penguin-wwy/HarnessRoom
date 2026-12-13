/** v2 composer: an ordered list of recipient tokens and literal text. Only tokens address. */
import { el, hooks, type ReactElement, type RefObject } from '../react.js'
import { t } from '../locale.js'
import type { Member, SegmentInput } from '../types.js'
import {
  caretRange, caretText, createToken, hasStaleRecipient, ignoredPrefix, insertText, insertToken,
  readTokens, renderTokens, toSegments, TOKEN_SELECTOR, type EditorToken,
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
  controller: RefObject<SegmentEditorHandle | null>
  onChange(tokens: EditorToken[]): void
  onSubmit(segments: SegmentInput[]): void
}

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
  const ids = new Set(members.map(member => member.id))

  const rememberCaret = (): void => {
    const element = root.current
    if (element === null) return
    const range = caretRange(element.ownerDocument.getSelection(), element)
    if (range !== null) lastCaret.current = range.cloneRange()
  }

  const refresh = (): void => {
    const element = root.current
    if (element === null) return
    rememberCaret()
    const tokens = readTokens(element)
    for (const chip of Array.from(element.querySelectorAll<HTMLElement>(TOKEN_SELECTOR))) {
      const stale = !ids.has(chip.dataset.memberId ?? '')
      chip.classList.toggle('sqr-token-stale', stale)
      chip.title = stale ? t('composer.staleRecipient') : ''
    }
    setDraft(tokens)
    onChange(tokens)
  }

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
        refresh()
      },
      focus() { root.current?.focus() },
    }
  })

  const submit = (): void => {
    const element = root.current
    if (element === null || busy) return
    const tokens = readTokens(element)
    // A stale recipient rejects the whole message here; the host validates again.
    if (hasStaleRecipient(tokens, ids)) {
      setNotice(t('composer.staleRecipient'))
      return
    }
    const segments = toSegments(tokens)
    if (segments.length === 0) {
      setNotice(t('composer.empty'))
      return
    }
    setNotice(null)
    onSubmit(segments)
  }

  const ignored = ignoredPrefix(draft)
  const segments = toSegments(draft)
  const hint = notice ?? (ignored === '' ? t('composer.segmentsHint') : t('composer.ignoredPrefix'))
  return el('div', { className: 'sqr-editor-wrap' },
    el('div', {
      ref: root,
      className: 'sqr-editor',
      contentEditable: true,
      suppressContentEditableWarning: true,
      role: 'textbox',
      'aria-multiline': true,
      'aria-label': t('composer.placeholder'),
      'data-placeholder': t('composer.segmentsPlaceholder'),
      onInput: () => { if (!composing.current) refresh() },
      onKeyUp: () => rememberCaret(),
      onClick: () => rememberCaret(),
      onCompositionStart: () => { composing.current = true },
      onCompositionEnd: () => { composing.current = false; refresh() },
      onKeyDown: event => {
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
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
        insertText(element, event.clipboardData.getData('text/plain'), element.ownerDocument.getSelection())
        refresh()
      },
      onDrop: event => event.preventDefault(),
    }),
    el('div', { className: 'sqr-composer-actions' },
      el('span', { className: 'sqr-hint' + (ignored === '' ? '' : ' sqr-warn') }, hint),
      el('button', {
        type: 'button',
        className: 'sqr-button',
        disabled: busy || segments.length === 0,
        onClick: submit,
      }, busy ? t('composer.sending') : t('composer.send')),
    ),
  )
}

/** Exposed for tests that drive the caret directly. */
export { caretText }
