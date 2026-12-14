import type { Member, MemberOptions, RoomOptions } from '../contracts/room.js'
import type { RoomRecord, RoomRef, RoomStore } from '../contracts/storage.js'
import { readLegacyRoom, type LegacyImport } from '../storage/legacy.js'
import { validateRecord } from '../storage/records.js'
import type { RoomAdapters } from './lane.js'
import { RoomService } from './service.js'
import { invalid } from './segments.js'
import { RoomFeed } from './feed.js'
import type { PrepareRemoteMember } from '../contracts/configuration.js'

export type DirectoryEvent = { roomId: string; type: 'created' | 'roster' | 'archived' | 'closed' }
export type CreateRoomOptions = Omit<RoomOptions, 'members'> & { members?: MemberOptions[] }

/** Directory of independently openable rooms sharing one process-level adapter registry. */
export class RoomManager {
  private readonly adapters: RoomAdapters
  private readonly store?: RoomStore
  private readonly identityRef?: string
  private readonly prepareRemoteMember?: PrepareRemoteMember
  private readonly records = new Map<string, RoomRecord>()
  private readonly active = new Map<string, RoomService>()
  private readonly retiring = new Map<string, Promise<void>>()
  private readonly listeners = new Set<(event: DirectoryEvent) => void>()
  private closing?: Promise<void>

  constructor(adapters: RoomAdapters, store?: RoomStore, identityRef?: string, prepareRemoteMember?: PrepareRemoteMember) {
    this.identityRef = identityRef
    this.prepareRemoteMember = prepareRemoteMember
    this.adapters = adapters
    this.store = store
    for (const raw of store?.load() ?? []) {
      const record = validateRecord(raw)
      this.checkIds(record)
      this.records.set(record.room.id, record)
    }
  }

  private checkIds(record: RoomRecord): void {
    if (this.records.has(record.room.id)) invalid('duplicate-room')
    const ids = new Set(record.members.map(m => m.id))
    for (const other of this.records.values()) {
      if (other.members.some(m => ids.has(m.id))) invalid('duplicate-member')
    }
  }

  private check(): void {
    if (this.closing) invalid('directory-closed')
  }

  private notify(type: DirectoryEvent['type'], roomId: string): void {
    for (const listener of this.listeners) {
      try { listener({ type, roomId }) } catch { /* A panel cannot interrupt a committed change. */ }
    }
  }

  subscribe(listener: (event: DirectoryEvent) => void): () => void {
    this.check()
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  list(includeArchived = false): RoomRef[] {
    this.check()
    return [...this.records.values()].filter(r => includeArchived || !r.archivedAt)
      .sort((a, b) => b.room.createdAt.localeCompare(a.room.createdAt))
      .map(({ room, archivedAt }) => ({ id: room.id, name: room.name, protocol: 2,
        contextMode: room.contextMode, ...(archivedAt && { archivedAt }) }))
  }

  /** Room-scoped host feed. Omitted for v1 rooms and inactive archives. */
  protocolOf(id: string): 2 | undefined {
    this.check()
    const record = this.records.get(id)
    return record && !record.archivedAt ? 2 : undefined
  }

  get(id: string): RoomFeed | undefined {
    return this.protocolOf(id) === 2 ? new RoomFeed(this.open(id)) : undefined
  }

  parse(id: string, text: string) { return this.open(id).parse(text) }

  /** Host-owned identity lookup. Never load a dormant room to resolve an agent. */
  sessionMember(sessionId: string): { roomId: string; memberId: string } | undefined {
    this.check()
    let match: { roomId: string; memberId: string } | undefined
    for (const [roomId, room] of this.active) {
      const memberId = room.sessionMember(sessionId)
      if (!memberId) continue
      if (match) invalid('ambiguous-session')
      match = { roomId, memberId }
    }
    return match
  }

  activeExecution(memberId: string) {
    this.check()
    for (const room of this.active.values()) {
      const binding = room.active(memberId)
      if (binding) return binding
    }
    return undefined
  }

  private mount(options: RoomOptions, restored?: RoomRecord): RoomService {
    const service = new RoomService(options, this.adapters, {
      restored, identityRef: this.identityRef,
      save: record => {
        this.store?.save(structuredClone(record))
        this.records.set(record.room.id, record)
      },
      rosterChanged: () => this.notify('roster', service.id),
      closing: (room, done) => {
        const id = room.id
        if (this.active.get(id) !== room) return
        this.active.delete(id)
        this.retiring.set(id, done)
        const release = () => { this.retiring.delete(id) }
        void done.then(release, release)
        this.notify('closed', id)
      },
    })
    this.active.set(service.id, service)
    return service
  }

  create(options: CreateRoomOptions): RoomService {
    this.check()
    if (options.id && this.records.has(options.id)) invalid('duplicate-room')
    const service = this.mount({ ...options, members: options.members ?? [] })
    this.notify('created', service.id)
    return service
  }

  /** Read v1 explicitly. Listing or opening a directory never migrates data. */
  importLegacy(directory: string, id: string, options: LegacyImport): RoomService {
    this.check()
    const record = readLegacyRoom(directory, id, options, this.prepareRemoteMember)
    this.checkIds(record)
    const service = this.mount({ ...record.room, members: [] }, record)
    try {
      this.store?.save(structuredClone(record))
      this.records.set(id, record)
    } catch (error) {
      void this.close(id).catch(() => {})
      throw error
    }
    this.notify('created', id)
    return service
  }

  open(id: string): RoomService {
    this.check()
    if (this.retiring.has(id)) invalid('room-closing')
    const record = this.records.get(id)
    if (!record || record.archivedAt) invalid('unknown-room')
    return this.active.get(id) ?? this.mount({ ...record.room, members: [] }, record)
  }

  addMember(room: string, input: MemberOptions): Member {
    return this.open(room).addMember(input)
  }

  removeMember(room: string, memberId: string): Promise<boolean> {
    return this.open(room).removeMember(memberId)
  }

  close(id: string): Promise<void> {
    return this.active.get(id)?.dispose() ?? this.retiring.get(id) ?? Promise.resolve()
  }

  async archive(id: string): Promise<boolean> {
    this.check()
    const record = this.records.get(id)
    if (!record || record.archivedAt) return false
    const archived: RoomRecord = { ...record, archivedAt: new Date().toISOString(),
      members: record.members.map(({ id, options, lastSeq, createdAt }) =>
        ({ id, options, lastSeq, createdAt, paused: true })) }
    this.store?.save(structuredClone(archived))
    this.records.set(id, archived)
    await this.close(id)
    this.notify('archived', id)
    return true
  }

  /** Trusted read-only history, including archived rooms. Never initializes an adapter. */
  history(id: string, since = 0) {
    this.check()
    const record = this.records.get(id)
    if (!record) invalid('unknown-room')
    return structuredClone(record.messages.filter(m => m.seq > since))
  }

  dispose(): Promise<void> {
    this.closing ??= Promise.resolve().then(async () => {
      const closed = await Promise.allSettled([...new Set([...this.active.keys(), ...this.retiring.keys()])].map(id => this.close(id)))
      this.listeners.clear()
      this.store?.close()
      this.records.clear()
      if (closed.some(c => c.status === 'rejected')) throw new Error('Room cleanup failed')
    })
    return this.closing
  }
}
