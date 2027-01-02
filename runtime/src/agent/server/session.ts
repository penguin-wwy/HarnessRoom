import type { ModelCatalog } from '../../contracts/models.js'
import type { ForkOperation, ForkResult } from '../../contracts/fork.js'
import type { Interactions } from './interactions.js'
import type { AgyMode, RemoteAgentSpec, AgentUpdate, ExecutionRequest, ExecutionResult, FailureCode, ModelInfo } from '../../contracts/agent.js'

/** Raw backend errors must never cross the process boundary. */
export class SessionError extends Error {
  readonly code: FailureCode
  constructor(code: FailureCode) {
    super(code)
    this.code = code
  }
}

export interface AgentSession {
  readonly id: string
  readonly models?: SessionModels
  /** Result of a requested Kimi visibility change, only for a newly created session. */
  readonly kimiWebShared?: boolean
  /** A projection of previously received settings. This must not mutate a live conversation. */
  catalog?(): ModelCatalog
  /** Confirmed by the native server or the installed local policy. */
  readonly permission?: string
  readonly approvalPolicy?: string
  readonly mode?: AgyMode
  readonly terminalSandbox?: RemoteAgentSpec['terminalSandbox']
  setLocalPermission?(value: string | undefined): void
  setMode?(value: AgyMode, signal: AbortSignal): Promise<void>
  readonly closed: boolean
  execute(request: ExecutionRequest, signal: AbortSignal, emit: (event: AgentUpdate) => void, interactions?: Interactions,
    located?: (turn: string) => void): Promise<ExecutionResult>
  dispose(): Promise<void>
}

/** A protocol may change its session settings while no execution is running. */
export class SessionModels {
  current?: ModelInfo
  onChange?: (model: ModelInfo | undefined) => void

  set(info: ModelInfo | undefined): void {
    if (this.current?.model === info?.model && this.current?.reasoningEffort === info?.reasoningEffort) return
    this.current = info
    this.onChange?.(info)
  }
}

export interface CatalogRequest {
  scope: string
  cwd: string
  profileRef?: string
  model?: string
  discover: boolean
}

export interface OpenSession {
  forks?: { run(operation: ForkOperation): Promise<ForkResult>; dispose(): Promise<void> }
  (spec: RemoteAgentSpec, resumeId: string | undefined, signal: AbortSignal, firstTurnPending?: boolean,
    purpose?: 'execute' | 'control'): Promise<AgentSession>
  describeModels?(query: CatalogRequest): Promise<ModelCatalog>
  closeCatalog?(): Promise<void>
}

/** One execution owns the process. A native conversation ID may outlive it. */
export interface OneShotDriver {
  runOnce(spec: RemoteAgentSpec, resumeId: string | undefined, firstTurnPending: boolean,
    request: ExecutionRequest, signal: AbortSignal): Promise<{ result: ExecutionResult; sessionId?: string }>
}

export type SessionDriver = OpenSession | OneShotDriver
