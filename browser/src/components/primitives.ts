/** Small shared pieces. Every component takes state and actions through props. */
import { el, type ReactElement, type ReactNode } from '../react.js'
import { t } from '../locale.js'
import type { FeedMessage, ModelInfo } from '../types.js'

export function RoundBadge({ message }: { message: Pick<FeedMessage, 'singleRound' | 'delegationBlocked'> }): ReactElement | null {
  if (message.singleRound) return el('span', { className: 'sqr-badge' }, t('composer.singleRound'))
  if (message.delegationBlocked) return el('span', { className: 'sqr-badge', title: t('chat.delegationBlockedHint') },
    t('chat.delegationBlocked'))
  return null
}

export function Field({ label, children }: { label: string; children?: ReactNode }): ReactElement {
  return el('label', { className: 'sqr-field' },
    el('span', { className: 'sqr-field-label' }, label),
    children)
}

/** Configured values are dashed; a backend report wins. An unknown effort is hidden, a native `off` is not. */
export function ModelTags({ info }: { info?: ModelInfo | null }): ReactElement | null {
  if (!info?.model) return null
  const configured = info.source === 'configured'
  const title = configured ? `${info.model} · ${t('model.configured')}` : info.model
  return el('span', { className: 'sqr-tags' },
    el('span', { className: 'sqr-model' + (configured ? ' sqr-configured' : ''), title }, info.model),
    info.reasoningEffort
      ? el('span', { className: 'sqr-effort', title: `${t('model.reasoning')} · ${info.reasoningEffort}` }, info.reasoningEffort)
      : null,
  )
}

/** Older messages also used the canonical English name for the built-in coordinator. */
export function coordinatorLabel(name?: string): string {
  return name && name !== 'Coordinator' ? name : t('coord.name')
}

export function memberLabel(from: { name?: string; handle?: string }): string {
  const { name, handle } = from
  return name !== undefined && handle !== undefined && name.toLowerCase() !== handle
    ? `${name} @${handle}`
    : `@${handle ?? name ?? ''}`
}

export function SidebarIcon({ side, collapsed }: { side: 'left' | 'right'; collapsed: boolean }): ReactElement {
  return el('svg', {
    viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': true,
    stroke: 'currentColor', strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round',
  }, el('g', { transform: side === 'right' ? 'translate(20 0) scale(-1 1)' : undefined },
    el('rect', { x: 1.75, y: 2.75, width: 16.5, height: 14.5, rx: 2.5 }),
    el('path', { d: 'M7 3v14' }),
    el('path', { d: collapsed ? 'M11.5 7.5 14 10l-2.5 2.5' : 'M14 7.5 11.5 10l2.5 2.5' })))
}

/** The sidebar glyph: two speech bubbles with member dots. */
export function RoomIcon({ size }: { size?: number }): ReactElement {
  return el('svg', {
    viewBox: '0 0 36 36',
    width: size,
    height: size,
    fill: 'none',
    'aria-hidden': true,
    style: { display: 'block' },
  },
  el('path', {
    d: 'M5.5 13.2a4 4 0 0 1 4-4h10.2a4 4 0 0 1 4 4v4.4a4 4 0 0 1-4 4h-5.1l-4.4 3v-3h-.7a4 4 0 0 1-4-4v-4.4Z',
    fill: 'currentColor',
    opacity: 0.92,
  }),
  el('path', {
    d: 'M21.5 21.6a3.4 3.4 0 0 1 3.4-3.4h2.4a3.4 3.4 0 0 1 3.4 3.4v3a3.4 3.4 0 0 1-3.4 3.4h-.6v2.6l-3.6-2.6h-1.2a3.4 3.4 0 0 1-3.4-3.4v-3Z',
    fill: 'currentColor',
    opacity: 0.45,
  }),
  el('circle', { cx: 12, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
  el('circle', { cx: 16.6, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
  el('circle', { cx: 21.2, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
  )
}

export function Banner({ message, onDismiss }: { message: string; onDismiss(): void }): ReactElement {
  return el('div', { className: 'sqr-banner', role: 'alert' },
    el('span', null, `${t('banner.error')}: ${message}`),
    el('button', { type: 'button', className: 'sqr-banner-close', onClick: onDismiss }, t('banner.dismiss')),
  )
}
