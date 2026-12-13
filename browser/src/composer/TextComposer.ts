/** v1 composer: plain text. The host parses @handles; the panel never splits it. */
import { el, type ReactElement, type RefObject } from '../react.js'
import { t } from '../locale.js'

export interface TextComposerProps {
  value: string
  busy: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  onChange(text: string): void
  onSubmit(): void
}

export function TextComposer({ value, busy, inputRef, onChange, onSubmit }: TextComposerProps): ReactElement {
  return el('div', { className: 'sqr-editor-wrap' },
    el('textarea', {
      ref: inputRef,
      className: 'sqr-textarea',
      value,
      placeholder: t('composer.placeholder'),
      onChange: event => onChange(event.target.value),
      onKeyDown: event => {
        if (event.key !== 'Enter' || event.shiftKey) return
        event.preventDefault()
        onSubmit()
      },
    }),
    el('div', { className: 'sqr-composer-actions' },
      el('span', { className: 'sqr-hint' }, t('composer.hint')),
      el('button', {
        type: 'button',
        className: 'sqr-button',
        disabled: busy || value.trim() === '',
        onClick: onSubmit,
      }, busy ? t('composer.sending') : t('composer.send')),
    ),
  )
}
