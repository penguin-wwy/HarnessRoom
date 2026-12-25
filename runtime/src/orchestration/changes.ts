import { invalid } from '../room/segments.js'
import type { Job } from '../room/lane.js'
import type { Member } from '../contracts/room.js'
import type { CoordinatorDecision } from '../contracts/plan.js'
import { calls, type BoundCall } from './engine.js'
import type { PlanningState, StoredPlan, TurnRecord } from './records.js'
import type { Frame } from './prompt.js'
import { positions } from './edits.js'
import { planFacts, planView } from './plans.js'
import { bindDecision, hasLoop } from './turns.js'

export function lockedTasks(jobs: Iterable<Job>) {
  const result = new Set<string>()
  for (const job of jobs) if (job.assignment &&
    (job.attempts.length || job.uncertain || job.awaitingReview ||
      (job.phase && job.phase !== 'prepared' && job.phase !== 'busy'))) result.add(job.delivery.id)
  return result
}

export function availableBudget(state: PlanningState, root: string, remaining: number) {
  return remaining - state.plans.reduce((n, p) => n + (p.rootMessageId === root && !p.cancelled ? p.reservations.length : 0), 0)
}

function reserve(request: TurnRecord, ids: string[], capacity: number) {
  if (!request.sourceMember) return []
  if (request.depth > 6 || ids.length > capacity) invalid('budget-exhausted')
  return ids
}

function equivalent(a: BoundCall, b: BoundCall) {
  return a.memberId === b.memberId && a.prompt.trim() === b.prompt.trim()
}

/** A member proposal is limited to its explicit recipients and a single
 * continuation by the requester. Repeating a prior assignee requires a human
 * decision, except when the prior plan already contains the requested call. */
function checkAdditions(request: TurnRecord, added: BoundCall[], existing: BoundCall[]) {
  if (!request.sourceMember) return
  const allowed = new Set(request.targets)
  const seen = new Set<string>()
  for (const [i, call] of added.entries()) {
    const continuation = call.memberId === request.sourceMember && i === added.length - 1 &&
      added.length > 1 && !allowed.has(call.memberId)
    if (!continuation && !allowed.has(call.memberId)) invalid('unrequested-recipient')
    if (seen.has(call.memberId) || (!continuation && existing.some(c => c.memberId === call.memberId))) {
      invalid('confirmation-required')
    }
    seen.add(call.memberId)
  }
  if (request.targets.some(id => !seen.has(id) && !existing.some(c => c.memberId === id))) invalid('incomplete-plan')
}

/** Revalidate after the model returns, even if the plan revision did not change. */
export function checkNewPlan(state: PlanningState, request: TurnRecord, proposal: StoredPlan,
  capacity: number, jobs: Iterable<Job>) {
  if (!request.sourceMember) return
  if (request.sourcePlan && !state.plans.some(p => p.id === request.sourcePlan && !p.cancelled)) invalid('stale-control')
  if (hasLoop(proposal.tree)) invalid('confirmation-required')
  const existing = state.plans.filter(p => p.rootMessageId === request.root).flatMap(p => calls(p.tree))
  const additions = calls(proposal.tree)
  const facts = planFacts(jobs)
  const future = state.plans.filter(p => p.rootMessageId === request.root && !p.cancelled)
    .flatMap(p => planView(p, facts.get(p.id)).nodes)
    .filter(n => n.kind === 'call' && ['pending', 'ready', 'queued', 'running'].includes(n.state))
  if (additions.every(c => future.some(n => n.memberId === c.memberId && n.prompt?.trim() === c.prompt.trim()))) {
    return 'covered'
  }
  checkAdditions(request, additions, existing)
  proposal.reservations = reserve(request, additions.map(c => c.id), capacity)
}

export function proposeEdit(state: PlanningState, request: TurnRecord, frame: Frame,
  decision: Extract<CoordinatorDecision, { action: 'update_plan' }>, members: Member[], jobs: Job[], remaining: number) {
  const remove = 'remove' in decision
  const original = frame.edits.get(remove ? decision.remove : decision.replace)
  const active = state.plans.find(p => p.id === original?.planId)
  if (!original || !active || !active.holds.includes(request.id) || active.revision !== original.revision ||
    active.cancelled || request.singleRound || active.singleRound) invalid('invalid-target')
  const facts = planFacts(jobs).get(active.id)
  const view = planView(active, facts)
  const current = positions(active, view, lockedTasks(jobs)).find(pos => pos.key === original.key && pos.kind === original.kind)
  if (!current || remove && (!current.removable || request.sourceMember)) invalid('invalid-target')
  const replacement = remove ? undefined : bindDecision(decision.plan, request, members)
  const tree = current.apply(replacement)
  const old = calls(active.tree)
  const next = calls(tree)
  const added = next.filter(n => !old.some(c => c.id === n.id))
  const removed = old.filter(c => !next.some(n => c.id === n.id))
  const currentTasks = new Set(planView({ ...active, tree }, facts).nodes.map(n => n.task?.taskId).filter(Boolean))
  const retired = jobs.filter(j => j.assignment?.planId === active.id && j.delivery.state === 'accepted' &&
    !currentTasks.has(j.delivery.id))
  if (retired.some(j => j.attempts.length || j.uncertain ||
    j.awaitingReview || j.phase && j.phase !== 'busy' && j.phase !== 'prepared')) invalid('invalid-target')

  // Rebinding a future node because its predecessor changed does not
  // consume an additional delegation. Keep any reservation with that call.
  const additions = added.slice()
  const reservations = active.reservations.slice()
  const handoffs = active.handoffs.slice()
  for (const prior of removed) {
    const i = additions.findIndex(call => equivalent(call, prior))
    if (i < 0 && request.sourceMember) invalid('confirmation-required')
    const held = reservations.indexOf(prior.id)
    if (held >= 0) {
      if (i < 0) reservations.splice(held, 1)
      else reservations[held] = additions[i]!.id
    }
    const transfer = handoffs.findIndex(h => h.nodeId === prior.id)
    if (transfer >= 0) {
      if (i < 0) handoffs.splice(transfer, 1)
      else handoffs[transfer] = { ...handoffs[transfer]!, nodeId: additions[i]!.id }
    }
    if (i >= 0) additions.splice(i, 1)
  }
  if (request.sourceMember) {
    if (replacement && (hasLoop(replacement) || current.kind === 'template')) invalid('confirmation-required')
    checkAdditions(request, additions, old)
    reservations.push(...reserve(request, additions.map(a => a.id), availableBudget(state, request.root, remaining)))
    handoffs.push(...additions.map(a => ({ nodeId: a.id, depth: request.depth })))
  }
  if (next.some(call => !members.some(m => m.id === call.memberId && m.handle === call.agent))) invalid('unknown-recipient')
  const revision = active.revision + 1
  const updated: StoredPlan = {
    ...active, tree, revision, reservations, handoffs,
    changes: [...active.changes, {
      revision, messageId: request.messageId, prior: active.tree,
      added: added.map(n => n.id), removed: removed.map(n => n.id)
    }]
  }
  return { active, updated, retired }
}
