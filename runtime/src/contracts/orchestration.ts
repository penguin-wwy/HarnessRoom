import { z } from 'zod'
import { mutationTarget, type Mutation } from './controls.js'
import { selection } from './models.js'
import type { NodeView } from '../orchestration/engine.js'

/** Host-readable orchestration data. Internal task bindings and backend session IDs are private. */
export interface CoordinatorConfig {
  kind: 'kimi' | 'codex' | 'mcode' | 'agy' | 'dsh'
  /** Room-local display name. It never identifies a session or a recipient. */
  name?: string
  provider?: string
  model?: string
  reasoningEffort?: string
  /** Applies to AI plan creation and edits. Older rooms default to review. */
  planApproval?: 'auto' | 'review' | 'strict'
}

export interface PlanIssue {
  code: 'incomplete-plan' | 'unrequested-recipient' | 'repeated-assignment' | 'replaced-assignment' | 'additional-round'
  agents: string[]
}

export interface PlanReview {
  text: string
  relatedMessageIds?: string[]
  issues: PlanIssue[]
  steps: (Pick<NodeView, 'kind' | 'slot' | 'agent' | 'prompt' | 'maxIterations'> & { depth: number })[]
  edit?: {
    planId: string; revision: number; removed: string[]
    kind: 'gap' | 'tail' | 'step' | 'template'
    scope?: { parent: number; slot: NonNullable<NodeView['slot']>; node?: number; rounds: number[] }
  }
}

export interface PlanView {
  id: string
  revision: number
  sourceMessageId: string
  state: 'active' | 'completed' | 'blocked' | 'cancelled' | 'cancelling'
  paused: boolean
  holds: string[]
  nodes: NodeView[]
  changes: {
    revision: number; messageId: string; added: string[]; removed: string[];
    before?: string[]; after?: string[]
  }[]
}

export interface CoordinationView {
  id: string
  messageId: string
  state: 'pending' | 'running' | 'waiting' | 'awaiting_approval' | 'rejected' | 'failed' | 'interrupted' | 'applied' | 'abandoned'
  action?: 'reply' | 'ask_user' | 'create_plan' | 'update_plan' | 'pause_plan'
  responseId?: string
  planId?: string
  options?: string[]
  review?: PlanReview
  error?: string
  createdAt: number
}

export interface OrchestrationView {
  revision: number
  enabled: boolean
  config?: CoordinatorConfig
  activeConfig?: CoordinatorConfig
  status: 'off' | 'configured' | 'running' | 'idle' | 'error'
  preview?: string
  plans: PlanView[]
  requests: CoordinationView[]
}

export type OrchestrationCommand = Mutation & (
  | { action: 'configure'; config: CoordinatorConfig; interrupt?: boolean }
  | { action: 'disable' }
  | { action: 'pause' | 'resume' | 'cancel'; planId: string }
  | { action: 'retry' | 'abandon' | 'approve' | 'reject'; coordinationId: string }
)

export interface CoordinatorInput {
  room: string
  text: string
  requestId: string
  questionId?: string
  singleRound?: boolean
}

const id = z.string().trim().min(1).max(256)
export const coordinatorConfig: z.ZodType<CoordinatorConfig> = selection.extend({
  kind: z.enum(['codex', 'kimi', 'mcode', 'agy', 'dsh']),
  planApproval: z.enum(['auto', 'review', 'strict']).default('review'),
  name: id.regex(/^[^\u0000-\u001f\u007f]+$/).optional(),
}).refine(c => c.kind === 'dsh' ? !!c.model === !!c.provider : c.kind === 'codex' || !c.provider)

export const coordinatorInput = z.strictObject({
  room: id, requestId: id, text: z.string().trim().min(1).max(32_000), questionId: id.optional(),
  singleRound: z.boolean().optional(),
}) satisfies z.ZodType<CoordinatorInput>

export const orchestrationCommand = z.union([
  z.strictObject({ ...mutationTarget, action: z.literal('configure'), config: coordinatorConfig, interrupt: z.boolean().optional() }),
  z.strictObject({ ...mutationTarget, action: z.literal('disable') }),
  z.strictObject({ ...mutationTarget, action: z.enum(['pause', 'resume', 'cancel']), planId: id }),
  z.strictObject({ ...mutationTarget, action: z.enum(['retry', 'abandon', 'approve', 'reject']), coordinationId: id }),
]) satisfies z.ZodType<OrchestrationCommand>
