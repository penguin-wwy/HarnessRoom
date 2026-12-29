import { isAgyFork, type ForkOperation, type ForkResult, type NativeForkDriver } from '../../contracts/fork.js'
import type { PrepareRemoteMember } from '../../contracts/configuration.js'
import type { RemoteConfiguration } from './configuration.js'
import type { Supervisor } from './supervisor.js'

export interface ForkGateway {
  native(): NativeForkDriver | undefined
  prepare: PrepareRemoteMember
  run(operation: ForkOperation): Promise<ForkResult>
}

/** Keep source lookup and branch creation in the persistent Worker. */
export function forkGateway(supervisor: Supervisor, configuration: RemoteConfiguration, lifetime: AbortSignal,
  native: () => NativeForkDriver | undefined): ForkGateway {
  return {
    native,
    prepare: configuration.prepare.bind(configuration),
    async run(operation) {
      const kind = isAgyFork(operation) ? 'agy' : 'codex'
      const current = () => !lifetime.aborted && configuration.current(kind)
      if (!current()) return { type: 'failed', code: 'fork-unavailable' }
      try {
        const worker = await supervisor.acquire(kind)
        if (!current()) return { type: 'failed', code: 'fork-unavailable' }
        const result = await worker.call({ method: 'server.fork', operation }, 30_000)
        if (current() && result.status === 'fork') return result.result
      } catch { /* A lost reply cannot prove that a branch was not created. */ }
      const preview = operation.action === 'preview' || operation.action === 'agy-preview'
      return { type: 'failed', code: preview ? 'fork-unavailable' : 'fork-uncertain' }
    },
  }
}
