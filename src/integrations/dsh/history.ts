import type { ArchivePage, ArchiveQuery, HistoryPage, TimelineQuery } from '../../../contracts/room-ui/v2.js'

/** Parse only public filters. A client cannot choose an actor, authority or native conversation. */
export function historyRequest(params: URLSearchParams, timeline: boolean): ArchiveQuery | TimelineQuery | undefined {
  const allowed = timeline ? ['room', 'rootMessageId', 'taskId', 'view', 'limit', 'page'] : ['limit', 'page']
  for (const key of params.keys()) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1 || !params.get(key)?.trim()) return
  }
  const base: ArchiveQuery = {}
  if (params.has('limit')) {
    const value = params.get('limit')!
    if (!/^[1-9]\d{0,2}$/.test(value) || Number(value) > 100) return
    base.limit = Number(value)
  }
  if (params.has('page')) base.page = params.get('page')!
  if (!timeline) return base
  const room = params.get('room')
  const rootMessageId = params.get('rootMessageId')
  const taskId = params.get('taskId')
  const view = params.get('view') ?? 'events'
  if (!room || rootMessageId && taskId || !['events', 'messages'].includes(view)) return
  return { ...base, room, view: view === 'messages' ? 'messages' : 'events',
    ...(rootMessageId && { rootMessageId }), ...(taskId && { taskId }) }
}

export function historyResponse(page: ArchivePage | HistoryPage) {
  const base = { ok: true, ...(page.next && { next: page.next }) }
  if ('rooms' in page) return { ...base, rooms: page.rooms.map(({ id, name, archivedAt }) => ({ id, name, archivedAt })) }
  return {
    ...base, room: page.room, through: page.through,
    items: page.items.map(r => {
      const m = r.message
      return { roomEventSeq: r.roomEventSeq, recordedAt: r.recordedAt, kind: r.kind, rootMessageId: r.rootMessageId,
        ...(r.plan && { plan: { planId: r.plan.planId, revision: r.plan.revision, nodeId: r.plan.nodeId, rounds: r.plan.rounds } }),
        messageId: r.messageId, taskId: r.taskId, executionId: r.executionId, memberId: r.memberId, memberName: r.memberName,
        ...(r.trigger && { trigger: { seq: r.trigger.seq, text: r.trigger.text } }),
        groupId: r.groupId, segmentIds: r.segmentIds, interactionId: r.interactionId, detail: r.detail,
        ...(m && { message: { seq: m.seq, createdAt: m.createdAt, sender: m.sender, text: m.text,
          ...(m.singleRound === true && { singleRound: true }),
          ...(m.delegationBlocked === true && { delegationBlocked: true }),
          replyTo: m.replyTo, replySeq: m.replySeq, role: m.role, model: m.model, reasoningEffort: m.reasoningEffort,
          ...(m.legacySource && { legacySource: { taskId: m.legacySource.taskId, executionId: m.legacySource.executionId } }) } }) }
    }),
  }
}
