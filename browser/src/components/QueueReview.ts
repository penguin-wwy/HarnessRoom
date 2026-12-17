import { el, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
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
  const [open,setOpen] = hooks.useState(false)
  const [busy,setBusy] = hooks.useState(false)
  const sent = hooks.useRef(false)
  const alive = hooks.useRef(true)
  hooks.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const control = member.control
  const recovery = control?.recovery
  const streamId = state.streamId
  if (!streamId || !control || !recovery?.taskIds.length) return null
  const ids = recovery.taskIds
  const tasks = ids.map(id => state.deliveries.find(row => row.id === id && row.memberId === member.id && row.state === 'accepted'))
  const canContinue = recovery.canContinue && tasks.every(Boolean)
  async function confirm(count: number) {
    if (!alive.current || sent.current || !canContinue || !open || !streamId || !control) return
    sent.current = true
    setBusy(true)
    try {
      await submit({ room:member.roomId, memberId:member.id, streamId, expectedRevision:control.revision,
        requestId:window.crypto.randomUUID(),taskIds:ids.slice(0,count) })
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
  return el('div',{className:'sqr-queue-review','data-queue':member.id},
    el('div',{className:'sqr-between'},
      el('strong',null,'@'+member.handle+' · '+t('queue.title')+' ('+ids.length+')'),
      el('button',{type:'button',className:'sqr-action','data-action':'review-queue',
        'aria-expanded':open,onClick:()=>setOpen(!open)},t(open?'permission.close':'queue.review'))),
    open ? el('div',null,
      el('p',null,t('queue.hint')),
      el('ol',null,tasks.map((row,i)=>{
        const msg = row && state.messages.find(m=>m.id===row.messageId)
        const body = msg && row ? msg.segments.filter(s=>row.segmentIds.includes(s.id)).map(s=>s.text).join(' ') : ''
        return el('li',{key:ids[i]},msg ? '#' + msg.seq + ' · '+new Date(msg.createdAt).toLocaleString()+' · '+body.slice(0,160) : t('loading'))
      })),
      canContinue ? el('div',{className:'sqr-actions'},
        el('button',{type:'button',className:'sqr-button','data-action':'continue-all',disabled:busy,
          onClick:()=>{void confirm(ids.length)}},t('queue.all')+' ('+ids.length+')'),
        ids.length>1 ? el('button',{type:'button',className:'sqr-ghost-button','data-action':'continue-first',disabled:busy,
          onClick:()=>{void confirm(1)}},t('queue.first')) : null)
        : el('span',{className:'sqr-muted'},t('queue.blocked'))) : null)
}
