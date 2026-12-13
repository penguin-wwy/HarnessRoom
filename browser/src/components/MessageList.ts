/** Messages, receipts and streaming drafts. Formal messages come only from the message stream. */
import { el, h, type ReactElement, type RefObject } from '../react.js'
import { t } from '../locale.js'
import type { FeedDelivery, FeedMessage, Member } from '../types.js'
import { memberLabel, ModelTags } from './primitives.js'

export interface MessageListProps {
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
  members: readonly Member[]
  listRef: RefObject<HTMLDivElement | null>
  onScroll(): void
}

function time(createdAt: string): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function Receipts({ message, deliveries }: { message: FeedMessage; deliveries: readonly FeedDelivery[] }): ReactElement | null {
  const receipts = deliveries.filter(entry => entry.messageId === message.id)
  if (receipts.length === 0) return null
  return el('div', { className: 'sqr-receipts' },
    receipts.map(entry => el('span', {
      key: entry.id,
      className: `sqr-receipt sqr-receipt-${entry.state}`,
      title: entry.error ?? '',
    },
    `@${entry.handle} ${t(`delivery.${entry.state}`)}`,
    entry.error ? ` · ${entry.error}` : null,
    )),
  )
}

function MessageItem({ message, deliveries }: { message: FeedMessage; deliveries: readonly FeedDelivery[] }): ReactElement {
  const system = message.from.kind === 'system'
  const mine = message.from.kind === 'human'
  const label = mine ? t('chat.you') : system ? t('chat.system') : memberLabel(message.from)
  return el('div', {
    className: `sqr-message ${mine ? 'sqr-mine' : ''} ${system ? 'sqr-system' : ''}`,
  },
  el('div', { className: 'sqr-message-meta' },
    el('span', { className: 'sqr-message-from' }, label),
    message.from.kind === 'member' ? h(ModelTags, { info: message.from.modelInfo }) : null,
    message.from.kind === 'member' && message.from.role
      ? el('span', { className: 'sqr-message-role' }, message.from.role)
      : null,
    el('span', { className: 'sqr-message-time' }, time(message.createdAt)),
  ),
  el('div', { className: 'sqr-message-text' }, message.text),
  h(Receipts, { message, deliveries }),
  )
}

/** A draft follows the member's current label; it never becomes a formal message. */
function Draft({ entry, members }: { entry: FeedDelivery; members: readonly Member[] }): ReactElement {
  return el('div', { className: 'sqr-message sqr-stream' },
    el('div', { className: 'sqr-message-meta' },
      el('span', { className: 'sqr-message-from' }, memberLabel(entry)),
      h(ModelTags, { info: members.find(member => member.id === entry.memberId)?.modelInfo }),
      entry.role ? el('span', { className: 'sqr-message-role' }, entry.role) : null,
      el('span', { className: 'sqr-message-time' }, t('delivery.streaming')),
    ),
    el('div', { className: 'sqr-message-text' }, entry.partial || t('delivery.streaming')),
  )
}

export function MessageList({ messages, deliveries, members, listRef, onScroll }: MessageListProps): ReactElement {
  return el('div', { className: 'sqr-messages', ref: listRef, onScroll },
    messages.length === 0
      ? el('div', { className: 'sqr-center sqr-muted' }, t('chat.empty'))
      : messages.map(message => h(MessageItem, { key: message.id, message, deliveries })),
    deliveries.filter(entry => entry.state === 'running').map(entry => h(Draft, { key: `stream-${entry.id}`, entry, members })),
  )
}
