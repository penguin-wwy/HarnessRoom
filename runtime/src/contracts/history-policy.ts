import { z } from 'zod'

/** Missing limits are unbounded. Both limits may be used together, on full rooms only. */
export const historyPolicy = z.strictObject({
  maxMessages: z.int().positive().optional(),
  maxCharacters: z.int().positive().optional(),
})
export type HistoryPolicy = z.infer<typeof historyPolicy>

export const historyPolicyUpdate = z.strictObject({
  room: z.string().min(1).max(256),
  expectedRevision: z.int().nonnegative(),
  historyPolicy,
})
export type HistoryPolicyUpdate = z.infer<typeof historyPolicyUpdate>
