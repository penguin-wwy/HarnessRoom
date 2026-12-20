import type { SegmentInput, Message } from './room.js'

export interface ExecutionRef {
  taskId: string
  executionId: string
}

export interface ActiveExecution extends ExecutionRef {
  rootMessageId: string
  remaining: number
  hop: number
}

/** A host builds these objects from verified sessions, never from tool arguments. */
export type RoomCaller =
  | { kind: 'human'; principalId?: string; roomIds?: readonly string[]; permissions?: readonly ('manage' | 'read' | 'say' | 'control' | 'respond' | 'history')[] }
  | { kind: 'member'; roomId: string; memberId: string; taskId?: string; executionId?: string }
  | { kind: 'external-agent'; grant?: { roomId: string; viewerId: string; actions: readonly ('roster' | 'history' | 'wait')[] } }
  | { kind: 'unknown' | 'system' }

export interface HistoryQuery {
  room: string
  sinceSeq?: number
  limit?: number
}

export interface WaitQuery extends HistoryQuery {
  timeoutMs?: number
}

export type SayCommand = { room: string; requestId?: string; singleRound?: boolean } & (
  | { text: string; segments?: never }
  | { segments: SegmentInput[]; text?: never }
)

/** Never return the original segment list or reply ancestry to a model. */
export type ReadableMessage = Pick<Message, 'id' | 'seq' | 'kind' | 'createdAt' | 'text'> & {
  from: { kind: 'human' | 'system'; name: string } | { kind: 'member'; id: string; handle: string; name: string }
}
