import type { ForkPreview } from '../../../contracts/room-ui/v2.js'
import { el, h, type ReactElement } from '../react.js'
import { language, t } from '../locale.js'
import { Field } from './primitives.js'

export interface ForkDraft {
  sourceId: string
  preview?: ForkPreview
  checking?: boolean
  errorKey?: string
  includeEarlier?: boolean
  confirmed?: boolean
}

const label = (key: string) => t('fork.' + key)

export function ForkPicker({ draft, full, native, agy, change, check }: {
  draft?: ForkDraft
  full: boolean
  native: boolean
  agy?: boolean
  change(draft?: ForkDraft): void
  check?(): void
}): ReactElement {
  const point = draft?.preview
  const choice = (fork: boolean) => el('button', {
    type: 'button', 'aria-pressed': !!draft === fork, 'data-action': fork ? 'use-fork' : 'use-new',
    onClick: () => { if (!!draft !== fork) change(fork ? { sourceId: '' } : undefined) },
  }, label(fork ? 'branch' : 'fresh'))
  return el('div', { className: 'sqr-fork' },
    el('div', { className: 'sqr-fork-source' },
      el('span', { className: 'sqr-field-label' }, label('source')),
      el('div', { role: 'group', 'aria-label': label('source') }, choice(false), choice(true))),
    draft ? el('div', { className: 'sqr-fork-body' },
      agy ? el('div', { className: 'sqr-fork-notice' }, label('copyAgy')) :
      native ? el('div', { className: 'sqr-fork-notice' }, label('copySession')) : null,
      el('div', { className: 'sqr-fork-input' },
        h(Field, { label: label(agy ? 'agy' : native ? 'session' : 'id') }, el('input', {
          className: 'sqr-input', 'data-field': native || agy ? 'fork-session' : 'fork-thread', value: draft.sourceId, maxLength: 256,
          autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, placeholder: label(native || agy ? 'pasteSession' : 'paste'),
          onChange: e => change({ sourceId: e.currentTarget.value }),
        })),
        el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'check-fork',
          disabled: !check || draft.checking || !draft.sourceId.trim(), onClick: check,
        }, label(draft.checking ? 'checking' : point ? 'checked' : 'check'))),
      draft.errorKey ? el('div', { className: 'sqr-form-error', role: 'alert' }, t(draft.errorKey)) : null,
      point ? el('div', { className: 'sqr-fork-preview', role: 'status' },
        el('strong', null, label(agy ? 'updated' : 'through') + ' ' + new Date(point.completedAt).toLocaleString(language())),
        el('span', null, [point.provider, point.model, point.reasoningEffort].filter(Boolean).join(' · ')),
        native ? el('span', null, label('preset') + ' · ' + (point.preset || label('defaultPreset'))) : null,
        point.active ? el('span', null, label('active')) : null,
        point.checkPrevious ? el('span', { className: 'sqr-form-error' }, label('previous')) : null) : null,
      el('div', { className: 'sqr-fork-notice' }, label('privacy')),
      point && full ? el('label', { className: 'sqr-check' }, el('input', {
        type: 'checkbox', 'data-field': 'fork-history', checked: !!draft.includeEarlier,
        onChange: e => change({ ...draft, includeEarlier: e.currentTarget.checked, confirmed: false }),
      }), label('history')) : null,
      point ? el('label', { className: 'sqr-check' }, el('input', {
        type: 'checkbox', 'data-field': 'fork-confirm', checked: !!draft.confirmed,
        onChange: e => change({ ...draft, confirmed: e.currentTarget.checked }),
      }), label('confirm')) : null) : null)
}
