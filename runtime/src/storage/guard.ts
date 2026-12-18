import { randomUUID } from 'node:crypto'
import { lstatSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { activeName, databaseName, jsonName, manifestName, requireStorage, snapshotName } from './files.js'

/** A missing marker next to a database is ambiguous. Never open JSON in that case. */
export function hasDatabase(directory: string) {
  return [activeName, databaseName, databaseName + '-wal', databaseName + '-journal', databaseName + '-shm']
    .some(name => !!lstatSync(join(directory, name), { throwIfNoEntry: false }))
}

export function ensureLiveDirectory(directory: string) {
  for (const name of [manifestName, snapshotName]) {
    requireStorage(!lstatSync(join(directory, name), { throwIfNoEntry: false }), 'backup-directory')
  }
}

/** A recognized JSON source stays JSON until an explicit migration. A new directory starts on SQLite. */
export function selectStorage(directory: string, requested?: 'sqlite' | 'json'): 'sqlite' | 'json' {
  requireStorage(directory.trim(), 'invalid-configuration')
  const root = lstatSync(directory, { throwIfNoEntry: false })
  if (!root) return requested ?? 'sqlite'
  requireStorage(root.isDirectory(), 'unsafe-path')
  ensureLiveDirectory(directory)
  if (hasDatabase(directory)) {
    requireStorage(requested !== 'json', 'migration-conflict')
    return 'sqlite'
  }
  const legacy = lstatSync(join(directory, jsonName), { throwIfNoEntry: false })
  if (!legacy) return requested ?? 'sqlite'
  requireStorage(legacy.isFile() && legacy.nlink === 1, 'unsafe-path')
  requireStorage(requested !== 'sqlite', 'migration-required')
  return 'json'
}

/**
 * Coordinate cooperating JSON hosts and the offline cutover. Each process advertises
 * itself before checking its peers. A crash leaves only an inert, per-process name.
 * The SQLite writer has its own OS-backed transaction lock.
 */
export function guard(directory: string, kind: 'json' | 'switch'): () => void {
  const mine = '.room-' + kind + '-' + process.pid + '-' + randomUUID()
  const path = join(directory, mine)
  writeFileSync(path, '', { mode: 0o600, flag: 'wx' })
  const release = () => { try { unlinkSync(path) } catch { /* Never remove another writer's marker. */ } }
  try {
    for (const file of readdirSync(directory)) {
      const peer = /^\.room-(json|switch)-([1-9]\d{0,9})-[0-9a-f-]{36}$/.exec(file)
      if (!peer || file === mine || (kind === 'switch' && peer[1] === 'switch')) continue
      const pid = Number(peer[2])
      if (pid !== process.pid) {
        try { process.kill(pid, 0) } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ESRCH') continue
        }
      }
      requireStorage(false, 'writer-busy')
    }
    ensureLiveDirectory(directory)
    if (kind === 'json') requireStorage(!hasDatabase(directory), 'migration-conflict')
    return release
  } catch (err) {
    release()
    throw err
  }
}
