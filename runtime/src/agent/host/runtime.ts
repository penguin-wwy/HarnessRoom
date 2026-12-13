import { AdapterRegistry } from './registry.js'
import { RemoteAdapter } from './remote-adapter.js'
import { Supervisor, type SupervisionOptions } from './supervisor.js'
import { JsonRoomStore } from '../../storage/json.js'
import { RoomManager } from '../../room/manager.js'
import type { RoomStore } from '../../contracts/storage.js'

export interface RuntimeOptions {
  entry?: URL
  supervision?: SupervisionOptions
  dataDir?: string
  store?: RoomStore
  /** Stable, non-secret host identity/profile reference for binding checks. */
  identityRef?: string
}

/** The entry URL is a trusted host option, never a member or room setting. */
export function createRuntime(options: RuntimeOptions = {}) {
  if (options.store && options.dataDir !== undefined) throw new Error('Choose one room store')
  const supervisor = new Supervisor(options.entry, options.supervision)
  const adapters = new AdapterRegistry((spec, binding) => new RemoteAdapter(spec, supervisor, binding))
  const store = options.store ?? (options.dataDir === undefined ? undefined : new JsonRoomStore(options.dataDir))
  const rooms = new RoomManager(adapters, store, options.identityRef)
  let closing: Promise<void> | undefined
  async function close(): Promise<void> {
    try {
      await rooms.dispose()
    } finally {
      try { await adapters.dispose() } finally { await supervisor.dispose() }
    }
  }
  return {
    adapters, rooms,
    servers: () => supervisor.list(),
    health: () => supervisor.health(),
    inspect: () => supervisor.inspect(),
    dispose() { return closing ??= close() },
  }
}
