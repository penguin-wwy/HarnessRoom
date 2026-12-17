import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { activeName, checkFile, databaseName, databasePath, requireStorage, StorageError } from './files.js'
import { guard } from './guard.js'
import { counts, decodeSource, readSource } from './preflight.js'
import { loadRooms, writeRoom } from './commit.js'
import { Sql } from './sql.js'
import type { MigrationResult } from './transport.js'

const format = z.strictObject({
  version: z.literal(3), store: z.literal('sqlite'), id: z.uuid(),
  source: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
})
type Selection = z.infer<typeof format>
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')

function syncDirectory(root: string) {
  if (process.platform === 'win32') return
  const fd = openSync(root, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

function publish(root: string, name: string, data: Buffer | string) {
  const temp = join(root, '.' + randomUUID() + '.tmp')
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, data)
      fsyncSync(fd)
    } finally { closeSync(fd) }
    requireStorage(!checkFile(join(root, name)), 'migration-conflict')
    renameSync(temp, join(root, name))
    syncDirectory(root)
  } finally {
    try { unlinkSync(temp) } catch { /* Renamed or already absent. */ }
  }
}

function marker(root: string): Selection | undefined {
  const path = join(root, activeName)
  if (!checkFile(path)) return
  try { return format.parse(JSON.parse(readFileSync(path, 'utf8'))) }
  catch { throw new StorageError('unknown-database') }
}

function identity(db: Sql): Selection {
  const meta = db.get<{ value: string }>("SELECT value FROM metadata WHERE key='identity'")
  requireStorage(meta, 'unknown-database')
  try { return format.parse(JSON.parse(meta.value)) }
  catch { throw new StorageError('unknown-database') }
}

export function selectedPath(root: string) {
  const current = marker(root)
  requireStorage(current, 'missing-database')
  return { path: databasePath(root, databaseName), current }
}

export function verifyIdentity(db: Sql, current: Selection) {
  requireStorage(isDeepStrictEqual(identity(db), current), 'migration-conflict')
}

/** The marker is durable first. Repair a crash in the gap before allowing any new writes. */
export function confirmSelection(db: Sql) {
  db.run("INSERT OR IGNORE INTO metadata VALUES('activated','1')")
}

function verifySource(root: string, source: string) {
  requireStorage(hash(readSource(root)) === source, 'source-changed')
  const backup = join(root, 'runtime-v2.' + source + '.bak')
  requireStorage(checkFile(backup) && hash(readFileSync(backup)) === source, 'source-changed')
}

/** Call only under the directory lease. The final filename always names a sealed, verified database. */
export function activate(root: string, importing: boolean): MigrationResult {
  const release = guard(root, 'switch')
  try {
    const published = marker(root)
    const old = join(root, 'runtime-v2.json')
    const present = !!lstatSync(old, { throwIfNoEntry: false })
    if (!importing && published) {
      // The old JSON is now a backup. Never derive live data from it again.
      databasePath(root, databaseName)
      return { ...counts([]), ok: true, status: 'unchanged' }
    }
    if (!importing && !checkFile(join(root, databaseName))) requireStorage(!present, 'migration-required')
    const bytes = importing ? readSource(root) : null
    const records = bytes ? decodeSource(bytes) : []
    const source = bytes ? hash(bytes) : null
    const summary = counts(records)
    if (bytes && source) {
      const backup = 'runtime-v2.' + source + '.bak'
      if (published) requireStorage(published.source === source, 'source-changed')
      if (!checkFile(join(root, backup))) publish(root, backup, bytes)
      verifySource(root, source)
    }

    const destination = join(root, databaseName)
    const existing = checkFile(destination)
    if (published) requireStorage(existing, 'missing-database')
    const temp = '.' + randomUUID() + '.sqlite'
    if (!existing) {
      const path = databasePath(root, temp, true)
      try {
        const selected: Selection = { id: randomUUID(), version: 3, store: 'sqlite', source }
        const db = new Sql(path, 'new')
        try {
          db.transaction(() => {
            for (const record of records) writeRoom(db, { record, revision: 0, previousSeq: 1 })
            db.run("INSERT INTO metadata VALUES('identity',?)", JSON.stringify(selected))
          })
          db.integrity()
          db.checkpoint()
        } finally { db.close() }
        const reader = new Sql(path, 'read')
        try {
          verifyIdentity(reader, selected)
          requireStorage(isDeepStrictEqual(loadRooms(reader).map(r => r.record), records), 'invalid-record')
        } finally { reader.close() }
        if (source) verifySource(root, source)
        for (const suffix of ['', '-wal', '-shm', '-journal']) {
          requireStorage(!checkFile(destination + suffix), 'migration-conflict')
        }
        renameSync(path, destination)
        syncDirectory(root)
      } finally {
        for (const suffix of ['', '-wal', '-shm', '-journal']) {
          try { unlinkSync(path + suffix) } catch { /* Only files owned by this staging attempt. */ }
        }
      }
    }
    // Resumable gap between renaming the sealed database and selecting it.
    const db = new Sql(databasePath(root, databaseName), 'open')
    try {
      const selected = identity(db)
      requireStorage(selected.source === source, 'source-changed')
      if (!published) {
        requireStorage(!db.get("SELECT value FROM metadata WHERE key='activated'"), 'migration-conflict')
        db.integrity()
        if (existing) {
          // This is a sealed but never selected file from an interrupted migration.
          requireStorage(isDeepStrictEqual(loadRooms(db).map(r => r.record), records), 'migration-conflict')
        }
        if (source) verifySource(root, source)
        publish(root, activeName, JSON.stringify(selected) + '\n')
      } else verifyIdentity(db, published)
      confirmSelection(db)
    } finally { db.close() }
    return { ok: true, ...summary, status: published ? 'unchanged' : 'imported' }
  } finally { release() }
}
