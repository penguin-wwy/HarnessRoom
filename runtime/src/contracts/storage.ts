import type { ArchivePage, ArchiveQuery, HistoryPage, TimelineQuery } from './history.js'
import type { RoomCaller } from './application.js'
import type { MemberPermissions } from './permissions.js'
import type { AdapterBinding } from './agent.js'
import type { JournalBatch, RoomJournalState } from './journal.js'
import type { Delivery, MemberOptions, Message, Room } from './room.js'
import type { PlanningState } from '../orchestration/records.js'
import type { ForkIntent, ForkOrigin } from './fork.js'

export interface StoredMember {
  fork?: ForkOrigin
  id: string
  createdAt: string
  options: MemberOptions
  modelRevision?: number
  permissions?: MemberPermissions
  lastSeq: number
  peerIds?: string[]
  /** Last shared instruction revision supplied to the bound conversation. */
  instructionVersion?: number
  /** Legacy v1 flag, read when restoring a record written before instruction versioning. */
  explicitDelegation?: true
  paused: boolean
  binding?: AdapterBinding & { roomId: string; owner: string }
  /** An in-flight marker is a fence, never a replay request. */
  pending?: Delivery
}

export interface RoomRecord {
  pendingFork?: ForkIntent
  orchestration?: PlanningState
  room: Room
  members: StoredMember[]
  messages: Message[]
  cursor: number
  queueLimit: number
  archivedAt?: string
}

/** Trusted, single-writer host port. Public room state never exposes these records. */
export interface RoomStore {
  /** Optional asynchronous initialization. Do not open rooms before this completes. */
  initialize?(): Promise<void>
  /** Trusted stores may validate and isolate records in a dedicated worker. */
  readonly validated?: true
  load(): RoomRecord[]
  journal?(room: string): RoomJournalState
  reconcile?(room: string): Promise<RoomRecord>
  listArchives?(caller: RoomCaller, input: ArchiveQuery): Promise<ArchivePage>
  getTimeline?(caller: RoomCaller, input: TimelineQuery): Promise<HistoryPage>
  save(record: RoomRecord, changes?: JournalBatch): void | Promise<void>
  close(): void | Promise<void>
}

export interface RoomRef {
  id: string
  name: string
  protocol: 2
  contextMode: Room['contextMode']
  archivedAt?: string
}
