/** RoomHost v2. IDs are opaque. Receipt times are Unix ms, createdAt is ISO 8601. */
export type ContextMode = 'full' | 'group' | 'direct'

/** Backend capability catalog. Native permission names and JSON values are preserved. */
export type Product = 'codex' | 'kimi' | 'mcode' | 'agy'
export type BackendKind = 'dsh' | Product
export type Mode = 'persistent' | 'oneshot'
export type BackendTransport = 'acp' | 'app-server' | 'cli'
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type PermissionValues = Readonly<Record<string, Json>>
export type ApplyAt = 'immediate' | 'next-turn' | 'next-session'
export interface PermissionOption {
  readonly value: Json
  readonly label?: string
  /** Selecting or leaving this option can require a different application time. */
  readonly source?: 'native' | 'local-policy'
  readonly updateAt?: ApplyAt
}
export interface PermissionField {
  readonly name: string
  readonly source: 'native' | 'local-policy'
  readonly options: readonly PermissionOption[]
  readonly defaultValue?: Json
  readonly onCreate: boolean
  /** null means there is no authorized update operation for this field. */
  readonly updateAt: ApplyAt | null
}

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

export type Receipt = Success<{ requestId: string; accepted: true }>
export type Activity = 'initializing' | 'restoring' | 'requesting_model' | 'generating' | 'executing_tool'
  | 'retrying' | 'waiting_approval' | 'waiting_input' | 'compacting' | 'unknown'
export type ConnectionState = 'connecting' | 'connected' | 'unresponsive' | 'disconnected' | 'recovering' | 'unknown'
export interface BackendRetry {
  observedAt: number
  attempt?: number
  maxAttempts?: number
  nextRetryAt?: number
  reason?: 'rate_limited' | 'backend_unavailable' | 'other'
}
export interface ToolSummary {
  toolCallId: string
  category: 'read' | 'write' | 'command' | 'other'
  state: 'running' | 'waiting' | 'completed' | 'failed'
}
export interface FileSummary {
  relativePath: string
  change: 'create' | 'modify' | 'delete'
  added?: number
  removed?: number
}
export interface Usage {
  scope: 'execution' | 'session'
  unit: 'tokens'
  input?: number
  output?: number
}
export interface Telemetry {
  retry?: BackendRetry
  tools?: ToolSummary[]
  toolsOmitted?: number
  files?: FileSummary[]
  filesOmitted?: number
  usage?: Usage
}
export interface Progress extends Pick<Telemetry, 'retry' | 'tools' | 'toolsOmitted'> {
  connection: ConnectionState
  activity: Activity
  lastActivityAt: number | null
  observedAt: number
  freshness: 'live' | 'last_known'
}
export interface TaskQuery {
  room: string
  streamId: string
  taskId: string
  executionId: string | null
}
/** Safe diagnostics for failures before handing input to a DSH Native agent. */
export type NativeFailure =
  | { stage: 'session-open'; reason: 'persistence-unavailable' | 'session-missing' | 'session-unreadable' | 'open-failed' | 'binding-mismatch' }
  | { stage: 'session-write-owner'; reason: 'writer-active' | 'ownership-lost' }
  | { stage: 'agent-register'; reason: 'registry-unavailable' | 'agent-already-registered' | 'registration-failed' }
  | { stage: 'preset-mount'; reason: 'preset-unavailable' | 'preset-mismatch' | 'mount-failed' }
  | { stage: 'model-resolve'; reason: 'route-incomplete' | 'resolve-failed' }
  | { stage: 'model-select'; reason: 'select-unsupported' | 'select-failed' | 'selection-mismatch' }
  | { stage: 'session-init'; reason: 'agent-running' | 'initialization-failed' }

export interface TaskDetail extends TaskQuery, Pick<Telemetry, 'files' | 'filesOmitted' | 'usage'> {
  revision: number
  attempts: Array<{ executionId: string; startedAt: number; completedAt: number; outcome: Outcome; error: string | null; nativeFailure?: NativeFailure }>
  attemptsOmitted: number
  progress?: Progress
}

export interface InteractionRef {
  memberId: string
  taskId: string
  executionId: string
  interactionId: string
}
export type Question = { questionId: string; prompt: string } & (
  | { format: 'choice'; options: Array<{ id: string; label: string }> }
  | { format: 'text'; maxLength: number }
)
export type Answer = { questionId: string } & (
  | { optionId: string; text?: never }
  | { text: string; optionId?: never }
)
export type Prompt = { title: string; blocking: boolean } & (
  | { kind: 'approval'; scope: string; options: Array<'allow_once' | 'deny'> }
  | { kind: 'input'; questions: Question[] }
)
export type Decision =
  | { kind: 'approval'; decision: 'allow_once' | 'deny' }
  | { kind: 'input'; answers: Answer[] }
export type Interaction = InteractionRef & Prompt & {
  revision: number
  state: 'pending' | 'submitting' | 'submitted' | 'resolved' | 'expired' | 'unknown'
  openedAt: number
  allowedActions: 'respond'[]
}
export type ResponseInput = Mutation & InteractionRef & Decision

export type ContinueQueue = Mutation & { memberId: string; taskIds: string[] }
export interface RoomControls {
  continueQueue?(input: ContinueQueue): Promise<Receipt>
  respond(input: ResponseInput): Promise<Receipt>
  inspect(input: TaskQuery): Promise<Success<{ detail: TaskDetail }>>
  cancel(input: TaskMutation): Promise<Receipt>
  retry(input: TaskMutation): Promise<Receipt>
  recover(input: MemberMutation): Promise<Receipt>
  reset(input: MemberMutation): Promise<Receipt>
}

/** Full rooms limit only previously unseen, visible history. Omit both fields for unlimited. */
export interface HistoryPolicy {
  maxMessages?: number
  /** Unicode code points in the visible message bodies, before JSON encoding. */
  maxCharacters?: number
}
export interface HistoryPolicyUpdate {
  room: string
  expectedRevision: number
  historyPolicy: HistoryPolicy
}

export interface RoomCwdUpdate {
  room: string
  expectedCwd: string
  cwd: string
}

export interface Room {
  id: string
  name: string
  contextMode: ContextMode
  historyPolicy?: HistoryPolicy
  historyRevision?: number
  cwd: string
  nextSeq: number
  createdAt: string
}

export type MemberBackend =
  | { kind: 'dsh', transport?: never }
  | { kind: 'codex', transport?: 'app-server' | 'cli' }
  | { kind: 'kimi', transport?: 'acp' | 'cli' }
  | { kind: 'mcode' | 'agy', transport: 'acp' | 'cli' }

export type MemberInput = MemberBackend & {
  reasoningEffort?: string
  permissionValues?: PermissionValues
  interactions?: { input: boolean }
  room: string
  name: string
  handle?: string
  role?: string
  brief?: string
  cwd?: string
  model?: string
  provider?: string
  preset?: string
  permission?: string
}

/** Owner-only, read-only check. A confirmation is valid only for the inspected room and working directory. */
export type ForkPreviewInput = { room: string; cwd?: string } & (
  | { kind: 'codex'; transport: 'app-server'; threadId: string }
  | { kind: 'agy'; transport: 'acp'; sessionId: string }
  | { kind: 'dsh'; sessionId: string; transport?: never }
)
export interface ForkPreview {
  previewId: string
  provider: string
  preset?: string
  model?: string
  reasoningEffort?: string
  /** Unix milliseconds. For Antigravity completedAt is the source's last update time. */
  completedAt: number
  active: boolean
  expiresAt: number
  checkPrevious?: true
}
export type ForkMemberInput = MemberInput & (
  | { kind: 'codex'; transport: 'app-server' }
  | { kind: 'agy'; transport: 'acp'; provider?: never }
  | { kind: 'dsh'; transport?: never; preset?: never }
) & {
  fork: { previewId: string; history: 'since-join' | 'room'; confirmed: true }
}

/** A public capability row. Runtime ownership, worker keys and private profile data never pass. */
export type BackendRoute =
  | { kind: 'dsh', mode: 'native', transport?: never }
  | { kind: 'codex', mode: 'persistent', transport: 'app-server' }
  | { kind: 'kimi' | 'mcode' | 'agy', mode: 'persistent', transport: 'acp' }
  | { kind: Product, mode: 'oneshot', transport: 'cli' }

export type Backend = BackendRoute & {
  /** Trusted host has opted into CLI/Web visibility for new Kimi ACP sessions. */
  readonly shareKimiWithWeb?: true
  readonly interactions?: { approval: boolean; input: boolean }
  readonly streaming: boolean
  readonly permissionFields: readonly PermissionField[]
}

/** Public creation examples use each route's own scalar permission values. */
export type AddNow = MemberInput & (
  | { kind: 'dsh', permission?: never }
  | { kind: 'kimi', transport?: 'acp', permission?: 'reject' | 'read-only' | 'allow' | 'ask' }
  | { kind: 'codex', transport?: 'app-server', permission?: 'read-only' | 'workspace-write' | 'danger-full-access' }
  | { kind: 'mcode', transport: 'acp', permission?: 'default' | 'auto' | 'bypassPermissions' }
  | { kind: 'codex', transport: 'cli', permission?: 'read-only' | 'workspace-write' | 'danger-full-access' }
  | { kind: 'agy', transport: 'acp', permission?: 'reject' | 'ask' | 'bypassPermissions' }
  | { kind: 'agy', transport: 'cli', permission?: 'default' | 'bypassPermissions' }
  | { kind: 'kimi', transport: 'cli', permission?: never }
  | { kind: 'mcode', transport: 'cli', permission?: 'smart' | 'full' | 'off' }
)

// Reported by this session, or the explicitly requested model when a backend
// does not expose runtime metadata. Null effort means unknown, never 'off'.
export interface ModelInfo {
  model: string
  reasoningEffort: string | null
  source: 'reported' | 'configured'
}

export interface Member {
  /** A separate branch. The source and target IDs stay in the host. */
  forked?: true
  /** Reported for new Kimi ACP sessions only. False means unconfirmed. */
  kimiWebShared?: boolean
  modelSettings?: ModelSettings
  interactions?: { input: boolean }
  control?: SessionControl
  /** Present only for configurable members. Submission alone does not confirm a change. */
  permissions?: MemberPermissions
  modelInfo?: ModelInfo | null
  id: string
  roomId: string
  name: string
  handle: string
  role: string
  brief: string
  status: 'idle' | 'running' | 'error'
  lastError: string | null
  createdAt: string
  /** Public settings only. Never expose env, command, home or session IDs. */
  adapter: MemberBackend & { model?: string, provider?: string, preset?: string, permission?: string }
}

export interface Message {
  coordinator?: true
  id: string
  /** Strictly increasing within the selected room. */
  seq: number
  kind: 'chat' | 'system'
  from: {kind: 'human', name?: string}
    | {kind: 'system', name?: string, modelInfo?: ModelInfo}
    | {kind: 'member', id: string, handle: string, name: string, role: string, modelInfo?: ModelInfo }
  text: string
  segments: MessageSegment[]
  /** True only on a human message whose direct recipients cannot delegate. */
  singleRound?: true
  /** The reply contained a valid command suppressed by the single-round request. */
  delegationBlocked?: true
  source: ReplySource | null
  hop: number
  createdAt: string
}

export interface Delivery {
  nativeFailure?: NativeFailure
  permissionMismatch?: PermissionMismatch
  historyTruncated?: true
  workload?: { shared: boolean; otherVisible?: number }
  interactions?: Interaction[]
  progress?: Progress
  control?: TaskControl
  outcome?: Outcome
  id: string
  roomId: string
  messageId: string
  seq: number
  memberId: string
  name: string
  handle: string
  role: string
  state: 'accepted' | 'running' | 'replied' | 'cancelled' | 'failed'
  /** Only render while running. A full delivery replaces all previous deltas. */
  partial: string
  error: string | null
  startedAt: number | null
  completedAt: number | null
  replyMessageId: string | null
  /** id is the taskId. One task per (messageId, groupId, memberId). */
  groupId: string
  segmentIds: string[]
  executionId: string | null
  returnAudienceIds: string[]
}

/** Only these two fields are supplied by the composer. 'all' is reserved.
 * Text is literal: never scan it again for addresses, HTML or routing hints.
 */
export interface SegmentInput {
  to: string[]
  text: string
}

export interface MessageSegment extends SegmentInput {
  id: string
  groupId: string
  /** Send-time snapshot, with 'all' expanded. */
  recipients: string[]
  /** Original display labels corresponding to 'to', including '@all'. */
  labels: string[]
}

export interface ReplySource {
  messageId: string
  groupId: string
  segmentIds: string[]
  taskId: string
  executionId: string
  /** Who may see this answer in group mode, without waking them. */
  returnAudienceIds: string[]
}

export interface Snapshot {
  orchestration?: OrchestrationView
  streamId?: string
  serverTime?: number
  capabilities?: { actions: readonly RoomAction[]; sendReceipts?: true; continueQueue?: true; singleRound?: true; orchestration?: true }
  room: Room
  members: Member[]
  messages: Message[]
  deliveries: Delivery[]
  /** Per-room event cursor, independent of message.seq. */
  cursor: number
}

export type RoomEvent = { version: 2, roomId: string, cursor: number, streamId?: string } & (
  | { type: 'orchestration'; orchestration: OrchestrationView }
  | { type: 'coordination-preview'; requestId: string; text: string }
  | { type: 'invalidate', reason: 'roster' | 'actions' }
  | { type: 'message', message: Message }
  | { type: 'delivery', delivery: Delivery }
  | { type: 'member', member: Member }
  | { type: 'delta', deliveryId: string, executionId: string, text: string }
)

export type Success<T> = T & { version: 2, ok: true }
export type ListBackends = Success<{ backends: readonly Backend[] }>

/** A host validates recipients and derives groups and visibility. No plain
 * text fallback. Rejected commands throw Error with a stable code. Ignore
 * duplicate events, refresh the snapshot on a cursor gap or reconnection.
 */
export interface RoomHost {
  getState(room: string): Promise<Success<Snapshot>>
  getHistory(room: string, since?: number): Promise<Success<{ messages: Message[] }>>
  /** Send singleRound only when the active room advertises the option. It applies to every group in this send. */
  say(input: { room: string, segments: SegmentInput[], requestId?: string, singleRound?: boolean }): Promise<Success<{ message: Message; requestId?: string }>>
  getSendReceipt?(input: { room: string; requestId: string }): Promise<Success<{ requestId: string } &
    ({ known: false } | { known: true; messageId: string; seq: number })>>
  subscribe(room: string, onEvent: (event: RoomEvent) => void,
    onConnection: (connected: boolean) => void): () => void
}

export type Failure = { version: 2, ok: false, code: string, error: string }
export type RoomRef = Pick<Room, 'id' | 'name' | 'contextMode'> & { protocol: 2 }
export type CreateRoomInput = { name: string, contextMode?: ContextMode, cwd?: string, historyPolicy?: HistoryPolicy }

/** The directory lists active rooms without opening sessions. Archiving preserves history. */
/** Read-only history is an optional directory capability. No timeline item is an executable command. */
export type HistoryKind =
  | 'message.user' | 'message.legacy' | 'message.transfer' | 'message.final' | 'message.coordinator'
  | 'task.queued' | 'task.full' | 'task.retry' | 'task.cancelled'
  | 'execution.prepared' | 'execution.intent' | 'execution.accepted' | 'execution.busy'
  | 'execution.cancelling' | 'execution.completed' | 'execution.interrupted' | 'execution.released'
  | 'execution.cancelled' | 'execution.failed' | 'execution.refused' | 'execution.truncated'
  | 'interaction.approval' | 'interaction.input' | 'interaction.allow_once' | 'interaction.deny'
  | 'interaction.answered' | 'interaction.submitted' | 'interaction.expired' | 'interaction.unknown'
  | 'interaction.resolved' | 'ack.confirmed' | 'ack.detached' | 'member.removed' | 'member.reset'
  | 'room.archived' | 'room.cwd' | 'room.history-policy' | 'history.imported' | 'task.continued' | 'member.added'
  | 'member.recovered' | 'member.model' | 'member.permissions' | 'member.reset-requested' | 'member.paused' | 'member.resumed'
  | 'execution.retrying' | 'execution.located' | 'execution.cancel-requested' | 'member.stopping'

export interface TimelineQuery {
  view?: 'events' | 'messages'
  room: string
  rootMessageId?: string
  taskId?: string
  limit?: number
  /** Room- and filter-bound. Never use an SSE cursor here. */
  page?: string
}
export interface HistoryEntry {
  plan?: { planId: string; revision: number; nodeId: string; rounds: number[] }
  roomEventSeq: number
  recordedAt: string
  kind: HistoryKind
  rootMessageId?: string
  messageId?: string
  taskId?: string
  executionId?: string
  memberId?: string
  memberName?: string
  groupId?: string
  segmentIds?: string[]
  trigger?: { seq: number; text: string }
  interactionId?: string
  message?: { seq: number; createdAt: string; sender: string; text: string; singleRound?: true; delegationBlocked?: true;
    replyTo?: string; replySeq?: number;
    role?: string; model?: string; reasoningEffort?: string;
    legacySource?: { taskId: string; executionId: string } }
  detail?: 'legacy' | 'session_only' | 'turn_mapped' | 'unavailable'
}
export interface HistoryPage {
  version: 2
  ok: true
  room: string
  through: number
  items: HistoryEntry[]
  next?: string
}
export interface HistoryRoom {
  id: string
  name: string
  archivedAt: string
}
export interface ArchiveQuery { limit?: number; page?: string }
export interface ArchivePage { version: 2; ok: true; rooms: HistoryRoom[]; next?: string }
export interface HistoryHost {
  listArchives(query: ArchiveQuery): Promise<ArchivePage>
  getTimeline(query: TimelineQuery): Promise<HistoryPage>
}

/** Facts about the host's default environment. Never contains paths, raw errors, credentials or account names. */
export type LoginStatus = 'authenticated' | 'not-logged-in' | 'not-required' | 'unknown'
export interface EnvironmentReport {
  node: string
  sqlite: { supported: boolean; version?: string }
  storage: 'memory' | 'custom' | 'sqlite' | 'json'
  dsh: { version?: string; nodeCompatible: boolean | null; native: boolean }
  commands: Record<Product, {
    status: 'available' | 'missing' | 'failed' | 'timeout'
    version?: string
    login: LoginStatus
  }>
  daemon: { status: 'available' | 'missing' | 'unavailable' | 'timeout'; login: LoginStatus }
}

export interface ModelSelection {
  provider?: string
  model?: string
  reasoningEffort?: string
}
export interface ModelSettings extends ModelSelection {
  revision: number
  providerLocked?: true
}
export interface ModelQuery {
  room: string
  memberId?: string
  kind: BackendKind
  transport?: BackendTransport
  provider?: string
  model?: string
  /** Only an explicit owner action may open a short-lived ACP options session. */
  discover?: true
}
export interface ModelChoice { id: string; label: string }
export interface ModelOption extends ModelChoice {
  efforts: ModelChoice[]
  defaultEffort?: string
}
export interface ModelCatalog {
  source: 'codex' | 'dsh' | 'acp'
  status: 'ready' | 'partial' | 'not-loaded' | 'unavailable' | 'authentication_required'
  providers: ModelChoice[]
  provider?: string
  defaultProvider?: string
  defaultModel?: string
  models: ModelOption[]
}
export interface ModelUpdate extends ModelSelection {
  room: string
  memberId: string
  expectedRevision: number
}

export interface DirectoryCapabilities {
  memberFork?: { codex?: true; dsh?: true; agy?: true }
  historyPolicy?: true
  roomCwd?: true
  models?: { list: boolean; update: boolean }
  diagnostics?: true
  history?: { archives: boolean; timeline: boolean }
}

export interface RoomAdmin {
  previewMemberFork?(input: ForkPreviewInput): Promise<Success<{ preview: ForkPreview }>>
  addForkedMember?(input: ForkMemberInput): Promise<Success<{ member: Member }>>
  askCoordinator?(input: CoordinatorInput): Promise<Success<{ message: Message; requestId: string }>>
  orchestrate?(input: OrchestrationCommand): Promise<Receipt>
  setHistoryPolicy?(input: HistoryPolicyUpdate): Promise<Success<{ historyPolicy: HistoryPolicy; historyRevision: number }>>
  setRoomCwd?(input: RoomCwdUpdate): Promise<Success<{ cwd: string }>>
  /** Optional native registry invalidation. Has no room cursor or model payload. */
  onModelsChanged?(listener: () => void): () => void
  listModels?(input: ModelQuery): Promise<Success<{ catalog: ModelCatalog }>>
  setModel?(input: ModelUpdate): Promise<Success<{ settings: ModelSettings }>>
  /** Explicit owner action. No arguments, room, custom paths or command parameters. */
  checkEnvironment?(): Promise<Success<{ report: EnvironmentReport }>>
  listRooms(): Promise<Success<{ rooms: RoomRef[]; capabilities?: DirectoryCapabilities }>>
  /** Read-only capability catalog for one active room. Never starts a backend or session. */
  listBackends(input: { room: string }): Promise<ListBackends>
  createRoom(input: CreateRoomInput): Promise<Success<{ room: Room }>>
  archiveRoom(input: { room: string }): Promise<Success<{ removed: boolean }>>
  /** Guard an inherited directory against a concurrent edit in another panel. */
  addMember(input: MemberInput & { expectedCwd?: string }): Promise<Success<{ member: Member }>>
  /** Compare against the displayed configRevision. Only a room manager can write. */
  setPermissions(input: Update): Promise<Success<{ permissions: MemberPermissions }>>
  removeMember(input: { room: string, member: string }): Promise<Success<{ removed: boolean }>>
}

/** A complete HTTP panel host. A standalone room may expose just the feed. */
export type PanelHost = RoomHost & RoomAdmin & Partial<RoomControls & HistoryHost>

export type Slot = 'sequence' | 'parallel' | 'if' | 'then' | 'else' | 'repeat' | 'until'
export type NodeState = 'pending' | 'ready' | 'queued' | 'running' | 'completed' | 'skipped' | 'blocked'

export interface TaskFact {
  taskId: string
  executionId: string | null
  phase: TaskPhase
  decision?: boolean
}

export interface NodeView {
  id: string
  kind: 'call' | 'sequence' | 'parallel' | 'if' | 'repeat'
  state: NodeState
  rounds: number[]
  parent?: string
  slot?: Slot
  agent?: string
  memberId?: string
  prompt?: string
  task?: TaskFact
  maxIterations?: number
  reason?: 'judgment-missing' | 'iteration-limit' | 'task-stopped'
}

/** Host-readable orchestration data. Internal task bindings and backend session IDs are private. */
export interface CoordinatorConfig {
  kind: 'kimi' | 'codex' | 'mcode' | 'agy' | 'dsh'
  /** Optional display name. A coordinator has no mention handle. */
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

/** A change may be pending or refused while an older setting is still in effect. */
/** The request uses sandbox mode names. The observation uses native policy types. */
export interface PermissionMismatch {
  expected: { sandbox: 'read-only' | 'workspace-write' | 'danger-full-access'; approvalPolicy: 'never' | 'on-request' }
  actual: {
    sandbox: 'readOnly' | 'workspaceWrite' | 'dangerFullAccess' | 'externalSandbox' | null
    approvalPolicy: 'never' | 'on-request' | 'untrusted' | 'on-failure' | 'granular' | null
  }
}
export interface MemberPermissions {
  readonly mismatch?: PermissionMismatch
  readonly memberId: string
  readonly configRevision: number
  readonly desired: PermissionValues
  readonly effective: PermissionValues | null
  readonly effectiveRevision: number | null
  readonly applyState: 'pending' | 'applied' | 'rejected' | 'unknown'
  readonly error: string | null
}
export type Update = {
  room: string
  memberId: string
  expectedRevision: number
} & (
  | { action: 'set', values: PermissionValues }
  | { action: 'reset', values?: never }
)
/** Compatibility names for hosts that previously implemented the preview contract. */
export type MemberWithPermissions = Member
export type RoomAdminM44 = Pick<RoomAdmin, 'setPermissions'>

/** Test instrumentation only. Never include in public snapshots or SSE. */
export interface MockInput {
  taskId: string
  memberId: string
  sessionKey: string
  history: { seq: number, from: string, text: string, truncated?: true }[]
  request: { from: string, texts: string[], singleRound?: true }
}
export type MockReply = { text: string, segments?: SegmentInput[], state?: 'failed' | 'cancelled' }
