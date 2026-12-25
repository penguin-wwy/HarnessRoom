import { createHash, randomUUID } from 'node:crypto'
import type { ExecutionResult } from '../contracts/agent.js'
import type { Interaction } from '../contracts/interactions.js'
import type { CardWrite, EventRef, JournalBatch, Phase, Receipt, RoomJournalState, StoredTask } from '../contracts/journal.js'
import type { HistoryKind } from '../contracts/history.js'
import type { Message, SegmentInput } from '../contracts/room.js'
import type { Job } from './lane.js'
import { invalid } from './segments.js'

export function operationKey(actor: string, request: string, inputs: SegmentInput[], singleRound = false) {
  if (typeof request !== 'string' || !request.trim() || request.length > 256) invalid('invalid-request')
  if (!Array.isArray(inputs)) invalid('invalid-message')
  // Preserve the digest of existing sends when the option is off.
  const body = inputs.map(s => [s?.to, s?.text])
  const digest = createHash('sha256').update(JSON.stringify(singleRound ? { singleRound, body } : body)).digest('hex')
  return { actor, request, digest }
}

/** A journal accumulates the durable part of one room mutation. No prompts, partials or answer bodies. */
export class RoomJournal {
  readonly owner = randomUUID()
  private readonly receipts = new Map<string, Receipt>()
  private readonly queued = new Map<string, StoredTask>()
  private readonly budgets = new Map<string, number>()
  private lastTicket = 0
  private batch = this.empty()

  constructor(state?: RoomJournalState) {
    for (const receipt of state?.receipts ?? []) this.receipts.set(JSON.stringify([receipt.actor, receipt.request]), receipt)
    for (const row of state?.tasks ?? []) this.lastTicket = Math.max(this.lastTicket, row.ticket)
  }

  private empty(): JournalBatch {
    return { owner: this.owner, messages: [], tasks: [], budget: [], executions: [],
      receipts: [], events: [], cards: [], acks: [] }
  }

  receipt(actor: string, request: string, digest?: string) {
    const prior = this.receipts.get(JSON.stringify([actor, request]))
    if (prior && digest !== undefined && prior.digest !== digest) invalid('request-conflict')
    return prior?.msg
  }

  message(message: Message, origin: JournalBatch['messages'][number]['origin'], root: string, key?: Omit<Receipt, 'msg'>) {
    const { id: msg, source, from } = message
    this.batch.messages.push({ id: msg, origin })
    if (key) {
      const receipt = { ...key, msg }
      this.batch.receipts.push(receipt)
      this.receipts.set(JSON.stringify([key.actor, key.request]), receipt)
    }
    this.event(`message.${origin}`, { msg, root, task: source?.taskId, execution: source?.executionId,
      member: from.kind === 'member' ? from.id : undefined })
  }

  budget(root: string, remaining: number) {
    this.budgets.set(root, remaining)
  }

  ref(job: Job): EventRef {
    const d = job.delivery
    return { task: d.id, member: d.memberId, msg: d.messageId, execution: d.executionId ?? undefined,
      root: job.budget.rootMessageId }
  }

  event(kind: HistoryKind, ref: EventRef) {
    this.batch.events.push({ ...ref, kind, recorded: new Date().toISOString() })
  }

  task(job: Job, kind?: HistoryKind, enqueue = false) {
    if (enqueue || !job.ticket) job.ticket = ++this.lastTicket
    const root = job.budget.rootMessageId
    if (root) this.budgets.set(root, job.budget.remaining)
    if (kind) this.event(kind, this.ref(job))
    this.queued.set(job.delivery.id, {
      assignment: job.assignment && structuredClone(job.assignment),
      delivery: { ...job.delivery, partial: '' }, root, revision: job.revision, ticket: job.ticket,
      attempts: job.attempts.slice(), phase: job.phase, retiredInput: job.retiredInput,
      after: job.after, historyPolicy: job.historyPolicy, peerIds: job.peerIds, needsPeers: job.needsPeers,
    })
  }

  locate(job: Job) {
    if (job.phase !== 'intent' && job.phase !== 'accepted') return
    this.phase(job, job.phase, undefined, false, true)
  }

  phase(job: Job, phase: Phase, result?: ExecutionResult, needsAck?: boolean, location = false) {
    const d = job.delivery
    // Re-entering prepared after a restart retains the execution but needs a fresh grant and owner.
    if (!d.executionId || job.phase === phase && phase !== 'prepared' && !result && !location) return
    job.phase = phase
    const execution = d.executionId
    const signature = result && createHash('sha256').update(JSON.stringify([
      result.status, 'text' in result ? result.text : null, 'code' in result ? result.code : null,
      'reason' in result ? result.reason : null,
    ])).digest('hex')
    this.batch.executions.push({ execution, member: d.memberId, task: d.id,
      phase, attempt: job.attempts.length + (job.attempts.at(-1)?.executionId === execution ? 0 : 1),
      started: d.startedAt, ended: d.completedAt, admission: job.admission,
      outcome: result?.status, signature, needsAck, workspaceUnavailable: d.error === 'workspace_unavailable', ...job.route })
    this.task(job)
    const action = location ? 'located' : phase === 'settled' ? result!.status : phase
    this.event(`execution.${action}`, this.ref(job))
  }

  card(job: Job, card: Interaction, decision?: CardWrite['decision']) {
    const { kind, state, interactionId, executionId, revision } = card
    if (card.taskId !== job.delivery.id || executionId !== job.delivery.executionId ||
        card.memberId !== job.delivery.memberId) return
    const known = job.cardRevisions ??= new Map()
    if (revision <= (known.get(interactionId) ?? -1)) return
    known.set(interactionId, revision)
    const event = state === 'pending' ? kind : state === 'submitting' ? decision : state
    if (!event) return
    this.batch.cards.push({ kind, state, interactionId, executionId, revision, decision })
    this.event(`interaction.${event}`, { ...this.ref(job), interaction: interactionId })
  }

  expireCards(job: Job) {
    for (const card of job.observation?.interactions ?? []) {
      if (card.state === 'expired' || card.state === 'resolved' || card.state === 'unknown') continue
      this.card(job, { ...card, state: card.state === 'pending' ? 'expired' : 'unknown', revision: card.revision + 1 })
    }
    job.cardRevisions = undefined
  }

  ack(execution: string, status: 'confirmed' | 'detached') {
    this.batch.acks.push({ execution, status })
  }

  take(): JournalBatch {
    const batch = this.batch
    batch.tasks = [...this.queued.values()]
    batch.budget = [...this.budgets].map(([root, remaining]) => ({ root, remaining }))
    this.queued.clear()
    this.budgets.clear()
    this.batch = this.empty()
    return batch
  }
}
