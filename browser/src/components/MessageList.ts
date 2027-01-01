/** Messages, grouped receipts and streaming drafts. Formal messages come only from the message stream. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { language, t } from '../locale.js'
import type { FileLinks } from '../host/room-files.js'
import { isUncertain, type FeedDelivery, type FeedMessage, type Member, type TaskAction } from '../types.js'
import { InteractionCard } from './InteractionCard.js'
import { MessageViewport } from './MessageViewport.js'
import { PermissionConflict } from './CodexPermissions.js'
import { useMessageBody } from './ReplyMarkdown.js'
import { Inspection, nativeHint, progressText, useClock, type Display, type Monitor } from './TaskProgress.js'
import { coordinatorLabel, memberLabel, ModelTags, RoundBadge } from './primitives.js'

/** A task control the user has requested and the host has not yet reflected in an event. */
export interface PendingTask {
  action: 'cancel' | 'retry'
  state: string
  executionId: string | null
  revision: number
  requestId: string
}

export interface MessageListProps {
  monitor?: Monitor
  files?: FileLinks
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
  members: readonly Member[]
  /** Task actions the current user may take. Omit for none. */
  actions?: readonly TaskAction[]
  pending?: Readonly<Record<string, PendingTask>>
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

export interface ReceiptGroup {
  groupId: string
  /** Display label such as `G2 · S1 + S3`. */
  label: string
  receipts: FeedDelivery[]
}

/** Group a message's receipts exactly as the host grouped them. The panel never merges tasks. */
export function groupReceipts(message: FeedMessage, deliveries: readonly FeedDelivery[]): ReceiptGroup[] {
  const own = deliveries.filter(entry => entry.messageId === message.id)
  const order: string[] = []
  const byGroup = new Map<string, FeedDelivery[]>()
  for (const entry of own) {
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
      for (const id of receipt.segmentIds) {
        const label = 'S' + (message.segments.findIndex(segment => segment.id === id) + 1)
        if (!refs.includes(label)) refs.push(label)
      }
    }
    return { groupId, label: `G${index + 1}${refs.length === 0 ? '' : ` · ${refs.join(' + ')}`}`, receipts }
  })
}

function time(createdAt: string): string {
  return new Date(createdAt).toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit' })
}

interface ReceiptProps {
  entry: FeedDelivery
  pending?: PendingTask
  display: Display
  canCancel: boolean
  canRetry: boolean
  onCancel?(): void
  onRetry?(): void
}

/** Explain stable execution failures without guessing from a backend's output. */
function failureHint(error: string): string {
  if (error === 'input_too_large') return t('delivery.inputTooLarge')
  if (error === 'workspace_unavailable') return t('delivery.invalidCwd')
  if (error === 'member_removing') return t('delivery.removing')
  if (error === 'authentication_required') return t('delivery.signIn')
  if (error === 'resume_failed') return t('delivery.resumeFailed')
  if (error === 'unsupported') return t('delivery.unsupported')
  if (error === 'tool_permission_denied') return t('delivery.toolPermissionDenied')
  if (error === 'tool_approval_unavailable') return t('delivery.toolApprovalUnavailable')
  if (error === 'empty_response') return t('delivery.emptyResponse')
  if (error === 'permission_mismatch') return t('permission.mismatch')
  if (error === 'unavailable') return t('delivery.unavailable')
  return error
}

function Receipt({ entry, pending, display, canCancel, canRetry, onCancel, onRetry }: ReceiptProps): ReactElement {
  const active = entry.state === 'running' || entry.state === 'accepted'
  // An accepted cancellation is not a result: the receipt waits for the host's event.
  const [inspecting, setInspecting] = hooks.useState(false)
  const [confirm, setConfirm] = hooks.useState<number | null>(null)
  const cancelling = (pending?.action === 'cancel' && active) || entry.control?.phase === 'cancelling'
  const uncertain = isUncertain(entry)
  const executionId = entry.executionId
  const retryable = entry.control?.allowedActions.includes('retry')
  const warning = entry.control?.retryWarning === 'check-side-effects'
  return el('span', {
    className: `sqr-receipt sqr-receipt-${entry.state}${cancelling ? ' sqr-receipt-cancelling' : ''}`,
    title: entry.error ?? '',
    'data-task': entry.id,
  },
  `@${entry.handle} ${cancelling ? t('delivery.cancelling') : t(`delivery.${entry.state}`)}`,
  entry.permissionMismatch
    ? h(PermissionConflict, { mismatch: entry.permissionMismatch, blocked: entry.control?.waitReason === 'permission-blocked' })
    : entry.nativeFailure ? nativeHint(entry.nativeFailure)
    : entry.error && !uncertain ? ` · ${failureHint(entry.error)}` : null,
  executionId === null ? null : el('span', { className: 'sqr-receipt-exec', title: executionId }, executionId.slice(0, 8)),
  uncertain && !retryable ? entry.control?.recoveryClosed
    ? el('span', { className: 'sqr-muted' }, t('delivery.pastInterruption'))
    : el('span', { className: 'sqr-uncertain' }, t('delivery.uncertain')) : null,
  !cancelling && entry.control ? el('span',{className:'sqr-progress'},progressText(entry, display.now)) : null,
  entry.historyTruncated ? el('span', { className: 'sqr-history-cut', title: t('limits.cutHint') }, t('limits.cut')) : null,
  entry.workload?.shared && entry.state === 'running' ? el('span',{ className:'sqr-shared', title:t('workspace.hint') },
    t('workspace.shared'), entry.workload.otherVisible ? ' +' + entry.workload.otherVisible : '') : null,
  display.inspect && entry.control
    ? el('button',{ type:'button', 'data-action':'inspect', 'aria-expanded':inspecting,
      className:'sqr-action', onClick:()=>setInspecting(v=>!v) },t(inspecting?'permission.close':'monitor.details')) : null,
  canCancel && active && entry.control?.allowedActions.includes('cancel')
    ? el('button', {
      type: 'button',
      className: 'sqr-action',
      'data-action': 'cancel',
      disabled: pending !== undefined,
      onClick: () => onCancel?.(),
    }, t('action.cancel'))
    : null,
  canRetry && retryable && warning && confirm === entry.control?.revision
    ? el('span', { className: 'sqr-confirm' }, t('action.sideEffects'),
        el('button', { type: 'button', className: 'sqr-action', disabled: !!pending, 'data-action': 'confirm-retry',
          onClick: () => { setConfirm(null); onRetry?.() } }, t('action.confirm')),
        el('button', { type: 'button', className: 'sqr-action', onClick: () => setConfirm(null) }, t('action.cancel')))
    : canRetry && retryable
    ? el('button', {
      type: 'button',
      className: 'sqr-action',
      'data-action': 'retry',
      disabled: pending !== undefined,
      onClick: () => warning ? setConfirm(entry.control?.revision ?? null) : onRetry?.(),
    }, t('action.retry'))
    : null,
  display.respond && active && !cancelling ? entry.interactions?.filter(card =>
    card.memberId === entry.memberId && card.taskId === entry.id && card.executionId === executionId)
    .map(card => h(InteractionCard, { key: card.interactionId, card, room: entry.roomId, display })) : null,
  inspecting ? h(Inspection,{ key: entry.executionId ?? 'queued', entry, display }) : null,
  )
}

interface ReceiptsProps {
  message: FeedMessage
  deliveries: readonly FeedDelivery[]
  pending: Readonly<Record<string, PendingTask>>
  display: Display
  canCancel: boolean
  canRetry: boolean
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

function Receipts({ message, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }: ReceiptsProps): ReactElement | null {
  const groups = groupReceipts(message, deliveries)
  if (groups.length === 0) return null
  const receipt = (entry: FeedDelivery): ReactElement => h(Receipt, {
    key: entry.id,
    entry,
    display,
    pending: pending[entry.id],
    canCancel,
    canRetry,
    onCancel: () => onCancel?.(entry),
    onRetry: () => onRetry?.(entry),
  })
  return el('div', { className: 'sqr-groups' },
    groups.map(group => el('div', { className: 'sqr-group', key: group.groupId, 'data-group': group.groupId },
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
  if (message.source === null) return null
  const source = message.source
  const trigger = messages.find(entry => entry.id === source.messageId)
  if (trigger === undefined) return null
  const group = groupReceipts(trigger, deliveries).findIndex(entry => entry.groupId === source.groupId) + 1
  return el('span', { className: 'sqr-reply' }, `${t('reply.to')} #${trigger.seq}${group === 0 ? '' : ` · G${group}`}`)
}

interface MessageItemProps {
  message: FeedMessage
  files?: FileLinks
  messages: readonly FeedMessage[]
  deliveries: readonly FeedDelivery[]
  pending: Readonly<Record<string, PendingTask>>
  display: Display
  canCancel: boolean
  canRetry: boolean
  onCancel?(delivery: FeedDelivery): void
  onRetry?(delivery: FeedDelivery): void
}

function MessageItem({ message, messages, files, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }: MessageItemProps): ReactElement {
  const { from } = message
  const system = from.kind === 'system'
  const mine = from.kind === 'human'
  const coordinator = system && message.coordinator === true
  const agent = from.kind === 'member' || coordinator
  const body = useMessageBody(message.text, agent, files)
  const label = coordinator ? coordinatorLabel(from.name)
    : mine ? t('chat.you') : system ? t('chat.system') : memberLabel(from)
  return el('div', {
    className: `sqr-message ${mine ? 'sqr-mine' : ''} ${coordinator ? 'sqr-coordinator' : system ? 'sqr-system' : ''}`,
    'data-message': message.id,
  },
  el('div', { className: 'sqr-message-meta' },
    el('span', { className: 'sqr-message-from' }, label),
    // Historical labels come from the message itself, so a removed member still shows its own.
    h(RoundBadge, { message }),
    agent ? h(ModelTags, { info: from.modelInfo }) : null,
    from.kind === 'member' && from.role
      ? el('span', { className: 'sqr-message-role' }, from.role)
      : null,
    h(ReplyLink, { message, messages, deliveries }),
    el('span', { className: 'sqr-message-time' }, time(message.createdAt)),
    body.toggle,
  ),
  el('div', { className: 'sqr-message-text' }, body.content),
  h(Receipts, { message, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }),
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
  const { messages, deliveries, members, actions = [], pending = {}, onCancel, onRetry } = props
  const live = !!props.monitor?.online && deliveries.some(row => row.state === 'running')
  const now = useClock(props.monitor?.serverTime,live)
  const display: Display = { ...props.monitor, now }
  return h(MessageViewport, { messages },
    messages.length === 0
      ? el('div', { className: 'sqr-center sqr-muted' }, t('chat.empty'))
      : messages.map(message => h(MessageItem, {
        key: message.id,
        files: props.files,
        message,
        messages,
        deliveries,
        pending,
        display,
        canCancel: actions.includes('cancel'),
        canRetry: actions.includes('retry'),
        onCancel,
        onRetry,
      })),
    // One-shot jobs report progress via their receipt and only publish a final message.
    deliveries.filter(entry => entry.state === 'running' && entry.control?.phase !== 'cancelling'
      && (entry.partial || !entry.progress || entry.progress.activity === 'generating')
      && !members.some(member => member.id === entry.memberId && member.adapter.transport === 'cli'))
      .map(entry => h(Draft, { key: `stream-${entry.id}`, entry, members })),
  )
}
