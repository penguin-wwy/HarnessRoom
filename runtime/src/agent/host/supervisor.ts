import { setTimeout as wait } from 'node:timers/promises'
import { serverKey, type Mode, type RemoteKind, type ServerKey, type ServerHealth, type ServerDiagnostics } from '../../contracts/agent.js'
import { ServerConnection } from '../transport/node-ipc.js'
import { workerRoute, type KimiProfiles } from '../../contracts/configuration.js'

export interface SupervisionOptions {
  controlMs?: number
  heartbeatMs?: number
  heartbeatTimeoutMs?: number
  restartMs?: number
  maxRestartMs?: number
  stableMs?: number
}

interface Slot {
  health: ServerHealth
  connection?: ServerConnection
  ready?: Promise<ServerConnection>
  heartbeat?: NodeJS.Timeout
  startedAt?: number
  cleanup?: Promise<boolean>
}

const defaults = {
  controlMs: 5000, heartbeatMs: 15_000, heartbeatTimeoutMs: 5000,
  restartMs: 100, maxRestartMs: 10_000, stableMs: 60_000,
}

/** Health is per worker generation. A missed ping is never a task deadline. */
export class Supervisor {
  private readonly listeners = new Map<ServerKey, Set<() => void>>()
  private readonly slots = new Map<ServerKey, Slot>()
  private readonly workers = new Set<ServerConnection>()
  private readonly entry: URL
  private readonly policy: Required<SupervisionOptions>
  private readonly lifetime = new AbortController()
  readonly #profiles: KimiProfiles

  constructor(entry = new URL('../server/entry.js', import.meta.url), options: SupervisionOptions = {}, profiles: KimiProfiles = {}) {
    this.#profiles = profiles
    this.entry = entry
    this.policy = { ...defaults, ...options }
    for (const ms of Object.values(this.policy)) {
      if (!Number.isInteger(ms) || ms < 1 || ms > 2_147_483_647) throw new Error('Invalid supervision interval')
    }
  }

  acquire(kind: RemoteKind, mode: Mode = 'persistent'): Promise<ServerConnection> {
    if (this.lifetime.signal.aborted) return Promise.reject(new Error('Runtime closed'))
    try { workerRoute(kind, mode) } catch (error) { return Promise.reject(error) }
    const key = serverKey(kind, mode)
    let slot = this.slots.get(key)
    if (!slot) {
      slot = { health: { key, state: 'starting', misses: 0, failures: 0 } }
      this.slots.set(key, slot)
    }
    // Cache the promise before the delay so all members share one restart.
    slot.ready ??= this.start(kind, mode, slot)
    return slot.ready
  }

  private async start(kind: RemoteKind, mode: Mode, slot: Slot): Promise<ServerConnection> {
    const { signal } = this.lifetime
    const remaining = (slot.health.retryAt ?? 0) - Date.now()
    if (remaining > 0) await wait(Math.min(remaining, this.policy.maxRestartMs), undefined, { signal })
    if (slot.cleanup && !await slot.cleanup) {
      slot.ready = undefined
      throw new Error('Previous worker cleanup unconfirmed')
    }
    signal.throwIfAborted()
    const { key, failures } = slot.health
    slot.health = { key, state: 'starting', misses: 0, failures }
    let connection: ServerConnection
    try {
      connection = new ServerConnection(this.entry, kind, mode, this.policy.controlMs, this.#profiles)
    } catch (error) {
      // Allow acquire() to finish installing the failed promise.
      await Promise.resolve()
      this.lost(slot)
      throw error
    }
    this.workers.add(connection)
    connection.child.once('close', () => this.workers.delete(connection))
    slot.connection = connection
    slot.health.pid = connection.child.pid
    slot.health.generation = connection.generation
    try {
      connection.subscribe(event => {
        if (event || slot.connection !== connection) return
        this.lost(slot)
      })
      const response = await connection.call({ method: 'server.initialize', kind, mode })
      if (response.status !== 'ready' || response.kind !== kind || response.mode !== mode || response.pid !== connection.child.pid ||
          !response.capabilities.includes('observation') ||
          (mode === 'persistent' && kind === 'codex' && !response.capabilities.includes('turn-reference')) ||
          (mode === 'persistent' && kind !== 'mcode' && !response.capabilities.includes('interaction')) ||
          !connection.connected || signal.aborted) throw new Error('Invalid server handshake')
      slot.startedAt = Date.now()
      slot.health.state = 'healthy'
      slot.health.lastResponseAt = slot.startedAt
      this.monitor(slot, connection)
      return connection
    } catch (error) {
      if (slot.connection === connection) this.lost(slot)
      await connection.shutdown()
      throw error
    }
  }

  private lost(slot: Slot): void {
    clearTimeout(slot.heartbeat)
    if (slot.connection) slot.cleanup = slot.connection.shutdown().then(() => true, () => false)
    slot.ready = undefined
    slot.connection = undefined
    const health = slot.health
    const now = Date.now()
    const stable = slot.startedAt && now - slot.startedAt >= this.policy.stableMs
    slot.startedAt = undefined
    health.failures = stable ? 1 : health.failures + 1
    const delay = this.policy.restartMs * 2 ** Math.min(health.failures - 1, 30)
    health.retryAt = now + Math.min(delay, this.policy.maxRestartMs)
    health.state = 'disconnected'
  }

  private monitor(slot: Slot, connection: ServerConnection): void {
    // Chain timers instead of overlapping pings when a worker is stalled.
    slot.heartbeat = setTimeout(async () => {
      const response = await connection.call({ method: 'server.ping' }, this.policy.heartbeatTimeoutMs)
        .catch(() => null)
      if (slot.connection !== connection || this.lifetime.signal.aborted) return
      const health = slot.health
      const previous = health.state
      if (response?.status === 'ok') {
        health.state = 'healthy'
        health.lastResponseAt = Date.now()
        health.misses = 0
        if (slot.startedAt && Date.now() - slot.startedAt >= this.policy.stableMs) health.failures = 0
      } else {
        health.state = 'unresponsive'
        health.misses++
      }
      if (previous !== health.state) for (const notify of this.listeners.get(health.key) ?? []) {
        try { notify() } catch { /* Monitoring must outlive any observer. */ }
      }
      this.monitor(slot, connection)
    }, this.policy.heartbeatMs)
    slot.heartbeat.unref()
  }

  unresponsive(kind: RemoteKind, mode: Mode): boolean {
    return this.slots.get(serverKey(kind, mode))?.health.state === 'unresponsive'
  }

  subscribeHealth(kind: RemoteKind, mode: Mode, listener: () => void): () => void {
    const key = serverKey(kind, mode)
    const listeners = this.listeners.get(key) ?? new Set()
    this.listeners.set(key, listeners)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) this.listeners.delete(key)
    }
  }

  health(): ServerHealth[] {
    return [...this.slots.values()].map(({ health }) => ({ ...health }))
  }

  /** A read-only check never starts a worker or waits for a model turn. */
  inspect(): Promise<ServerDiagnostics[]> {
    return Promise.all([...this.slots.values()].map(async slot => {
      const connection = slot.connection
      const response = connection && slot.health.state === 'healthy'
        ? await connection.call({ method: 'server.status' }, Math.min(1000, this.policy.controlMs)).catch(() => null)
        : null
      const current = slot.connection
      return {
        ...slot.health, ownedGroups: current?.ownedGroups ?? 0, subscribers: current?.subscribers ?? 0,
        pendingControls: current?.pendingControls ?? 0,
        worker: current === connection && response?.status === 'stats' ? response.stats : undefined,
      }
    }))
  }

  list() {
    return [...this.slots].flatMap(([key, { connection }]) => connection ? [{
      key, pid: connection.child.pid, generation: connection.generation, connected: connection.connected,
      ownedGroups: connection.ownedGroups,
    }] : [])
  }

  async dispose(): Promise<void> {
    this.lifetime.abort()
    for (const slot of this.slots.values()) clearTimeout(slot.heartbeat)
    await Promise.all([...this.workers].map(worker => worker.shutdown()))
    const clean = await Promise.all([...this.slots.values()].map(slot => slot.cleanup))
    this.slots.clear()
    if (clean.includes(false)) throw new Error('Worker cleanup unconfirmed')
  }
}
