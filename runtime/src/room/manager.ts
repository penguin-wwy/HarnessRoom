import type { RoomCaller } from '../contracts/application.js'
import type { RoomJournalState } from '../contracts/journal.js'
import type { ArchiveQuery, TimelineQuery } from '../contracts/history.js'
import type { Member, MemberOptions, RoomOptions } from '../contracts/room.js'
import type { RoomRecord, RoomRef, RoomStore } from '../contracts/storage.js'
import { bindingOwner, validateRecord } from '../storage/records.js'
import type { RoomAdapters } from './lane.js'
import { RoomService } from './service.js'
import { invalid } from './segments.js'
import { Scheduler } from './scheduler.js'
import { RoomFeed } from './feed.js'
import type { ForkGateway } from '../agent/host/forks.js'

export type DirectoryEvent = { roomId: string; type: 'created' | 'roster' | 'archived' | 'closed' }
export type CreateRoomOptions = Omit<RoomOptions, 'members'> & { members?: MemberOptions[] }

/** Directory of independently openable rooms sharing one process-level adapter registry. */
export class RoomManager {
  private readonly adapters: RoomAdapters
  private readonly store?: RoomStore
  private readonly identityRef?: string
  private readonly records = new Map<string, RoomRecord>()
  private readonly temporaryPlans = new Map<string, RoomJournalState>()
  private readonly active = new Map<string, RoomService>()
  private readonly retiring = new Map<string, Promise<void>>()
  private readonly archiving = new Set<string>()
  private readonly listeners = new Set<(event: DirectoryEvent) => void>()
  private closing?: Promise<void>
  private initialized = false
  readonly ready: Promise<void>

  private readonly scheduler: Scheduler

  constructor(adapters: RoomAdapters, store?: RoomStore, identityRef?: string, scheduler = new Scheduler(),
    private readonly shareKimiWithWeb = false, private readonly forks?: ForkGateway) {
    this.scheduler = scheduler
    this.identityRef = identityRef
    this.adapters = adapters
    this.store = store
    if (store?.initialize) {
      // Synchronous plugin registration may still fail. Skip opening a writer on a discarded instance.
      this.ready = Promise.resolve().then(async () => {
        if (this.closing) invalid('directory-closed')
        await store.initialize!()
        if (this.closing) invalid('directory-closed')
        this.restore()
      }).catch(async error => {
        await store.close()
        throw error
      })
      void this.ready.catch(() => { })
    } else {
      this.restore()
      this.ready = Promise.resolve()
    }
  }

  private restore() {
    for (const raw of this.store?.load() ?? []) {
      const record = this.store?.validated ? raw : validateRecord(raw)
      this.checkIds(record)
      this.registerRestored(record)
    }
    this.initialized = true
  }

  private registerRestored(record: RoomRecord) {
    this.records.set(record.room.id, record)
    if (this.store?.journal && !record.archivedAt) for (const member of record.members) {
      const d = member.pending
      if (d?.executionId) this.scheduler.reserve(record.room.id, member.id, d.id, d.executionId, member.options.cwd ?? record.room.cwd)
    }
  }

  private checkIds(record: RoomRecord): void {
    if (this.records.has(record.room.id)) invalid('duplicate-room')
    const ids = new Set(record.members.map(m => m.id))
    for (const other of this.records.values()) {
      if (other.members.some(m => ids.has(m.id))) invalid('duplicate-member')
    }
  }

  get isReady() { return this.initialized && !this.closing }

  private check(): void {
    if (this.closing) invalid('directory-closed')
    if (!this.initialized) invalid('storage-initializing')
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

  /** Resolve catalog access from the last committed record without activating a dormant member. */
  modelScope(room: string, memberId?: string) {
    this.check()
    const record = this.records.get(room)
    if (!record || record.archivedAt || this.archiving.has(room) || this.retiring.has(room)) invalid('unknown-room')
    const member = memberId ? record.members.find(m => m.id === memberId) : undefined
    if (memberId && !member) invalid('unknown-member')
    if (member?.binding && member.binding.owner !== bindingOwner(member.options, this.identityRef)) invalid('binding-owner-mismatch')
    const options = member?.options
    return { cwd: options?.cwd ?? record.room.cwd, profileRef: options?.profileRef,
      kind: options?.kind, transport: options?.transport, revision: member?.modelRevision ?? 0 }
  }

  /** Room-scoped host feed. Archives expose only read-only history. */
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
      planning: !this.store || !!this.store.journal,
      forks: this.forks,
      ...(!this.store && {
        temporary: restored && this.temporaryPlans.get(restored.room.id),
        remember: (id: string, state: RoomJournalState) => {
          if (!this.closing && !this.records.get(id)?.archivedAt) this.temporaryPlans.set(id, state)
        },
      }),
      restored, scheduler: this.scheduler, identityRef: this.identityRef, shareKimiWithWeb: this.shareKimiWithWeb,
      journal: this.store?.journal?.(restored?.room.id ?? options.id ?? ''),
      save: (record, changes) => {
        const saving = this.store?.save(this.store.initialize ? record : structuredClone(record), changes)
        if (saving) return saving.then(() => { this.records.set(record.room.id, record) })
        this.records.set(record.room.id, record)
      },
      closed: async id => {
        if (this.closing || !this.store?.reconcile || this.records.get(id)?.archivedAt) return
        this.registerRestored(await this.store.reconcile(id))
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
    this.temporaryPlans.delete(service.id)
    return service
  }

  create(options: CreateRoomOptions): RoomService {
    this.check()
    if (options.id && (this.records.has(options.id) || this.active.has(options.id))) invalid('duplicate-room')
    const service = this.mount({ ...options, members: options.members ?? [] })
    service.afterCommit(() => this.notify('created', service.id))
    return service
  }

  open(id: string): RoomService {
    this.check()
    if (this.retiring.has(id) || this.archiving.has(id)) invalid('room-closing')
    const record = this.records.get(id)
    const active = this.active.get(id)
    if (active && !record?.archivedAt) return active
    if (!record || record.archivedAt) invalid('unknown-room')
    return this.mount({ ...record.room, members: [] }, record)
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
    if (!this.records.has(id)) await this.active.get(id)?.flush()
    const prior = this.records.get(id)
    if (!prior || prior.archivedAt) return false
    if (this.archiving.has(id) || this.retiring.has(id)) invalid('room-closing')
    this.archiving.add(id)
    const service = this.active.get(id)
    let rollback: (() => void) | undefined
    try {
      rollback = service && await service.prepareArchive()
      this.check()
      if (service !== this.active.get(id)) invalid('room-closing')
      const record = this.records.get(id)!
      if (this.store?.journal && record.members.some(m => m.pending)) invalid('recovery-required')
      const archived: RoomRecord = { ...record, archivedAt: new Date().toISOString(),
        members: record.members.map(({ id, options, lastSeq, createdAt }) =>
          ({ id, options, lastSeq, createdAt, paused: true })) }
      delete archived.pendingFork
      if (record.orchestration) {
        archived.orchestration = structuredClone(record.orchestration)
        delete archived.orchestration.binding
        archived.orchestration.enabled = false
        for (const turn of archived.orchestration.requests) {
          if (turn.state !== 'applied' && turn.state !== 'rejected') turn.state = 'abandoned'
          delete turn.review
        }
      }
      await this.store?.save(structuredClone(archived))
      this.records.set(id, archived)
      this.temporaryPlans.delete(id)
    } catch (error) {
      rollback?.()
      throw error
    } finally { this.archiving.delete(id) }
    await this.close(id)
    this.notify('archived', id)
    return true
  }

  get hasHistory() { return !!this.store?.listArchives && !!this.store.getTimeline }

  async listArchives(caller: RoomCaller, query: ArchiveQuery) {
    this.check()
    if (!this.store?.listArchives) invalid('unsupported-action')
    return this.store.listArchives(caller, query)
  }

  async getTimeline(caller: RoomCaller, query: TimelineQuery) {
    this.check()
    if (!this.store?.getTimeline) invalid('unsupported-action')
    return this.store.getTimeline(caller, query)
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
      this.temporaryPlans.clear()
      this.scheduler.close()
      const closed = await Promise.allSettled([...new Set([...this.active.keys(), ...this.retiring.keys()])].map(id => this.close(id)))
      this.listeners.clear()
      await this.store?.close()
      this.records.clear()
      if (closed.some(c => c.status === 'rejected')) throw new Error('Room cleanup failed')
    })
    return this.closing
  }
}
