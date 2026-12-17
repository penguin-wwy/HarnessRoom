export type HistoryKind =
  | 'message.user' | 'message.legacy' | 'message.transfer' | 'message.final'
  | 'task.queued' | 'task.full' | 'task.retry' | 'task.cancelled'
  | 'execution.prepared' | 'execution.intent' | 'execution.accepted' | 'execution.busy'
  | 'execution.cancelling' | 'execution.completed' | 'execution.interrupted' | 'execution.released'
  | 'execution.cancelled' | 'execution.failed' | 'execution.refused' | 'execution.truncated'
  | 'interaction.approval' | 'interaction.input' | 'interaction.allow_once' | 'interaction.deny'
  | 'interaction.answered' | 'interaction.submitted' | 'interaction.expired' | 'interaction.unknown'
  | 'interaction.resolved' | 'ack.confirmed' | 'ack.detached' | 'member.removed' | 'member.reset'
  | 'room.archived' | 'history.imported' | 'task.continued' | 'member.added'
  | 'member.recovered' | 'member.permissions' | 'member.reset-requested' | 'member.paused' | 'member.resumed'
  | 'execution.retrying' | 'execution.located' | 'execution.cancel-requested' | 'member.stopping'

export interface HistoryQuery {
  room: string
  rootMessageId?: string
  taskId?: string
  limit?: number
  /** Room- and filter-bound. Never use an SSE cursor here. */
  page?: string
}
export interface HistoryEntry {
  roomEventSeq: number
  recordedAt: string
  kind: HistoryKind
  rootMessageId?: string
  messageId?: string
  taskId?: string
  executionId?: string
  memberId?: string
  interactionId?: string
  message?: { seq: number; createdAt: string; sender: string; text: string; replyTo?: string;
    legacySource?: {taskId:string;executionId:string} }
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
export interface HistoryHost {
  listArchives(query: { limit?: number; page?: string }): Promise<{
    version: 2; ok: true; rooms: HistoryRoom[]; next?: string
  }>
  getTimeline(query: HistoryQuery): Promise<HistoryPage>
}
