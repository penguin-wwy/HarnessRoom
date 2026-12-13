import type { RemoteAgentSpec, AgentUpdate, ExecutionRequest, ExecutionResult, FailureCode, ModelInfo } from '../../contracts/agent.js'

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
  readonly closed: boolean
  execute(request: ExecutionRequest, signal: AbortSignal, emit: (event: AgentUpdate) => void): Promise<ExecutionResult>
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

export type OpenSession = (
  spec: RemoteAgentSpec, resumeId: string | undefined, signal: AbortSignal, firstTurnPending?: boolean
) => Promise<AgentSession>
