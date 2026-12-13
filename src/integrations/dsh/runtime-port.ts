/**
 * The Runtime surface this plugin needs. It mirrors runtime/src/contracts/agent.ts and adds
 * the host-native member kind and the factory injection point.
 *
 * 待联调: the Runtime package currently fixes RemoteAdapter in createRuntime and has no native
 * injection or room management. Until it exposes them, the plugin runs against a stand-in and
 * the default factory reports that the Runtime is not installed.
 */
export type AgentKind = 'kimi' | 'codex' | 'dsh'

export interface AgentSpec {
  readonly memberId: string
  readonly kind: AgentKind
  readonly cwd: string
  readonly instructions?: string
  readonly model?: string
}

export interface ExecutionRequest {
  readonly taskId: string
  readonly executionId: string
  readonly input: string
}

export type FailureCode = 'unavailable' | 'invalid_request' | 'authentication_required'
  | 'resume_failed' | 'rejected' | 'backend_failure' | 'unsupported' | 'busy' | 'disposed'

/** The model a session reports, or the explicitly configured one. Null effort means unknown. */
export interface ModelInfo {
  readonly model: string
  readonly reasoningEffort: string | null
  readonly source: 'reported' | 'configured'
}

export type DispatchResult =
  | { status: 'completed'; text: string; modelInfo?: ModelInfo }
  | { status: 'cancelled' }
  | { status: 'interrupted' }
  | { status: 'failed'; code: FailureCode }
  | { status: 'truncated'; text: string; reason: 'max_tokens' | 'max_turn_requests'; modelInfo?: ModelInfo }
  | { status: 'refused'; text: string; modelInfo?: ModelInfo }
  | { status: 'busy' }

export type Activity = 'initializing' | 'generating' | 'retrying' | 'executing_tool' | 'unknown'

export interface ExecutionSnapshot {
  taskId: string
  executionId: string
  memberId: string
  status: 'running' | 'cancelling' | 'settled'
  activity: Activity
  sequence: number
  startedAt: number
  lastActivityAt: number
  preview: string
  modelInfo?: ModelInfo
}

export type AdapterStatus = 'created' | 'connecting' | 'ready' | 'running'
  | 'cancelling' | 'disconnected' | 'interrupted' | 'disposed'

export type AgentUpdate =
  | { name: 'task.started' }
  | { name: 'activity.changed'; activity: Activity }
  | { name: 'text.delta' | 'text.replace'; text: string }
  /** 待联调: the model a turn reports, projected to the two display fields. */
  | { name: 'model.reported'; model: string | null; reasoningEffort: string | null }

export type AgentEvent = AgentUpdate & {
  memberId: string
  taskId: string
  executionId: string
  sequence: number
}

export interface AgentAdapter {
  readonly memberId: string
  readonly status: AdapterStatus
  readonly sessionId?: string
  /** True until the current binding has received its first prompt. */
  readonly firstPromptPending?: boolean
  /** Current session selection. A per-turn reroute never changes this default. */
  readonly modelInfo?: ModelInfo
  subscribeBinding?(listener: () => void): () => void
  subscribeModel?(listener: (model: ModelInfo | undefined) => void): () => void
  connect(): Promise<void>
  disconnect(): Promise<void>
  reconnect(): Promise<void>
  reset(): Promise<void>
  recover(): Promise<boolean>
  execute(request: ExecutionRequest): Promise<DispatchResult>
  cancel(taskId: string): Promise<boolean>
  snapshot(): Promise<ExecutionSnapshot | null>
  ack(executionId: string): Promise<void>
  subscribe(listener: (event: AgentEvent) => void): () => void
  dispose(): Promise<void>
}

export interface AdapterRegistryPort {
  register(spec: AgentSpec): AgentAdapter
  remove(memberId: string): Promise<void>
  dispose(): Promise<void>
}

/** Only a trusted host store can supply a prior member's private binding. */
export interface AdapterBinding {
  readonly memberId: string
  readonly kind: AgentKind
  readonly cwd: string
  readonly sessionId?: string
  readonly firstTurnPending: boolean
  readonly interruptedExecutionId?: string
}

export type NativeFactory = (spec: AgentSpec, binding?: AdapterBinding) => AgentAdapter

export interface RuntimePort {
  readonly adapters: AdapterRegistryPort
  /** 待联调: inject the host-native adapter factory. */
  useNative?(factory: NativeFactory): void
  dispose(): Promise<void>
}

/** Stand-in used until the Runtime package is wired: every member reports a clear refusal. */
export function unavailableRuntime(): RuntimePort {
  return {
    adapters: {
      register() {
        throw new Error('Runtime is not installed')
      },
      async remove() {},
      async dispose() {},
    },
    async dispose() {},
  }
}
