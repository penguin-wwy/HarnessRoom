import type { CoordinatorDecision } from '../contracts/plan.js'
import type { Member, Message } from '../contracts/room.js'
import type { Job } from '../room/lane.js'
import { invalid } from '../room/segments.js'
import { availableBudget, checkNewPlan, proposeEdit } from './changes.js'
import type { Frame } from './prompt.js'
import type { PlanningState, StoredPlan, TurnRecord } from './records.js'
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
}

export function prepareDecision(
  state: PlanningState,
  turn: TurnRecord,
  frame: Frame,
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
    const target = frame.plans.get(decision.target)
    const active = state.plans.find(p => p.id === target?.planId)
    if (!active || active.cancelled || active.revision !== target?.revision || !turn.canControl ||
      !active.holds.includes(turn.id)) invalid('invalid-target')
    return { action, text, amendment: { active, updated: { ...active, paused: true }, retired: [] } }
  }

  try {
    if (decision.action === 'update_plan') {
      const amendment = proposeEdit(state, turn, frame, decision, members, jobs, remaining)
      return { action, text, amendment }
    }
    const updated = proposedPlan(decision.plan, turn, source, members)
    const capacity = availableBudget(state, turn.root, remaining)
    if (checkNewPlan(state, turn, updated, capacity, jobs) === 'covered') return { action: 'reply', text }

    // A second user instruction can arrive before the first plan exists.
    // Carry the outstanding hold over to its first dispatch.
    for (const later of state.requests) {
      if (later !== turn && later.state === 'pending' && later.canControl && !later.questionId) {
        updated.holds.push(later.id)
      }
    }
    return { action, text, amendment: { updated, retired: [] } }
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'confirmation-required') throw err
    const zh = /\p{Script=Han}/u.test(source.text + text)
    return {
      action: 'ask_user',
      text: zh ? '这项协作可能重复已有任务或增加一轮工作。要继续吗？' :
        'The requested work overlaps an existing assignment or needs another round. Continue?',
      options: zh ? ['追加一轮', '到此结束'] : ['Add one round', 'Stop here'],
    }
  }
}
