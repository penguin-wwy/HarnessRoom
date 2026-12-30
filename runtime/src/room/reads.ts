import type { ReadableMessage } from '../contracts/application.js'
import type { ContextMode, Delivery, Message } from '../contracts/room.js'
import { visibleText } from './context.js'
import { invalid } from './segments.js'

export function validateRange(since: number, limit: number): void {
  if (!Number.isSafeInteger(since) || since < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
    invalid('invalid-history-range')
  }
}

export function readable(
  message: Message, mode: ContextMode, memberId?: string, active?: Delivery,
): ReadableMessage | undefined {
  let text = message.text
  if (memberId !== undefined) {
    // During a turn, reading the trigger must respect this task's group,
    // even if the same member has a second delivery in the same message.
    text = active?.messageId === message.id
      ? message.segments.filter(s => active.segmentIds.includes(s.id) && s.recipients.includes(memberId))
        .map(s => s.text).join('\n')
      : visibleText(mode, memberId, message)
    if (!text) return
  }
  const { id, seq, kind, createdAt, from } = message
  return { id, seq, kind, createdAt, text, from: from.kind === 'member'
    ? { kind: from.kind, id: from.id, handle: from.handle, name: from.name }
    : { kind: from.kind, name: from.name } }
}

interface Waiter {
  memberId?: string
  executionId?: string
  finish: (messages: ReadableMessage[]) => void
  receive: (message: Message) => void
}

/** Waiting only observes committed messages. There is no asynchronous read/subscribe gap. */
export class RoomWaiters {
  private readonly pending = new Set<Waiter>()

  wait(
    memberId: string | undefined, timeoutMs: number, signal: AbortSignal | undefined,
    project: (message: Message) => ReadableMessage | undefined, executionId?: string,
  ): Promise<ReadableMessage[]> {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 600_000) invalid('invalid-wait')
    if (signal?.aborted || !timeoutMs) return Promise.resolve([])
    return new Promise(resolve => {
      const abort = () => waiter.finish([])
      const timer = setTimeout(abort, timeoutMs)
      const waiter: Waiter = {
        memberId, executionId,
        finish: messages => {
          if (!this.pending.delete(waiter)) return
          clearTimeout(timer)
          signal?.removeEventListener('abort', abort)
          resolve(messages)
        },
        receive: message => {
          const view = project(message)
          if (view) waiter.finish([view])
        },
      }
      this.pending.add(waiter)
      signal?.addEventListener('abort', abort, { once: true })
    })
  }

  send(message: Message, audience: 'all' | 'members' | 'owner' = 'all'): void {
    for (const waiter of this.pending) {
      if (audience === 'all' || audience === (waiter.memberId === undefined ? 'owner' : 'members')) waiter.receive(message)
    }
  }

  close(memberId?: string, executionId?: string): void {
    for (const waiter of this.pending) {
      if ((!memberId || waiter.memberId === memberId) && (!executionId || waiter.executionId === executionId)) {
        waiter.finish([])
      }
    }
  }
}
