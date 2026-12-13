/** Panel-facing types. The panel speaks RoomHost only; nothing here knows IPC or DSH services. */
import type {
  Delivery as DeliveryV1, Member, MemberInput, Message as MessageV1, ModelInfo,
  Room as RoomV1, RoomEvent as RoomEventV1, RoomHost as RoomHostV1,
} from '../../contracts/room-ui/v1.js'
import type {
  ContextMode, Delivery as DeliveryV2, Message as MessageV2, Room as RoomV2,
  RoomEvent as RoomEventV2, RoomHost as RoomHostV2, SegmentInput,
} from '../../contracts/room-ui/v2.js'

export type {
  ContextMode, DeliveryV1, DeliveryV2, Member, MemberInput, MessageV1, MessageV2, ModelInfo,
  RoomEventV1, RoomEventV2, RoomHostV1, RoomHostV2, RoomV1, RoomV2, SegmentInput,
}

/** The message protocol a room speaks. Never probe it by sending. */
export type Protocol = 1 | 2

export interface RoomRef {
  id: string
  name: string
  protocol: Protocol
}

/** Stand-in for room metadata that declares the protocol and context mode of each room. */
export interface RoomDirectory {
  list(): Promise<RoomRef[]>
}

/** Management and message streams are separate entries. A stream is bound per room protocol. */
export interface PanelSources {
  directory: RoomDirectory
  /** Room and member management. v2 has no management methods. */
  admin: RoomHostV1
  stream: { v1: RoomHostV1; v2?: RoomHostV2 }
}

export type FeedMessage = MessageV1 | MessageV2
export type FeedDelivery = DeliveryV1 | DeliveryV2
export type FeedEvent = RoomEventV1 | RoomEventV2

export interface FeedState {
  roomId: string | null
  protocol: Protocol
  room: RoomV1 | RoomV2 | null
  members: Member[]
  messages: FeedMessage[]
  deliveries: FeedDelivery[]
  /** v2 room cursor. v1 keeps 0. */
  cursor: number
  connected: boolean
}

/** A structured refusal from a host. A missing code means the transport failed. */
export interface HostError extends Error {
  code?: string
}

export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function errorCode(cause: unknown): string | undefined {
  return typeof cause === 'object' && cause !== null && typeof (cause as { code?: unknown }).code === 'string'
    ? (cause as { code: string }).code
    : undefined
}
