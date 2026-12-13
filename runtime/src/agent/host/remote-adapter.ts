import { randomUUID } from 'node:crypto'
import type {
  AdapterStatus, AgentAdapter, AgentEvent, AgentSpec, ExecutionRequest, DispatchResult, ExecutionSnapshot,
} from '../../contracts/agent.js'
import { request as requestSchema, spec as specSchema, type Notice } from '../../contracts/ipc.js'
import type { ServerConnection } from '../transport/node-ipc.js'
import type { Supervisor } from './supervisor.js'

interface Active {
  request: ExecutionRequest
  submitted: boolean
  cancelling: boolean
  sequence: number
  missingThrough?: number
  repairing?: Promise<void>
  resolve: (result: DispatchResult) => void
}

export class RemoteAdapter implements AgentAdapter {
  readonly memberId: string
  private readonly spec: AgentSpec
  private readonly supervisor: Supervisor
  private readonly listeners = new Set<(event: AgentEvent) => void>()
  private readonly unacked = new Set<string>()
  private readonly generation = randomUUID()
  private connection?: ServerConnection
  private unsubscribe?: () => void
  private connecting?: Promise<void>
  private active?: Active
  private phase: AdapterStatus = 'created'
  private resumeId?: string
  private uncertain?: string
  private recovering?: Promise<boolean>
  private latest?: ExecutionSnapshot

  constructor(spec: AgentSpec, supervisor: Supervisor) {
    this.spec = specSchema.parse(spec)
    this.memberId = spec.memberId
    this.supervisor = supervisor
  }

  get status(): AdapterStatus { return this.phase }
  get sessionId(): string | undefined { return this.resumeId }
  get lastSnapshot(): ExecutionSnapshot | undefined { return this.latest && { ...this.latest } }

  subscribe(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private get target() {
    return { memberId: this.memberId, sessionGeneration: this.generation }
  }

  private get binding() {
    return { spec: this.spec, sessionGeneration: this.generation, resumeId: this.resumeId }
  }

  private finish(active: Active, result: DispatchResult): void {
    if (this.active !== active) return
    this.active = undefined
    if (this.phase !== 'disposed') {
      if (result.status === 'interrupted') {
        this.uncertain = active.request.executionId
        // A local control timeout can precede the worker's eventual result.
        // The room ACK will then get busy until that result is available.
        if (active.submitted && this.connection?.connected) this.unacked.add(this.uncertain)
      } else this.latest = undefined
      this.phase = result.status === 'interrupted' ? 'interrupted'
        : this.connection?.connected ? 'ready' : 'disconnected'
    }
    active.resolve(result)
  }

  private observe(frame: Notice | null): void {
    if (!frame) {
      this.connection = undefined
      this.unacked.clear()
      if (this.active?.submitted) this.finish(this.active, { status: 'interrupted' })
      if (!['disposed', 'interrupted'].includes(this.phase)) this.phase = 'disconnected'
      return
    }
    if (frame.memberId !== this.memberId || frame.sessionGeneration !== this.generation) return
    if (frame.type === 'session.bound') {
      this.resumeId = frame.sessionId
      return
    }
    const active = this.active
    if (!active || frame.executionId !== active.request.executionId ||
        frame.taskId !== active.request.taskId || frame.sequence <= active.sequence) return
    if (frame.type === 'task.result') {
      this.unacked.add(frame.executionId)
      this.finish(active, frame.result)
    } else if (!active.cancelling) {
      if (frame.sequence !== active.sequence + 1) {
        this.repair(active, frame.sequence)
        return
      }
      active.sequence = frame.sequence
      const now = Date.now()
      const current = this.latest ??= { memberId: this.memberId, taskId: frame.taskId, executionId: frame.executionId,
        status: 'running', sequence: 0, activity: 'initializing', startedAt: now, lastActivityAt: now, preview: '' }
      current.sequence = frame.sequence
      current.lastActivityAt = now
      const update = frame.update
      if (update.name === 'activity.changed') current.activity = update.activity
      if (update.name === 'text.delta') current.preview = (current.preview + update.text).slice(-4000)
      if (update.name === 'text.replace') current.preview = update.text.slice(-4000)
      this.emit({ memberId: this.memberId, taskId: frame.taskId, executionId: frame.executionId,
        sequence: frame.sequence, ...update })
    }
  }

  private emit(event: AgentEvent): void {
    for (const listener of this.listeners) {
      try {
        listener({ ...event })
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
    const connection = await this.supervisor.acquire(this.spec.kind)
    if (this.phase === 'disposed') throw new Error('Member disposed')
    if (this.connection !== connection) {
      this.unsubscribe?.()
      this.unsubscribe = connection.subscribe(frame => {
        if (connection === this.connection) this.observe(frame)
      })
      this.connection = connection
    }
    return connection
  }

  async connect(): Promise<void> {
    if (this.phase === 'disposed' || this.phase === 'interrupted') throw new Error(this.phase)
    if (this.active) throw new Error('Member busy')
    if (this.connecting) return this.connecting
    this.phase = 'connecting'
    this.connecting = this.acquire().then(async connection => {
      const response = await connection.call({ method: 'session.ensure', ...this.binding }, 60_000)
      if (response.status !== 'ok') throw new Error(response.status === 'rejected' ? response.code : 'unavailable')
      if (!connection.connected || this.phase === 'disposed') throw new Error('Disconnected')
      this.phase = 'ready'
    }).catch(error => {
      if (this.phase !== 'disposed') this.phase = 'disconnected'
      throw error
    }).finally(() => { this.connecting = undefined })
    return this.connecting
  }

  recover(): Promise<boolean> {
    if (this.recovering) return this.recovering
    const executionId = this.uncertain
    const resumeId = this.resumeId
    if (this.phase !== 'interrupted' || !executionId || !resumeId) return Promise.resolve(false)
    this.recovering = this.acquire().then(async connection => {
      const response = await connection.call({ method: 'session.recover', ...this.binding, resumeId, executionId }, 60_000)
      if (response.status !== 'ok' || !connection.connected || this.phase !== 'interrupted' ||
          this.uncertain !== executionId || this.resumeId !== resumeId) return false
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
    if (this.active || this.connecting) return { status: 'failed', code: 'busy' }
    const request = requestSchema.parse(input)
    if (this.unacked.has(request.executionId)) return { status: 'failed', code: 'invalid_request' }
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
      active.submitted = true
      this.phase = 'running'
      const response = await connection.call({ method: 'task.execute', ...this.binding, request: active.request })
      if (response.status === 'busy') this.finish(active, { status: 'busy' })
      else if (response.status === 'rejected') this.finish(active, { status: 'failed', code: response.code })
      else if (response.status !== 'accepted') this.finish(active, { status: 'interrupted' })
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
      this.latest = { ...snapshot }
      if (changed && !active.cancelling) {
        this.emit({ name: 'text.replace', memberId: this.memberId, taskId, executionId,
          sequence: snapshot.sequence, text: snapshot.preview })
      }
    }
    return snapshot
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

  async ack(executionId: string): Promise<void> {
    if (!this.unacked.has(executionId) || !this.connection?.connected) return
    const response = await this.connection.call({ method: 'task.ack', ...this.target, executionId })
    if (response.status !== 'ok') throw new Error('ACK not confirmed')
    this.unacked.delete(executionId)
  }

  async dispose(): Promise<void> {
    if (this.phase === 'disposed') return
    this.phase = 'disposed'
    this.unsubscribe?.()
    this.listeners.clear()
    this.unacked.clear()
    if (this.active) this.finish(this.active, { status: 'cancelled' })
    if (this.connection?.connected) {
      await this.connection.call({ method: 'session.dispose', ...this.target })
    }
  }
}
