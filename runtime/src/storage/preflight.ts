import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { RoomRecord } from '../contracts/storage.js'
import { validateRecord } from './records.js'

export type PreflightCode = 'missing-directory' | 'empty-directory' | 'missing-file' | 'unsafe-path'
  | 'unreadable' | 'invalid-json' | 'unsupported-version' | 'invalid-record' | 'lossy-import'
  | 'duplicate-id' | 'inconsistent-fence' | 'changed-during-read' | 'directory-required'

export interface ImportCounts {
  version: 2
  rooms: number
  archived: number
  members: number
  messages: number
  bindings: number
  interrupted: number
  missingParents: number
  legacySourcedMessages: number
  queueHistory: 'unavailable'
  interactionHistory: 'unavailable'
}
export type Preflight = ({ ok: true } & ImportCounts) | { ok: false; code: PreflightCode }

export class ImportError extends Error {
  readonly code: PreflightCode
  constructor(code: PreflightCode) {
    super(code)
    this.code = code
  }
}

const envelope = z.strictObject({ version: z.literal(2), rooms: z.array(z.unknown()) })

function reserve(ids: Set<string>, id: string): void {
  if (ids.has(id)) throw new ImportError('duplicate-id')
  ids.add(id)
}

/** A migration must not silently discard fields or invent deliveries from text. */
export function decodeSource(bytes: Buffer): RoomRecord[] {
  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch { throw new ImportError('invalid-json') }
  if (payload && typeof payload === 'object' && 'version' in payload && payload.version !== 2) {
    throw new ImportError('unsupported-version')
  }
  const parsed = envelope.safeParse(payload)
  if (!parsed.success) throw new ImportError('invalid-record')
  const rooms = new Set<string>()
  const members = new Set<string>()
  const tasks = new Set<string>()
  const executions = new Set<string>()
  return parsed.data.rooms.map(raw => {
    let record: RoomRecord
    try { record = validateRecord(raw) } catch { throw new ImportError('invalid-record') }
    if (!isDeepStrictEqual(raw, JSON.parse(JSON.stringify(record)))) throw new ImportError('lossy-import')
    reserve(rooms, record.room.id)
    const messages = new Map(record.messages.map(m => [m.id, m]))
    for (const m of record.messages) {
      const segments = new Set<string>()
      for (const s of m.segments) reserve(segments, s.id)
    }
    for (const m of record.members) {
      reserve(members, m.id)
      const d = m.pending
      if (!d) continue
      const source = messages.get(d.messageId)
      if (record.archivedAt || !source || !d.executionId || !m.binding || !d.segmentIds.length) {
        throw new ImportError('inconsistent-fence')
      }
      const expected = source.segments.filter(s => s.groupId === d.groupId && s.recipients.includes(m.id))
      if (!isDeepStrictEqual(expected.map(s => s.id), d.segmentIds)) throw new ImportError('inconsistent-fence')
      reserve(tasks, d.id)
      reserve(executions, d.executionId)
    }
    return record
  })
}

/** No mkdir, fallbacks, symlink following at the leaf, or implicit home directory. */
export function readSource(directory: string): Buffer {
  if (!directory?.trim()) throw new ImportError('directory-required')
  const root = resolve(directory)
  const folder = lstatSync(root, { throwIfNoEntry: false })
  if (!folder) throw new ImportError('missing-directory')
  if (!folder.isDirectory()) throw new ImportError('unsafe-path')
  const path = join(root, 'runtime-v2.json')
  const initial = lstatSync(path, { throwIfNoEntry: false })
  if (!initial) throw new ImportError(readdirSync(root).length ? 'missing-file' : 'empty-directory')
  if (!initial.isFile() || initial.nlink !== 1) throw new ImportError('unsafe-path')
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const before = fstatSync(fd)
    if (!before.isFile() || initial.dev !== before.dev || initial.ino !== before.ino) {
      throw new ImportError('changed-during-read')
    }
    const bytes = readFileSync(fd)
    const after = lstatSync(path, { throwIfNoEntry: false })
    if (!after || before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs || bytes.length !== after.size) {
      throw new ImportError('changed-during-read')
    }
    return bytes
  } finally { closeSync(fd) }
}

export function counts(records: RoomRecord[]): ImportCounts {
  const result: ImportCounts = {
    version: 2, rooms: records.length, archived: 0, members: 0, messages: 0, bindings: 0,
    interrupted: 0, missingParents: 0, legacySourcedMessages: 0,
    queueHistory: 'unavailable', interactionHistory: 'unavailable',
  }
  for (const r of records) {
    if (r.archivedAt) result.archived++
    result.members += r.members.length
    result.interrupted += r.members.filter(m => m.pending).length
    result.bindings += r.members.filter(m => m.binding?.sessionId).length
    const seen = new Set<string>()
    for (const m of r.messages) {
      result.messages++
      if (m.source) {
        result.legacySourcedMessages++
        if (!seen.has(m.source.messageId)) result.missingParents++
      }
      seen.add(m.id)
    }
  }
  return result
}

/** Public output contains aggregate counts and categorical errors only. */
export function preflightStorage(directory: string): Preflight {
  try {
    return { ok: true, ...counts(decodeSource(readSource(directory))) }
  } catch (error) {
    return { ok: false, code: error instanceof ImportError ? error.code : 'unreadable' }
  }
}
