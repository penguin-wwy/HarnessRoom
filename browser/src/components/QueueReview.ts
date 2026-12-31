import { createRequestId } from '../request-id.js'
import { el, hooks, type ReactElement } from '../react.js'
import { language, t } from '../locale.js'
import type { Member, FeedState, PanelSources } from '../types.js'

interface QueueReviewProps {
  state: FeedState
  member: Member
  submit: NonNullable<PanelSources['continueQueue']>
  reload(): void
  fail(error: unknown): void
}

/** The parent keys this view by stream, member and revision so stale confirmations cannot follow a new queue. */
export function QueueReview({ state, member, submit, reload, fail }: QueueReviewProps): ReactElement | null {
  const [open, setOpen] = hooks.useState(false)
  const [busy, setBusy] = hooks.useState(false)
  const sent = hooks.useRef(false)
  const alive = hooks.useRef(true)
  hooks.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const control = member.control
  const recovery = control?.recovery
  const streamId = state.streamId
  if (!streamId || !control || !recovery?.taskIds.length) return null
  const ids = recovery.taskIds
  const queued = new Map(state.deliveries.filter(d => d.memberId === member.id && d.state === 'accepted').map(d => [d.id, d]))
  const messages = new Map(state.messages.map(m => [m.id, m]))
  const tasks = ids.map(id => {
    const row = queued.get(id)
    const msg = row && messages.get(row.messageId)
    if (!row || !msg || msg.seq !== row.seq || !row.segmentIds.length) return
    const parts = msg.segments.filter(s => s.groupId === row.groupId && s.recipients.includes(member.id))
    if (parts.length !== row.segmentIds.length || parts.some((part, i) => part.id !== row.segmentIds[i])) return
    return '#' + msg.seq + ' · ' + new Date(msg.createdAt).toLocaleString(language()) + ' · ' + parts.map(s => s.text).join('\n')
  })
  const complete = tasks.every(Boolean)
  const canContinue = recovery.canContinue && complete
  const policy = member.permissions
  const settings = policy && Object.entries(policy.desired).map(([key, value]) => key + '=' + value).join(', ')
  async function confirm(count: number) {
    if (!alive.current || sent.current || !canContinue || !open || !streamId || !control) return
    sent.current = true
    setBusy(true)
    try {
      await submit({ room: member.roomId, memberId: member.id, streamId, expectedRevision: control.revision,
        requestId: createRequestId(), taskIds: ids.slice(0, count) })
    } catch (error) {
      if (alive.current) fail(error)
    } finally {
      if (alive.current) {
        sent.current = false
        setBusy(false)
        setOpen(false)
        reload()
      }
    }
  }
  return el('div', { className: 'sqr-queue-review', 'data-queue': member.id, 'data-ready': String(canContinue) },
    el('div', { className: 'sqr-between' },
      el('strong', null, '@' + member.handle + ' · ' + t('queue.title') + ' (' + ids.length + ')'),
      el('button', { type: 'button', className: 'sqr-action', 'data-action': 'review-queue',
        'aria-expanded': open, disabled: busy || !!control.inProgress, onClick: () => setOpen(!open) }, t(open ? 'permission.close' : 'queue.review'))),
    open ? el('div', null,
      el('p', null, t('queue.hint')),
      el('div', { className: 'sqr-muted' }, [
        recovery.workspace && t('queue.' + recovery.workspace),
        policy && t('permission.desired') + ' ' + settings + ' (' + t('permission.' + policy.applyState) + ')',
      ].filter(Boolean).join(' · ')),
      el('ol', null, tasks.map((text, i) => el('li', { key: ids[i], dir: 'auto' }, text ?? t('loading')))),
      canContinue ? el('div', { className: 'sqr-actions' },
        el('button', { type: 'button', className: 'sqr-button', 'data-action': 'continue-all', disabled: busy,
          onClick: () => { void confirm(ids.length) } }, t('queue.all') + ' (' + ids.length + ')'),
        ids.length > 1 ? el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'continue-first', disabled: busy,
          onClick: () => { void confirm(1) } }, t('queue.first')) : null)
        : el('span', { className: 'sqr-muted' }, t(complete ? 'queue.blocked' : 'queue.incomplete'))) : null)
}
