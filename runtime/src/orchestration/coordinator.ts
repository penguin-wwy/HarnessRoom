import { randomUUID } from 'node:crypto'
import type { AgentAdapter, AgentSpec, DispatchResult, ModelInfo } from '../contracts/agent.js'
import type { CoordinatorConfig, OrchestrationView } from '../contracts/orchestration.js'
import type { Room } from '../contracts/room.js'
import { configuredModel, projectModel, reportedModel } from '../contracts/model.js'
import { modelValues } from '../contracts/models.js'
import { bindingOwner } from '../storage/records.js'
import { Acknowledgements } from '../room/acknowledgements.js'
import type { RoomAdapters } from '../room/lane.js'
import type { Grant, Scheduler } from '../room/scheduler.js'
import { decisionPreview } from './output.js'
import { coordinatorInstructions, type Frame } from './prompt.js'
import type { CoordinatorBinding, PlanningState, TurnRecord } from './records.js'
import { reviewView } from './review.js'
import { priorQuestions, withheldMessages } from './turns.js'

interface Host {
  room: Room
  adapters: RoomAdapters
  scheduler: Scheduler
  state: PlanningState
  identityRef?: string
  available(): boolean
  flush(): Promise<void>
  changed(save: boolean): void
  frame(request: TurnRecord): Frame
  finish(request: TurnRecord, frame: Frame, result: DispatchResult, modelInfo?: ModelInfo): void
  idle(): void
}

function spec(room: Room, binding: CoordinatorBinding): AgentSpec {
  const { kind, model, provider, reasoningEffort } = binding.config
  const common = { memberId: binding.id, cwd: binding.cwd ?? room.cwd, model, reasoningEffort, instructions: coordinatorInstructions }
  switch (kind) {
    case 'dsh': return { ...common, kind, roomId: room.id, provider, coordinator: true }
    case 'codex': return {
      ...common, kind, modelProvider: provider, transport: 'app-server',
      permission: 'read-only', approvalPolicy: 'never'
    }
    case 'agy':
    case 'kimi': return { ...common, kind, transport: 'acp', permission: 'reject' }
    case 'mcode': return { ...common, kind, transport: 'acp', permission: 'default' }
  }
}

function owner(config: CoordinatorConfig, identity: string | undefined) {
  return bindingOwner({ handle: 'coordinator', kind: config.kind }, identity)
}

interface Client {
  adapter: AgentAdapter
  acks: Acknowledgements
  stops: Array<() => void>
}

interface Attempt {
  request: TurnRecord
  binding: CoordinatorBinding
  grant: Grant
  modelInfo?: ModelInfo
}

/** One private, lazy conversation. It has no member mailbox or public tool identity. */
export class Coordinator {
  private readonly state: PlanningState
  private client?: Client
  private active?: Attempt
  private retiring?: Promise<void>
  private preview = ''
  private stopped = false
  private delay?: NodeJS.Timeout

  constructor(private readonly host: Host) {
    this.state = host.state
    // Reopening a room must never cause a model call. Preserve the user's hold.
    for (const request of this.state.requests) {
      if (request.state === 'running' || request.state === 'pending') {
        // Do not resume a conversation which may still be running a prior
        // decision. A deliberate retry will reconstruct the authorized input.
        if (request.state === 'running') delete this.state.binding
        request.state = 'interrupted'
        request.error = 'recovery-required'
      }
    }
    // Older rooms may still point at a conversation containing a discarded turn.
    if (this.hasDiscardedRequest()) delete this.state.binding
  }

  private hasDiscardedRequest() {
    const id = this.state.binding?.id
    return !!id && this.state.requests.some(r => r.bindingId === id &&
      ['failed', 'interrupted', 'abandoned', 'awaiting_approval', 'rejected'].includes(r.state))
  }

  private hasUnrelatedQuestion(next: TurnRecord | undefined) {
    const id = this.state.binding?.id
    if (!id || !next) return false
    const questions = this.state.requests.filter(r => r.bindingId === id && r.action === 'ask_user')
    if (!questions.length) return false
    const hidden = withheldMessages(this.state)
    const related = new Set(priorQuestions(this.state.requests, next))
    return questions.some(q => hidden.has(q.messageId) && !related.has(q))
  }

  private next() {
    if (!this.state.enabled || !this.host.available() || this.stopped) return
    return this.state.requests.find(r => r.state === 'pending')
  }

  get running() { return !!(this.active || this.next() || this.delay) }

  view(): Omit<OrchestrationView, 'plans'> {
    const { enabled, config, revision, requests, binding } = this.state
    const error = requests.some(r => r.state === 'failed' || r.state === 'interrupted')
    return {
      enabled, revision, ...(config && { config }),
      ...(binding && { activeConfig: binding.config }),
      status: !enabled ? 'off' : this.active?.request.state === 'running' ? 'running' :
        error ? 'error' : binding?.sessionId ? 'idle' : 'configured',
      ...(this.preview && { preview: this.preview }),
      requests: requests.map(turn => {
        const { id, messageId, createdAt, state, action, responseId, planId, options, error } = turn
        const review = reviewView(turn, requests)
        return { id, messageId, createdAt, state, action, responseId, planId, options, error, ...(review && { review }) }
      })
    }
  }

  /** A change in identity fences the old session. Model-only changes are staged. */
  configure(config: CoordinatorConfig | undefined, interrupt = false) {
    const state = this.state
    if (!state.enabled && config) state.since = this.host.room.nextSeq - 1
    state.config = config
    state.enabled = !!config
    if (!config || interrupt || state.binding && state.binding.owner !== owner(config, this.host.identityRef)) {
      if (this.active?.request.state === 'running') {
        this.active.request.state = 'interrupted'
        this.active.request.error = 'interrupted'
      }
      for (const q of state.requests) if (!config && q.state === 'pending') {
        q.state = 'interrupted'
        q.error = 'coordinator-disabled'
      }
      this.retire()
    } else if (!this.active) this.applyConfig()
  }

  private applyConfig() {
    const { binding, config } = this.state
    if (!binding || !config) return
    if (binding.config.kind !== config.kind || binding.config.provider !== config.provider) {
      this.retire()
      return
    }
    // A rename must reach the next reply without changing the adapter or its selection.
    const previous = binding.config
    binding.config = config
    if (previous.model !== config.model || previous.reasoningEffort !== config.reasoningEffort) {
      binding.modelOverride = true
      this.client?.adapter.stageModel?.(modelValues(config))
    }
  }

  abandonActive(request: TurnRecord) {
    if (this.active?.request === request) this.retire()
  }

  discardConversation(request: TurnRecord) {
    // Filtering room history cannot remove a prompt from the backend conversation.
    // Fence it in the failure checkpoint, then dispose the adapter after commit and ACK.
    if (this.state.binding?.id === request.bindingId) delete this.state.binding
  }

  reject(request: TurnRecord, error: string, interrupted = false) {
    request.state = interrupted ? 'interrupted' : 'failed'
    request.error = error
    this.discardConversation(request)
    this.host.changed(true)
  }

  private retire() {
    const { room, scheduler, adapters } = this.host
    const binding = this.state.binding
    if (binding) scheduler.withdraw(room.id, binding.id)
    this.state.binding = undefined
    this.preview = ''
    clearTimeout(this.delay)
    this.delay = undefined
    const client = this.client
    this.client = undefined
    const prior = this.active
    if (prior) this.active = undefined
    if (client) {
      for (const stop of client.stops) stop()
      client.acks.dispose()
      this.retiring = adapters.remove(client.adapter.memberId).catch(() => { }).finally(() => {
        if (prior) scheduler.release(prior.grant)
        this.retiring = undefined
        this.pump()
        this.host.idle()
      })
    } else if (prior) scheduler.release(prior.grant)
  }

  async dispose() {
    this.stopped = true
    this.retire()
    await this.retiring
  }

  pump() {
    if (this.active || this.retiring || this.stopped || this.delay) return
    // The backend still remembers an unanswered clarification. Only its own
    // answer may continue that conversation before the request is admitted.
    if (this.hasDiscardedRequest() || this.hasUnrelatedQuestion(this.next())) this.retire()
    this.applyConfig()
    if (this.retiring) return
    const request = this.next()
    const config = this.state.config
    if (!request || !config) return
    const { room, scheduler } = this.host
    const binding = this.state.binding ??= {
      id: randomUUID(), config, owner: owner(config, this.host.identityRef),
      first: true, after: this.state.since
    }
    scheduler.offer({
      room: room.id, memberId: binding.id, taskId: request.id, executionId: null, cwd: binding.cwd ?? room.cwd,
      eligible: () => !this.active && this.next() === request && binding === this.state.binding,
      overlap: () => { }, waiting: () => { },
      unavailable: () => {
        request.state = 'failed'
        request.error = 'workspace-unavailable'
        this.host.changed(true)
        this.host.idle()
        queueMicrotask(() => this.pump())
      },
      dispatch: grant => {
        const turn = this.active = { request, binding, grant }
        void this.execute(turn).catch(() => {
          if (this.current(turn)) this.reject(request, 'interrupted', true)
        }).finally(() => {
          if (this.active !== turn) return
          this.active = undefined
          scheduler.release(grant)
          if (this.state.binding !== binding) this.retire()
          this.pump()
          this.host.idle()
        })
      },
    })
  }

  private current(turn: Attempt) {
    return !this.stopped && this.host.available() && this.active === turn && this.state.binding === turn.binding
  }

  private acquire(binding: CoordinatorBinding): Client {
    if (this.client) return this.client
    const { room, adapters } = this.host
    if (binding.owner !== owner(binding.config, this.host.identityRef)) throw new Error('binding-owner-mismatch')
    const adapter = adapters.register(spec(room, binding), binding.sessionId ? {
      memberId: binding.id, kind: binding.config.kind, cwd: binding.cwd ?? room.cwd,
      bindingKey: binding.bindingKey, firstTurnPending: binding.first, sessionId: binding.sessionId,
    } : undefined)
    const acks = adapters.acknowledgements?.(binding.id, () => this.pump()) ?? new Acknowledgements(adapter)
    const client: Client = this.client = { adapter, acks, stops: [] }
    let text = ''
    let execution = ''
    let sequence = 0
    let gap = false
    client.stops.push(adapter.subscribe(event => {
      const turn = this.active
      if (!turn || !this.current(turn) || event.memberId !== binding.id ||
        event.taskId !== turn.request.id || event.executionId !== turn.grant.executionId ||
        turn.request.state !== 'running') return
      if (execution !== event.executionId) {
        text = ''
        sequence = 0
        execution = event.executionId
        gap = false
      }
      if (event.sequence <= sequence) return
      if (event.sequence !== sequence + 1) gap = true
      sequence = event.sequence
      if (event.name === 'model.reported') turn.modelInfo = reportedModel(event.model, event.reasoningEffort)
      if (event.restoredModel) turn.modelInfo = projectModel(event.restoredModel)
      if (event.name !== 'text.replace' && event.name !== 'text.delta') return
      if (event.name === 'text.replace') {
        // A restored snapshot may start halfway through the control block.
        gap = !!event.restoredSnapshot
        text = event.text
      } else if (!gap) text += event.text
      if (text.length > 128_000) gap = true
      const safe = gap ? '' : decisionPreview(text).slice(-4000)
      if (safe !== this.preview) {
        this.preview = safe
        this.host.changed(false)
      }
    }))
    return client
  }

  private async execute(turn: Attempt) {
    const { binding, request, grant } = turn
    request.state = 'running'
    request.bindingId = binding.id
    request.executionId = grant.executionId
    delete request.error
    this.preview = ''
    const frame = this.host.frame(request)
    this.host.changed(true)
    await this.host.flush()
    if (!this.current(turn)) return
    let client: Client | undefined
    let result: DispatchResult
    try {
      client = this.acquire(binding)
      const { adapter } = client
      if (adapter.unavailable) throw new Error('unavailable')
      if (binding.sessionId && adapter.sessionId !== binding.sessionId) {
        await adapter.connect()
        if (adapter.sessionId !== binding.sessionId) throw new Error('resume-failed')
      }
      if (!this.current(turn)) return
      const prefix = binding.config.kind === 'dsh' && binding.first && !adapter.usesSessionInstructions
        ? coordinatorInstructions + '\n\n' : ''
      result = await adapter.execute({
        taskId: request.id, executionId: grant.executionId, input: prefix + frame.input,
        ...(binding.modelOverride && { selection: modelValues(binding.config) })
      })
    } catch {
      result = client ? { status: 'interrupted' } : { status: 'failed', code: 'unavailable' }
    }
    if (!this.current(turn)) return
    const ack = client?.acks.afterCommit(grant.executionId, result)
    if (client) {
      const adapter = client.adapter
      binding.sessionId = adapter.sessionId ?? binding.sessionId
      binding.bindingKey = adapter.bindingKey
      if ('text' in result || adapter.firstPromptPending === false) binding.first = false
    }
    this.preview = ''
    if (result.status === 'busy') {
      request.state = 'pending'
      this.delay = setTimeout(() => { this.delay = undefined; this.pump() }, 250)
      this.host.changed(true)
    } else {
      // Read from this execution's binding. Settings may have changed while the model was responding.
      const modelInfo = result.status === 'completed' ? projectModel(result.modelInfo) ?? turn.modelInfo ??
        projectModel(client?.adapter.modelInfo) ?? configuredModel(binding.config.model, binding.config.reasoningEffort) : undefined
      this.host.finish(request, frame, result, modelInfo)
    }
    await this.host.flush()
    ack?.()
  }
}
