import { z } from 'zod'

export type TaskAction = 'cancel' | 'retry'
export type SessionAction = 'recover' | 'reset'
export type RoomAction = TaskAction | SessionAction | 'inspect' | 'respond'
export type TaskPhase = 'queued' | 'deferred' | 'dispatching' | 'running' | 'cancelling'
  | 'completed' | 'cancelled' | 'failed' | 'interrupted' | 'truncated' | 'refused'
export type WaitReason = 'global-limit' | 'room-limit' | 'unresolved-limit' | 'member' | 'server-busy' | 'ack-limit'
  | 'review-queue' | 'permission-pending' | 'permission-blocked' | 'paused' | 'recovery-required' | 'member-control'
export type Outcome = Extract<TaskPhase, 'completed' | 'cancelled' | 'interrupted' | 'failed' | 'truncated' | 'refused'>

/** Scope idempotency to the authenticated principal, the room and its current stream. */
export interface Mutation {
  room: string
  streamId: string
  requestId: string
  expectedRevision: number
}
export interface TaskMutation extends Mutation {
  taskId: string
  /** Required even for a queued task. A refused admission may already have an ID. */
  executionId: string | null
}
export interface MemberMutation extends Mutation {
  memberId: string
  interruptedTaskId: string | null
}
/** Acceptance is a command receipt. Only the room feed reports the resulting state. */
export interface TaskControl {
  revision: number
  phase: TaskPhase
  allowedActions: readonly TaskAction[]
  waitReason?: WaitReason
  /** Only the running room can confirm an interrupted attempt is eligible for explicit replay. */
  retryWarning?: 'check-side-effects'
  recoveryClosed?: true
}
export interface SessionControl {
  revision: number
  allowedActions: readonly SessionAction[]
  interruptedTaskId: string | null
  inProgress: SessionAction | null
  queued: number
  recovery?: { taskIds: string[]; canContinue: boolean; workspace?: 'room' | 'member' }
}

const id = z.string().min(1).max(256)
export const mutationTarget = { room: id, streamId: id, requestId: id, expectedRevision: z.int().nonnegative() }
export const taskMutation = z.strictObject({ ...mutationTarget, taskId: id, executionId: id.nullable() }) satisfies z.ZodType<TaskMutation>
export const memberMutation = z.strictObject({ ...mutationTarget, memberId: id, interruptedTaskId: id.nullable() }) satisfies z.ZodType<MemberMutation>
export interface ContinueQueue extends Mutation { memberId: string; taskIds: string[] }
export const continueQueue = z.strictObject({
  ...mutationTarget, memberId: id, taskIds: z.array(id).min(1).max(1000),
}) satisfies z.ZodType<ContinueQueue>
export type CommandReceipt = { requestId: string; accepted: true }
