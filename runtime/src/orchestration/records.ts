import { z } from 'zod'
import type { Flow } from './engine.js'

export const ref = z.string().min(1).max(256)
const seq = z.int().nonnegative()
const agent = z.string().regex(/^(?!all$)[a-z0-9][a-z0-9_-]{0,31}$/)
const call = z.strictObject({
  kind:z.literal('call'), id:ref, agent, memberId:ref, prompt:z.string().regex(/\S/).max(32_000)
})
const children = z.array(z.lazy((): z.ZodType<Flow> => flow))
export const flow: z.ZodType<Flow> = z.discriminatedUnion('kind', [
  call,
  z.strictObject({id:ref, kind:z.literal('sequence'), steps:children.min(1)}),
  z.strictObject({id:ref, kind:z.literal('parallel'), steps:children.min(2)}),
  z.strictObject({id:ref, kind:z.literal('if'), test:call, yes:children.min(1), no:children}),
  z.strictObject({id:ref, kind:z.literal('repeat'), test:call, steps:children.min(1), maxIterations:z.int().positive()}),
])

/** The underlying source message remains immutable. A later call may read
 * messages up to and including through, even when its source is much older. */
export const assignment = z.strictObject({
  planId:ref, revision:seq.positive(), nodeId:ref, rounds:z.array(seq.positive()),
  through:seq, judgment:z.boolean(), decision:z.boolean().optional(),
})
export type Assignment = z.infer<typeof assignment>

const change = z.strictObject({
  revision:seq.positive(), messageId:ref, added:z.array(ref), removed:z.array(ref), prior:flow,
})
export const storedPlan = z.strictObject({
  id:ref, revision:seq.positive(), sourceMessageId:ref, rootMessageId:ref,
  tree:flow, changes:z.array(change), paused:z.boolean(), cancelled:z.boolean(),
  holds:z.array(ref), depth:seq, singleRound:z.boolean(),
  audience:z.array(ref),
})
export type StoredPlan = z.infer<typeof storedPlan>

export const planningState = z.strictObject({
  revision:seq, plans:z.array(storedPlan),
})
export type PlanningState = z.infer<typeof planningState>
