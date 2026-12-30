import type { CoordinatorDecision } from '../contracts/plan.js'
import type { PlanIssue } from '../contracts/orchestration.js'
import type { Member, Message } from '../contracts/room.js'
import type { Job } from '../room/lane.js'
import { invalid } from '../room/segments.js'
import { availableBudget, checkNewPlan, proposeEdit } from './changes.js'
import type { Frame } from './prompt.js'
import type { PlanningState, StoredPlan, StoredReview, TurnRecord } from './records.js'
import { proposedPlan } from './turns.js'

interface Amendment {
  active?: StoredPlan
  updated: StoredPlan
  retired: Job[]
}
export interface Resolution {
  action: CoordinatorDecision['action']
  text: string
  options?: string[]
  amendment?: Amendment
  review?: Omit<StoredReview, 'name' | 'modelInfo'>
}

export function prepareDecision(
  state: PlanningState,
  turn: TurnRecord,
  frame: Frame | undefined,
  source: Message,
  reply: { decision: CoordinatorDecision; text: string },
  members: Member[],
  jobs: Job[],
  remaining: number,
): Resolution {
  const { decision, text } = reply
  const action = decision.action
  if (decision.action === 'reply') return { action, text }
  if (decision.action === 'ask_user') return { action, text, options: decision.options }

  if (decision.action === 'pause_plan') {
    const target = frame?.plans.get(decision.target)
    const active = state.plans.find(p => p.id === target?.planId)
    if (!active || active.cancelled || active.revision !== target?.revision || !turn.canControl ||
      !active.holds.includes(turn.id)) invalid('invalid-target')
    return { action, text, amendment: { active, updated: { ...active, paused: true }, retired: [] } }
  }

  const validate = !!turn.review || state.config?.planApproval !== 'auto'
  let amendment: Amendment
  let issues: PlanIssue[]
  let edit: StoredReview['edit']
  if (decision.action === 'update_plan') {
    const key = 'remove' in decision ? decision.remove : decision.replace
    const target = turn.review?.edit ?? frame?.edits.get(key)
    const proposal = proposeEdit(state, turn, target, decision, members, jobs, remaining, validate)
    amendment = proposal.amendment
    issues = proposal.issues
    edit = proposal.edit
  } else {
    const updated = proposedPlan(decision.plan, turn, source, members)
    const capacity = availableBudget(state, turn.root, remaining)
    const result = checkNewPlan(state, turn, updated, capacity, jobs, validate)
    if (result === 'covered') {
      if (turn.review) invalid('stale-control')
      return { action: 'reply', text }
    }
    issues = result

    // A second user instruction can arrive before the first plan exists.
    // Carry the outstanding hold over to its first dispatch.
    for (const later of state.requests) {
      if (later !== turn && (later.state === 'pending' || later.state === 'running') && later.canControl && !later.questionId) {
        updated.holds.push(later.id)
      }
    }
    amendment = { updated, retired: [] }
  }
  if (turn.review) {
    // An approval covers exactly the exceptions shown to the human.
    if (JSON.stringify(issues) !== JSON.stringify(turn.review.issues)) invalid('stale-control')
  } else if (issues.length) {
    return { action, text, review: { decision, text, issues, edit } }
  }
  return { action, text, amendment }
}
