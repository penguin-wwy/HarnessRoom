import { randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const databaseName = 'runtime-v3.sqlite'
export const activeName = 'runtime-storage.json'
export const leaseName = 'runtime-writer.sqlite'
export const jsonName = 'runtime-v2.json'
export const manifestName = 'room-backup.json'
export const snapshotName = 'room-snapshot.bin'

export const storageCodes = ['unsafe-path', 'unsupported-sqlite', 'unknown-database', 'writer-busy',
  'storage-failed', 'storage-closed', 'revision-conflict', 'migration-required', 'source-changed',
  'migration-conflict', 'missing-database', 'invalid-record', 'invalid-configuration', 'forbidden',
  'unknown-room', 'invalid-request', 'stale-page', 'backup-directory', 'invalid-backup', 'destination-exists'] as const
export type StorageCode = typeof storageCodes[number]

export class StorageError extends Error {
  readonly code: StorageCode
  constructor(code: StorageCode) {
    super(code)
    this.code = code
  }
}

export function requireStorage(ok: unknown, code: StorageCode = 'storage-failed'): asserts ok {
  if (!ok) throw new StorageError(code)
}

export function directory(input: string, create = false) {
  requireStorage(input?.trim(), 'unsafe-path')
  const path = resolve(input)
  if (create) mkdirSync(path, { recursive: true, mode: 0o700 })
  const stat = lstatSync(path)
  requireStorage(stat.isDirectory() && (process.platform === 'win32' ||
    (stat.uid === process.getuid?.() && !(stat.mode & 0o022))), 'unsafe-path')
  return realpathSync(path)
}

export function checkFile(path: string): boolean {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return false
  requireStorage(stat.isFile() && stat.nlink === 1 && (process.platform === 'win32' ||
    (stat.uid === process.getuid?.() && !(stat.mode & 0o077))), 'unsafe-path')
  return true
}

/** SQLite creates sidecars relative to the database. Only accept private, ordinary files. */
export function databasePath(root: string, name: string, create = false) {
  const path = join(root, name)
  for (const suffix of ['-wal', '-shm', '-journal']) checkFile(path + suffix)
  if (!checkFile(path)) {
    requireStorage(create, 'missing-database')
    const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR, 0o600)
    try {
      requireStorage(fstatSync(fd).isFile(), 'unsafe-path')
    } finally { closeSync(fd) }
  }
  return path
}

export function syncDirectory(root: string) {
  if (process.platform === 'win32') return
  const fd = openSync(root, 'r')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

export function publish(root: string, name: string, data: Buffer | string) {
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
