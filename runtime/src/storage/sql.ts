/** Imported only by the dedicated storage worker. */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { databasePath, leaseName, requireStorage, StorageError, syncDirectory } from './files.js'
import { applicationId, schema, schemaVersion, upgradeTables } from './schema.js'

/** This lock lives in a separate database so readers never compete with a long transaction. */
export function claim(root: string): DatabaseSync {
  const lock = new DatabaseSync(databasePath(root, leaseName, true))
  try {
    lock.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE')
    return lock
  } catch {
    lock.close()
    throw new StorageError('writer-busy')
  }
}

/** Verify the linked library and Node API without opening the user's store. */
export function sqliteSupport() {
  const db = new DatabaseSync(':memory:')
  try {
    const version = String(db.prepare('SELECT sqlite_version() v').get()?.v)
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE sample(data TEXT CHECK(json_valid(data))) STRICT')
    return { version, supported: typeof db.isTransaction === 'boolean' &&
      db.prepare('PRAGMA foreign_keys').get()?.foreign_keys === 1 }
  } finally { db.close() }
}

function walSupported(db: DatabaseSync) {
  const version = String(db.prepare('SELECT sqlite_version() v').get()?.v)
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number)
  return major > 3 || (major === 3 && (minor > 51 || minor === 51 && patch >= 3 ||
    minor === 50 && patch >= 7 || minor === 44 && patch >= 6))
}

export class Sql {
  private readonly db: DatabaseSync

  constructor(private readonly path: string, mode: 'new' | 'open' | 'read') {
    const db = this.db = new DatabaseSync(path, { readOnly: mode === 'read' })
    try {
      requireStorage(typeof db.isTransaction === 'boolean', 'unsupported-sqlite')
      db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=200')
      requireStorage(this.number('PRAGMA foreign_keys') === 1, 'unsupported-sqlite')
      const app = this.number('PRAGMA application_id')
      const version = this.number('PRAGMA user_version')
      if (mode === 'new') {
        requireStorage(!app && !version && !this.number('SELECT count(*) FROM sqlite_schema'), 'unknown-database')
      } else {
        requireStorage(app === applicationId && (version === 3 || version === schemaVersion), 'unknown-database')
      }
      if (mode === 'read') {
        db.exec('PRAGMA query_only=ON')
        return
      }
      if (walSupported(db)) {
        requireStorage(db.prepare('PRAGMA journal_mode=WAL').get()?.journal_mode === 'wal', 'unsupported-sqlite')
        db.exec('PRAGMA synchronous=FULL')
      } else {
        // Older SQLite builds may have the WAL-reset bug. Keep a rollback journal on these builds.
        requireStorage(db.prepare('PRAGMA journal_mode=DELETE').get()?.journal_mode === 'delete', 'unsupported-sqlite')
        db.exec('PRAGMA synchronous=EXTRA')
      }
      requireStorage(this.number('PRAGMA synchronous') >= 2, 'unsupported-sqlite')
      if (mode === 'new') this.transaction(() => {
        db.exec(schema)
        db.exec('PRAGMA application_id=' + applicationId + '; PRAGMA user_version=' + schemaVersion)
      })
    } catch (err) {
      db.close()
      throw err
    }
  }

  /** Called by the leased writer only when the owner first opts into planning.
   * v3 remains readable for backups and existing rule-only directories. */
  async enablePlans() {
    if (this.number('PRAGMA user_version') === schemaVersion) return
    const root = dirname(this.path)
    const saved = databasePath(root, 'before-plans-' + randomUUID() + '.sqlite', true)
    await this.snapshot(saved)
    const reader = new Sql(saved, 'read')
    try { reader.integrity() } finally { reader.close() }
    syncDirectory(root)
    const db = this.db
    db.exec('PRAGMA foreign_keys=OFF')
    try {
      this.transaction(() => {
        requireStorage(this.number('PRAGMA user_version') === 3, 'unknown-database')
        for (const { name, definition, indexes } of upgradeTables) {
          db.exec('CREATE TABLE replacement' + definition)
          db.exec('INSERT INTO replacement SELECT * FROM ' + name +
            '; DROP TABLE ' + name + '; ALTER TABLE replacement RENAME TO ' + name)
          db.exec(indexes)
        }
        this.integrity()
        db.exec('PRAGMA user_version=' + schemaVersion)
      })
    } finally { db.exec('PRAGMA foreign_keys=ON') }
    requireStorage(this.number('PRAGMA foreign_keys') === 1)
  }

  run(sql: string, ...params: SQLInputValue[]) {
    return Number(this.db.prepare(sql).run(...params).changes)
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[]
  }

  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined
  }

  number(sql: string, ...params: SQLInputValue[]): number {
    const row = this.db.prepare(sql).get(...params)
    const n = row && Object.values(row)[0]
    requireStorage(typeof n === 'number' && Number.isSafeInteger(n))
    return n
  }

  transaction<T>(write: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      requireStorage(!(result instanceof Promise))
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  integrity() {
    requireStorage(this.get<{ quick_check: string }>('PRAGMA quick_check')?.quick_check === 'ok')
    requireStorage(!this.all('PRAGMA foreign_key_check').length)
    requireStorage(this.number('SELECT count(*) FROM rooms r WHERE event_seq<>(SELECT count(*) FROM events e WHERE e.room=r.room)') === 0)
  }

  /** Copy a consistent view including committed WAL pages, then seal one portable file. */
  async snapshot(destination: string) {
    const { backup } = await import('node:sqlite')
    requireStorage(typeof backup === 'function', 'unsupported-sqlite')
    await backup(this.db, destination)
    const standalone = new DatabaseSync(destination)
    try {
      requireStorage(standalone.prepare('PRAGMA journal_mode=DELETE').get()?.journal_mode === 'delete')
    } finally { standalone.close() }
  }

  checkpoint() {
    const state = this.get<{ busy: number }>('PRAGMA wal_checkpoint(TRUNCATE)')
    requireStorage(state?.busy === 0)
  }

  close() { this.db.close() }
}
