import type { ForkOperation, ForkResult, NativeForkDriver } from '../../contracts/fork.js'
import type { PrepareRemoteMember } from '../../contracts/configuration.js'
import type { RemoteConfiguration } from './configuration.js'
import type { Supervisor } from './supervisor.js'

export interface ForkGateway {
  native(): NativeForkDriver | undefined
  prepare: PrepareRemoteMember
  run(operation: ForkOperation): Promise<ForkResult>
}

/** Keep source lookup and the only writable Codex connection in the persistent Worker. */
export function forkGateway(supervisor: Supervisor, configuration: RemoteConfiguration, lifetime: AbortSignal,
  native: () => NativeForkDriver | undefined): ForkGateway {
  return {
    native,
    prepare: configuration.prepare.bind(configuration),
    async run(operation) {
      const current = () => !lifetime.aborted && configuration.current('codex')
      if (!current()) return { type: 'failed', code: 'fork-unavailable' }
      try {
        const worker = await supervisor.acquire('codex')
        if (!current()) return { type: 'failed', code: 'fork-unavailable' }
        const result = await worker.call({ method: 'server.fork', operation }, 30_000)
        if (current() && result.status === 'fork') return result.result
      } catch { /* A lost reply cannot prove that a branch was not created. */ }
      return { type: 'failed', code: operation.action === 'preview' ? 'fork-unavailable' : 'fork-uncertain' }
    },
  }
}
