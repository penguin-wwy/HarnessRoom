import { z } from 'zod'
import { interaction, nativeFailure, progress, detailFields, taskQuery } from '../../../vendor/agent-room-runtime/index.js'
export { progress }
import type { SessionControl, TaskControl, Snapshot } from '../../../contracts/room-ui/v2.js'

const id = z.string().min(1).max(256)
const revision = z.int().nonnegative()
const memberAction = z.enum(['recover', 'reset'])
const taskAction = z.enum(['cancel', 'retry'])
const phase = z.enum(['queued','deferred','dispatching','running','cancelling','completed','cancelled',
  'failed','interrupted','truncated','refused'])
export const workload = z.object({ shared: z.boolean(), otherVisible: z.int().positive().optional() })
const waitReason = z.enum(['global-limit','room-limit','unresolved-limit','member','server-busy','ack-limit','permission-pending','permission-blocked',
  'paused', 'recovery-required', 'review-queue', 'member-control'])
export const sessionControl = z.object({ revision, inProgress: memberAction.nullable(),
  recovery: z.object({ taskIds: z.array(id).min(1).max(1000), canContinue: z.boolean(),
    workspace: z.enum(['room', 'member']).optional() }).optional(),
  allowedActions: z.array(memberAction), queued: z.int().nonnegative(), interruptedTaskId: id.nullable(),
}) satisfies z.ZodType<SessionControl>
export const taskControl = z.object({ revision, phase, recoveryClosed: z.literal(true).optional(), allowedActions: z.array(taskAction),
  waitReason: waitReason.optional(), retryWarning: z.literal('check-side-effects').optional(),
}) satisfies z.ZodType<TaskControl>
export const interactions = z.array(interaction).max(8)
export const capabilities = z.object({
  actions: z.array(z.union([memberAction, taskAction, z.literal('inspect'), z.literal('respond')])),
  sendReceipts: z.literal(true).optional(),
  continueQueue: z.literal(true).optional(),
  singleRound: z.literal(true).optional(),
  orchestration: z.literal(true).optional(),
}) satisfies z.ZodType<NonNullable<Snapshot['capabilities']>>

/** Strip unknown fields. Older or malformed feeds must not enable buttons. */
export function optionalView<T>(schema: z.ZodType<T>, value: unknown): T | undefined {
  return value === undefined ? undefined : schema.safeParse(value).data
}
export const taskDetail = taskQuery.extend({
  revision, ...detailFields, progress: progress.optional(), attemptsOmitted: z.int().nonnegative(),
  attempts: z.array(z.object({ executionId: id, startedAt: z.int(), completedAt: z.int(),
    outcome: z.enum(['completed','failed','interrupted','cancelled','truncated','refused']),
    nativeFailure: nativeFailure.optional(),
    error: z.enum(['unavailable','invalid_request','input_too_large','authentication_required','resume_failed','rejected',
      'session_busy','native_preparation_failed',
      'backend_failure','tool_permission_denied','tool_approval_unavailable','empty_response','unsupported','permission_mismatch','busy','disposed','interrupted']).nullable(),
  })).max(20),
})
