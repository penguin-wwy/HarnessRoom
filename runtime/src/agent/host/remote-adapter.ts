import type { ModelSelection } from '../../contracts/models.js'
import { observe } from '../observation.js'
import type { InteractionRef, Decision } from '../../contracts/interactions.js'
import type { ConnectionState } from '../../contracts/observation.js'
import { randomUUID } from 'node:crypto'
import type {
  Mode, AdapterBinding, AdapterStatus, AgentAdapter, AgentEvent, RemoteAgentSpec, ExecutionRequest, DispatchResult, ExecutionSnapshot, ModelInfo, ExecutionEvidence,
} from '../../contracts/agent.js'
import { request as requestSchema, type Notice } from '../../contracts/ipc.js'
import type { ServerConnection } from '../transport/node-ipc.js'
import { RetiredIds } from '../retired-ids.js'
import type { Supervisor } from './supervisor.js'
import { acceptsValues, agyMode, approvalPolicy, localEffective, localPermission, PermissionMismatchError, scalarPermission, terminalSandbox,
  type PermissionChange, type PermissionMismatch, type PermissionReceipt } from '../../contracts/permissions.js'
import { resolveRemoteBackend, RemoteConfigurationError } from '../../contracts/configuration.js'
import { RemoteConfiguration } from './configuration.js'

interface Active {
  request: ExecutionRequest
  submitted: boolean
  cancelling: boolean
  sequence: number
  missingThrough?: number
  repairing?: Promise<void>
  resolve: (result: DispatchResult) => void
}

type SessionControl = 'connect' | 'disconnect' | 'reconnect' | 'reset'

interface PendingResult {
  readonly taskId: string
  readonly result: WeakRef<DispatchResult>
  delivered: boolean
}

export class RemoteAdapter implements AgentAdapter {
  readonly memberId: string
  private key: string
  private stagedKey?: string
  private observed?: string
  private observedPolicy?: string
  private observedMode?: RemoteAgentSpec['mode']
  private observedSandbox?: RemoteAgentSpec['terminalSandbox']
  private shared?: boolean
  private configuring = false
  private revision = 0
  private readonly configuration: RemoteConfiguration
  private spec: RemoteAgentSpec
  private desired?: ModelSelection
  private boundSelection?: ModelSelection
  private readonly mode: Mode
  private readonly supervisor: Supervisor
  private readonly listeners = new Set<(event: AgentEvent) => void>()
  private readonly modelListeners = new Set<(model: ModelInfo | undefined) => void>()
  private readonly evidence = new Set<(event: ExecutionEvidence) => void>()
  private readonly bindingListeners = new Set<(mismatch?: PermissionMismatch) => void>()
  private selected?: ModelInfo
  private readonly unacked = new Map<string, PendingResult>()
  private readonly ackResets = new Set<() => void>()
  private readonly retired = new RetiredIds()
  private generation = randomUUID()
  private connection?: ServerConnection
  private unsubscribe?: () => void
  private changing?: { operation: SessionControl; done: Promise<void> }
  private active?: Active
  private phase: AdapterStatus = 'created'
  private resumeId?: string
  private firstTurnPending = true
  private uncertain?: string
  private recovering?: Promise<boolean>
  private latest?: ExecutionSnapshot

  constructor(spec: RemoteAgentSpec, supervisor: Supervisor, prior?: AdapterBinding, configuration = new RemoteConfiguration()) {
    this.configuration = configuration
    const checked = configuration.register(spec, prior)
    this.spec = checked.spec
    this.mode = resolveRemoteBackend({ kind: this.spec.kind, transport: this.spec.transport }).mode
    this.key = checked.bindingKey
    this.memberId = spec.memberId
    this.supervisor = supervisor
    if (prior) {
      if (prior.memberId !== this.memberId || prior.kind !== spec.kind || prior.cwd !== spec.cwd) {
        throw new Error('Member binding mismatch')
      }
      this.resumeId = prior.sessionId
      if (this.resumeId && this.spec.kind === 'kimi' && this.mode === 'persistent') this.shared = prior.kimiWebShared
      this.firstTurnPending = prior.firstTurnPending
      this.uncertain = prior.interruptedExecutionId
      if (this.uncertain) {
        this.retired.add(this.uncertain)
        this.phase = 'interrupted'
      }
    }
  }

  get bindingKey(): string { return this.key }
  get confirmedApprovalPolicy(): string | undefined { return this.observedPolicy }
  get confirmedMode() { return this.observedMode }
  get confirmedTerminalSandbox() { return this.observedSandbox }
  get kimiWebShared(): boolean | undefined { return this.shared }
  get confirmedPermission(): string | undefined { return this.observed }
  get status(): AdapterStatus { return this.phase }
  get connectionState(): ConnectionState {
    if (this.recovering) return 'recovering'
    if (this.phase === 'connecting') return 'connecting'
    if (!this.connection?.connected) return 'disconnected'
    return this.supervisor.unresponsive(this.spec.kind, this.mode) ? 'unresponsive' : 'connected'
  }
  subscribeHealth(listener: () => void): () => void {
    return this.supervisor.subscribeHealth(this.spec.kind, this.mode, listener)
  }
  get sessionId(): string | undefined { return this.resumeId }
  get firstPromptPending(): boolean { return this.firstTurnPending }

  subscribeEvidence(listener: (event: ExecutionEvidence) => void) {
    this.evidence.add(listener)
    return () => this.evidence.delete(listener)
  }

  private report(event: ExecutionEvidence) {
    for (const listener of this.evidence) listener(event)
  }

  subscribeBinding(listener: (mismatch?: PermissionMismatch) => void): () => void {
    this.bindingListeners.add(listener)
    return () => this.bindingListeners.delete(listener)
  }

  private bindingChanged(mismatch?: PermissionMismatch): void {
    for (const listener of this.bindingListeners) {
      try { listener(mismatch) } catch { /* Observers cannot disrupt shared worker IPC. */ }
    }
  }
  get lastSnapshot(): ExecutionSnapshot | undefined { return this.latest && structuredClone(this.latest) }
  get modelInfo(): ModelInfo | undefined { return this.selected && { ...this.selected } }

  subscribeModel(listener: (model: ModelInfo | undefined) => void): () => void {
    this.modelListeners.add(listener)
    return () => this.modelListeners.delete(listener)
  }

  private select(model?: ModelInfo): void {
    this.selected = model
    for (const listener of this.modelListeners) {
      try { listener(this.modelInfo) } catch { /* Isolate host observers. */ }
    }
  }

  private checkAlive(): void {
    if (this.phase === 'disposed') throw new Error('Member disposed')
  }

  subscribe(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private get target() {
    return { memberId: this.memberId, sessionGeneration: this.generation }
  }

  stageModel(selection: ModelSelection): void {
    this.desired = { ...selection }
  }

  private get binding() {
    // Registration stays immutable for one worker generation. Each turn can carry a newer selection.
    const choice = this.boundSelection
    const spec = !choice ? this.spec : { ...this.spec, model: choice.model,
      modelProvider: choice.provider, reasoningEffort: choice.reasoningEffort }
    return { spec, sessionGeneration: this.generation, resumeId: this.resumeId,
      firstTurnPending: this.firstTurnPending }
  }

  private finish(active: Active, result: DispatchResult): void {
    if (this.active !== active) return
    this.active = undefined
    if (this.phase !== 'disposed') {
      // The adapter outlives the worker's own dedupe window. Only an
      // explicit non-admission is safe to resubmit with this identity.
      if (active.submitted && result.status !== 'busy') this.retired.add(active.request.executionId)
      if (this.stagedKey && result.status === 'completed') {
        this.key = this.stagedKey
        this.stagedKey = undefined
      }
      if (result.status === 'interrupted') {
        this.uncertain = active.request.executionId
        // A local timeout can precede the worker's eventual result. Reconcile
        // the original execution before sending any acknowledgement.
        if (active.submitted && this.connection?.connected && !this.unacked.has(this.uncertain)) {
          this.unacked.set(this.uncertain, { taskId: active.request.taskId, result: new WeakRef(result), delivered: false })
        }
      } else this.latest = undefined
      this.phase = result.status === 'interrupted' ? 'interrupted'
        : this.connection?.connected ? 'ready' : 'disconnected'
    }
    active.resolve(result)
  }

  private observe(frame: Notice | null): void {
    if (!frame) {
      this.connection = undefined
      this.unsubscribe = undefined
      this.select()
      this.resetAcks()
      if (this.active?.submitted) this.finish(this.active, { status: 'interrupted' })
      if (!['disposed', 'interrupted'].includes(this.phase)) this.phase = 'disconnected'
      return
    }
    if (frame.memberId !== this.memberId || frame.sessionGeneration !== this.generation) return
    if (frame.type === 'turn.reference') {
      const active = this.active
      if (active?.submitted && active.request.executionId === frame.executionId && active.request.taskId === frame.taskId) {
        this.report({ kind:'located',taskId:frame.taskId,executionId:frame.executionId,turn:frame.turn })
      }
      return
    }
    if (frame.type === 'session.bound') {
      if (this.resumeId && this.resumeId !== frame.sessionId) return
      this.resumeId ??= frame.sessionId
      this.observed = frame.permission
      this.observedPolicy = frame.approvalPolicy
      this.observedMode = frame.mode
      this.observedSandbox = frame.terminalSandbox
      if (this.spec.shareKimiWithWeb && frame.kimiWebShared !== undefined) this.shared = frame.kimiWebShared
      this.bindingChanged()
      return
    }
    if (frame.type === 'session.prompted') {
      if (frame.sessionId === this.resumeId) {
        this.firstTurnPending = false
        this.bindingChanged()
      }
      return
    }
    if (frame.type === 'session.model') {
      if (frame.sessionId === this.resumeId) this.select(frame.modelInfo ?? undefined)
      return
    }
    if (frame.type === 'task.result') {
      const pending = this.unacked.get(frame.executionId)
      if (pending?.taskId === frame.taskId) {
        pending.delivered = true
        return
      }
    }
    const active = this.active
    if (!active || frame.executionId !== active.request.executionId ||
        frame.taskId !== active.request.taskId || frame.sequence <= active.sequence) return
    if (frame.type === 'task.result') {
      this.unacked.set(frame.executionId, { taskId: frame.taskId, result: new WeakRef(frame.result), delivered: true })
      this.finish(active, frame.result)
    } else if (!active.cancelling) {
      if (frame.sequence !== active.sequence + 1) {
        this.repair(active, frame.sequence)
        return
      }
      active.sequence = frame.sequence
      const now = frame.observedAt ?? Date.now()
      const current = this.latest ??= { memberId: this.memberId, taskId: frame.taskId, executionId: frame.executionId,
        status: 'running', sequence: 0, activity: 'initializing', startedAt: now, lastActivityAt: now, preview: '' }
      current.sequence = frame.sequence
      observe(current, frame.update, now)
      this.emit({ memberId: this.memberId, taskId: frame.taskId, executionId: frame.executionId,
        sequence: frame.sequence, observedAt: now, ...frame.update })
    }
  }

  private emit(event: AgentEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event.name === 'text.delta' ? { ...event } : structuredClone(event))
      } catch {
        // A UI subscriber cannot take down a shared worker connection.
      }
    }
  }

  private repair(active: Active, sequence: number): void {
    // Coalesce gaps into a high water mark, never an unbounded delta buffer.
    active.missingThrough = Math.max(active.missingThrough ?? 0, sequence)
    if (active.repairing) return
    const requested = active.missingThrough
    active.repairing = this.snapshot().then(() => {}, () => {}).finally(() => {
      active.repairing = undefined
      const latest = active.missingThrough ?? 0
      if (this.active === active && latest > requested && latest > active.sequence) this.repair(active, latest)
    })
  }

  private async acquire(): Promise<ServerConnection> {
    const generation = this.generation
    if (!this.configuration.current(this.spec.kind)) throw new Error('binding-mismatch')
    const connection = await this.supervisor.acquire(this.spec.kind, this.mode)
    if (!this.configuration.current(this.spec.kind)) throw new Error('binding-mismatch')
    if (this.phase === 'disposed' || this.generation !== generation) throw new Error('Member disposed')
    if (this.connection !== connection) {
      this.boundSelection = this.active ? this.active.request.selection : this.desired
      this.unsubscribe?.()
      this.unsubscribe = connection.subscribe(frame => {
        if (connection === this.connection) this.observe(frame)
      })
      this.connection = connection
    }
    return connection
  }

  /** The member's identity is checked before changing options. A late control
   * response never changes the binding of another worker or session. */
  async applyPermissions(change: PermissionChange): Promise<PermissionReceipt> {
    this.checkAlive()
    const { kind, transport } = this.spec
    const fields = resolveRemoteBackend({ kind, transport }).permissionFields
    const value = scalarPermission(fields, change.values)
    const field = fields[0]!
    const local = localPermission(field, this.spec, change.values)
    if (this.configuring || this.changing || this.recovering || this.uncertain ||
        (this.active && (!local || !this.active.submitted))) throw new Error('Member busy')
    const revision = change.configRevision
    if (!Number.isSafeInteger(revision) || revision <= this.revision) throw new Error('stale-configuration')
    if (!this.configuration.current(kind)) throw new RemoteConfigurationError('binding-mismatch')
    const policy = approvalPolicy(change.values)
    const mode = agyMode(change.values)
    const sandbox = terminalSandbox(change.values)
    const next = this.configuration.register({ ...this.spec, permission: value, approvalPolicy: policy, mode, terminalSandbox: sandbox })
    const generation = this.generation
    this.configuring = true
    try {
      let effective: PermissionReceipt['effective']
      if (local && sandbox !== 'enabled' && (!mode || mode === 'default') && !this.connection?.connected && !this.active) {
        // No client is serving permission requests. The policy will accompany the first binding.
        effective = localEffective(kind, value, sandbox, mode)
      } else {
        const connection = await this.acquire()
        const reply = await connection.call({ method: 'session.configure', ...this.binding,
          configRevision: revision, values: change.values }, 60_000)
        this.checkAlive()
        if (!connection.connected || this.connection !== connection || this.generation !== generation ||
            !this.configuration.current(kind)) throw new Error('confirmation-unavailable')
        if (reply.status === 'rejected' && reply.code === 'permission_mismatch' && reply.permissionMismatch) {
          throw new PermissionMismatchError(reply.permissionMismatch)
        }
        if (reply.status === 'rejected' && ['unsupported', 'rejected', 'invalid_request'].includes(reply.code)) {
          throw new RemoteConfigurationError('unsupported-permission')
        }
        if (reply.status !== 'configured' || reply.memberId !== this.memberId ||
            reply.sessionGeneration !== generation || reply.configRevision !== revision ||
            (reply.sessionId !== undefined && this.resumeId && this.resumeId !== reply.sessionId)) {
          throw new Error('confirmation-unavailable')
        }
        effective = reply.effective
        const expected = value ?? field.defaultValue
        if (this.mode === 'oneshot' ? effective !== null :
          !effective || !acceptsValues(fields, effective) || typeof effective[field.name] !== 'string' ||
            (expected !== undefined && effective[field.name] !== expected) ||
            (kind === 'codex' && effective.approvalPolicy !== (policy ?? 'never')) ||
            (kind === 'agy' && (effective.terminalSandbox !== (sandbox ?? 'default') ||
              effective.mode !== (mode ?? 'default')))) {
          throw new Error('confirmation-unavailable')
        }
        this.resumeId ??= reply.sessionId
      }
      this.spec = next.spec
      if (this.mode === 'oneshot') this.stagedKey = next.bindingKey
      else this.key = next.bindingKey
      this.revision = revision
      const confirmed = effective?.[field.name]
      this.observedPolicy = typeof effective?.approvalPolicy === 'string' ? effective.approvalPolicy : undefined
      this.observedMode = effective ? agyMode(effective) : undefined
      this.observedSandbox = effective ? terminalSandbox(effective) : undefined
      this.observed = typeof confirmed === 'string' ? confirmed : undefined
      return { memberId: this.memberId, configRevision: revision, effective }
    } finally {
      this.configuring = false
    }
  }

  connect(): Promise<void> { return this.change('connect') }
  disconnect(): Promise<void> { return this.change('disconnect') }
  reconnect(): Promise<void> { return this.change('reconnect') }
  reset(): Promise<void> { return this.change('reset') }

  private change(operation: SessionControl): Promise<void> {
    if (operation !== 'disconnect' && !this.configuration.current(this.spec.kind)) {
      return Promise.reject(new Error('binding-mismatch'))
    }
    if (this.phase === 'disposed' || (this.phase === 'interrupted' && operation !== 'reset')) {
      return Promise.reject(new Error(this.phase))
    }
    if (this.changing?.operation === operation) return this.changing.done
    if (this.active || this.changing || this.recovering || this.configuring) return Promise.reject(new Error('Member busy'))
    const done = this.transition(operation).finally(() => { this.changing = undefined })
    this.changing = { operation, done }
    return done
  }

  private async transition(operation: SessionControl): Promise<void> {
    if (operation !== 'connect') {
      const connection = this.connection
      if (connection?.connected) {
        const response = await connection.call({ method: 'session.dispose', ...this.target })
        if (response.status !== 'ok') throw new Error('Session cleanup unconfirmed')
      }
      if (this.phase === 'disposed') throw new Error('Member disposed')
      this.unsubscribe?.()
      this.unsubscribe = undefined
      this.connection = undefined
      this.resetAcks()
      this.generation = randomUUID()
      this.select()
      if (operation === 'reset') {
        this.resumeId = undefined
        this.shared = undefined
        this.observed = undefined
        this.observedPolicy = undefined
        this.observedMode = undefined
        this.observedSandbox = undefined
        this.firstTurnPending = true
        this.uncertain = undefined
        this.latest = undefined
        this.bindingChanged()
      }
      this.phase = 'disconnected'
      // A new Codex thread binds its provider immediately. Leave the choice open until the next use.
      if (operation === 'disconnect' || (operation === 'reset' && this.spec.kind === 'codex')) return
    }
    this.phase = 'connecting'
    try {
      const connection = await this.acquire()
      this.checkAlive()
      const response = await connection.call({ method: 'session.ensure', ...this.binding }, 60_000)
      if (response.status === 'rejected' && response.code === 'permission_mismatch' && response.permissionMismatch) {
        this.bindingChanged(response.permissionMismatch)
        throw new PermissionMismatchError(response.permissionMismatch)
      }
      if (response.status !== 'ok') throw new Error(response.status === 'rejected' ? response.code : 'unavailable')
      if (!connection.connected || this.status === 'disposed' || (this.mode === 'persistent' && !this.resumeId)) throw new Error('Disconnected')
      this.phase = 'ready'
    } catch (error) {
      if (this.status !== 'disposed') this.phase = 'disconnected'
      throw error
    }
  }

  recover(): Promise<boolean> {
    if (this.recovering) return this.recovering
    const executionId = this.uncertain
    const resumeId = this.resumeId
    if (this.mode === 'oneshot' || this.configuring || this.changing || this.phase !== 'interrupted' || !executionId || !resumeId) return Promise.resolve(false)
    this.recovering = this.acquire().then(async connection => {
      if (this.status !== 'interrupted') return false
      const response = await connection.call({ method: 'session.recover', ...this.binding, resumeId, executionId }, 60_000)
      if (!connection.connected || this.phase !== 'interrupted' ||
          this.uncertain !== executionId || this.resumeId !== resumeId) return false
      if (response.status === 'rejected' && response.code === 'permission_mismatch' && response.permissionMismatch) {
        this.bindingChanged(response.permissionMismatch)
      }
      if (response.status !== 'ok') return false
      this.phase = 'ready'
      this.uncertain = undefined
      this.latest = undefined
      return true
    }).catch(() => false).finally(() => { this.recovering = undefined })
    return this.recovering
  }

  async execute(input: ExecutionRequest): Promise<DispatchResult> {
    if (this.phase === 'disposed') return { status: 'failed', code: 'disposed' }
    if (this.phase === 'interrupted') return { status: 'interrupted' }
    if (!this.configuration.current(this.spec.kind)) return { status: 'failed', code: 'resume_failed' }
    if (this.active || this.changing || this.recovering || this.configuring) return { status: 'failed', code: 'busy' }
    const request = requestSchema.parse(input)
    if (this.unacked.has(request.executionId) || this.retired.has(request.executionId)) {
      return { status: 'failed', code: 'invalid_request' }
    }
    this.phase = 'connecting'
    return new Promise(resolve => {
      const active: Active = { request, submitted: false, cancelling: false, sequence: 0, resolve }
      this.active = active
      void this.submit(active)
    })
  }

  private async submit(active: Active): Promise<void> {
    try {
      const connection = await this.acquire()
      if (this.active !== active) return
      const { taskId, executionId } = active.request
      this.report({ kind:'route', taskId, executionId, serverGeneration: connection.generation, sessionGeneration: this.generation })
      active.submitted = true
      this.phase = 'running'
      const response = await connection.call({ method: 'task.execute', ...this.binding, request: active.request })
      if (this.active !== active) return
      if (response.status === 'accepted') this.report({ kind:'accepted', taskId, executionId })
      else if (response.status === 'busy') this.finish(active, { status: 'busy' })
      else if (response.status === 'rejected') this.finish(active, { ...response, status: 'failed' })
      else this.finish(active, { status: 'interrupted' })
    } catch {
      if (this.active !== active) return
      if (active.submitted && this.connection?.connected) {
        // Lost acceptance: only query the original execution, never resubmit.
        const snapshot = await this.snapshot().catch(() => null)
        if (snapshot?.taskId === active.request.taskId && snapshot.executionId === active.request.executionId) return
      }
      this.finish(active, active.submitted ? { status: 'interrupted' } : { status: 'failed', code: 'unavailable' })
    }
  }

  async snapshot(): Promise<ExecutionSnapshot | null> {
    const active = this.active
    if (!active || !this.connection?.connected) return null
    const { taskId, executionId } = active.request
    const response = await this.connection.call({ method: 'task.snapshot', ...this.target, executionId })
    if (this.active !== active || response.status !== 'snapshot' || !response.snapshot) return null
    const snapshot = response.snapshot
    if (snapshot.taskId !== taskId || snapshot.executionId !== executionId || snapshot.memberId !== this.memberId) return null
    // A settled snapshot causes the worker to resend the authoritative result.
    // Do not advance past that result if the two frames arrive out of order.
    if (snapshot.status !== 'settled' && snapshot.sequence >= active.sequence) {
      const changed = snapshot.sequence > active.sequence
      active.sequence = snapshot.sequence
      this.latest = structuredClone(snapshot)
      if (changed && !active.cancelling) {
        this.emit({ name: 'text.replace', memberId: this.memberId, taskId, executionId,
          sequence: snapshot.sequence, text: snapshot.preview, restoredModel: snapshot.modelInfo,
          observedAt: snapshot.lastActivityAt, restoredSnapshot: snapshot })
      }
    }
    return snapshot
  }

  async respond(input: InteractionRef & { answer: Decision }): Promise<'submitted' | 'unknown' | 'expired'> {
    const current = this.active
    const connection = this.connection
    if (!current?.submitted || current.cancelling || !connection?.connected || input.memberId !== this.memberId ||
        current.request.taskId !== input.taskId || current.request.executionId !== input.executionId ||
        !this.configuration.current(this.spec.kind)) return 'expired'
    try {
      const response = await connection.call({ method: 'interaction.respond', ...this.target, taskId: input.taskId,
        executionId: input.executionId, interactionId: input.interactionId, answer: input.answer })
      if (this.connection !== connection || current !== this.active) return 'unknown'
      return response.status === 'interaction' ? response.state : 'unknown'
    } catch { return 'unknown' }
  }

  async cancel(taskId: string): Promise<boolean> {
    const active = this.active
    if (!active || active.request.taskId !== taskId) return false
    if (!active.submitted) {
      this.finish(active, { status: 'cancelled' })
      return true
    }
    active.cancelling = true
    if (this.latest) this.latest.status = 'cancelling'
    this.phase = 'cancelling'
    try {
      const response = await this.connection?.call({ method: 'task.cancel', ...this.target,
        executionId: active.request.executionId })
      return response?.status === 'ok'
    } catch {
      this.finish(active, { status: 'interrupted' })
      return false
    }
  }

  requiresAck(executionId: string, result?: DispatchResult): boolean {
    const pending = this.unacked.get(executionId)
    return !!pending && (!result || pending.result.deref() === result)
  }

  subscribeAckReset(listener: () => void): () => void {
    this.ackResets.add(listener)
    return () => this.ackResets.delete(listener)
  }

  private resetAcks(): void {
    for (const [executionId, pending] of this.unacked) {
      this.report({ kind: 'ack', taskId: pending.taskId, executionId, status: 'detached' })
    }
    this.unacked.clear()
    for (const listener of this.ackResets) {
      try { listener() } catch { /* Keep invalidating the remaining observers. */ }
    }
  }

  async ack(executionId: string): Promise<void> {
    const pending = this.unacked.get(executionId)
    const connection = this.connection
    if (!pending || !connection?.connected) return
    const target = this.target
    if (!pending.delivered) {
      const state = await connection.call({ method: 'task.snapshot', ...target, executionId })
      if (pending !== this.unacked.get(executionId)) return
      if (state.status !== 'snapshot') throw new Error('ACK not confirmed')
      if (!state.snapshot) {
        this.unacked.delete(executionId)
        this.report({kind:'ack',taskId:pending.taskId,executionId,status:'detached'})
        return
      }
      if (state.snapshot.memberId !== this.memberId || state.snapshot.taskId !== pending.taskId ||
          state.snapshot.executionId !== executionId || state.snapshot.status !== 'settled') {
        throw new Error('ACK not confirmed')
      }
      pending.delivered = true
    }
    const response = await connection.call({ method: 'task.ack', ...target, executionId })
    if (response.status !== 'ok') throw new Error('ACK not confirmed')
    if (this.unacked.get(executionId) === pending) {
      this.unacked.delete(executionId)
      this.report({kind:'ack',taskId:pending.taskId,executionId,status:'confirmed'})
    }
  }

  async dispose(): Promise<void> {
    if (this.phase === 'disposed') return
    this.phase = 'disposed'
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.listeners.clear()
    this.modelListeners.clear()
    this.bindingListeners.clear()
    this.selected = undefined
    this.resetAcks()
    this.ackResets.clear()
    this.evidence.clear()
    if (this.active) this.finish(this.active, { status: 'cancelled' })
    if (this.connection?.connected) {
      const response = await this.connection.call({ method: 'session.dispose', ...this.target })
      if (response.status !== 'ok') throw new Error('Session cleanup unconfirmed')
    }
    this.connection = undefined
    this.resumeId = undefined
    this.latest = undefined
  }
}
