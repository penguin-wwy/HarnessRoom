/** Resources of one plugin instance. Registration order is the reverse of release order. */
interface Step {
  name: string
  dispose: () => unknown
}

export class Disposers {
  private readonly steps: Step[] = []
  private closing: Promise<void> | undefined

  get size(): number {
    return this.steps.length
  }

  /** Register one resource. The newest registration is released first. */
  add(name: string, dispose: () => unknown): void {
    if (this.closing !== undefined) throw new Error('harness-room: the plugin is already closing')
    this.steps.push({ name, dispose })
  }

  /** Release everything registered so far after a failed mount. */
  async rollback(): Promise<void> {
    await this.release()
  }

  /** Idempotent: every call shares the same completion. */
  dispose(): Promise<void> {
    this.closing ??= this.release()
    return this.closing
  }

  private async release(): Promise<void> {
    const errors: unknown[] = []
    for (const step of this.steps.splice(0).reverse()) {
      try {
        // Synchronous disposers run without yielding, so a failed mount is clean before it rethrows.
        const result = step.dispose()
        if (typeof (result as { then?: unknown })?.then === 'function') await result
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'harness-room: cleanup failed')
  }
}
