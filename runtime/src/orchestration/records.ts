import { isAbsolute } from 'node:path'
import { z } from 'zod'
import type { Flow } from './engine.js'
import { coordinatorConfig, type PlanIssue } from '../contracts/orchestration.js'
import { planDecision } from '../contracts/plan.js'

export const ref = z.string().min(1).max(256)
const seq = z.int().nonnegative()
const agent = z.string().regex(/^(?!all$)[a-z0-9][a-z0-9_-]{0,31}$/)
const call = z.strictObject({
  kind: z.literal('call'), id: ref, agent, memberId: ref, prompt: z.string().regex(/\S/).max(32_000)
})
const children = z.array(z.lazy((): z.ZodType<Flow> => flow))
export const flow: z.ZodType<Flow> = z.discriminatedUnion('kind', [
  call,
  z.strictObject({ id: ref, kind: z.literal('sequence'), steps: children.min(1) }),
  z.strictObject({ id: ref, kind: z.literal('parallel'), steps: children.min(2) }),
  z.strictObject({ id: ref, kind: z.literal('if'), test: call, yes: children.min(1), no: children }),
  z.strictObject({
    id: ref, kind: z.literal('repeat'), test: call, steps: children.min(1), maxIterations: z.int().positive(),
    variants: z.array(z.strictObject({
      parents: z.array(seq.positive()), start: seq.positive(), end: seq.positive(),
      steps: children.min(1), test: call
    })).optional()
  }),
])

/** The underlying source message remains immutable. A later call may read
 * messages up to and including through, even when its source is much older. */
export const assignment = z.strictObject({
  planId: ref, revision: seq.positive(), nodeId: ref, rounds: z.array(seq.positive()),
  through: seq, judgment: z.boolean(), decision: z.boolean().optional(),
})
export type Assignment = z.infer<typeof assignment>

const change = z.strictObject({
  revision: seq.positive(), messageId: ref, added: z.array(ref), removed: z.array(ref), prior: flow,
})
export const storedPlan = z.strictObject({
  id: ref, revision: seq.positive(), sourceMessageId: ref, rootMessageId: ref,
  tree: flow, changes: z.array(change), paused: z.boolean(), cancelled: z.boolean(),
  holds: z.array(ref), depth: seq, singleRound: z.boolean(),
  audience: z.array(ref), reservations: z.array(ref),
  // Only inserted calls change handoff depth. Sibling paths keep theirs.
  handoffs: z.array(z.strictObject({ nodeId: ref, depth: seq.max(6) })).default([]),
})
export type StoredPlan = z.infer<typeof storedPlan>

// Host-private. Native identifiers never enter a snapshot or the model input.
export const coordinatorBinding = z.strictObject({
  id: ref, config: coordinatorConfig, owner: ref, sessionId: ref.optional(), bindingKey: ref.optional(),
  cwd: z.string().max(4096).refine(value => isAbsolute(value) && !value.includes('\0')).optional(),
  first: z.boolean(), after: seq, modelOverride: z.literal(true).optional(),
})
export type CoordinatorBinding = z.infer<typeof coordinatorBinding>

const issue = z.strictObject({
  code: z.enum(['incomplete-plan', 'unrequested-recipient', 'repeated-assignment', 'replaced-assignment', 'additional-round']),
  agents: z.array(agent),
}) satisfies z.ZodType<PlanIssue>

// Store the parsed proposal and stable edit boundary, never a live queue ticket or a model session.
const review = z.strictObject({
  decision: planDecision, text: z.string().min(1).max(128_000), issues: z.array(issue).min(1),
  name: ref, modelInfo: z.strictObject({
    model: ref, reasoningEffort: ref.nullable(), source: z.enum(['configured', 'reported']),
  }).optional(),
  edit: z.strictObject({
    planId: ref, revision: seq.positive(), key: z.string().min(1),
    kind: z.enum(['gap', 'tail', 'step', 'template']), removed: z.array(z.string()),
    scope: z.strictObject({
      parent: seq.positive(), slot: z.enum(['sequence', 'parallel', 'then', 'else', 'repeat']),
      node: seq.positive().optional(), rounds: z.array(seq.positive()),
    }).optional(),
  }).optional(),
})
export type StoredReview = z.infer<typeof review>

export const turnRecord = z.strictObject({
  id: ref, messageId: ref, createdAt: seq, root: ref, depth: seq, targets: z.array(ref),
  state: z.enum(['pending', 'running', 'waiting', 'awaiting_approval', 'rejected', 'failed', 'interrupted', 'applied', 'abandoned']),
  review: review.optional(),
  action: z.enum(['reply', 'ask_user', 'create_plan', 'update_plan', 'pause_plan']).optional(),
  responseId: ref.optional(), planId: ref.optional(), options: z.array(z.string()).optional(), error: ref.optional(),
  executionId: ref.optional(), bindingId: ref.optional(), singleRound: z.boolean(),
  sourceMember: ref.optional(), sourcePlan: ref.optional(), questionId: ref.optional(),
  toolIds: z.array(ref), canControl: z.boolean(),
  // Concurrent turns retain the roster seen when their input was committed.
  members: z.array(z.strictObject({ id: ref, handle: agent })),
})
export type TurnRecord = z.infer<typeof turnRecord>

export const planningState = z.strictObject({
  revision: seq, plans: z.array(storedPlan), requests: z.array(turnRecord),
  pendingTransfers: z.array(ref).optional(),
  enabled: z.boolean(), since: seq, config: coordinatorConfig.optional(), binding: coordinatorBinding.optional(),
})
export type PlanningState = z.infer<typeof planningState>
