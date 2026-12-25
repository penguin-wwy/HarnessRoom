import type { HistoryPolicy } from './history-policy.js'
import type { Delivery, TaskAttempt } from './room.js'
import type { ExecutionResult } from './agent.js'
import type { HistoryKind } from './history.js'
import type { Interaction } from './interactions.js'
import type { Assignment } from '../orchestration/records.js'

/** Trusted storage data. Never use this as a public DTO. */
export interface EventRef {
  root?: string
  msg?: string
  member?: string
  task?: string
  execution?: string
  interaction?: string
}
export type JournalEvent = EventRef & { kind: HistoryKind; recorded: string }
export type Receipt = { actor: string; request: string; digest: string; msg: string }
export type Phase = 'prepared' | 'intent' | 'accepted' | 'busy' | 'cancelling' | 'settled' | 'interrupted' | 'released'

export interface StoredTask {
  assignment?: Assignment
  delivery: Delivery
  root?: string
  ticket: number
  revision: number
  attempts: TaskAttempt[]
  phase?: Phase
  /** Frozen context references for a prepared, never-admitted job. */
  after?: number
  historyPolicy?: HistoryPolicy
  needsPeers?: boolean
  peerIds?: string[]
  retiredInput?: boolean
}
export interface ExecutionWrite {
  execution: string
  member: string
  task: string
  phase: Phase
  attempt: number
  admission?: string
  serverGeneration?: string
  sessionGeneration?: string
  nativeTurn?: string
  started: number | null
  ended: number | null
  outcome?: ExecutionResult['status']
  signature?: string
  needsAck?: boolean
  /** Local rejection before a new admission. There is no backend result to acknowledge. */
  workspaceUnavailable?: boolean
}

export type CardWrite = Pick<Interaction, 'interactionId' | 'executionId' | 'kind' | 'revision' | 'state'> & {
  decision?: 'allow_once' | 'deny' | 'answered'
}

export interface JournalBatch {
  owner: string
  messages: Array<{ id: string; origin: 'user' | 'transfer' | 'final' | 'coordinator' }>
  tasks: StoredTask[]
  budget: Array<{ root: string; remaining: number }>
  executions: ExecutionWrite[]
  receipts: Receipt[]
  events: JournalEvent[]
  cards: CardWrite[]
  acks: Array<{ execution: string; status: 'confirmed' | 'detached' }>
}
export interface RoomJournalState {
  tasks: StoredTask[]
  budget: JournalBatch['budget']
  receipts: Receipt[]
}
