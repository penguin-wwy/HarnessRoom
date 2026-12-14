import { isAbsolute } from 'node:path'
import { Acknowledgements } from '../../room/acknowledgements.js'
import type { AdapterBinding, AdapterFactory, AgentAdapter, AgentSpec } from '../../contracts/agent.js'

/** The application supplies the factory. No globals, host context or implicit backend. */
export class AdapterRegistry {
  private readonly adapters = new Map<string, AgentAdapter>()
  private readonly confirmations = new Map<string, Acknowledgements>()
  private readonly retiring = new Map<string, Promise<void>>()
  private readonly factory: AdapterFactory
  private shutdown?: Promise<void>

  constructor(factory: AdapterFactory) {
    this.factory = factory
  }

  register(spec: AgentSpec, binding?: AdapterBinding): AgentAdapter {
    if (this.shutdown) throw new Error('Registry is closed')
    const id = spec.memberId
    if (!id.trim() || !isAbsolute(spec.cwd)) throw new Error('Member ID and absolute working directory required')
    if (this.adapters.has(id) || this.retiring.has(id)) throw new Error('Member already registered')
    if (binding && (binding.memberId !== id || binding.kind !== spec.kind || binding.cwd !== spec.cwd)) {
      throw new Error('Member binding mismatch')
    }
    const adapter = this.factory(Object.freeze({ ...spec }), binding && Object.freeze({ ...binding }))
    if (adapter.memberId !== id) throw new Error('Adapter member ID mismatch')
    this.adapters.set(id, adapter)
    return adapter
  }

  get(memberId: string): AgentAdapter {
    const adapter = this.adapters.get(memberId)
    if (!adapter) throw new Error('Unknown member')
    return adapter
  }

  /** A registry-owned queue is retired automatically with this member. */
  acknowledgements(memberId: string, wake?: () => void): Acknowledgements {
    const existing = this.confirmations.get(memberId)
    if (existing) return existing
    const queue = new Acknowledgements(this.get(memberId), wake)
    this.confirmations.set(memberId, queue)
    return queue
  }

  remove(memberId: string): Promise<void> {
    const adapter = this.adapters.get(memberId)
    if (!adapter) return this.retiring.get(memberId) ?? Promise.resolve()
    this.adapters.delete(memberId)
    this.confirmations.get(memberId)?.dispose()
    this.confirmations.delete(memberId)
    const done = Promise.resolve().then(() => adapter.dispose())
      .finally(() => this.retiring.delete(memberId))
    this.retiring.set(memberId, done)
    return done
  }

  dispose(): Promise<void> {
    this.shutdown ??= this.closeAll()
    return this.shutdown
  }

  private async closeAll(): Promise<void> {
    const ids = [...this.adapters.keys(), ...this.retiring.keys()]
    const results = await Promise.allSettled(ids.map(id => this.remove(id)))
    const errors = results.filter(r => r.status === 'rejected').map(r => r.reason)
    if (errors.length) throw new AggregateError(errors, 'Member cleanup failed')
  }
}
