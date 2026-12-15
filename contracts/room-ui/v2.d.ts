/** RoomHost v2. IDs are opaque. Receipt times are Unix ms, createdAt is ISO 8601. */
export type ContextMode = 'full' | 'group' | 'direct'

export interface Room {
  id: string
  name: string
  contextMode: ContextMode
  cwd: string
  nextSeq: number
  createdAt: string
}

export type Backend =
  | { kind: 'dsh', transport?: never }
  | { kind: 'codex', transport?: 'app-server' }
  | { kind: 'kimi', transport?: 'acp' }

export type MemberInput = Backend & {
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

// Reported by this session, or the explicitly requested model when a backend
// does not expose runtime metadata. Null effort means unknown, never 'off'.
export interface ModelInfo {
  model: string
  reasoningEffort: string | null
  source: 'reported' | 'configured'
}

export interface Member {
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
  adapter: Backend & { model?: string, provider?: string, preset?: string, permission?: string }
}

export interface Message {
  id: string
  /** Strictly increasing within the selected room. */
  seq: number
  kind: 'chat' | 'system'
  from: {kind: 'human' | 'system', name?: string}
    | {kind: 'member', id: string, handle: string, name: string, role: string, modelInfo?: ModelInfo }
  text: string
  segments: MessageSegment[]
  source: ReplySource | null
  hop: number
  createdAt: string
}

export interface Delivery {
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
  room: Room
  members: Member[]
  messages: Message[]
  deliveries: Delivery[]
  /** Per-room event cursor, independent of message.seq. */
  cursor: number
}

export type RoomEvent = { version: 2, roomId: string, cursor: number } & (
  | { type: 'message', message: Message }
  | { type: 'delivery', delivery: Delivery }
  | { type: 'member', member: Member }
  | { type: 'delta', deliveryId: string, executionId: string, text: string }
)

export type Success<T> = T & { version: 2, ok: true }

/** A host validates recipients and derives groups and visibility. No plain
 * text fallback. Rejected commands throw Error with a stable code. Ignore
 * duplicate events, refresh the snapshot on a cursor gap or reconnection.
 */
export interface RoomHost {
  getState(room: string): Promise<Success<Snapshot>>
  getHistory(room: string, since?: number): Promise<Success<{ messages: Message[] }>>
  say(input: { room: string, segments: SegmentInput[] }): Promise<Success<{ message: Message }>>
  subscribe(room: string, onEvent: (event: RoomEvent) => void,
    onConnection: (connected: boolean) => void): () => void
}

export type Failure = { version: 2, ok: false, code: string, error: string }
export type RoomRef = Pick<Room, 'id' | 'name' | 'contextMode'> & { protocol: 2 }
export type CreateRoomInput = { name: string, contextMode?: ContextMode, cwd?: string }

/** The directory lists active rooms without opening sessions. Archiving preserves history. */
export interface RoomAdmin {
  listRooms(): Promise<Success<{ rooms: RoomRef[] }>>
  createRoom(input: CreateRoomInput): Promise<Success<{ room: Room }>>
  archiveRoom(input: { room: string }): Promise<Success<{ removed: boolean }>>
  addMember(input: MemberInput): Promise<Success<{ member: Member }>>
  removeMember(input: { room: string, member: string }): Promise<Success<{ removed: boolean }>>
}

/** A complete HTTP panel host. A standalone room may expose just the feed. */
export type PanelHost = RoomHost & RoomAdmin

/** Test instrumentation only. Never include in public snapshots or SSE. */
export interface MockInput {
  taskId: string
  memberId: string
  sessionKey: string
  history: { seq: number, from: string, text: string }[]
  request: { from: string, texts: string[] }
}
export type MockReply = { text: string, segments?: SegmentInput[], state?: 'failed' | 'cancelled' }
