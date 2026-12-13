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

  constructor(spec: AgentSpec, supervisor: Supervisor) {
    this.spec = specSchema.parse(spec)
    this.memberId = spec.memberId
    this.supervisor = supervisor
  }

  get status(): AdapterStatus { return this.phase }
  get sessionId(): string | undefined { return this.resumeId }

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
    active.sequence = frame.sequence
    if (frame.type === 'task.result') {
      this.unacked.add(frame.executionId)
      this.finish(active, frame.result)
    } else if (!active.cancelling) {
      for (const listener of this.listeners) {
        try {
          listener({ memberId: this.memberId, taskId: frame.taskId, executionId: frame.executionId,
            sequence: frame.sequence, ...frame.update })
        } catch {
          // A UI subscriber cannot take down a shared worker connection.
        }
      }
    }
  }

  private async acquire(): Promise<ServerConnection> {
    const connection = await this.supervisor.acquire(this.spec.kind)
    if (this.phase === 'disposed') throw new Error('Member disposed')
    if (this.connection !== connection) {
      this.unsubscribe?.()
      this.unsubscribe = connection.subscribe(frame => this.observe(frame))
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
      if (response.status === 'rejected') throw new Error(response.code)
      if (!connection.connected || this.phase === 'disposed') throw new Error('Disconnected')
      this.phase = 'ready'
    }).catch(error => {
      if (this.phase !== 'disposed') this.phase = 'disconnected'
      throw error
    }).finally(() => { this.connecting = undefined })
    return this.connecting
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
    const executionId = this.active?.request.executionId
    if (!executionId || !this.connection?.connected) return null
    const response = await this.connection.call({ method: 'task.snapshot', ...this.target, executionId })
    return response.status === 'snapshot' ? response.snapshot : null
  }

  async cancel(taskId: string): Promise<boolean> {
    const active = this.active
    if (!active || active.request.taskId !== taskId) return false
    if (!active.submitted) {
      this.finish(active, { status: 'cancelled' })
      return true
    }
    active.cancelling = true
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
