/** RoomHost v2: an explicitly addressed, room-scoped collaboration feed.
 * Draft frontend contract. The production HTTP endpoints still speak v1.
 * Room and roster administration remain out of scope for this preview.
 */
import type { Room as BaseRoom, Member, Message as BaseMessage, Delivery as BaseDelivery } from './v1.js'
export type { Member } from './v1.js'
export type ContextMode = 'full' | 'group' | 'direct'
export type Room = Omit<BaseRoom, 'policy'> & { contextMode: ContextMode }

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

export interface Message extends Omit<BaseMessage, 'mentions'> {
  /** Display text for the human room view. A reply can also have an unaddressed prefix. */
  text: string
  segments: MessageSegment[]
  source: ReplySource | null
}

export interface Delivery extends BaseDelivery {
  /** id is the taskId. One task per (messageId, groupId, memberId). */
  groupId: string
  segmentIds: string[]
  executionId: string | null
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

/** Test instrumentation only. Never include in public snapshots or SSE. */
export interface MockInput {
  taskId: string
  memberId: string
  sessionKey: string
  history: { seq: number, from: string, text: string }[]
  request: { from: string, texts: string[] }
}
export type MockReply = { text: string, segments?: SegmentInput[], state?: 'failed' | 'cancelled' }
