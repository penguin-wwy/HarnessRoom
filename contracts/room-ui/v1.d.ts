/** Public room UI protocol v1. Independent of DSH, React and the backend IPC.
 * IDs are opaque strings. createdAt is ISO 8601, receipt times are Unix ms.
 * Absence of a field does not grant a capability. Ignore additive fields.
 */
export interface Room {
  id: string
  name: string
  policy: 'mention-only' | 'broadcast'
  cwd: string
  nextSeq: number
  createdAt: string
}

export type Backend =
  | { kind: 'dsh', transport?: never }
  | { kind: 'codex', transport?: 'cli' | 'app-server' }
  | { kind: 'kimi' | 'mcode', transport?: 'cli' | 'acp' }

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

// Reported by this session, or the explicitly requested model when a CLI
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
  /** Member IDs, not handles. Never infer routing from rendered text. */
  mentions: string[]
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
}

export interface Snapshot {
  rooms: Room[]
  /** Null when empty or the selected room no longer exists. */
  room: Room | null
  members: Member[]
  messages: Message[]
  deliveries: Delivery[]
}

export type RoomEvent = { version: 1, roomId: string } & (
  | { type: 'message', message: Message }
  | { type: 'delivery', delivery: Delivery }
  | { type: 'delta', deliveryId: string, text: string }
  | { type: 'member', memberId: string, status: Member['status'], lastError: string | null, modelInfo?: ModelInfo | null }
  | { type: 'room-removed' }
)

export type Success<T> = T & { version: 1, ok: true }
export type Failure = { version: 1, ok: false, code: string, error: string }

/** HTTP binding uses JSON success envelopes. Reject failed calls with Error,
 * preserving code for a structured Failure. Subscriptions are room scoped.
 * Upsert messages by id, receipts by id. Append deltas only to running
 * receipts (tail 4000 characters). Reload the snapshot after reconnect.
 * A successful say acknowledges the user message, not any agent's reply.
 */
export interface RoomHost {
  // GET /state?room=... and GET /history?room=...&since=... (exclusive)
  getState(room?: string | null): Promise<Success<Snapshot>>
  getHistory(room: string, since?: number): Promise<Success<{ messages: Message[] }>>
  // POST /room, /room/remove, /member, /member/remove and /say
  createRoom(input: { name: string, policy?: Room['policy'], cwd?: string }): Promise<Success<{ room: Room }>>
  removeRoom(input: { room: string }): Promise<Success<{ removed: boolean }>>
  addMember(input: MemberInput): Promise<Success<{ member: Member }>>
  removeMember(input: { room: string, member: string }): Promise<Success<{ removed: boolean }>>
  say(input: { room: string, text: string }): Promise<Success<{ message: Message }>>
  // GET /events?room=... (SSE). Returns an idempotent unsubscribe function.
  subscribe(room: string, onEvent: (event: RoomEvent) => void,
    onConnection: (connected: boolean) => void): () => void
}
