/** The panel speaks only the public room protocol. */
import type {
  ContextMode, CreateRoomInput, Delivery as DeliveryV2, Member, MemberInput, Message as MessageV2, ModelInfo,
  PanelHost, Room as RoomV2, RoomAdmin, RoomEvent as RoomEventV2, RoomHost as RoomHostV2, RoomRef, SegmentInput,
} from '../../contracts/room-ui/v2.js'

export type {
  ContextMode, CreateRoomInput, DeliveryV2, Member, MemberInput, MessageV2, ModelInfo,
  PanelHost, RoomAdmin, RoomEventV2, RoomHostV2, RoomRef, RoomV2, SegmentInput,
}

export interface RoomDirectory {
  list(): Promise<RoomRef[]>
}

export type TaskAction = 'cancel' | 'retry' | 'recover' | 'reset'

/**
 * Optional task and session controls. An action is offered only when the host
 * declares its method and lists it as allowed for the current user.
 */
export interface TaskControls {
  allowed: readonly TaskAction[]
  cancel?(input: { room: string; taskId: string; executionId: string | null }): Promise<void>
  retry?(input: { room: string; taskId: string }): Promise<void>
  recover?(input: { room: string; memberId: string }): Promise<void>
  reset?(input: { room: string; memberId: string }): Promise<void>
}

export const TASK_ACTIONS: readonly TaskAction[] = ['cancel', 'retry', 'recover', 'reset']

export function permitted(controls: TaskControls | undefined, action: TaskAction): boolean {
  return controls !== undefined && controls.allowed.includes(action) && typeof controls[action] === 'function'
}

/** A delivery whose backend outcome is unknown. It must not be retried with one click. */
export function isUncertain(delivery: { state: string; error: string | null }): boolean {
  return delivery.state === 'failed' && delivery.error === 'interrupted'
}

/** A member whose conversation is fenced after an unconfirmed interruption. */
export function isInterruptedMember(member: { status: string; lastError: string | null }): boolean {
  return member.status === 'error' && member.lastError === 'interrupted'
}

export interface PanelSources {
  directory: RoomDirectory
  /** Omit administration to present a read-only directory and roster. */
  admin?: Omit<RoomAdmin, 'listRooms'> & {
    setContextMode?(input: { room: string; contextMode: ContextMode }): Promise<void>
  }
  stream: RoomHostV2
  controls?: TaskControls
}

export type FeedMessage = MessageV2
export type FeedDelivery = DeliveryV2
export type FeedEvent = RoomEventV2

export interface FeedState {
  roomId: string | null
  room: RoomV2 | null
  members: Member[]
  messages: FeedMessage[]
  deliveries: FeedDelivery[]
  cursor: number
  connected: boolean
}

/** A structured refusal from a host. A missing code means the transport failed. */
export interface HostError extends Error {
  code?: string
}

/** The sentence of a refusal. Errors may come from another realm, so the shape decides. */
export function errorText(cause: unknown): string {
  if (typeof cause === 'object' && cause !== null) {
    const message = (cause as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return String(cause)
}

export function errorCode(cause: unknown): string | undefined {
  return typeof cause === 'object' && cause !== null && typeof (cause as { code?: unknown }).code === 'string'
    ? (cause as { code: string }).code
    : undefined
}
