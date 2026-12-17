import type { SessionControl, TaskControl, WaitReason } from '../contracts/controls.js'
import type { MemberLane, Job } from './lane.js'

export function canRetry(job: Job, lane: MemberLane | undefined, limit: number): boolean {
  if (!lane || job.historical || job.retiredInput || lane.retired || lane.stopping) return false
  const d = job.delivery
  return (d.state === 'cancelled' || d.state === 'failed') && !job.uncertain &&
    !lane.blocked && !lane.control && lane.queue.length < limit &&
    !(d.error === 'queue_full' && job.trigger.source && !job.budget.remaining)
}

export function sessionControl(lane: MemberLane): SessionControl {
  const allowedActions: SessionControl['allowedActions'][number][] = []
  if (!lane.retired && !lane.stopping && !lane.control && !lane.applying && !(lane.policy.immediate && lane.policy.pending) && !lane.running && !lane.adapter.unavailable) {
    if (lane.blocked && lane.options.transport !== 'cli' && (lane.priorSession || lane.adapter.sessionId)) {
      allowedActions.push('recover')
    }
    if (!lane.queue.some(job => job.attempts.length && (job.input !== undefined || job.after !== undefined))) allowedActions.push('reset')
  }
  const held = lane.queue.filter(job => job.awaitingReview)
  const canContinue = !lane.blocked && !lane.running && !lane.applying && !lane.control && !lane.stopping &&
    !lane.retired && !lane.policy.blocked && !lane.adapter.unavailable && lane.queue[0]?.awaitingReview === true
  return { revision: lane.revision, allowedActions, queued: lane.queue.length,
    ...(held.length && { recovery: {
      taskIds: held.slice(0, 1000).map(job => job.delivery.id), canContinue,
      workspace: lane.options.cwd ? 'member' as const : 'room' as const,
    } }),
    interruptedTaskId: lane.blocked?.delivery.id ?? null,
    inProgress: lane.control === 'recover' || lane.control === 'reset' ? lane.control : null }
}

function waitReason(job: Job, lane: MemberLane): WaitReason {
  if (lane.blocked) return 'recovery-required'
  if (lane.control) return 'member-control'
  if (job.awaitingReview) return 'review-queue'
  if (lane.paused) return 'paused'
  if (lane.policy.blocked) return 'permission-blocked'
  if (lane.applying || lane.policy.pending) return 'permission-pending'
  if (lane.acks.full) return 'ack-limit'
  if (job.capacity) return job.capacity
  if (job.busyDelay) return 'server-busy'
  return 'member'
}

export function taskControl(job: Job, lane: MemberLane | undefined, limit: number): TaskControl {
  const { delivery: d, revision } = job
  if (lane && d.state === 'accepted') {
    const reason = waitReason(job, lane)
    return { revision, phase: reason === 'member' ? 'queued' : 'deferred', waitReason: reason, allowedActions: ['cancel'] }
  }
  if (d.state === 'running') return { revision, phase: job.cancelling ? 'cancelling' : job.sequence ? 'running' : 'dispatching',
    allowedActions: job.cancelling || !lane ? [] : ['cancel'] }
  const retry = canRetry(job, lane, limit)
  return { revision, phase: d.outcome ?? 'failed', allowedActions: retry ? ['retry'] : [],
    ...(d.outcome === 'interrupted' && lane?.blocked !== job && { recoveryClosed: true as const }),
    ...(retry && d.outcome === 'interrupted' ? { retryWarning: 'check-side-effects' as const } : {}) }
}
