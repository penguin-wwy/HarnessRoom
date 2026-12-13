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

export type DispatchResult =
  | { status: 'completed'; text: string }
  | { status: 'cancelled' }
  | { status: 'interrupted' }
  | { status: 'failed'; code: FailureCode }
  | { status: 'truncated'; text: string; reason: 'max_tokens' | 'max_turn_requests' }
  | { status: 'refused'; text: string }
  | { status: 'busy' }

export type AgentUpdate =
  | { name: 'task.started' }
  | { name: 'activity.changed'; activity: string }
  | { name: 'text.delta' | 'text.replace'; text: string }

export type AgentEvent = AgentUpdate & {
  memberId: string
  taskId: string
  executionId: string
  sequence: number
}

export interface AgentAdapter {
  readonly memberId: string
  readonly status: string
  readonly sessionId?: string
  connect(): Promise<void>
  disconnect(): Promise<void>
  reconnect(): Promise<void>
  reset(): Promise<void>
  recover(): Promise<boolean>
  execute(request: ExecutionRequest): Promise<DispatchResult>
  cancel(taskId: string): Promise<boolean>
  snapshot(): Promise<unknown>
  ack(executionId: string): Promise<void>
  subscribe(listener: (event: AgentEvent) => void): () => void
  dispose(): Promise<void>
}

export interface AdapterRegistryPort {
  register(spec: AgentSpec): AgentAdapter
  remove(memberId: string): Promise<void>
  dispose(): Promise<void>
}

export type NativeFactory = (spec: AgentSpec) => AgentAdapter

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
