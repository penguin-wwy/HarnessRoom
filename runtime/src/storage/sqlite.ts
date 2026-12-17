import type { JournalBatch, Receipt, RoomJournalState, StoredTask } from '../contracts/journal.js'
import type { RoomRecord, RoomStore } from '../contracts/storage.js'
import type { ArchiveQuery, TimelineQuery } from '../contracts/history.js'
import type { RoomCaller } from '../contracts/application.js'
import { HistoryReader } from './history.js'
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
  readonly validated = true
  private readonly unopened = new Map<string, string>()
  private readonly journalByRoom = new Map<string, {
    tasks: Map<string, StoredTask>
    budgets: Map<string, number>
    receipts: Receipt[]
  }>()
  private readonly directory: string
  private readonly connection = new StorageConnection()
  private readonly positions = new Map<string, Position>()
  private opening?: Promise<void>
  private closing?: Promise<void>
  private restored?: RoomRecord[]
  private reader?: HistoryReader

  constructor(directory: string) { this.directory = directory }

  initialize(): Promise<void> {
    this.opening ??= this.connection.request('directory', { directory: this.directory }).then(rows => {
      this.restored = rows.map(({ header, revision, length, messages, journal }) => {
        if (journal) this.unopened.set(header.room.id, journal)
        this.positions.set(header.room.id, {
          revision, nextSeq: header.room.nextSeq, length, pending: Promise.resolve(),
        })
        return lazyRecord(header, messages)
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

  private history() {
    requireStorage(this.restored && !this.closing, 'storage-closed')
    return this.reader ??= new HistoryReader(this.directory)
  }

  listArchives(caller: RoomCaller, input: ArchiveQuery) {
    return this.history().listArchives(caller, input)
  }

  getTimeline(caller: RoomCaller, input: TimelineQuery) {
    return this.history().getTimeline(caller, input)
  }

  async reconcile(room: string) {
    const last = this.positions.get(room)
    requireStorage(last, 'invalid-record')
    await last.pending
    const { record, journal } = await this.connection.request('reconcile', room)
    this.journalByRoom.delete(room)
    if (journal) this.update(room, journal)
    return record
  }

  private update(id: string, changes: RoomJournalState) {
    const state = this.journalByRoom.get(id) ?? { tasks: new Map(), budgets: new Map(), receipts: [] as Receipt[] }
    for (const task of changes.tasks) state.tasks.set(task.delivery.id, task)
    for (const b of changes.budget) state.budgets.set(b.root, b.remaining)
    state.receipts.push(...changes.receipts)
    this.journalByRoom.set(id, state)
  }

  journal(room: string): RoomJournalState {
    const raw = this.unopened.get(room)
    if (raw) {
      this.update(room, JSON.parse(raw) as RoomJournalState)
      this.unopened.delete(room)
    }
    const state = this.journalByRoom.get(room)
    if (!state) return { tasks: [], budget: [], receipts: [] }
    return structuredClone({
      tasks: [...state.tasks.values()].sort((a, b) => a.ticket - b.ticket),
      budget: [...state.budgets].map(([root, remaining]) => ({ root, remaining })),
      receipts: state.receipts,
    })
  }

  save(record: RoomRecord, changes?: JournalBatch): Promise<void> {
    requireStorage(this.restored && !this.closing, 'storage-closed')
    const id = record.room.id
    const last = this.positions.get(id) ?? { revision: 0, nextSeq: 1, length: 0, pending: Promise.resolve() }
    requireStorage(record.room.nextSeq >= last.nextSeq && record.messages.length >= last.length, 'revision-conflict')
    const batch = structuredClone({
      record: { ...record, messages: record.messages.slice(last.length) },
      revision: last.revision, previousSeq: last.nextSeq, changes,
    })
    const pending = last.pending.then(async () => {
      const revision = await this.connection.request('commit', batch)
      requireStorage(revision === batch.revision + 1, 'revision-conflict')
      if (batch.changes) this.update(id, batch.changes)
    })
    this.positions.set(id, { revision: last.revision + 1, nextSeq: record.room.nextSeq,
      length: record.messages.length, pending })
    return pending
  }

  close(): Promise<void> {
    return this.closing ??= this.shutdown()
  }

  private async shutdown() {
    await this.opening?.catch(() => { })
    const flushed = await Promise.allSettled([...this.positions.values()].map(row => row.pending))
    try { await this.reader?.close() } finally { await this.connection.close() }
    this.positions.clear()
    this.journalByRoom.clear()
    this.unopened.clear()
    this.restored = undefined
    requireStorage(!flushed.some(row => row.status === 'rejected'))
  }
}

function lazyRecord(header: Omit<RoomRecord, 'messages'>, encoded: string): RoomRecord {
  return {
    ...header,
    get messages() {
      const messages = JSON.parse(encoded) as RoomRecord['messages']
      Object.defineProperty(this, 'messages', { value: messages, enumerable: true })
      return messages
    },
  }
}
