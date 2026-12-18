import { AdapterRegistry } from './registry.js'
import { RemoteAdapter } from './remote-adapter.js'
import { Supervisor, type SupervisionOptions } from './supervisor.js'
import { hasDatabase } from '../../storage/guard.js'
import { SqliteRoomStore } from '../../storage/sqlite.js'
import { JsonRoomStore } from '../../storage/json.js'
import { Scheduler, type Scheduling } from '../../room/scheduler.js'
import { RoomManager } from '../../room/manager.js'
import { RoomApplication } from '../../room/application.js'
import type { RoomStore } from '../../contracts/storage.js'
import type { NativeFactory } from '../../contracts/agent.js'
import { unavailable } from './unavailable.js'
import { z } from 'zod'
import { RemoteConfiguration } from './configuration.js'
import { listRemoteBackends, resolveRemoteBackend, type KimiProfiles } from '../../contracts/configuration.js'

const id = z.string().min(1).max(256)
const nativeSpec = z.strictObject({
  kind: z.literal('dsh'), memberId: id, cwd: z.string().min(1).max(4096), roomId: id.optional(),
  instructions: z.string().max(16_000).optional(), provider: id.optional(), preset: id.optional(),
  permission: id.optional(), model: z.string().trim().max(256).transform(value => value || undefined).optional(),
})

export interface RuntimeOptions {
  entry?: URL
  supervision?: SupervisionOptions
  scheduling?: Scheduling
  dataDir?: string
  storage?: 'sqlite' | 'json'
  store?: RoomStore
  /** Stable, non-secret host identity/profile reference for binding checks. */
  identityRef?: string
  nativeFactory?: NativeFactory
  /** Immutable, trusted launch profiles. Member input can only select a reference. */
  kimiProfiles?: KimiProfiles
}

/** The entry URL is a trusted host option, never a member or room setting. */
export function createRuntime(options: RuntimeOptions = {}) {
  if (options.store && options.dataDir !== undefined) throw new Error('Choose one room store')
  if (options.storage !== undefined && (!options.dataDir || !['sqlite', 'json'].includes(options.storage))) {
    throw new Error('invalid-configuration')
  }
  const configuration = new RemoteConfiguration(options.kimiProfiles, options.identityRef)
  const supervisor = new Supervisor(options.entry, options.supervision, configuration.launchProfiles())
  let native = options.nativeFactory
  const adapters = new AdapterRegistry((spec, binding) => {
    if (spec.kind === 'dsh') {
      const parsed = nativeSpec.safeParse(spec)
      if (!parsed.success) throw new Error('Invalid native member')
      if (!native) return unavailable(spec.memberId, binding)
      try {
        return native(Object.freeze(parsed.data), binding)
      } catch {
        throw new Error('Native adapter registration failed')
      }
    }
    return new RemoteAdapter(spec, supervisor, binding, configuration)
  })
  const scheduler = new Scheduler(options.scheduling)
  const useSqlite = options.dataDir !== undefined && (options.storage === 'sqlite' ||
    (options.storage === undefined && hasDatabase(options.dataDir)))
  const store = options.store ?? (options.dataDir === undefined ? undefined :
    useSqlite ? new SqliteRoomStore(options.dataDir) : new JsonRoomStore(options.dataDir))
  const prepareRemoteMember = configuration.prepare.bind(configuration)
  let rooms: RoomManager
  try { rooms = new RoomManager(adapters, store, options.identityRef, scheduler) }
  catch (error) { void store?.close(); throw error }
  let closing: Promise<void> | undefined
  async function close(): Promise<void> {
    try {
      await rooms.dispose()
    } finally {
      try { await adapters.dispose() } finally { await supervisor.dispose() }
    }
  }
  return {
    adapters, rooms, ready: rooms.ready, application: new RoomApplication(rooms),
    storage: !store ? 'memory' as const : options.store ? 'custom' as const : useSqlite ? 'sqlite' as const : 'json' as const,
    prepareRemoteMember, listRemoteBackends, resolveRemoteBackend,
    ledger: { active: (memberId: string) => rooms.activeExecution(memberId) },
    useNative(factory: NativeFactory) {
      if (closing) throw new Error('Runtime closed')
      if (native && native !== factory) throw new Error('Native factory already registered')
      native = factory
    },
    capacity: () => scheduler.stats(),
    servers: () => supervisor.list(),
    health: () => supervisor.health(),
    inspect: () => supervisor.inspect(),
    dispose() { return closing ??= close() },
  }
}

/** Async entry for hosts using persisted data, including directories that have been migrated. */
export async function openRuntime(options: RuntimeOptions = {}) {
  const runtime = createRuntime(options)
  try {
    await runtime.ready
    return runtime
  } catch (error) {
    await runtime.dispose().catch(() => {})
    throw error
  }
}
