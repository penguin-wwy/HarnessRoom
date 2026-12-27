import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { Message } from '../contracts/room.js'
import type { ArchivePage, ArchiveQuery, HistoryEntry, HistoryKind, HistoryPage, HistoryRoom, TimelineQuery } from '../contracts/history.js'
import type { Viewer } from './history.js'
import { requireStorage } from './files.js'
import type { Sql } from './sql.js'

const id = z.string().min(1).max(256)
const common = { limit: z.int().min(1).max(100).default(40), page: z.string().min(1).max(2048).optional() }
const archive = z.strictObject(common)
const timeline = z.strictObject({ ...common, room: id, view: z.enum(['messages', 'events']).default('events'),
  taskId: id.optional(), rootMessageId: id.optional() }).refine(q => !q.taskId || !q.rootMessageId)
const position = z.tuple([z.int().nonnegative(), z.int().nonnegative()])
const planRef = z.object({ planId: id, revision: z.int().positive(), nodeId: id, rounds: z.array(z.int().positive()) })

type Row = {
  n: number; recorded: string; kind: HistoryKind; root: string | null; msg: string | null
  task: string | null; execution: string | null; interaction: string | null; member: string | null
  body: string | null; parent: string | null; detail: HistoryEntry['detail']
  sender: string | null; group_id: string | null; parts: string | null
  assignment: string | null
  parent_seq: number | null; trigger_body: string | null
}

/** Whitelist display fields. A native lookup key, raw decision or workspace never leaves the worker. */
function project(r: Row): HistoryEntry {
  const item: HistoryEntry = { roomEventSeq: r.n, recordedAt: r.recorded, kind: r.kind }
  if (r.root) item.rootMessageId = r.root
  if (r.msg) item.messageId = r.msg
  if (r.task) item.taskId = r.task
  if (r.execution) item.executionId = r.execution
  if (r.interaction) item.interactionId = r.interaction
  if (r.member) item.memberId = r.member
  if (r.sender) item.memberName = r.sender
  if (r.group_id) item.groupId = r.group_id
  if (r.parts) item.segmentIds = z.array(id).parse(JSON.parse(r.parts))
  if (r.assignment) item.plan = planRef.parse(JSON.parse(r.assignment))
  if (r.trigger_body && item.segmentIds) {
    const trigger = JSON.parse(r.trigger_body) as Message
    const original = trigger.segments.filter(s => s.groupId === r.group_id && item.segmentIds!.includes(s.id) &&
      !!r.member && s.recipients.includes(r.member))
    if (original.length) item.trigger = { seq: trigger.seq, text: original.map(s => s.text).join('\n') }
  }
  if (r.detail) item.detail = r.detail
  if (r.body) {
    const m = JSON.parse(r.body) as Message
    const sender = m.from.kind === 'member' ? '@' + m.from.handle : m.from.name
    item.message = { seq: m.seq, createdAt: m.createdAt, sender, text: m.text }
    if (m.singleRound === true) item.message.singleRound = true
    if (m.delegationBlocked === true) item.message.delegationBlocked = true
    if (r.parent) item.message.replyTo = r.parent
    if (r.parent_seq) item.message.replySeq = r.parent_seq
    if (m.from.kind === 'member') {
      item.memberName = m.from.name
      if (m.from.role) item.message.role = m.from.role
    }
    if (m.from.kind === 'member' || (m.coordinator && m.from.kind === 'system')) {
      if (m.from.modelInfo?.model) item.message.model = m.from.modelInfo.model
      if (m.from.modelInfo?.reasoningEffort) item.message.reasoningEffort = m.from.modelInfo.reasoningEffort
    }
    if (r.kind === 'message.legacy' && m.source) {
      item.message.legacySource = { taskId: m.source.taskId, executionId: m.source.executionId }
      item.groupId = m.source.groupId
      item.segmentIds = m.source.segmentIds
    }
  }
  return item
}

/** A page token is valid only for this reader, scope, query and immutable upper bound. */
export class ArchiveQueries {
  private readonly key = randomBytes(32)
  private readonly db: Sql
  constructor(db: Sql) { this.db = db }

  private seal(scope: unknown, value: unknown) {
    const raw = Buffer.from(JSON.stringify(value)).toString('base64url')
    return raw + '.' + createHmac('sha256', this.key).update(JSON.stringify([scope, raw])).digest('base64url')
  }

  private parse(scope: unknown, page: string): unknown {
    const [raw, mac, ...more] = page.split('.')
    requireStorage(raw && mac && !more.length, 'stale-page')
    const expected = createHmac('sha256', this.key).update(JSON.stringify([scope, raw])).digest('base64url')
    requireStorage(Buffer.byteLength(mac) === expected.length &&
      timingSafeEqual(Buffer.from(mac), Buffer.from(expected)), 'stale-page')
    return JSON.parse(Buffer.from(raw, 'base64url').toString()) as unknown
  }

  archives(access: Viewer, input: ArchiveQuery): ArchivePage {
    const args = archive.safeParse(input)
    requireStorage(args.success, 'invalid-request')
    const { limit, page } = args.data
    const scope = ['archives', access.principal, access.scope && [...access.scope].sort()]
    const [when, last] = page ? z.tuple([id, id]).parse(this.parse(scope, page)) : [null, null]
    const rooms = access.scope ? JSON.stringify(access.scope) : null
    const found = this.db.all<HistoryRoom>(`SELECT room AS id, name, archived_at AS archivedAt
      FROM rooms WHERE archived_at IS NOT NULL AND (? IS NULL OR room IN (SELECT value FROM json_each(?)))
      AND (? IS NULL OR (archived_at,room)<(?,?))
      ORDER BY archived_at DESC,room DESC LIMIT ?`, rooms, rooms, when, when, last, limit + 1)
    const tail = found[limit - 1]
    return { version: 2, ok: true, rooms: found.slice(0, limit),
      ...(tail && found.length > limit && { next: this.seal(scope, [tail.archivedAt, tail.id]) }) }
  }

  timeline(access: Viewer, input: TimelineQuery): HistoryPage {
    const args = timeline.safeParse(input)
    requireStorage(args.success, 'invalid-request')
    const { room, rootMessageId, taskId, page, limit, view } = args.data
    requireStorage(!access.scope || access.scope.includes(room), 'forbidden')
    const scope = ['timeline', access.principal, room, view, rootMessageId ?? null, taskId ?? null]
    const info = this.db.get<{ event_seq: number }>('SELECT event_seq FROM rooms WHERE room=?', room)
    requireStorage(info, 'unknown-room')
    const [after, through] = page ? position.parse(this.parse(scope, page)) : [0, info.event_seq]
    requireStorage(after <= through && through <= info.event_seq, 'stale-page')
    const filter = rootMessageId ? 'AND e.root=?' : taskId ? 'AND e.task=?' : ''
    const params = rootMessageId ? [rootMessageId] : taskId ? [taskId] : []
    const messages = view === 'messages' ? "AND e.kind LIKE 'message.%'" : ''
    const rows = this.db.all<Row>(`SELECT e.n,e.recorded,e.kind,e.root,e.msg,e.task,e.execution,e.interaction,e.member,
      m.body,m.parent,e.detail,d.group_id,p.seq parent_seq,source.body trigger_body,
      json_extract(d.payload,'$.delivery.name') sender, json_extract(d.payload,'$.delivery.segmentIds') parts,
      json_extract(d.payload,'$.assignment') assignment
      FROM events e
      LEFT JOIN messages m ON e.kind LIKE 'message.%' AND m.room=e.room AND m.msg=e.msg
      LEFT JOIN deliveries d ON d.room=e.room AND d.task=e.task
      LEFT JOIN messages p ON p.room=m.room AND p.msg=m.parent
      LEFT JOIN messages source ON e.kind IN ('task.queued','task.full') AND source.room=d.room AND source.msg=d.msg
      WHERE e.room=? AND e.n>? AND e.n<=? ${filter} ${messages} ORDER BY e.n LIMIT ?`,
    room, after, through, ...params, limit + 1)
    const items = rows.slice(0, limit).map(project)
    return { version: 2, ok: true, room, through, items,
      ...(rows.length > limit && { next: this.seal(scope, [items.at(-1)!.roomEventSeq, through]) }) }
  }
}
