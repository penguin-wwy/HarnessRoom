import { createHash } from 'node:crypto'
import { closeSync, constants, copyFileSync, createReadStream, fsyncSync, lstatSync, mkdtempSync, openSync,
  readFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { z } from 'zod'
import { activeName, checkFile, databaseName, databasePath, directory, jsonName, manifestName, publish,
  requireStorage, snapshotName, StorageError, syncDirectory } from './files.js'
import { guard, selectStorage } from './guard.js'
import { counts, decodeSource, readSource } from './preflight.js'
import { loadRooms } from './commit.js'
import type { Sql } from './sql.js'

export type BackupOperation = { operation: 'backup' | 'restore'; directory: string; destination: string } |
  { operation: 'verify'; directory: string }

export interface BackupResult {
  ok: true
  status: 'created' | 'verified' | 'restored'
  format: 'json' | 'sqlite'
  rooms: number
  archived: number
  members: number
  messages: number
  interrupted: number
  /** Pre-migration JSON has no queue history. */
  queued: number | null
}

// Fixed names only. The manifest cannot supply a path, a URI, a query or a native connection.
const schema = z.strictObject({
  version: z.literal(1),
  format: z.enum(['json', 'sqlite']),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})
type Manifest = z.infer<typeof schema>

async function sha256(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

function syncFile(path: string) {
  const fd = openSync(path, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

/** Build and check a private sibling first. Neither operation merges into an existing directory. */
async function stage(root: string, destination: string, write: (path: string) => Promise<BackupResult>) {
  requireStorage(destination?.trim(), 'unsafe-path')
  const requested = resolve(destination)
  const parent = realpathSync(dirname(requested))
  const target = join(parent, basename(requested))
  requireStorage(target !== root && !target.startsWith(root + sep), 'unsafe-path')
  const unused = () => requireStorage(!lstatSync(target, { throwIfNoEntry: false }), 'destination-exists')
  unused()
  const temporary = mkdtempSync(join(parent, '.room-snapshot-'))
  let published = false
  try {
    const result = await write(temporary)
    syncDirectory(temporary)
    unused()
    renameSync(temporary, target)
    published = true
    syncDirectory(parent)
    return result
  } finally {
    if (!published) rmSync(temporary, { recursive: true, force: true })
  }
}

async function sqlite() {
  const sql = await import('./sql.js').catch(() => { throw new StorageError('unsupported-sqlite') })
  return { ...sql, ...await import('./migration.js') }
}

function summary(format: Manifest['format'], rows: ReturnType<typeof counts>, queued: number | null): BackupResult {
  const { rooms, archived, members, messages, interrupted } = rows
  return { ok: true, status: 'verified', format, rooms, archived, members, messages, interrupted, queued }
}

function inspectDatabase(db: Sql) {
  db.integrity()
  const records = loadRooms(db)
  let queued = 0
  for (const row of records) {
    for (const job of row.journal?.tasks ?? []) {
      if (job.delivery.state === 'accepted' || job.phase === 'prepared') queued++
    }
  }
  return summary('sqlite', counts(records.map(row => row.record)), queued)
}

async function inspectSnapshot(root: string) {
  try {
    const path = join(root, manifestName)
    requireStorage(checkFile(path) && lstatSync(path).size <= 4096, 'invalid-backup')
    const manifest = schema.parse(JSON.parse(readFileSync(path, 'utf8')))
    const snapshot = join(root, snapshotName)
    requireStorage(checkFile(snapshot) && (await sha256(snapshot)) === manifest.sha256, 'invalid-backup')
    if (manifest.format === 'json') {
      const records = decodeSource(readFileSync(snapshot))
      return { manifest, snapshot, report: summary('json', counts(records), null) }
    }
    // An external WAL could override the bytes which just passed the hash check.
    for (const suffix of ['-wal', '-shm', '-journal']) {
      requireStorage(!lstatSync(snapshot + suffix, { throwIfNoEntry: false }), 'invalid-backup')
    }
    const { Sql, identity } = await sqlite()
    const db = new Sql(snapshot, 'read')
    try {
      requireStorage(db.get<{ journal_mode: string }>('PRAGMA journal_mode')?.journal_mode === 'delete', 'invalid-backup')
      return { manifest, snapshot, report: inspectDatabase(db), selection: identity(db) }
    } finally { db.close() }
  } catch (error) {
    if (error instanceof StorageError && ['unsafe-path', 'unsupported-sqlite'].includes(error.code)) throw error
    throw new StorageError('invalid-backup')
  }
}

async function create(root: string, destination: string) {
  const format = selectStorage(root)
  return stage(root, destination, async temporary => {
    const snapshot = join(temporary, snapshotName)
    if (format === 'json') {
      const release = guard(root, 'json')
      try {
        const data = readSource(root)
        decodeSource(data)
        publish(temporary, snapshotName, data)
        requireStorage(data.equals(readSource(root)), 'source-changed')
      } finally { release() }
    } else {
      const { Sql, claim, selectedPath, verifyIdentity } = await sqlite()
      const { path, current } = selectedPath(root)
      const lease = claim(root)
      try {
        const db = new Sql(path, 'read')
        try {
          verifyIdentity(db, current)
          db.integrity()
          await db.snapshot(databasePath(temporary, snapshotName, true))
        } finally { db.close() }
      } finally { lease.close() }
    }
    syncFile(snapshot)
    const manifest: Manifest = { version: 1, format, sha256: await sha256(snapshot) }
    publish(temporary, manifestName, JSON.stringify(manifest) + '\n')
    const { report } = await inspectSnapshot(temporary)
    return { ...report, status: 'created' }
  })
}

async function restore(root: string, destination: string) {
  return stage(root, destination, async temporary => {
    const { manifest, snapshot, report, selection } = await inspectSnapshot(root)
    const copy = join(temporary, manifest.format === 'json' ? jsonName : databaseName)
    copyFileSync(snapshot, copy, constants.COPYFILE_EXCL)
    requireStorage(checkFile(copy) && (await sha256(copy)) === manifest.sha256, 'invalid-backup')
    syncFile(copy)
    if (selection) {
      const { Sql, verifyIdentity } = await sqlite()
      const db = new Sql(copy, 'read')
      try {
        verifyIdentity(db, selection)
        inspectDatabase(db)
      } finally { db.close() }
      publish(temporary, activeName, JSON.stringify(selection) + '\n')
    } else decodeSource(readSource(temporary))
    return { ...report, status: 'restored' }
  })
}

/** Maintenance operations never mount a room, create an adapter or perform startup reconciliation. */
export async function transfer(input: BackupOperation): Promise<BackupResult> {
  const root = directory(input.directory)
  switch (input.operation) {
    case 'backup': return create(root, input.destination)
    case 'verify': return (await inspectSnapshot(root)).report
    case 'restore': return restore(root, input.destination)
  }
}
