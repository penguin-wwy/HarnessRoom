import type { AgentAdapter } from '../contracts/agent.js'

/**
 * A failed ACK must never be retried by submitting the task again. Each
 * member has its own bounded set, including attempts currently on the wire.
 * The adapter verifies the original binding before sending a control call.
 */
export class Acknowledgements {
  private readonly pending = new Map<string, NodeJS.Timeout | null>()
  private readonly adapter: AgentAdapter
  private readonly wake: () => void
  private stopped = false

  constructor(adapter: AgentAdapter, wake: () => void) {
    this.adapter = adapter
    this.wake = wake
  }

  get full(): boolean { return this.pending.size >= 256 }
  get size(): number { return this.pending.size }

  commit(executionId: string): void {
    if (this.stopped || this.pending.has(executionId)) return
    if (this.full) throw new Error('ACK capacity exceeded')
    void this.attempt(executionId, 50)
  }

  private async attempt(id: string, delay: number): Promise<void> {
    this.pending.set(id, null)
    try {
      await this.adapter.ack(id)
    } catch {
      if (this.stopped) return
      const timer = setTimeout(() => { void this.attempt(id, Math.min(delay * 2, 5000)) }, delay)
      this.pending.set(id, timer)
      return
    }
    if (this.stopped) return
    const wasFull = this.full
    this.pending.delete(id)
    if (wasFull) this.wake()
  }

  dispose(): void {
    this.stopped = true
    for (const timer of this.pending.values()) if (timer) clearTimeout(timer)
    this.pending.clear()
  }
}
