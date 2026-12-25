import { randomUUID } from 'node:crypto'
import type { Message } from '../contracts/room.js'
import type { RoomRecord, StoredMember } from '../contracts/storage.js'
import { validateRecord } from './records.js'
import { requireStorage } from './files.js'
import { cancelWaiting, importFence } from './recovery.js'
import { loadJournal, writeChanges, event } from './journal.js'
import type { JournalBatch, RoomJournalState } from '../contracts/journal.js'
import type { Sql } from './sql.js'

export interface LoadedRoom {
  record: RoomRecord
  revision: number
  journal?: RoomJournalState
}

/** Large immutable graphs are decoded only for a room that someone opens. */
export interface PackedRoom {
  header: Omit<RoomRecord, 'messages'>
  revision: number
  length: number
  messages: string
  journal?: string
}

export function packRoom({ record, revision, journal }: LoadedRoom): PackedRoom {
  const { messages, ...header } = record
  return { header, revision, length: messages.length, messages: JSON.stringify(messages),
    ...(journal && { journal: JSON.stringify(journal) }) }
}

export interface RoomWrite {
  /** The unchanged prefix stays in the database. Only newly appended messages cross the worker boundary. */
  record: RoomRecord
  revision: number
  previousSeq: number
  changes?: JournalBatch
}

interface RoomRow {
  room: string
  revision: number
  header: string
  archived_at: string | null
}

export function loadRooms(db: Sql, only?: string): LoadedRoom[] {
  return db.all<RoomRow>('SELECT room,revision,header,archived_at FROM rooms WHERE (? IS NULL OR room=?) ORDER BY rowid',
    only ?? null, only ?? null).map(row => {
    const members = db.all<{ settings: string }>(
      'SELECT settings FROM members WHERE room=? AND removed_at IS NULL ORDER BY ordinal', row.room)
    const messages = db.all<{ body: string }>('SELECT body FROM messages WHERE room=? ORDER BY seq', row.room)
    const record = validateRecord({ ...JSON.parse(row.header),
      members: members.map(m => JSON.parse(m.settings)), messages: messages.map(m => JSON.parse(m.body)) })
    requireStorage(record.room.id === row.room && (record.archivedAt ?? null) === row.archived_at, 'invalid-record')
    const journal = loadJournal(db, row.room)
      // A multi-recipient message may be awaiting its first decision. It owns
      // a durable transfer budget even before the first delivery is created.
      return {
        record, revision: row.revision,
        ...(journal.tasks.length || journal.receipts.length || journal.budget.length ? { journal } : {})
      }
  })
}

interface BindingRow { binding: string; ref: string | null; generation: number }

function saveBinding(db: Sql, room: string, member: StoredMember, archived: boolean, now: string, reset: boolean) {
  const old = db.get<BindingRow>('SELECT binding,ref,generation FROM bindings WHERE member=? AND ended_at IS NULL', member.id)
  const before = old?.ref ? JSON.parse(old.ref) as StoredMember['binding'] : undefined
  const next = member.binding
  const ref = next ? JSON.stringify(next) : null
  if (old) {
    if (!reset && !archived && before?.owner === next?.owner && before?.bindingKey === next?.bindingKey &&
        (!before?.sessionId || before.sessionId === next?.sessionId)) {
      if (old.ref !== ref) db.run('UPDATE bindings SET ref=? WHERE binding=?', ref, old.binding)
      return
    }
    db.run('UPDATE bindings SET ended_at=? WHERE binding=?', now, old.binding)
  }
  if (!archived) {
    db.run('INSERT INTO bindings(room,member,binding,generation,backend,ref) VALUES(?,?,?,?,?,?)',
      room, member.id, randomUUID(), (old?.generation ?? 0) + 1, member.options.kind, ref)
  }
}

function saveMembers(db: Sql, room: string, members: StoredMember[], archived: boolean, resets: Set<string | undefined>) {
  const now = new Date().toISOString()
  const remaining = new Set(members.map(m => m.id))
  for (const { member } of db.all<{ member: string }>(
    'SELECT member FROM members WHERE room=? AND removed_at IS NULL', room)) {
    if (remaining.has(member)) continue
    cancelWaiting(db, room, member)
    event(db, room, 'member.removed', { member })
    db.run('UPDATE members SET removed_at=? WHERE member=?', now, member)
    db.run('UPDATE bindings SET ended_at=? WHERE member=? AND ended_at IS NULL', now, member)
  }
  for (const [ordinal, m] of members.entries()) {
    const old = db.get<{ room: string; settings: string; ordinal: number; removed_at: string | null }>(
      'SELECT room,settings,ordinal,removed_at FROM members WHERE member=?', m.id)
    const settings = JSON.stringify(m)
    if (old) {
      requireStorage(old.room === room && !old.removed_at, 'invalid-record')
      if (old.settings === settings && old.ordinal === ordinal && !archived && !resets.has(m.id)) continue
      db.run('UPDATE members SET settings=?,ordinal=?,handle=? WHERE member=?', settings, ordinal, m.options.handle, m.id)
    } else {
      db.run('INSERT INTO members(room,member,handle,ordinal,settings) VALUES(?,?,?,?,?)',
        room, m.id, m.options.handle, ordinal, settings)
      if (!archived) event(db, room, 'member.added', { member: m.id })
    }
    saveBinding(db, room, m, archived, now, resets.has(m.id))
  }
}

export function insertMessage(db: Sql, room: string, m: Message, origin: 'user' | 'transfer' | 'final' | 'legacy' | 'coordinator') {
  const parent = m.source && db.get<{ root: string | null }>(
    'SELECT root FROM messages WHERE room=? AND msg=?', room, m.source.messageId)
  const root = m.source ? parent?.root ?? null : m.id
  if (origin !== 'legacy') requireStorage(root && (origin === 'user' || origin === 'coordinator') === !m.source &&
    (origin === 'coordinator') === !!m.coordinator, 'invalid-record')
  db.run('INSERT INTO messages(room,msg,seq,origin,root,parent,execution,body) VALUES(?,?,?,?,?,?,?,?)',
    room, m.id, m.seq, origin, root, parent ? m.source!.messageId : null,
    origin === 'legacy' ? null : m.source?.executionId ?? null, JSON.stringify(m))
  for (const [index, segment] of m.segments.entries()) {
    db.run('INSERT INTO segments VALUES(?,?,?,?,?,?)', room, m.id, segment.id, segment.groupId,
      index, JSON.stringify(segment.recipients))
  }
  return root
}

/** A revision and sequence fence prevents stale writer state from replacing committed data. */
export function writeRoom(db: Sql, change: RoomWrite) {
  const { messages, members, ...meta } = change.record
  const room = meta.room.id
  const old = db.get<RoomRow>('SELECT revision,header,archived_at FROM rooms WHERE room=?', room)
  const header = JSON.stringify(meta)
  const archived = meta.archivedAt ?? null
  const revision = change.revision + 1
  requireStorage((old?.revision ?? 0) === change.revision && !old?.archived_at, 'revision-conflict')
  if (old) {
    requireStorage((JSON.parse(old.header) as RoomRecord).room.nextSeq === change.previousSeq, 'revision-conflict')
    db.run('UPDATE rooms SET name=?,header=?,revision=?,archived_at=? WHERE room=?',
      meta.room.name, header, revision, archived, room)
  } else {
    requireStorage(change.previousSeq === 1, 'revision-conflict')
    db.run('INSERT INTO rooms(room,name,header,revision,archived_at) VALUES(?,?,?,?,?)',
      room, meta.room.name, header, revision, archived)
  }
  const resets = new Set(change.changes?.events.filter(e => e.kind === 'member.reset').map(e => e.member))
  saveMembers(db, room, members, !!archived, resets)
  const origins = new Map(change.changes?.messages.map(m => [m.id, m.origin]))
  for (const m of messages) {
    requireStorage(m.seq >= change.previousSeq && m.seq < meta.room.nextSeq, 'invalid-record')
    const origin = origins.get(m.id)
    const root = insertMessage(db, room, m, origin ?? 'legacy')
    if (!origin) event(db, room, 'message.legacy', {
      msg: m.id, root: root ?? undefined, member: m.from.kind === 'member' ? m.from.id : undefined,
    })
  }
  if (change.changes) writeChanges(db, room, change.changes)
  else if (!old) {
    for (const member of members) importFence(db, room, member)
    event(db, room, 'history.imported')
  }
  if (archived) {
    cancelWaiting(db, room)
    const pending = db.all<{ execution: string; member: string; task: string }>(
      "SELECT execution,member,task FROM executions WHERE room=? AND ack='pending'", room)
    for (const item of pending) event(db, room, 'ack.detached', item)
    db.run("UPDATE executions SET ack='detached' WHERE room=? AND ack='pending'", room)
    event(db, room, 'room.archived')
  }
  return revision
}
