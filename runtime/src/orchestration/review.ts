import type { PlanIssue, PlanReview } from '../contracts/orchestration.js'
import type { Plan } from '../contracts/plan.js'
import type { BoundCall, Slot } from './engine.js'
import type { StoredPlan, TurnRecord } from './records.js'
import { priorQuestions } from './turns.js'

interface ProposedTasks {
  next: BoundCall[]
  future?: ReadonlySet<string>
  added?: BoundCall[]
  prior?: BoundCall[]
  repeats?: boolean
  active?: StoredPlan
  removed?: BoundCall[]
}

/** Only policy exceptions belong here. Binding, edit fences and handoff
 * limits are checked separately on both proposal and approval. */
export function planIssues(request: TurnRecord, {
  next, future, added = next, prior = [], repeats, active, removed = [],
}: ProposedTasks): PlanIssue[] {
  const issues: PlanIssue[] = []
  // A finished or already running task cannot take on a new request. Include
  // inserted calls even when they belong to a later, currently invisible round.
  const assigned = new Set(added.map(c => c.memberId))
  for (const call of next) if (future?.has(call.id)) assigned.add(call.memberId)
  const missing = new Set(request.targets.filter(id => !assigned.has(id)))
  // Recheck recipients who would lose their last step. A previously approved
  // omission must not prompt again on an unrelated edit.
  for (const c of removed) {
    if (active?.audience.includes(c.memberId) && !next.some(n => n.memberId === c.memberId)) missing.add(c.memberId)
  }
  if (missing.size) {
    issues.push({ code: 'incomplete-plan', agents: request.members.filter(m => missing.has(m.id)).map(m => m.handle) })
  }

  const allowed = new Set(request.targets)
  const extra = new Set<string>()
  const repeated = new Set<string>()
  const seen = new Set<string>()
  for (const [i, call] of added.entries()) {
    const continuation = call.memberId === request.sourceMember && i === added.length - 1 &&
      added.length > 1 && !allowed.has(call.memberId)
    // An unaddressed owner edit can name any room member in its instructions.
    if (allowed.size && !continuation && !allowed.has(call.memberId)) extra.add(call.agent)
    if (request.sourceMember && (seen.has(call.memberId) ||
      (!continuation && prior.some(c => c.memberId === call.memberId)))) repeated.add(call.agent)
    seen.add(call.memberId)
  }
  if (extra.size) issues.push({ code: 'unrequested-recipient', agents: [...extra] })
  if (repeated.size) issues.push({ code: 'repeated-assignment', agents: [...repeated] })
  if (request.sourceMember && removed.length) {
    issues.push({ code: 'replaced-assignment', agents: [...new Set(removed.map(c => c.agent))] })
  }
  if (request.sourceMember && repeats) issues.push({ code: 'additional-round', agents: [] })
  return issues
}

/** Project the exact inserted subtree, including conditional branches and
 * future loop templates that are not part of the current execution view. */
export function reviewView(turn: TurnRecord, requests: readonly TurnRecord[]): PlanReview | undefined {
  if (!turn.review || turn.state !== 'awaiting_approval') return
  const { text, issues, decision, edit } = turn.review
  const sources = [...priorQuestions(requests, turn).reverse(), turn].flatMap(q => [...q.toolIds, q.messageId])
  const related = [...new Set(sources)].filter(id => id !== turn.messageId)
  const steps: PlanReview['steps'] = []
  function visit(plan: Plan, depth: number, slot?: Slot) {
    const visitAll = (children: Plan[], part: Slot) => children.forEach(child => visit(child, depth + 1, part))
    if ('agent' in plan) {
      steps.push({ depth, slot, kind: 'call', agent: plan.agent, prompt: plan.prompt })
    } else if ('if' in plan) {
      steps.push({ depth, slot, kind: 'if' })
      visit(plan.if, depth + 1, 'if')
      visitAll(plan.then, 'then')
      visitAll(plan.else ?? [], 'else')
    } else if ('repeat' in plan) {
      steps.push({ depth, slot, kind: 'repeat', maxIterations: plan.maxIterations })
      visitAll(plan.repeat, 'repeat')
      visit(plan.until, depth + 1, 'until')
    } else if ('sequence' in plan) {
      steps.push({ depth, slot, kind: 'sequence' })
      visitAll(plan.sequence, 'sequence')
    } else {
      steps.push({ depth, slot, kind: 'parallel' })
      visitAll(plan.parallel, 'parallel')
    }
  }
  if ('plan' in decision) visit(decision.plan, 0)
  return {
    text, issues, steps,
    ...(related.length && { relatedMessageIds: related }),
    ...(edit && { edit: { planId: edit.planId, revision: edit.revision, kind: edit.kind, scope: edit.scope, removed: edit.removed } })
  }
}
