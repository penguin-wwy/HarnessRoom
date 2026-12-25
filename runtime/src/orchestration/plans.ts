import { randomUUID } from 'node:crypto'
import type { Delivery, Member, Message, Room } from '../contracts/room.js'
import type { PlanView } from '../contracts/orchestration.js'
import type { Job } from '../room/lane.js'
import type { Group } from '../room/segments.js'
import { invalid } from '../room/segments.js'
import { calls, definition, evaluate, occurrence, type BoundCall, type Flow, type TaskFact } from './engine.js'
import type { Assignment, StoredPlan } from './records.js'
import { planSchema } from '../contracts/plan.js'

export function newPlan(tree: Flow, message: Message, root: string, depth = 0,
  audience = [...new Set(message.segments.flatMap(s => s.recipients))]): StoredPlan {
  return {
    id: randomUUID(), revision: 1, tree, changes: [], paused: false, cancelled: false, holds: [],
    sourceMessageId: message.id, rootMessageId: root, depth, singleRound: !!message.singleRound, audience, reservations: [], handoffs: []
  }
}

/** Scheduling one caller must not turn a shared audience into a single-person group.
 * Forwarded requests return to their original audience. For overlapping addressed
 * groups, only peers on every part of a combined assignment may see the answer. */
export function groupForPlan(room: Room, plan: StoredPlan, source: Message, member: string): Group {
  const parts = source.segments.filter(s => s.recipients.includes(member))
  const first = parts[0]
  const peers = first ? first.recipients.filter(id => parts.every(s => s.recipients.includes(id))) : plan.audience
  return {
    groupId: first?.groupId ?? source.source?.groupId ?? source.id, recipients: [member],
    segmentIds: parts.map(s => s.id),
    returnAudienceIds: room.contextMode === 'direct' ? [] :
      source.source?.returnAudienceIds ?? (room.contextMode === 'full' ? plan.audience : peers),
  }
}

export function taskFact(d: Delivery, job: Job): TaskFact {
  const phase = d.state === 'accepted' ? 'queued' : d.state === 'running'
    ? job.cancelling ? 'cancelling' : job.sequence ? 'running' : 'dispatching'
    : d.outcome ?? 'failed'
  return {
    taskId: d.id, executionId: d.executionId, phase,
    ...(job.assignment?.decision !== undefined && { decision: job.assignment.decision })
  }
}

export function planFacts(jobs: Iterable<Job>) {
  const index = new Map<string, Map<string, TaskFact>>()
  for (const job of jobs) {
    const a = job.assignment
    if (!a) continue
    let group = index.get(a.planId)
    if (!group) index.set(a.planId, group = new Map())
    const key = occurrence(a.nodeId, a.rounds)
    if (group.has(key)) invalid('invalid-execution-fence')
    group.set(key, taskFact(job.delivery, job))
  }
  return index
}

export function evaluatePlan(plan: StoredPlan, facts: ReadonlyMap<string, TaskFact> = new Map()) {
  return evaluate(plan.tree, facts)
}

export function planView(plan: StoredPlan, facts?: ReadonlyMap<string, TaskFact>): PlanView {
  const { nodes, state } = evaluatePlan(plan, facts)
  const running = nodes.some(n => n.state === 'running' || n.task?.phase === 'interrupted')
  return {
    id: plan.id, revision: plan.revision, sourceMessageId: plan.sourceMessageId,
    state: plan.cancelled ? running ? 'cancelling' : 'cancelled'
      : state === 'completed' || state === 'blocked' ? state : 'active',
    paused: plan.paused, holds: plan.holds.slice(), nodes,
    changes: plan.changes.map(({ revision, messageId, added, removed, prior }, i) => {
      const describe = (tree: Flow, ids: string[]) => calls(tree).filter(c => ids.includes(c.id))
        .map(c => '@' + c.agent + ' ' + c.prompt)
      return {
        revision, messageId, added, removed, before: describe(prior, removed),
        after: describe(plan.changes[i + 1]?.prior ?? plan.tree, added)
      }
    }),
  }
}

export function permitsDispatch(plan: StoredPlan) {
  return !plan.cancelled && !plan.paused && !plan.holds.length
}

export function assignedCall(plan: StoredPlan, a: Assignment): BoundCall {
  const call = calls(plan.tree).find(item => item.id === a.nodeId)
  if (!call) invalid('invalid-execution-fence')
  return call
}

export function validateRestoredPlans(plans: StoredPlan[], jobs: readonly Job[], messages: readonly Message[],
  members: readonly Member[], room: Room) {
  const ids = new Map(plans.map(p => [p.id, p]))
  const sources = new Map(messages.map(m => [m.id, m]))
  if (ids.size !== plans.length || room.contextMode === 'direct' && plans.length) invalid('invalid-execution-fence')
  const facts = planFacts(jobs)
  const pending = new Map<string, boolean>()
  for (const plan of plans) {
    if (!sources.has(plan.rootMessageId) || !sources.has(plan.sourceMessageId) ||
      !planSchema.safeParse(definition(plan.tree)).success) invalid('invalid-execution-fence')
    const view = planView(plan, facts.get(plan.id))
    if (view.nodes.length !== new Set(view.nodes.map(n => n.id)).size) invalid('invalid-execution-fence')
    for (const node of view.nodes) if (node.task?.phase === 'queued') {
      pending.set(node.task.taskId, node.slot === 'if' || node.slot === 'until')
    }
  }
  for (const job of jobs) {
    const a = job.assignment
    if (!a) continue
    const plan = ids.get(a.planId)
    const d = job.delivery
    if (!plan || a.revision > plan.revision || job.budget.rootMessageId !== plan.rootMessageId ||
      d.messageId !== plan.sourceMessageId || a.through < d.seq || a.through >= room.nextSeq) invalid('invalid-execution-fence')
    if (d.state !== 'accepted') continue
    const member = members.find(m => m.id === d.memberId)
    const bound = assignedCall(plan, a)
    const expected = groupForPlan(room, plan, job.trigger, d.memberId)
    if (plan.cancelled || pending.get(d.id) !== a.judgment || a.decision !== undefined ||
      bound.memberId !== d.memberId || member?.handle !== bound.agent ||
      d.groupId !== expected.groupId || JSON.stringify(d.segmentIds) !== JSON.stringify(expected.segmentIds) ||
      JSON.stringify(d.returnAudienceIds) !== JSON.stringify(expected.returnAudienceIds)) invalid('invalid-execution-fence')
  }
}
