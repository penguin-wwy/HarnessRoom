/** Scroll and navigation state belong to one mounted room feed. */
import { el, h, hooks, type ReactElement, type ReactNode } from '../react.js'
import { t } from '../locale.js'
import type { FeedMessage } from '../types.js'
import { memberLabel } from './primitives.js'

interface Turn {
  id: string
  prompt: string
  replies: string[]
}

function excerpt(text: string): string {
  return text.slice(0, 240).replace(/\s+/g, ' ').trim()
}

/** Parallel replies can arrive after the next question. Only preview explicitly linked replies. */
function userTurns(messages: readonly FeedMessage[]): Turn[] {
  const turns = new Map<string, Turn>()
  for (const message of messages) {
    if (message.from.kind === 'human') {
      turns.set(message.id, { id: message.id, prompt: excerpt(message.text), replies: [] })
    } else if (message.from.kind === 'member' && message.source) {
      const turn = turns.get(message.source.messageId)
      if (turn && turn.replies.length < 3) turn.replies.push(memberLabel(message.from) + ' · ' + excerpt(message.text))
    }
  }
  return [...turns.values()]
}

interface NavigatorProps {
  turns: Turn[]
  active: number
  jump(index: number): void
}

function reveal(track: HTMLElement, mark: HTMLElement) {
  const top = mark.offsetTop - track.scrollTop
  if (top < 0 || top + mark.offsetHeight > track.clientHeight) {
    track.scrollTop = mark.offsetTop + (mark.offsetHeight - track.clientHeight) / 2
  }
}

function MessageNavigator({ turns, active, jump }: NavigatorProps): ReactElement {
  const { useCallback, useId, useLayoutEffect, useRef, useState } = hooks
  const track = useRef<HTMLDivElement>(null)
  const hovering = useRef(false)
  const [preview, setPreview] = useState<{ index: number; top: number } | null>(null)
  const tooltip = useId()
  const item = preview && turns[preview.index]

  const followActive = useCallback(() => {
    const rail = track.current
    if (!rail || hovering.current) return
    const mark = rail.querySelector<HTMLElement>('button:focus-visible') ?? rail.querySelector<HTMLElement>('[aria-current]')
    if (mark) reveal(rail, mark)
  }, [])
  useLayoutEffect(followActive, [active, turns.length, followActive])
  useLayoutEffect(() => {
    if (!window.ResizeObserver) return
    const observer = new window.ResizeObserver(followActive)
    observer.observe(track.current!)
    return () => observer.disconnect()
  }, [followActive])

  const show = (mark: HTMLButtonElement, index: number) => {
    const rail = track.current!
    const center = mark.offsetTop - rail.scrollTop + mark.offsetHeight / 2
    setPreview(center < 0 || center > rail.clientHeight ? null : { index, top: rail.offsetTop + center })
  }
  return el('nav', { className: 'sqr-message-nav', 'aria-label': t('chat.navigation') },
    el('div', {
      className: 'sqr-nav-track', ref: track,
      onPointerEnter: () => { hovering.current = true },
      onPointerLeave: () => { hovering.current = false; setPreview(null); followActive() },
      onScroll: event => {
        // Keyboard navigation can move the rail while its focused mark is being previewed.
        if (!preview) return
        const mark = event.currentTarget.children[preview.index] as HTMLButtonElement | undefined
        if (mark?.matches(':focus-visible')) show(mark, preview.index)
        else setPreview(null)
      },
    }, turns.map((turn, index) => el('button', {
      key: turn.id, type: 'button', className: 'sqr-nav-mark', tabIndex: index === active ? 0 : -1,
      'aria-label': t('chat.jump').replace('{n}', String(index + 1)),
      'aria-current': index === active ? 'true' : undefined,
      'aria-describedby': preview?.index === index ? tooltip : undefined,
      onPointerEnter: event => { if (event.pointerType !== 'touch') show(event.currentTarget, index) },
      onFocus: event => show(event.currentTarget, index),
      onBlur: () => setPreview(null),
      onKeyDown: event => {
        if (event.key === 'Escape') { setPreview(null); return }
        const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1
          : event.key === 'Home' ? 0 : event.key === 'End' ? turns.length - 1 : null
        if (next === null) return
        event.preventDefault()
        const rail = track.current!
        const button = rail.children[next] as HTMLButtonElement | undefined
        if (!button) return
        reveal(rail, button)
        button.focus({ preventScroll: true })
      },
      onClick: () => { setPreview(null); jump(index) },
    }))),
    item && preview ? el('div', { id: tooltip, role: 'tooltip', className: 'sqr-nav-preview',
      style: { top: 'clamp(50px, ' + preview.top + 'px, 100% - 50px)' } },
    el('strong', null, item.prompt || t('chat.jump').replace('{n}', String(preview.index + 1))),
    item.replies.length ? el('div', null, item.replies.join('\n')) : null) : null)
}

// Marks and bubbles are in the same chronological order. Avoid scanning a long feed on every scroll.
function rowAt(rows: ArrayLike<HTMLElement>, line: number): number {
  let low = 0
  let high = rows.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (rows[middle]!.offsetTop <= line) low = middle + 1
    else high = middle
  }
  return Math.max(0, low - 1)
}

export function MessageViewport({ messages, children }: {
  messages: readonly FeedMessage[]
  children?: ReactNode
}): ReactElement {
  const { useCallback, useLayoutEffect, useMemo, useRef, useState } = hooks
  const list = useRef<HTMLDivElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLElement[]>([])
  const following = useRef(true)
  const previous = useRef<{ width: number; height: number; row?: HTMLElement; offset: number } | null>(null)
  const landing = useRef<{ index: number; top: number } | null>(null)
  const turns = useMemo(() => userTurns(messages), [messages])
  const [active, setActive] = useState(turns.length - 1)
  const [away, setAway] = useState(false)

  const measure = useCallback((layout: boolean) => {
    const box = list.current
    if (!box || !box.clientHeight) return
    // A sidebar resize rewraps earlier messages. Keep the same bubble in view, including member replies.
    const saved = previous.current
    const width = box.clientWidth
    const height = box.clientHeight
    // Chromium may fire a scroll before ResizeObserver reports the new size.
    const resized = saved && (saved.width !== width || saved.height !== height)
    if ((layout || resized) && following.current) box.scrollTop = box.scrollHeight
    else if (saved?.row && saved.width !== width && saved.row.parentElement === flow.current) {
      box.scrollTop = saved.row.offsetTop + Math.min(saved.offset, saved.row.offsetHeight - 1)
    }
    following.current = box.scrollHeight - height - box.scrollTop < 32
    const bubbles = flow.current!.children as HTMLCollectionOf<HTMLElement>
    const row = following.current ? undefined : bubbles[rowAt(bubbles, box.scrollTop + 10)]
    previous.current = { width, height, row, offset: row ? box.scrollTop - row.offsetTop : 0 }
    if (landing.current?.top !== box.scrollTop) landing.current = null
    setAway(!following.current)
    const line = box.scrollTop + Math.min(96, height * 0.2)
    setActive(landing.current?.index ?? (following.current ? rows.current.length - 1 : rowAt(rows.current, line)))
  }, [])

  useLayoutEffect(() => {
    rows.current = Array.from(flow.current!.querySelectorAll<HTMLElement>(':scope > .sqr-mine[data-message]'))
    landing.current = null
    measure(true)
  }, [turns, measure])

  // Streaming text, expanding receipts, and a taller composer can all move the bottom.
  useLayoutEffect(() => {
    if (!window.ResizeObserver) return
    const observer = new window.ResizeObserver(() => measure(true))
    observer.observe(list.current!)
    observer.observe(flow.current!)
    return () => observer.disconnect()
  }, [measure])
  useLayoutEffect(() => {
    if (!window.ResizeObserver) measure(true)
  }, [children, measure])

  const jump = (index: number) => {
    const box = list.current
    const row = rows.current[index]
    if (!box || !row) return
    previous.current = null
    box.scrollTop = Math.max(0, row.offsetTop - 24)
    // Several short final turns can share the same clamped scroll position.
    landing.current = { index, top: box.scrollTop }
    measure(false)
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      row.animate?.([{ outline: '2px solid var(--dsw-alias-brand-primary, #4b81ff)' },
        { outline: '2px solid transparent' }], { duration: 950, easing: 'ease-out' })
    }
  }

  return el('div', { className: 'sqr-transcript' },
    el('div', { className: 'sqr-messages', ref: list, onScroll: () => measure(false) },
      el('div', { className: 'sqr-message-flow', ref: flow }, children)),
    turns.length >= 2 ? h(MessageNavigator, { turns, active, jump }) : null,
    away ? el('button', {
      type: 'button', className: 'sqr-to-bottom', 'aria-label': t('chat.toBottom'), title: t('chat.toBottom'),
      onClick: () => { landing.current = null; following.current = true; measure(true) },
    }, el('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true },
      el('path', { d: 'm3 6 5 5 5-5', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))) : null)
}
