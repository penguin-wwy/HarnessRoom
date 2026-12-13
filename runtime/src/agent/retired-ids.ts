/** An in-memory replay window. Unacknowledged results live in a separate, non-evicting map. */
export class RetiredIds {
  private readonly ids = new Set<string>()

  get size(): number { return this.ids.size }

  has(id: string): boolean { return this.ids.has(id) }

  add(id: string): void {
    this.ids.add(id)
    if (this.ids.size > 2048) this.ids.delete(this.ids.values().next().value!)
  }
}
