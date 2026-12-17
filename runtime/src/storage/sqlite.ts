import type { RoomRecord, RoomStore } from '../contracts/storage.js'
import { StorageConnection } from './transport.js'
import { requireStorage } from './files.js'

interface Position {
  revision: number
  nextSeq: number
  length: number
  pending: Promise<void>
}

/** One worker per data directory. Each room advances on its own commit chain. */
export class SqliteRoomStore implements RoomStore {
  private readonly directory: string
  private readonly connection = new StorageConnection()
  private readonly positions = new Map<string, Position>()
  private opening?: Promise<void>
  private closing?: Promise<void>
  private restored?: RoomRecord[]

  constructor(directory: string) { this.directory = directory }

  initialize(): Promise<void> {
    this.opening ??= this.connection.request('open', { directory: this.directory }).then(rows => {
      this.restored = rows.map(({ record, revision }) => {
        this.positions.set(record.room.id, {
          revision, nextSeq: record.room.nextSeq, length: record.messages.length, pending: Promise.resolve(),
        })
        return record
      })
    })
    return this.opening
  }

  load(): RoomRecord[] {
    requireStorage(this.restored && !this.closing, 'storage-closed')
    const rows = this.restored
    this.restored = []
    return rows
  }

  save(record: RoomRecord): Promise<void> {
    requireStorage(this.restored && !this.closing, 'storage-closed')
    const id = record.room.id
    const last = this.positions.get(id) ?? { revision: 0, nextSeq: 1, length: 0, pending: Promise.resolve() }
    requireStorage(record.room.nextSeq >= last.nextSeq && record.messages.length >= last.length, 'revision-conflict')
    const batch = structuredClone({
      record: { ...record, messages: record.messages.slice(last.length) },
      revision: last.revision, previousSeq: last.nextSeq,
    })
    const pending = last.pending.then(async () => {
      const revision = await this.connection.request('commit', batch)
      requireStorage(revision === batch.revision + 1, 'revision-conflict')
    })
    this.positions.set(id, { revision: last.revision + 1, nextSeq: record.room.nextSeq,
      length: record.messages.length, pending })
    return pending
  }

  close(): Promise<void> {
    return this.closing ??= this.shutdown()
  }

  private async shutdown() {
    await this.opening?.catch(() => {})
    const flushed = await Promise.allSettled([...this.positions.values()].map(row => row.pending))
    await this.connection.close()
    this.positions.clear()
    this.restored = undefined
    requireStorage(!flushed.some(row => row.status === 'rejected'))
  }
}
