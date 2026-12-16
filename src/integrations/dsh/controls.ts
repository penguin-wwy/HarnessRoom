import { z } from 'zod'
import type { SessionControl, TaskControl, RoomAction } from '../../../contracts/room-ui/v2.js'

const id = z.string().min(1).max(256)
const revision = z.int().nonnegative()
const memberAction = z.enum(['recover', 'reset'])
const taskAction = z.enum(['cancel', 'retry'])
const phase = z.enum(['queued','deferred','dispatching','running','cancelling','completed','cancelled',
  'failed','interrupted','truncated','refused'])
const waitReason = z.enum(['member','server-busy','ack-limit','permission-pending','permission-blocked',
  'paused','recovery-required','member-control'])
export const sessionControl = z.object({ revision, inProgress: memberAction.nullable(),
  allowedActions: z.array(memberAction), queued: z.int().nonnegative(), interruptedTaskId: id.nullable(),
}) satisfies z.ZodType<SessionControl>
export const taskControl = z.object({ revision, phase, allowedActions: z.array(taskAction),
  waitReason: waitReason.optional(), retryWarning: z.literal('check-side-effects').optional(),
}) satisfies z.ZodType<TaskControl>
export const capabilities = z.object({ actions: z.array(z.union([memberAction, taskAction])) }) satisfies z.ZodType<{actions: RoomAction[]}>

/** Strip unknown fields. Older or malformed feeds must not enable buttons. */
export function optionalView<T>(schema: z.ZodType<T>, value: unknown): T | undefined {
  return value === undefined ? undefined : schema.safeParse(value).data
}
