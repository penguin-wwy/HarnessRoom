import type { Mutation } from './controls.js'
import type { NodeView } from '../orchestration/engine.js'

/** Host-readable orchestration data. Internal task bindings and backend session IDs are private. */
export interface CoordinatorConfig {
  kind: 'kimi' | 'codex' | 'mcode' | 'dsh'
  provider?: string
  model?: string
  reasoningEffort?: string
}

export interface PlanView {
  id: string
  revision: number
  sourceMessageId: string
  state: 'active' | 'completed' | 'blocked' | 'cancelled' | 'cancelling'
  paused: boolean
  holds: string[]
  nodes: NodeView[]
  changes: { revision: number; messageId: string; added: string[]; removed: string[] }[]
}

export interface CoordinationView {
  id: string
  messageId: string
  state: 'pending' | 'running' | 'waiting' | 'failed' | 'interrupted' | 'applied' | 'abandoned'
  action?: 'reply' | 'ask_user' | 'create_plan' | 'update_plan' | 'pause_plan'
  responseId?: string
  planId?: string
  options?: string[]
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
  | { action: 'retry' | 'abandon'; coordinationId: string }
)

export interface CoordinatorInput {
  room: string
  text: string
  requestId: string
  questionId?: string
  singleRound?: boolean
}
