import { AdapterRegistry } from './registry.js'
import { RemoteAdapter } from './remote-adapter.js'
import { Supervisor } from './supervisor.js'

/** The entry URL is a trusted host option, never a member or room setting. */
export function createRuntime(options: { entry?: URL } = {}) {
  const supervisor = new Supervisor(options.entry)
  const adapters = new AdapterRegistry(spec => new RemoteAdapter(spec, supervisor))
  return {
    adapters,
    servers: () => supervisor.list(),
    async dispose() {
      try {
        await adapters.dispose()
      } finally {
        await supervisor.dispose()
      }
    },
  }
}
