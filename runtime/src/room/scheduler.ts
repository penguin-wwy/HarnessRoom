import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { workspaceKey } from '../workspace.js'

export const scheduling = z.strictObject({
  maxRunning: z.int().positive().optional(),
  maxRunningPerRoom: z.int().positive().optional(),
})
export type Scheduling = z.infer<typeof scheduling>
export type Capacity = 'global-limit' | 'room-limit' | 'unresolved-limit'
export interface Workload { shared: boolean; otherVisible?: number }
export interface Grant {
  readonly grantId: string
  readonly taskId: string
  readonly executionId: string
  readonly room: string
  readonly memberId: string
}

interface Ready {
  room: string
  memberId: string
  taskId: string
  executionId: string | null
  cwd: string
  eligible(): boolean
  dispatch(grant: Grant): void
  unavailable(): void
  waiting(reason: Capacity): void
  overlap(workload: Workload): void
}
interface Active { grant: Grant; key: string; target?: Ready; uncertain: boolean; sharing: string }

/** One admission authority per Runtime. Queues and inputs stay exclusively on the room lanes. */
export class Scheduler {
  private readonly global: number
  private readonly perRoom: number
  private readonly ready = new Map<string, Map<string,Ready>>()
  private readonly active = new Map<string,Active>()
  private readonly counts = new Map<string,number>()
  private readonly occupants = new Map<string,Set<Active>>()
  private readonly dirty = new Set<string>()
  private lastRoom?: string
  private pumping = false
  private closed = false
  private flushScheduled = false

  constructor(config: Scheduling = {}) {
    const options = scheduling.safeParse(config)
    if (!options.success) throw new Error('invalid-scheduling')
    this.global = options.data.maxRunning ?? Infinity
    this.perRoom = options.data.maxRunningPerRoom ?? Infinity
  }

  offer(target: Ready): void {
    if (this.closed || this.active.has(target.memberId)) return
    const members = this.ready.get(target.room) ?? new Map<string, Ready>()
    members.set(target.memberId, target)
    this.ready.set(target.room, members)
    this.pump()
  }

  withdraw(room: string, memberId: string): void {
    const members = this.ready.get(room)
    if (members?.delete(memberId) && !members.size) this.ready.delete(room)
  }

  private select(): Ready | undefined {
    if (this.active.size >= this.global) return
    const ids = [...this.ready.keys()]
    const last = ids.indexOf(this.lastRoom ?? '')
    for (let i = 1; i <= ids.length; i++) {
      const room = ids[(last + i) % ids.length]!
      if ((this.counts.get(room) ?? 0) >= this.perRoom) continue
      // Map insertion order rotates a member behind other ready members on its next offer.
      return this.ready.get(room)!.values().next().value
    }
  }

  private pump(): void {
    if (this.pumping || this.closed) return
    this.pumping = true
    try {
      while (!this.closed) {
        const next = this.select()
        if (!next) break
        const { room, memberId, taskId } = next
        this.withdraw(room, memberId)
        if (!next.eligible() || this.active.has(memberId)) continue
        let key: string
        try { key = workspaceKey(next.cwd) } catch { next.unavailable(); continue }
        const grant = Object.freeze({ room, memberId, taskId, grantId: randomUUID(), executionId: next.executionId ?? randomUUID() })
        const entry: Active = { grant, key, target:next, uncertain:false, sharing:'0' }
        this.lastRoom = room
        this.active.set(memberId, entry)
        this.counts.set(room, (this.counts.get(room) ?? 0) + 1)
        const shared = this.occupants.get(key) ?? new Set()
        shared.add(entry)
        this.occupants.set(key,shared)
        this.dirty.add(key)
        try { next.dispatch(grant) } catch (error) { this.release(grant); throw error }
      }
    } finally {
      this.pumping = false
      this.scheduleNotifications()
    }
  }

  /** Reserve a lost turn before any room is mounted. No process or adapter is created here. */
  reserve(room: string, memberId: string, taskId: string, executionId: string, cwd: string): Grant | undefined {
    if (this.closed) return
    const old = this.active.get(memberId)
    if (old) {
      if (old.grant.room !== room || old.grant.taskId !== taskId || old.grant.executionId !== executionId) {
        throw new Error('invalid-execution-fence')
      }
      old.uncertain = true
      old.target = undefined
      this.scheduleNotifications()
      return old.grant
    }
    let key: string
    try { key = workspaceKey(cwd) } catch { key = 'unavailable:' + memberId }
    const grant = Object.freeze({ grantId: randomUUID(), room, memberId, taskId, executionId })
    const entry: Active = { grant, key, uncertain: true, sharing:'0' }
    this.active.set(memberId,entry)
    this.counts.set(room,(this.counts.get(room) ?? 0)+1)
    const occupants = this.occupants.get(key) ?? new Set<Active>()
    occupants.add(entry)
    this.occupants.set(key,occupants)
    this.dirty.add(key)
    this.scheduleNotifications()
    return grant
  }

  /** Reconciliation holds the same seat. A busy retry may reuse an execution ID but never this grant. */
  hold(grant: Grant): void {
    const active = this.active.get(grant.memberId)
    if (active?.grant !== grant) return
    active.uncertain = true
    this.scheduleNotifications()
  }

  release(grant: Grant): boolean {
    const active = this.active.get(grant.memberId)
    if (active?.grant !== grant) return false
    this.active.delete(grant.memberId)
    const left = (this.counts.get(grant.room) ?? 1) - 1
    if (left) this.counts.set(grant.room,left)
    else this.counts.delete(grant.room)
    const shared = this.occupants.get(active.key)!
    shared.delete(active)
    if (!shared.size) this.occupants.delete(active.key)
    this.dirty.add(active.key)
    this.pump()
    return true
  }

  /** Coalesce changes and keep observers out of the admission critical section. */
  private scheduleNotifications(): void {
    if (this.flushScheduled || this.closed) return
    this.flushScheduled = true
    queueMicrotask(() => {
      this.flushScheduled = false
      if (this.closed) return
      const dirty = [...this.dirty]
      this.dirty.clear()
      for (const key of dirty) {
        const entries = [...(this.occupants.get(key) ?? [])]
        const local = new Map<string,number>()
        for (const entry of entries) local.set(entry.grant.room, (local.get(entry.grant.room) ?? 0)+1)
        for (const entry of entries) {
          if (this.active.get(entry.grant.memberId) !== entry) continue
          const otherVisible = local.get(entry.grant.room)! - 1
          const shared = entries.length > 1
          const signature = shared ? '1:' + otherVisible : '0'
          if (signature !== entry.sharing) {
            entry.sharing = signature
            entry.target?.overlap({ shared, ...(otherVisible > 0 && { otherVisible }) })
          }
        }
      }
      for (const [room, members] of [...this.ready]) {
        const local = (this.counts.get(room) ?? 0) >= this.perRoom
        const held = [...this.active.values()].some(entry => entry.uncertain && (!local || entry.grant.room === room))
        const reason = held ? 'unresolved-limit' : local ? 'room-limit' : 'global-limit'
        for (const target of [...members.values()]) {
          if (members.get(target.memberId) === target) target.waiting(reason)
        }
      }
    })
  }

  stats() {
    return { running: this.active.size, waiting: [...this.ready.values()].reduce((n, m) => n + m.size, 0),
      uncertain: [...this.active.values()].filter(slot => slot.uncertain).length }
  }

  close(): void {
    this.closed = true
    this.ready.clear()
    this.dirty.clear()
    this.active.clear()
    this.counts.clear()
    this.occupants.clear()
  }
}
