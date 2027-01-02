import type { ModelSelection } from './models.js'
import type { NativeForkOrigin } from './fork.js'
import type { NativeFailure } from './native-failure.js'
import type { Interaction, InteractionRef, Decision } from './interactions.js'
import type { Activity, BackendRetry, ConnectionState, FileSummary, ToolSummary, Usage, Telemetry } from './observation.js'
export type { Activity } from './observation.js'
import type { PermissionChange, PermissionMismatch, PermissionReceipt } from './permissions.js'

/** Public contracts. A member owns one logical conversation across executions. */
export type RemoteKind = 'kimi' | 'codex' | 'mcode' | 'agy'
export type AgentKind = RemoteKind | 'dsh'
export type Mode = 'persistent' | 'oneshot'
export type RemoteTransport = 'acp' | 'app-server' | 'cli'
/** Antigravity's terminal sandbox is independent of its tool approval policy. */
export type TerminalSandbox = 'default' | 'enabled'
/** Antigravity's native execution mode, set via ACP config options or CLI --mode. */
export type AgyMode = 'default' | 'accept-edits' | 'auto' | 'plan'
export type ServerKey = `${RemoteKind}:${Mode}`

/** Worker retention and host-side backpressure share the same upper bound. */
export const RESULT_CAPACITY = 256

export interface ModelInfo {
  readonly model: string
  readonly reasoningEffort: string | null
  readonly source: 'reported' | 'configured'
}

export interface ServerHealth {
  key: ServerKey
  state: 'starting' | 'healthy' | 'unresponsive' | 'disconnected'
  generation?: string
  pid?: number
  lastResponseAt?: number
  misses: number
  failures: number
  retryAt?: number
}

/** Aggregate diagnostics only. No prompts, backend identifiers or credentials. */
export interface WorkerStats {
  sessions: number
  running: number
  awaitingAck: number
  retiredExecutions: number
  retiredBindings: number
  heapUsedBytes: number
}

export interface ServerDiagnostics extends ServerHealth {
  ownedGroups: number
  pendingControls: number
  subscribers: number
  worker?: WorkerStats
}

interface BaseSpec {
  readonly memberId: string
  readonly cwd: string
  readonly instructions?: string
  readonly model?: string
  readonly reasoningEffort?: string
}

export interface RemoteAgentSpec extends BaseSpec {
  /** Host-only consent. Never accepted as room or model input. */
  readonly shareKimiWithWeb?: true
  readonly modelProvider?: string
  readonly kind: RemoteKind
  readonly transport?: RemoteTransport
  readonly approvalPolicy?: 'never' | 'on-request'
  readonly mode?: AgyMode
  readonly terminalSandbox?: TerminalSandbox
  readonly interactions?: { input: boolean }
  readonly permission?: string
  /** A host-approved launch profile name, never a path or an environment. */
  readonly profileRef?: string
}

/** Native services are supplied by the host. Their configuration stays off worker IPC. */
export interface NativeAgentSpec extends BaseSpec {
  readonly kind: 'dsh'
  /** Set only by the host's dedicated orchestration driver. */
  readonly coordinator?: true
  readonly roomId?: string
  readonly provider?: string
  readonly preset?: string
  readonly permission?: string
}

export type AgentSpec = RemoteAgentSpec | NativeAgentSpec

export interface ExecutionRequest {
  readonly taskId: string
  readonly executionId: string
  readonly input: string
  /** Frozen on dispatch. Configuration changes cannot alter an in-flight request. */
  readonly selection?: ModelSelection
}

export type FailureCode = 'unavailable' | 'invalid_request' | 'input_too_large' | 'authentication_required'
  | 'session_busy' | 'native_preparation_failed' | 'tool_permission_denied' | 'tool_approval_unavailable' | 'empty_response'
  | 'resume_failed' | 'rejected' | 'backend_failure' | 'unsupported' | 'permission_mismatch' | 'busy' | 'disposed'

export type ExecutionResult =
  | { status: 'completed'; text: string; modelInfo?: ModelInfo }
  | { status: 'cancelled' }
  | { status: 'interrupted' }
  | { status: 'failed'; code: FailureCode; permissionMismatch?: PermissionMismatch; nativeFailure?: NativeFailure }
  | { status: 'truncated'; text: string; reason: 'max_tokens' | 'max_turn_requests'; modelInfo?: ModelInfo }
  | { status: 'refused'; text: string; modelInfo?: ModelInfo }

// Only an explicit admission refusal permits an automatic resubmission.
// A backend failure (even with code 'busy') is an executed attempt.
export type DispatchResult = ExecutionResult | { status: 'busy' }

export interface ExecutionSnapshot extends Telemetry {
  interactions?: Interaction[]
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

export type AgentUpdate =
  | { name: 'task.started' }
  | { name: 'activity.changed'; activity: Activity; retry?: BackendRetry }
  | { name: 'tool.changed'; tool: ToolSummary }
  | { name: 'file.changed'; file: FileSummary }
  | { name: 'usage.updated'; usage: Usage }
  | { name: 'interaction.changed'; interaction: Interaction }
  | { name: 'model.reported'; model: string | null; reasoningEffort: string | null; scope?: 'session' | 'turn' }
  | { name: 'text.delta' | 'text.replace'; text: string }

export type AgentEvent = AgentUpdate & {
  /** Selection accompanying a synthesized preview replacement after an event gap. */
  restoredModel?: ModelInfo
  restoredSnapshot?: ExecutionSnapshot
  observedAt?: number
  memberId: string
  taskId: string
  executionId: string
  sequence: number
}

export type AdapterStatus = 'created' | 'connecting' | 'ready' | 'running'
  | 'cancelling' | 'disconnected' | 'interrupted' | 'disposed'

/** Private transport evidence. Never project these identifiers onto the room feed. */
export type ExecutionEvidence = { taskId: string; executionId: string } & (
  | { kind: 'route'; serverGeneration: string; sessionGeneration: string }
  | { kind: 'accepted' }
  | { kind: 'located'; turn: string }
  | { kind: 'ack'; status: 'confirmed' | 'detached' }
)

export interface AgentAdapter {
  readonly memberId: string
  /** Host-private fingerprint. Keep it alongside the session ID. */
  readonly bindingKey?: string
  /** Last observed value for the current session, if the driver can confirm it. */
  readonly confirmedPermission?: string
  /** Last result of requesting Kimi CLI/Web visibility for this conversation, if any. */
  readonly kimiWebShared?: boolean
  readonly confirmedApprovalPolicy?: string
  readonly confirmedMode?: AgyMode
  readonly confirmedTerminalSandbox?: TerminalSandbox
  respond?(input: InteractionRef & { answer: Decision }): Promise<'submitted' | 'unknown' | 'expired'>
  /** Cache the next binding's desired selection without opening a session or changing the current turn. */
  stageModel?(selection: ModelSelection): void
  applyPermissions?(change: PermissionChange): Promise<PermissionReceipt>
  readonly unavailable?: FailureCode
  /** A native adapter that delivers spec.instructions itself opts out of the room's first-turn prefix. */
  readonly usesSessionInstructions?: boolean
  readonly status: AdapterStatus
  readonly connectionState?: ConnectionState
  subscribeHealth?(listener: () => void): () => void
  /** Private resume reference. Never use an arbitrary user thread as input. */
  readonly sessionId?: string
  readonly firstPromptPending?: boolean
  /** A rejected control handshake reports the mismatch without installing a new binding. */
  subscribeBinding?(listener: (mismatch?: PermissionMismatch) => void): () => void
  subscribeEvidence?(listener: (event: ExecutionEvidence) => void): () => void
  /** Current session selection. A per-turn reroute never changes this default. */
  readonly modelInfo?: ModelInfo
  subscribeModel?(listener: (model: ModelInfo | undefined) => void): () => void
  /** Most recent local observation, potentially stale if communication stops. */
  readonly lastSnapshot?: ExecutionSnapshot
  connect(): Promise<void>
  /** Idle-only controls. Disconnect preserves the binding, reset abandons it. */
  disconnect(): Promise<void>
  reconnect(): Promise<void>
  reset(): Promise<void>
  /** Verify that an interrupted member's own conversation is safe to reuse. Never resends input. */
  recover(): Promise<boolean>
  execute(request: ExecutionRequest): Promise<DispatchResult>
  /** False if the task is no longer active. Await execute() for the terminal outcome. */
  cancel(taskId: string): Promise<boolean>
  snapshot(): Promise<ExecutionSnapshot | null>
  /** Distinguishes a delivered result from a pre-admission refusal with the same ID. */
  requiresAck?(executionId: string, result?: DispatchResult): boolean
  /** Drop private confirmation handles when the original binding is retired. */
  subscribeAckReset?(listener: () => void): () => void
  /** Acknowledge only after committing the result in the host. */
  ack(executionId: string): Promise<void>
  subscribe(listener: (event: AgentEvent) => void): () => void
  dispose(): Promise<void>
}

/** Only a trusted host store can supply a prior member's private binding. */
export interface AdapterBinding {
  /** Host-only proof derived from the stored member when a native branch is attached. */
  readonly nativeFork?: NativeForkOrigin
  readonly memberId: string
  readonly bindingKey?: string
  readonly kind: AgentKind
  readonly cwd: string
  readonly sessionId?: string
  readonly kimiWebShared?: boolean
  readonly firstTurnPending: boolean
  readonly interruptedExecutionId?: string
}

export type AdapterFactory = (spec: AgentSpec, binding?: AdapterBinding) => AgentAdapter
export type NativeFactory = (spec: NativeAgentSpec, binding?: AdapterBinding) => AgentAdapter

export function serverKey(kind: RemoteKind, mode: Mode = 'persistent'): ServerKey {
  if (kind !== 'kimi' && kind !== 'codex' && kind !== 'mcode' && kind !== 'agy') throw new Error('Unsupported worker kind')
  if (mode !== 'persistent' && mode !== 'oneshot') throw new Error('Unsupported worker mode')
  return `${kind}:${mode}`
}
