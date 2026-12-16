import { createHmac, randomBytes } from 'node:crypto'
import type { CommandReceipt, Mutation } from '../contracts/controls.js'
import { invalid } from './segments.js'

type Entry = { digest: string; result: Promise<CommandReceipt> }

/** Local to one open room. Pending operations cannot be evicted by a burst of requests. */
export class CommandReceipts {
  private readonly secret = randomBytes(32)
  private readonly pending = new Map<string, Entry>()
  private readonly finished = new Map<string, Entry>()

  fingerprint(value: unknown): string {
    return createHmac('sha256', this.secret).update(JSON.stringify(value)).digest('hex')
  }

  run(principal: string, action: string, input: Mutation, apply: () => void | Promise<void>): Promise<CommandReceipt> {
    const key = JSON.stringify([principal, input.requestId])
    const digest = this.fingerprint([action, input])
    const prior = this.pending.get(key) ?? this.finished.get(key)
    if (prior) {
      if (digest !== prior.digest) invalid('request-conflict')
      return prior.result
    }
    if (this.pending.size >= 256) invalid('member-busy')
    // Register before allowing even synchronous reentry from an event subscriber.
    const result = Promise.resolve().then(apply).then(() => ({ requestId: input.requestId, accepted: true as const }))
      .finally(() => {
        this.pending.delete(key)
        this.finished.set(key, { digest, result })
        if (this.finished.size > 256) this.finished.delete(this.finished.keys().next().value!)
      })
    this.pending.set(key, { digest, result })
    return result
  }
}
