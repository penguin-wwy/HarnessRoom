import { RESULT_CAPACITY, type AgentAdapter, type DispatchResult } from '../contracts/agent.js'
import { RetiredIds } from '../agent/retired-ids.js'

export type AcknowledgementTarget = Pick<AgentAdapter, 'ack' | 'requiresAck' | 'subscribeAckReset'>
export type PostCommitAck = () => void

/**
 * One bounded queue per adapter. Neither creating the callback nor receiving
 * a result confirms a business commit. Only its owner can make that choice.
 * The queue retains IDs and timers only, never the reply body.
 */
export class Acknowledgements {
  readonly #pending = new Map<string, NodeJS.Timeout | null>()
  readonly #confirmed = new RetiredIds()
  readonly #waiters = new Set<(ready: boolean) => void>()
  readonly #adapter: AcknowledgementTarget
  readonly #wake?: () => void
  readonly #unsubscribe?: () => void
  #generation = 0
  #stopped = false

  constructor(adapter: AcknowledgementTarget, wake?: () => void) {
    this.#adapter = adapter
    this.#wake = wake
    this.#unsubscribe = adapter.subscribeAckReset?.(() => this.clear())
  }

  get full(): boolean { return this.size >= RESULT_CAPACITY }
  get size(): number { return this.#pending.size }

  /**
   * Capture the original result before any host-side cancellation or clipping.
   * Busy and unadmitted attempts produce an inert callback. The closure carries
   * no message data and cannot target a replacement worker or conversation.
   */
  afterCommit(executionId: string, result: DispatchResult): PostCommitAck {
    if (this.#stopped || result.status === 'busy' || this.#pending.has(executionId) ||
        this.#confirmed.has(executionId) || this.#adapter.requiresAck?.(executionId, result) === false) {
      return () => {}
    }
    const generation = this.#generation
    let used = false
    return () => {
      if (used || generation !== this.#generation) return
      this.commit(executionId)
      used = true
    }
  }

  /** For serial schedulers. A stopped queue or aborted waiter resolves false. */
  waitForCapacity(signal?: AbortSignal): Promise<boolean> {
    if (this.#stopped || signal?.aborted) return Promise.resolve(false)
    if (!this.full) return Promise.resolve(true)
    return new Promise(resolve => {
      const abort = () => finish(false)
      const finish = (ready: boolean) => {
        this.#waiters.delete(finish)
        signal?.removeEventListener('abort', abort)
        resolve(ready)
      }
      this.#waiters.add(finish)
      signal?.addEventListener('abort', abort, { once: true })
    })
  }

  /** Low-level entry for an already committed, admitted result. */
  commit(executionId: string): void {
    if (this.#stopped || this.#pending.has(executionId) || this.#confirmed.has(executionId) ||
        this.#adapter.requiresAck?.(executionId) === false) return
    if (this.full) throw new Error('ACK capacity exceeded')
    void this.attempt(executionId, 50, this.#generation)
  }

  private async attempt(id: string, delay: number, generation: number): Promise<void> {
    if (generation !== this.#generation || this.#stopped) return
    this.#pending.set(id, null)
    try {
      await this.#adapter.ack(id)
    } catch {
      if (generation !== this.#generation || this.#stopped) return
      const timer = setTimeout(() => { void this.attempt(id, Math.min(delay * 2, 5000), generation) }, delay)
      this.#pending.set(id, timer)
      return
    }
    if (generation !== this.#generation || this.#stopped) return
    const wasFull = this.full
    this.#confirmed.add(id)
    this.#pending.delete(id)
    if (wasFull) this.resume()
  }

  private resume(): void {
    for (const finish of this.#waiters) finish(!this.#stopped)
    if (!this.#stopped) {
      try { this.#wake?.() } catch { /* An observer cannot invalidate a confirmed result. */ }
    }
  }

  private clear(): void {
    const wasFull = this.full
    this.#generation++
    for (const timer of this.#pending.values()) if (timer) clearTimeout(timer)
    this.#pending.clear()
    if (wasFull || this.#waiters.size) this.resume()
  }

  dispose(): void {
    if (this.#stopped) return
    this.#stopped = true
    this.clear()
    try { this.#unsubscribe?.() } catch { /* Cleanup must still release the adapter. */ }
  }
}
