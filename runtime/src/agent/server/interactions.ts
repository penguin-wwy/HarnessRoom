import { randomUUID } from 'node:crypto'
import { interaction, validAnswer, type Interaction, type Prompt, type Decision } from '../../contracts/interactions.js'
import { DEFERRED, type IncomingRequest } from '../transport/json-rpc.js'

type Mapping = {
  card: Interaction
  native: IncomingRequest
  translate: (decision: Decision) => unknown
  fallback: unknown
}

/** Original native handles never leave this execution's worker. */
export class Interactions {
  private readonly entries = new Map<string, Mapping>()
  private closed = false
  private readonly ref: Pick<Interaction, 'memberId' | 'taskId' | 'executionId'>
  private readonly notify: (card: Interaction) => void

  constructor(ref: Pick<Interaction, 'memberId' | 'taskId' | 'executionId'>, notify: (card: Interaction) => void) {
    this.ref = { memberId: ref.memberId, taskId: ref.taskId, executionId: ref.executionId }
    this.notify = notify
  }

  offer(native: IncomingRequest, prompt: Prompt, translate: Mapping['translate'], fallback: unknown): unknown {
    if (this.closed || this.entries.size >= 8 ||
        [...this.entries.values()].some(entry => entry.native.id === native.id)) return fallback
    const parsed = interaction.safeParse({ ...this.ref, ...prompt, interactionId: randomUUID(), openedAt: Date.now(),
      revision: 0, state: 'pending', allowedActions: ['respond'] })
    if (!parsed.success) return fallback
    const card = parsed.data
    this.entries.set(card.interactionId, { card, native, translate, fallback })
    this.notify(card)
    return DEFERRED
  }

  respond(id: string, answer: Decision): 'submitted' | 'unknown' | 'expired' {
    const entry = this.entries.get(id)
    if (!entry || this.closed || entry.card.state !== 'pending' || !validAnswer(entry.card, answer)) return 'expired'
    entry.card = { ...entry.card, revision: 1, state: 'submitting', allowedActions: [] }
    const sent = entry.native.send(entry.translate(answer))
    if (this.entries.get(id) !== entry) return sent ? 'submitted' : 'unknown'
    const state = sent ? 'submitted' : 'unknown'
    this.update(entry, state)
    return state
  }

  private update(entry: Mapping, state: Interaction['state']): void {
    entry.card = { ...entry.card, revision: entry.card.revision + 1, state, allowedActions: [] }
    this.notify(entry.card)
  }

  resolve(id: number | string): void {
    for (const [key, entry] of this.entries) {
      if (entry.native.id !== id) continue
      this.entries.delete(key)
      entry.native.abandon()
      this.update(entry, 'resolved')
      return
    }
  }

  expire(approvalsOnly = false): void {
    if (!approvalsOnly) this.closed = true
    for (const [id, entry] of this.entries) {
      // A local policy change cannot revoke an answer that has already been sent.
      if (approvalsOnly && (entry.card.kind !== 'approval' || entry.card.state !== 'pending')) continue
      this.entries.delete(id)
      if (entry.card.state === 'pending') {
        entry.native.send(entry.fallback)
        this.update(entry, 'expired')
      } else this.update(entry, 'unknown')
    }
  }
}
