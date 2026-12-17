import { randomUUID } from 'node:crypto'
import { lstatSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { activeName, databaseName, requireStorage } from './files.js'

/** A missing marker next to a database is ambiguous. Never open JSON in that case. */
export function hasDatabase(directory: string) {
  return [activeName, databaseName].some(name => !!lstatSync(join(directory, name), { throwIfNoEntry: false }))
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
    if (kind === 'json') requireStorage(!hasDatabase(directory), 'migration-conflict')
    return release
  } catch (err) {
    release()
    throw err
  }
}
