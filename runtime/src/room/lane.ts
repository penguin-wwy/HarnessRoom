import type { AdapterBinding, AgentAdapter, AgentEvent, ExecutionEvidence, AgentSpec, ExecutionSnapshot, ModelInfo } from '../contracts/agent.js'
import type { Delivery, Member, MemberControl, MemberOptions, MemberSession, Message, Room, TaskAttempt } from '../contracts/room.js'
import type { StoredMember } from '../contracts/storage.js'
import type { HistoryPolicy } from '../contracts/history-policy.js'
import { modelValues, type ModelSettings } from '../contracts/models.js'
import { configuredModel, projectModel } from '../contracts/model.js'
import { bindingOwner } from '../storage/records.js'
import { MemberPolicy } from './permissions.js'
import { Acknowledgements } from './acknowledgements.js'
import type { Phase } from '../contracts/journal.js'
import type { Grant, Capacity, Workload } from './scheduler.js'
import { instructions, ROOM_INSTRUCTION_VERSION } from './context.js'
import { invalid } from './segments.js'
import type { Assignment } from '../orchestration/records.js'

export interface RoomAdapters {
  register(spec: AgentSpec, binding?: AdapterBinding): AgentAdapter
  acknowledgements?(memberId: string, wake?: () => void): Acknowledgements
  remove(memberId: string): Promise<void>
}

export interface Job {
  assignment?: Assignment
  toolMessages?: Message[]
  revision: number
  ticket?: number
  awaitingReview?: boolean
  needsPeers?: boolean
  admission?: string
  phase?: Phase
  after?: number
  historyPolicy?: HistoryPolicy
  route?: { serverGeneration?: string; sessionGeneration?: string; nativeTurn?: string }
  capacity?: Capacity
  workload?: Workload
  retiredInput?: boolean
  lastControl?: string
  sequence?: number
  observation?: ExecutionSnapshot
  decisions?: Map<string, string>
  cardRevisions?: Map<string, number>
  lastReportedAt?: number
  historical?: boolean
  peerIds?: string[]
  delivery: Delivery
  trigger: Message
  budget: { remaining: number; rootMessageId?: string }
  cancelling: boolean
  input?: string
  busyDelay?: number
  attempts: TaskAttempt[]
  uncertain?: boolean
  selection?: ModelInfo
  configured?: ModelInfo
  modelRevision?: number
}

interface LaneOptions {
  room: Room
  member: Member
  config: MemberOptions
  prior?: StoredMember
  identityRef?: string
  shareKimiWithWeb?: boolean
  adapters: RoomAdapters
  current: (lane: MemberLane) => boolean
  preview: (event: AgentEvent) => void
  evidence: (event: ExecutionEvidence) => void
  model: (lane: MemberLane) => void
  policy: (lane: MemberLane) => void
  health: (lane: MemberLane) => void
  checkpoint: () => void
  wake: (lane: MemberLane) => void
}

/** One member's transport, binding, resume fence and queue share a lifetime. */
export class MemberLane {
  readonly member: Member
  revision = 0
  grant?: Grant
  lastControl?: string
  readonly retryCandidates = new Set<Job>()
  readonly policy: MemberPolicy
  applying?: Promise<void>
  readonly adapter: AgentAdapter
  readonly options: MemberOptions
  configured?: ModelInfo
  modelRevision: number
  readonly acks: Acknowledgements
  readonly queue: Job[] = []
  private readonly owner: string
  private readonly cwd: string
  private readonly adapters: RoomAdapters
  private readonly stops: Array<() => void> = []
  private closing?: Promise<void>
  selected?: ModelInfo
  priorSession?: string
  firstTurnPending: boolean
  fork?: StoredMember['fork']
  instructionVersion: number
  peerIds?: string[]
  after: number
  running?: Job
  blocked?: Job
  paused: boolean
  retired = false
  stopping = false
  settling?: Promise<void>
  control?: MemberControl
  wake?: NodeJS.Timeout

  constructor(hooks: LaneOptions) {
    const { member, config, prior, room, adapters } = hooks
    this.member = member
    this.options = config
    this.modelRevision = prior?.modelRevision ?? 0
    this.adapters = adapters
    this.cwd = config.cwd ?? room.cwd
    this.owner = bindingOwner(config, hooks.identityRef)
    if (prior?.binding && (prior.binding.owner !== this.owner || prior.binding.roomId !== room.id)) {
      invalid('binding-owner-mismatch')
    }
    this.after = prior?.lastSeq ?? 0
    this.paused = prior?.paused ?? false
    this.priorSession = prior?.binding?.sessionId
    this.firstTurnPending = prior?.binding?.firstTurnPending ?? true
    this.fork = prior?.fork
    // Codex binds developer instructions at thread/start, even before the first task.
    // Other adapters still get the complete current template on a pending first prompt.
    const initialized = !!this.priorSession && (!this.firstTurnPending ||
      (config.kind === 'codex' && config.transport !== 'cli'))
    this.instructionVersion = initialized
      ? prior?.instructionVersion ?? (prior?.explicitDelegation ? 1 : 0) : ROOM_INSTRUCTION_VERSION
    this.peerIds = initialized && this.instructionVersion >= ROOM_INSTRUCTION_VERSION ? prior?.peerIds : undefined
    const common = { memberId: member.id, cwd: this.cwd, model: config.model || undefined,
      ...(config.reasoningEffort && { reasoningEffort: config.reasoningEffort }),
      instructions: instructions(room.name, member) }
    const spec: AgentSpec = config.kind === 'dsh'
      ? { ...common, kind: config.kind, roomId: room.id, provider: config.provider,
          preset: config.preset, permission: config.permission }
      : { ...common, kind: config.kind, transport: config.transport, ...(config.provider && { modelProvider: config.provider }), profileRef: config.profileRef, permission: config.permission,
          ...(config.kind === 'kimi' && config.transport !== 'cli' && hooks.shareKimiWithWeb === true &&
            { shareKimiWithWeb: true as const }),
          approvalPolicy: config.approvalPolicy, mode: config.mode, terminalSandbox: config.terminalSandbox, interactions: config.interactions }
    const binding = prior?.binding && config.kind === 'dsh' && this.fork && 'kind' in this.fork && this.fork.kind === 'dsh'
      ? { ...prior.binding, nativeFork: this.fork } : prior?.binding
    const adapter = this.adapter = adapters.register(spec, binding)
    this.policy = new MemberPolicy(member, config, adapter, prior?.permissions)
    const wake = () => hooks.wake(this)
    try {
      this.acks = adapters.acknowledgements?.(member.id, wake) ?? new Acknowledgements(adapter, wake)
    } catch {
      void adapters.remove(member.id).catch(() => {})
      invalid('member-initialization-failed')
    }
    this.configured = configuredModel(config.model, config.reasoningEffort)
    try {
      if (config.permission !== undefined) member.adapter.permission = config.permission
      if (adapter.unavailable) {
        member.status = 'error'
        member.lastError = adapter.unavailable
      }
      this.selected = projectModel(adapter.modelInfo)
      if (adapter.kimiWebShared !== undefined) member.kimiWebShared = adapter.kimiWebShared
      member.modelInfo = this.selected ?? this.configured ?? null
      if (this.configured) member.adapter.model = this.configured.model
      if (config.provider) member.adapter.provider = config.provider
      if (adapter.subscribeEvidence) this.stops.push(adapter.subscribeEvidence(event => {
        if (hooks.current(this)) hooks.evidence(event)
      }))
      this.stops.push(adapter.subscribe(event => {
        if (event.memberId === member.id && hooks.current(this)) hooks.preview(event)
      }))
      if (adapter.subscribeHealth) this.stops.push(adapter.subscribeHealth(() => {
        if (hooks.current(this)) hooks.health(this)
      }))
      if (adapter.subscribeModel) this.stops.push(adapter.subscribeModel(info => {
        if (!hooks.current(this)) return
        this.selected = projectModel(info)
        if (!this.running?.selection) hooks.model(this)
      }))
      if (adapter.subscribeBinding) this.stops.push(adapter.subscribeBinding(mismatch => {
        if (!hooks.current(this)) return
        if (!this.priorSession || this.control === 'reset') this.priorSession = adapter.sessionId
        const changed = member.kimiWebShared !== adapter.kimiWebShared
        if (adapter.kimiWebShared === undefined) delete member.kimiWebShared
        else member.kimiWebShared = adapter.kimiWebShared
        if (this.policy.observe(mismatch) || changed) hooks.policy(this)
        hooks.checkpoint()
        // A request made during first connect can now target this exact live session.
        if (this.policy.immediate && this.policy.pending) hooks.wake(this)
      }))
    } catch {
      void this.release().catch(() => {})
      invalid('member-initialization-failed')
    }
  }

  settings(): ModelSettings {
    const locked = this.options.kind === 'codex' && !!(this.priorSession || this.adapter.sessionId || this.running)
    return { ...modelValues(this.options), revision: this.modelRevision, ...(locked && { providerLocked: true as const }) }
  }

  record(): StoredMember {
    const pending = this.blocked?.delivery ?? (this.running?.delivery.state === 'running' &&
      this.running.phase !== 'prepared' ? this.running.delivery : undefined)
    const binding: StoredMember['binding'] = {
      roomId: this.member.roomId, owner: this.owner, memberId: this.member.id, kind: this.options.kind, cwd: this.cwd,
      bindingKey: this.policy.bindingKey,
      sessionId: this.priorSession ?? this.adapter.sessionId,
      ...(this.member.kimiWebShared !== undefined && { kimiWebShared: this.member.kimiWebShared }),
      firstTurnPending: this.firstTurnPending && (this.adapter.firstPromptPending ?? !this.adapter.sessionId),
      interruptedExecutionId: pending?.executionId ?? undefined,
    }
    return { id: this.member.id, createdAt: this.member.createdAt, ...(this.modelRevision && { modelRevision: this.modelRevision }), options: { ...this.options }, lastSeq: this.after,
      instructionVersion: this.instructionVersion, ...(this.fork && { fork: this.fork }),
      permissions: this.member.permissions, peerIds: this.peerIds, paused: this.paused || this.stopping, binding, pending: pending && { ...pending, partial: '' } }
  }

  session(): MemberSession {
    return {
      memberId: this.member.id, handle: this.member.handle, status: this.adapter.status,
      ...(this.member.kimiWebShared !== undefined && { kimiWebShared: this.member.kimiWebShared }),
      bound: !!(this.adapter.sessionId ?? this.priorSession), paused: this.paused, control: this.control,
      interruptedTaskId: this.blocked?.delivery.id, runningTaskId: this.running?.delivery.id,
      queued: this.queue.length, pendingAcks: this.acks.size,
    }
  }

  /** A lazy driver must confirm the saved conversation before receiving input. */
  async verifyNative(): Promise<boolean> {
    const expected = this.priorSession
    if (this.options.kind !== 'dsh' || !expected || this.adapter.unavailable) return true
    if (this.adapter.sessionId === undefined) {
      try { await this.adapter.connect() } catch { return false }
    }
    return this.adapter.sessionId === expected
  }

  release(): Promise<void> {
    if (this.closing) return this.closing
    this.retired = true
    clearTimeout(this.wake)
    this.acks.dispose()
    this.queue.length = 0
    this.closing = Promise.resolve().then(async () => {
      let failed = false
      for (const stop of this.stops.splice(0).reverse()) {
        try { stop() } catch { failed = true }
      }
      await this.adapters.remove(this.member.id)
      if (failed) throw new Error('Member unsubscribe failed')
    })
    return this.closing
  }
}
