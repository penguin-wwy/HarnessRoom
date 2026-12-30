import { invalid } from '../room/segments.js'
import type { Job } from '../room/lane.js'
import type { Member } from '../contracts/room.js'
import type { CoordinatorDecision } from '../contracts/plan.js'
import { calls, type BoundCall } from './engine.js'
import type { PlanningState, StoredPlan, TurnRecord } from './records.js'
import { positions, type EditPosition } from './edits.js'
import { planFacts, planView } from './plans.js'
import { bindDecision, hasLoop } from './turns.js'
import { planIssues } from './review.js'

export type EditTarget = Pick<EditPosition, 'planId' | 'revision' | 'key' | 'kind'>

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

/** Revalidate after the model returns, even if the plan revision did not change. */
export function checkNewPlan(state: PlanningState, request: TurnRecord, proposal: StoredPlan,
  capacity: number, jobs: Iterable<Job>, validate: boolean) {
  const additions = calls(proposal.tree)
  if (!request.sourceMember) return validate ? planIssues(request, { next: additions }) : []
  if (request.sourcePlan && !state.plans.some(p => p.id === request.sourcePlan && !p.cancelled)) invalid('stale-control')
  const existing = state.plans.filter(p => p.rootMessageId === request.root).flatMap(p => calls(p.tree))
  const facts = planFacts(jobs)
  const future = state.plans.filter(p => p.rootMessageId === request.root && !p.cancelled)
    .flatMap(p => planView(p, facts.get(p.id)).nodes)
    .filter(n => n.kind === 'call' && ['pending', 'ready', 'queued', 'running'].includes(n.state))
  if (!hasLoop(proposal.tree) && request.targets.every(id => additions.some(c => c.memberId === id)) &&
    additions.every(c => future.some(n => n.memberId === c.memberId && n.prompt?.trim() === c.prompt.trim()))) {
    return 'covered'
  }
  proposal.reservations = reserve(request, additions.map(c => c.id), capacity)
  return validate ? planIssues(request, { next: additions, prior: existing, repeats: hasLoop(proposal.tree) }) : []
}

export function proposeEdit(state: PlanningState, request: TurnRecord, original: EditTarget | undefined,
  decision: Extract<CoordinatorDecision, { action: 'update_plan' }>, members: Member[], jobs: Job[], remaining: number,
  validate: boolean) {
  const remove = 'remove' in decision
  const active = state.plans.find(p => p.id === original?.planId)
  if (!original || !active || !active.holds.includes(request.id) || active.revision !== original.revision ||
    (!request.canControl && request.sourcePlan !== active.id) || active.cancelled || request.singleRound ||
    active.singleRound) invalid('invalid-target')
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
  const nodes = planView({ ...active, tree }, facts).nodes
  const currentTasks = new Set(nodes.map(n => n.task?.taskId).filter(Boolean))
  const retired = jobs.filter(j => j.assignment?.planId === active.id && j.delivery.state === 'accepted' &&
    !currentTasks.has(j.delivery.id))
  if (retired.some(j => j.attempts.length || j.uncertain ||
    j.awaitingReview || j.phase && j.phase !== 'busy' && j.phase !== 'prepared')) invalid('invalid-target')

  // Rebinding a future node because its predecessor changed does not
  // consume an additional delegation. Keep any reservation with that call.
  const additions = added.slice()
  const dropped: BoundCall[] = []
  const reservations = active.reservations.slice()
  const handoffs = active.handoffs.slice()
  for (const prior of removed) {
    const i = additions.findIndex(call => equivalent(call, prior))
    if (i < 0) dropped.push(prior)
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
    const freed = active.reservations.length - reservations.length
    reservations.push(...reserve(request, additions.map(a => a.id), availableBudget(state, request.root, remaining) + freed))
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
  const issues = validate ? planIssues(request, {
    next, added: additions, prior: old, active, removed: dropped,
    future: new Set(nodes.filter(n => ['pending', 'ready', 'queued'].includes(n.state)).map(n => n.id)),
    repeats: !!replacement && (hasLoop(replacement) || current.kind === 'template')
  }) : []
  const { planId, revision: priorRevision, key, kind, scope } = current
  const edit = { planId, revision: priorRevision, key, kind, scope, removed: dropped.map(c => '@' + c.agent + ' ' + c.prompt) }
  return { amendment: { active, updated, retired }, issues, edit }
}
