import type { AgentSpec, AgentUpdate, ExecutionRequest, ExecutionResult, FailureCode } from '../../contracts/agent.js'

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
  readonly closed: boolean
  execute(request: ExecutionRequest, signal: AbortSignal, emit: (event: AgentUpdate) => void): Promise<ExecutionResult>
  dispose(): Promise<void>
}

export type OpenSession = (
  spec: AgentSpec, resumeId: string | undefined, signal: AbortSignal, firstTurnPending?: boolean
) => Promise<AgentSession>
