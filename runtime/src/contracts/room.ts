import type { HistoryPolicy } from './history-policy.js'
import type { OrchestrationView } from './orchestration.js'
import type { NativeFailure } from './native-failure.js'
import type { ModelSettings } from './models.js'
import type { Workload } from '../room/scheduler.js'
import type { Interaction } from './interactions.js'
import type { Progress } from './observation.js'
import type { RoomAction, TaskControl, SessionControl } from './controls.js'
import type { MemberPermissions, PermissionMismatch } from './permissions.js'
import type { RemoteTransport, AdapterStatus, AgentKind, AgyMode, ExecutionResult, ExecutionSnapshot, ModelInfo, TerminalSandbox } from './agent.js'

/** The in-memory room implements the v2 room-scoped feed, independent of any UI. */
export type ContextMode = 'full' | 'group' | 'direct'

export type MemberControl = 'disconnect' | 'reconnect' | 'recover' | 'reset'

/** Host diagnostics deliberately omit native session IDs and model input. */
export interface MemberSession {
  kimiWebShared?: boolean
  memberId: string
  handle: string
  status: AdapterStatus
  bound: boolean
  paused: boolean
  interruptedTaskId?: string
  control?: MemberControl
  runningTaskId?: string
  queued: number
  pendingAcks: number
}

export interface TaskAttempt {
  nativeFailure?: NativeFailure
  executionId: string
  startedAt: number
  completedAt: number
  outcome: ExecutionResult['status']
  error: string | null
}

export interface TaskSummary {
  taskId: string
  handle: string
  messageSeq: number
  executionId: string | null
  state: 'queued' | 'deferred' | 'running' | 'cancelling' | ExecutionResult['status']
  error: string | null
  retryable: boolean
  completedAttempts: number
}

export interface TaskDetails extends TaskSummary {
  messageId: string
  groupId: string
  segmentIds: string[]
  replyMessageId: string | null
  attempts: TaskAttempt[]
  session: MemberSession
  observation?: 'live' | 'last_known'
  snapshot?: ExecutionSnapshot
}

export interface MemberOptions {
  approvalPolicy?: 'never' | 'on-request'
  mode?: AgyMode
  terminalSandbox?: TerminalSandbox
  interactions?: { input: boolean }
  kind: AgentKind
  /** Private host configuration. Never accepted by the tool or browser application. */
  profileRef?: string
  transport?: RemoteTransport
  provider?: string
  preset?: string
  permission?: string
  handle: string
  name?: string
  role?: string
  brief?: string
  model?: string
  reasoningEffort?: string
  cwd?: string
}

export interface RoomOptions {
  id?: string
  name: string
  cwd: string
  mode?: ContextMode
  historyPolicy?: HistoryPolicy
  members: MemberOptions[]
  /** Pending tasks per member, excluding the running turn. */
  queueLimit?: number
}

export interface Member {
  forked?: true
  kimiWebShared?: boolean
  interactions?: { input: boolean }
  control?: SessionControl
  permissions?: MemberPermissions
  modelInfo?: ModelInfo | null
  modelSettings?: ModelSettings
  id: string
  roomId: string
  handle: string
  name: string
  role: string
  brief: string
  createdAt: string
  adapter: ({ kind: 'kimi' | 'mcode' | 'agy'; transport: 'acp' } | { kind: 'codex'; transport: 'app-server' } |
    { kind: 'kimi' | 'codex' | 'mcode' | 'agy'; transport: 'cli' } |
    { kind: 'dsh'; transport?: never }) & { model?: string; provider?: string; preset?: string; permission?: string }
  status: 'idle' | 'running' | 'error'
  lastError: string | null
}

export interface Room {
  id: string
  name: string
  cwd: string
  nextSeq: number
  contextMode: ContextMode
  historyPolicy?: HistoryPolicy
  historyRevision?: number
  createdAt: string
}

export interface SegmentInput {
  to: string[]
  text: string
}

export interface Segment extends SegmentInput {
  id: string
  groupId: string
  recipients: string[]
  labels: string[]
}

export interface Source {
  taskId: string
  messageId: string
  executionId: string
  groupId: string
  segmentIds: string[]
  returnAudienceIds: string[]
}

export interface Message {
  coordinator?: true
  id: string
  seq: number
  kind: 'chat' | 'system'
  from: {kind: 'human'; name: string}
    | {kind: 'system'; name: string; modelInfo?: ModelInfo}
    | {kind: 'member'; id: string; handle: string; name: string; role: string; modelInfo?: ModelInfo}
  text: string
  segments: Segment[]
  /** Only the addressed members may reply to this user message. */
  singleRound?: true
  /** This reply requested a transfer but the user's single-round setting prevented it. */
  delegationBlocked?: true
  source: Source | null
  hop: number
  createdAt: string
}

export interface Delivery {
  nativeFailure?: NativeFailure
  permissionMismatch?: PermissionMismatch
  /** A configured room limit omitted some eligible history from this input. */
  historyTruncated?: true
  workload?: Workload
  interactions?: Interaction[]
  progress?: Progress
  control?: TaskControl
  id: string
  roomId: string
  messageId: string
  seq: number
  memberId: string
  handle: string
  name: string
  role: string
  groupId: string
  segmentIds: string[]
  returnAudienceIds: string[]
  executionId: string | null
  state: 'accepted' | 'running' | 'replied' | 'cancelled' | 'failed'
  outcome?: ExecutionResult['status']
  partial: string
  error: string | null
  startedAt: number | null
  completedAt: number | null
  replyMessageId: string | null
}

export type FeedUpdate =
  | { type: 'orchestration'; orchestration: OrchestrationView }
  | { type: 'coordination-preview'; requestId: string; text: string }
  | { type: 'invalidate'; reason: 'roster' | 'actions' }
  | { type: 'message'; message: Message }
  | { type: 'delivery'; delivery: Delivery }
  | { type: 'member'; member: Member }
  | { type: 'delta'; deliveryId: string; executionId: string; text: string }

export type RoomEvent = FeedUpdate & { version: 2; roomId: string; cursor: number; streamId: string }

export interface Snapshot {
  orchestration?: OrchestrationView
  serverTime: number
  streamId: string
  capabilities: { actions: readonly RoomAction[]; sendReceipts?: true; continueQueue?: true; singleRound?: true; orchestration?: true }
  version: 2
  ok: true
  room: Room
  members: Member[]
  messages: Message[]
  deliveries: Delivery[]
  cursor: number
}
