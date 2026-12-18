import type { BackupOperation, BackupResult } from './backup.js'
import type { ImportCounts } from './preflight.js'
import type { ArchivePage, ArchiveQuery, HistoryPage, TimelineQuery } from '../contracts/history.js'
import type { Viewer } from './history.js'
import { isBuiltin } from 'node:module'
import { Worker } from 'node:worker_threads'
import { StorageError, type StorageCode } from './files.js'
import type { RoomWrite, LoadedRoom, PackedRoom } from './commit.js'

export type MigrationResult = ImportCounts & { ok: true; status: 'imported' | 'unchanged' }

export interface StorageCalls {
  snapshot: { input: BackupOperation; output: BackupResult }
  support: { input: null; output: { supported: boolean; version: string } }
  readOnly: { input: { directory: string }; output: void }
  archives: { input: { access: Viewer; input: ArchiveQuery }; output: ArchivePage }
  timeline: { input: { access: Viewer; input: TimelineQuery }; output: HistoryPage }
  migrate: { input: { directory: string }; output: MigrationResult }
  open: { input: { directory: string }; output: LoadedRoom[] }
  directory: { input: { directory: string }; output: PackedRoom[] }
  commit: { input: RoomWrite; output: number }
  reconcile: { input: string; output: LoadedRoom }
  close: { input: null; output: null }
}
export type StorageRequest = { [K in keyof StorageCalls]: { id: number; method: K; input: StorageCalls[K]['input'] } }[keyof StorageCalls]
export type StorageReply = { id: number } & ({ ok: true; value: unknown } | { ok: false; code: StorageCode })
type Waiting = { resolve(value: unknown): void; reject(error: Error): void }

/** Explicit offline migration. Never opens a room, mounts an adapter or invokes a model. */
export async function migrateStorage(directory: string): Promise<MigrationResult> {
  const client = new StorageConnection()
  try { return await client.request('migrate', { directory }) } finally { await client.close() }
}

async function snapshot(operation: BackupOperation): Promise<BackupResult> {
  const client = new StorageConnection()
  try { return await client.request('snapshot', operation) } finally { await client.close() }
}

/** Offline only. An existing destination is never a valid target. */
export function backupStorage(directory: string, destination: string) {
  return snapshot({ operation: 'backup', directory, destination })
}

export function verifyBackup(directory: string) {
  return snapshot({ operation: 'verify', directory })
}

export function restoreStorage(directory: string, destination: string) {
  return snapshot({ operation: 'restore', directory, destination })
}

/** Only trusted, typed operations cross this channel. No SQL is supplied by callers. */
export class StorageConnection {
  private readonly worker: Worker
  private readonly pending = new Map<number, Waiting>()
  private next = 0
  private failed = false
  private closing?: Promise<void>

  constructor() {
    // A worker with a clean execArgv must still respect the embedding process's SQLite policy.
    const execArgv = process.execArgv.filter(arg => arg === '--experimental-sqlite' || arg === '--no-experimental-sqlite')
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { execArgv, name: 'room-storage' })
    const fail = () => {
      this.failed = true
      for (const row of this.pending.values()) row.reject(new StorageError('storage-failed'))
      this.pending.clear()
    }
    this.worker.on('error', fail)
    this.worker.on('exit', fail)
    this.worker.on('message', (reply: StorageReply) => {
      const row = this.pending.get(reply.id)
      if (!row) return
      this.pending.delete(reply.id)
      if (reply.ok) row.resolve(reply.value)
      else row.reject(new StorageError(reply.code))
    })
  }

  request<K extends keyof StorageCalls>(method: K, input: StorageCalls[K]['input']): Promise<StorageCalls[K]['output']> {
    if (this.closing || this.failed) return Promise.reject(new StorageError(this.failed ? 'storage-failed' : 'storage-closed'))
    if (method !== 'snapshot' && method !== 'close' && !isBuiltin('node:sqlite')) {
      return Promise.reject(new StorageError('unsupported-sqlite'))
    }
    const id = ++this.next
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: value => resolve(value as StorageCalls[K]['output']), reject })
      try { this.worker.postMessage({ id, method, input }) } catch {
        this.pending.delete(id)
        reject(new StorageError('storage-failed'))
      }
    })
  }

  close() {
    this.closing ??= (this.failed ? Promise.resolve() : this.request('close', null).then(() => { }))
      .finally(async () => { await this.worker.terminate() })
    return this.closing
  }
}
