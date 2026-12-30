import { randomUUID } from 'node:crypto'
import type { Member, Message } from '../contracts/room.js'
import type { Plan } from '../contracts/plan.js'
import type { PlanView } from '../contracts/orchestration.js'
import { bindPlan, calls, type Flow } from './engine.js'
import type { PlanningState, TurnRecord, StoredPlan } from './records.js'
import { invalid } from '../room/segments.js'
import { newPlan } from './plans.js'

export function memberMap(members: readonly Member[]): Map<string, string> {
  return new Map(members.map(m => [m.handle, m.id]))
}

export function targets(m: Message): string[] {
  return [...new Set(m.segments.flatMap(s => s.recipients))]
}

export function holdsFor(state: PlanningState, requestId: string) {
  return state.plans.filter(p => p.holds.includes(requestId))
}

/** Requests remain in the transcript, but enter history only after admission.
 * A clarification marks its parent applied when the answer is queued, so follow
 * unresolved answers back to the original request. */
export function withheldMessages({ requests, pendingTransfers }: PlanningState): ReadonlySet<string> {
  const hidden = new Set(pendingTransfers)
  const unresolved = new Set<string>()
  for (let i = requests.length - 1; i >= 0; i--) {
    const turn = requests[i]!
    if (turn.state === 'applied' && !unresolved.has(turn.id)) continue
    hidden.add(turn.messageId)
    for (const id of turn.toolIds) hidden.add(id)
    if (turn.questionId) unresolved.add(turn.questionId)
  }
  return hidden
}

/** Newest question first. A reply always follows its question in the journal. */
export function priorQuestions(requests: readonly TurnRecord[], answer: TurnRecord): TurnRecord[] {
  const prior: TurnRecord[] = []
  let id = answer.questionId
  for (let i = requests.length - 1; id && i >= 0; i--) {
    const turn = requests[i]!
    if (turn.id !== id) continue
    prior.push(turn)
    id = turn.questionId
  }
  return prior
}

/** Enqueue exactly one coordination per committed user message or member execution.
 * Holds do not cancel, alter or otherwise own any active member invocation. */
export function requestDecision(state: PlanningState, members: readonly Member[], message: Message,
  root: string, plans: PlanView[], options: {
    sourcePlan?: string; tools?: readonly Message[]; question?: TurnRecord; singleRound?: boolean; canControl?: boolean
  } = {}): TurnRecord {
  const { sourcePlan, tools = [], question } = options
  const sourceMember = message.from.kind === 'member' ? message.from.id : undefined
  const ids = new Set([...targets(message), ...tools.flatMap(targets)])
  if (question) {
    for (const id of question.targets) ids.add(id)
    if (question.sourceMember) ids.add(question.sourceMember)
  }
  const request: TurnRecord = {
    id: randomUUID(), messageId: message.id, createdAt: Date.now(), state: state.enabled ? 'pending' : 'interrupted',
    root, depth: message.hop, targets: [...ids], sourceMember, sourcePlan, questionId: question?.id,
    members: members.map(({ id, handle }) => ({ id, handle })), singleRound: !!(message.singleRound || options.singleRound || question?.singleRound),
    toolIds: tools.map(item => item.id), canControl: !sourceMember && options.canControl !== false,
  }
  if (!state.enabled) request.error = 'coordinator-disabled'
  for (const p of state.plans) {
    const affected = question ? p.holds.includes(question.id)
      : sourceMember ? p.id === sourcePlan
        : request.canControl && plans.some(v => v.id === p.id && (v.state === 'active' || v.state === 'blocked'))
    if (affected && !p.cancelled) p.holds.push(request.id)
    if (question) p.holds = p.holds.filter(id => id !== question.id)
  }
  if (question) question.state = 'applied'
  if (tools.length && state.pendingTransfers) {
    state.pendingTransfers = state.pendingTransfers.filter(id => !request.toolIds.includes(id))
    if (!state.pendingTransfers.length) delete state.pendingTransfers
  }
  state.requests.push(request)
  return request
}

export function releaseRequest(state: PlanningState, id: string, keepPlanId?: string) {
  const affected = holdsFor(state, id).filter(plan => plan.id !== keepPlanId)
  for (const p of affected) p.holds = p.holds.filter(hold => hold !== id)
  return affected
}

export function bindDecision(input: Plan, request: TurnRecord, roster: readonly Member[]): Flow {
  const current = memberMap(roster)
  const known = request.members.filter(m => current.get(m.handle) === m.id)
  return bindPlan(input, new Map(known.map(m => [m.handle, m.id])), () => randomUUID())
}

export function proposedPlan(input: Plan, request: TurnRecord, source: Message,
  members: readonly Member[]): StoredPlan {
  const tree = bindDecision(input, request, members)
  const all = calls(tree)
  const recipients = new Set(request.targets)
  if (request.sourceMember) recipients.add(request.sourceMember)
  // A plain question does not offer create_plan. Single round still forbids
  // repeats and handoffs, including when only a subset is assigned.
  if (!request.targets.length) invalid('unrequested-recipient')
  if (request.singleRound && (all.length !== new Set(all.map(c => c.memberId)).size || hasLoop(tree))) {
    invalid('delegation-disabled')
  }
  const plan = newPlan(tree, source, request.root, request.depth, [...recipients])
  plan.singleRound = request.singleRound
  return plan
}

export function hasLoop(tree: Flow): boolean {
  if (tree.kind === 'call') return false
  if (tree.kind === 'repeat') return true
  return tree.kind === 'if' ? tree.yes.some(hasLoop) || tree.no.some(hasLoop) : tree.steps.some(hasLoop)
}
