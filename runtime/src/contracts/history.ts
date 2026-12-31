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
  /** Original addressed segments only. Never includes the generated model input or answer to a question. */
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
