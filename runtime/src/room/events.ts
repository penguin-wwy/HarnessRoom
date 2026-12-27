import { randomUUID } from 'node:crypto'
import type { FeedUpdate, RoomEvent } from '../contracts/room.js'

interface Subscriber {
  after: number
  listener: (event: RoomEvent) => void
  connection: (up: boolean) => void
}

/** Serialize observer delivery, including commands submitted synchronously by observers. */
export class RoomEvents {
  readonly streamId = randomUUID()
  private readonly id: string
  private readonly subscribers = new Set<Subscriber>()
  private readonly pending: RoomEvent[] = []
  private depth = 0
  private publishing = false
  cursor: number

  constructor(id: string, cursor = 0) {
    this.id = id
    this.cursor = cursor
  }

  subscribe(listener: Subscriber['listener'], connection: Subscriber['connection']): () => void {
    const client = { after: this.cursor, listener, connection }
    this.subscribers.add(client)
    try { connection(true) } catch (error) { this.subscribers.delete(client); throw error }
    return () => this.subscribers.delete(client)
  }

  /** Hold notifications while the storage writer owns an uncommitted batch. */
  hold(): () => void {
    this.depth++
    return () => {
      this.depth--
      this.flush()
    }
  }

  /** Register an entire message and its receipts before invoking a reentrant listener. */
  batch<T>(commit: () => T): T {
    this.depth++
    const start = this.pending.length
    try {
      return commit()
    } catch (error) {
      this.pending.splice(start)
      throw error
    } finally {
      this.depth--
      this.flush()
    }
  }

  publish(update: FeedUpdate | (() => FeedUpdate)): void {
    const cursor = ++this.cursor
    if (!this.subscribers.size) return
    // Skip expensive projections in unattended rooms. Capture them before any later mutation.
    const body = typeof update === 'function' ? update() : update
    const event: RoomEvent = { version: 2, roomId: this.id, streamId: this.streamId, cursor, ...body }
    // A mutable receipt can change again before its event is delivered.
    this.pending.push(structuredClone(event))
    this.flush()
  }

  private flush(): void {
    if (this.depth || this.publishing || !this.pending.length) return
    this.publishing = true
    try {
      // A nested publish appends to the tail and cannot overtake this event.
      for (const event of this.pending) {
        for (const client of this.subscribers) {
          if (event.cursor <= client.after) continue
          client.after = event.cursor
          try { client.listener(structuredClone(event)) } catch { /* Independent subscribers. */ }
        }
      }
    } finally {
      this.pending.length = 0
      this.publishing = false
    }
  }

  close(): void {
    const clients = [...this.subscribers]
    this.subscribers.clear()
    this.pending.length = 0
    for (const client of clients) {
      try { client.connection(false) } catch { /* Finish closing the other subscriptions. */ }
    }
  }
}
