/** Messages, grouped receipts and streaming drafts. Formal messages come only from the message stream. */
import { el, h, type ReactElement, type RefObject } from '../react.js'
import { t } from '../locale.js'
import { isUncertain, type FeedDelivery, type FeedMessage, type Member, type TaskAction } from '../types.js'
import { memberLabel, ModelTags } from './primitives.js'

/** A task control the user has requested and the host has not yet reflected in an event. */
export interface PendingTask {
  action: 'cancel' | 'retry'
  state: string
  executionId: string | null
}

export interface MessageListProps {
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
  members: readonly Member[]
  listRef: RefObject<HTMLDivElement | null>
  onScroll(): void
  /** Task actions the current user may take. Omit for none. */
  actions?: readonly TaskAction[]
  pending?: Readonly<Record<string, PendingTask>>
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

export interface ReceiptGroup {
  groupId: string | null
  /** Display label such as `G2 · S1 + S3`; empty for v1 messages. */
  label: string
  receipts: FeedDelivery[]
}

function executionOf(delivery: FeedDelivery): string | null {
  return 'executionId' in delivery ? delivery.executionId : null
}

/** Group a message's receipts exactly as the host grouped them. The panel never merges tasks. */
export function groupReceipts(message: FeedMessage, deliveries: readonly FeedDelivery[]): ReceiptGroup[] {
  const own = deliveries.filter(entry => entry.messageId === message.id)
  if (!('segments' in message)) return own.length === 0 ? [] : [{ groupId: null, label: '', receipts: own }]
  const order: string[] = []
  const byGroup = new Map<string, FeedDelivery[]>()
  for (const entry of own) {
    if (!('groupId' in entry)) continue
    const group = byGroup.get(entry.groupId)
    if (group === undefined) {
      byGroup.set(entry.groupId, [entry])
      order.push(entry.groupId)
    } else {
      group.push(entry)
    }
  }
  return order.map((groupId, index) => {
    const receipts = byGroup.get(groupId) ?? []
    const refs: string[] = []
    for (const receipt of receipts) {
      if (!('segmentIds' in receipt)) continue
      for (const id of receipt.segmentIds) {
        const label = 'S' + (message.segments.findIndex(segment => segment.id === id) + 1)
        if (!refs.includes(label)) refs.push(label)
      }
    }
    return { groupId, label: `G${index + 1}${refs.length === 0 ? '' : ` · ${refs.join(' + ')}`}`, receipts }
  })
}

function time(createdAt: string): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

interface ReceiptProps {
  entry: FeedDelivery
  pending?: PendingTask
  canCancel: boolean
  canRetry: boolean
  onCancel?(): void
  onRetry?(): void
}

function Receipt({ entry, pending, canCancel, canRetry, onCancel, onRetry }: ReceiptProps): ReactElement {
  const active = entry.state === 'running' || entry.state === 'accepted'
  // An accepted cancellation is not a result: the receipt waits for the host's event.
  const cancelling = pending?.action === 'cancel' && active
  const uncertain = isUncertain(entry)
  const executionId = executionOf(entry)
  const retryable = (entry.state === 'failed' || entry.state === 'cancelled') && !uncertain
  return el('span', {
    className: `sqr-receipt sqr-receipt-${entry.state}${cancelling ? ' sqr-receipt-cancelling' : ''}`,
    title: entry.error ?? '',
    'data-task': entry.id,
  },
  `@${entry.handle} ${cancelling ? t('delivery.cancelling') : t(`delivery.${entry.state}`)}`,
  entry.error ? ` · ${entry.error}` : null,
  executionId === null ? null : el('span', { className: 'sqr-receipt-exec', title: executionId }, executionId.slice(0, 8)),
  uncertain ? el('span', { className: 'sqr-uncertain' }, t('delivery.uncertain')) : null,
  canCancel && active
    ? el('button', {
      type: 'button',
      className: 'sqr-action',
      'data-action': 'cancel',
      disabled: pending !== undefined,
      onClick: () => onCancel?.(),
    }, t('action.cancel'))
    : null,
  canRetry && retryable
    ? el('button', {
      type: 'button',
      className: 'sqr-action',
      'data-action': 'retry',
      disabled: pending !== undefined,
      onClick: () => onRetry?.(),
    }, t('action.retry'))
    : null,
  )
}

interface ReceiptsProps {
  message: FeedMessage
  deliveries: readonly FeedDelivery[]
  pending: Readonly<Record<string, PendingTask>>
  canCancel: boolean
  canRetry: boolean
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

function Receipts({ message, deliveries, pending, canCancel, canRetry, onCancel, onRetry }: ReceiptsProps): ReactElement | null {
  const groups = groupReceipts(message, deliveries)
  if (groups.length === 0) return null
  const receipt = (entry: FeedDelivery): ReactElement => h(Receipt, {
    key: entry.id,
    entry,
    pending: pending[entry.id],
    canCancel,
    canRetry,
    onCancel: () => onCancel?.(entry),
    onRetry: () => onRetry?.(entry),
  })
  if (groups.length === 1 && groups[0]?.groupId === null) {
    return el('div', { className: 'sqr-receipts' }, groups[0].receipts.map(receipt))
  }
  return el('div', { className: 'sqr-groups' },
    groups.map(group => el('div', { className: 'sqr-group', key: group.groupId ?? 'group', 'data-group': group.groupId ?? undefined },
      el('div', { className: 'sqr-group-head' }, group.label),
      el('div', { className: 'sqr-receipts' }, group.receipts.map(receipt)),
    )),
  )
}

/** The message and group a reply answers, taken from the host's source. */
function ReplyLink({ message, messages, deliveries }: {
  message: FeedMessage
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
}): ReactElement | null {
  if (!('source' in message) || message.source === null) return null
  const source = message.source
  const trigger = messages.find(entry => entry.id === source.messageId)
  if (trigger === undefined) return null
  const group = groupReceipts(trigger, deliveries).findIndex(entry => entry.groupId === source.groupId) + 1
  return el('span', { className: 'sqr-reply' }, `${t('reply.to')} #${trigger.seq}${group === 0 ? '' : ` · G${group}`}`)
}

interface MessageItemProps {
  message: FeedMessage
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
  pending: Readonly<Record<string, PendingTask>>
  canCancel: boolean
  canRetry: boolean
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

function MessageItem({ message, messages, deliveries, pending, canCancel, canRetry, onCancel, onRetry }: MessageItemProps): ReactElement {
  const system = message.from.kind === 'system'
  const mine = message.from.kind === 'human'
  const label = mine ? t('chat.you') : system ? t('chat.system') : memberLabel(message.from)
  return el('div', {
    className: `sqr-message ${mine ? 'sqr-mine' : ''} ${system ? 'sqr-system' : ''}`,
    'data-message': message.id,
  },
  el('div', { className: 'sqr-message-meta' },
    el('span', { className: 'sqr-message-from' }, label),
    // Historical labels come from the message itself, so a removed member still shows its own.
    message.from.kind === 'member' ? h(ModelTags, { info: message.from.modelInfo }) : null,
    message.from.kind === 'member' && message.from.role
      ? el('span', { className: 'sqr-message-role' }, message.from.role)
      : null,
    h(ReplyLink, { message, messages, deliveries }),
    el('span', { className: 'sqr-message-time' }, time(message.createdAt)),
  ),
  el('div', { className: 'sqr-message-text' }, message.text),
  h(Receipts, { message, deliveries, pending, canCancel, canRetry, onCancel, onRetry }),
  )
}

/** A draft follows the member's current label; it never becomes a formal message. */
function Draft({ entry, members }: { entry: FeedDelivery; members: readonly Member[] }): ReactElement {
  return el('div', { className: 'sqr-message sqr-stream', 'data-task': entry.id },
    el('div', { className: 'sqr-message-meta' },
      el('span', { className: 'sqr-message-from' }, memberLabel(entry)),
      h(ModelTags, { info: members.find(member => member.id === entry.memberId)?.modelInfo }),
      entry.role ? el('span', { className: 'sqr-message-role' }, entry.role) : null,
      el('span', { className: 'sqr-message-time' }, t('delivery.streaming')),
    ),
    el('div', { className: 'sqr-message-text' }, entry.partial || t('delivery.streaming')),
  )
}

export function MessageList(props: MessageListProps): ReactElement {
  const { messages, deliveries, members, listRef, onScroll, actions = [], pending = {}, onCancel, onRetry } = props
  return el('div', { className: 'sqr-messages', ref: listRef, onScroll },
    messages.length === 0
      ? el('div', { className: 'sqr-center sqr-muted' }, t('chat.empty'))
      : messages.map(message => h(MessageItem, {
        key: message.id,
        message,
        messages,
        deliveries,
        pending,
        canCancel: actions.includes('cancel'),
        canRetry: actions.includes('retry'),
        onCancel,
        onRetry,
      })),
    // Only a running task has a draft; a terminal state leaves none behind.
    deliveries.filter(entry => entry.state === 'running').map(entry => h(Draft, { key: `stream-${entry.id}`, entry, members })),
  )
}
