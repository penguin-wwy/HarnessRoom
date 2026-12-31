import { randomUUID } from 'node:crypto'
import { access, constants, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { AgentEvent, DispatchResult, ExecutionResult, ModelInfo } from '../contracts/agent.js'
import { nativeFailure } from '../contracts/native-failure.js'
import { historyPolicy, historyPolicyUpdate, type HistoryPolicyUpdate } from '../contracts/history-policy.js'
import { roomCwdUpdate, type RoomCwdUpdate } from '../contracts/room-cwd.js'
import { permissionUpdate, type MemberPermissions, type PermissionUpdate } from '../contracts/permissions.js'
import { modelUpdate, modelValues, type ModelSettings, type ModelUpdate } from '../contracts/models.js'
import { configuredModel, projectModel, reportedModel } from '../contracts/model.js'
import type {
  Delivery, Member, MemberControl, MemberOptions, MemberSession, Message, Room, RoomEvent, RoomOptions,
  SegmentInput, Snapshot, Source, TaskDetails, TaskSummary,
} from '../contracts/room.js'
import type { JournalBatch, Receipt, RoomJournalState } from '../contracts/journal.js'
import { RoomJournal, operationKey } from './journal.js'
import type { RoomRecord, StoredMember } from '../contracts/storage.js'
import type { ActiveExecution, ExecutionRef, ReadableMessage } from '../contracts/application.js'
import { observe, progressOf } from '../agent/observation.js'
import type { ConnectionState, TaskDetail, TaskQuery } from '../contracts/observation.js'
import { Scheduler, type Grant } from './scheduler.js'
import { RoomEvents } from './events.js'
import { validAnswer, type Decision, type ResponseInput } from '../contracts/interactions.js'
import { CommandReceipts } from './commands.js'
import { canRetry, sessionControl, taskControl } from './controls.js'
import type { ContinueQueue, MemberMutation, TaskMutation, TaskAction, SessionAction, CommandReceipt } from '../contracts/controls.js'
import type { PostCommitAck } from './acknowledgements.js'
import { readable, RoomWaiters, validateRange } from './reads.js'
import { memberOptions } from '../storage/records.js'
import { MemberLane as Lane, type Job, type RoomAdapters } from './lane.js'
import { buildInput, forkIntroduction, instructions, peers, roomRules, ROOM_INSTRUCTION_VERSION } from './context.js'
import { invalid, parseDelegations, parseMentions, planSegments, type Group } from './segments.js'
import type { Plan } from '../contracts/plan.js'
import {
  coordinatorInput, orchestrationCommand, type CoordinatorInput, type OrchestrationCommand,
  type OrchestrationView
} from '../contracts/orchestration.js'
import type { Assignment, PlanningState, StoredPlan, TurnRecord } from '../orchestration/records.js'
import { bindPlan, calls } from '../orchestration/engine.js'
import { assignedCall, evaluatePlan, groupForPlan, newPlan, permitsDispatch, planFacts, planView, validateRestoredPlans } from '../orchestration/plans.js'
import { parseJudgment, parseCoordinatorReply } from '../orchestration/output.js'
import { Coordinator } from '../orchestration/coordinator.js'
import { coordinationFrame, type Frame } from '../orchestration/prompt.js'
import { memberMap, priorQuestions, releaseRequest, requestDecision, targets, withheldMessages } from '../orchestration/turns.js'
import { availableBudget, lockedTasks } from '../orchestration/changes.js'
import { prepareDecision, type Resolution } from '../orchestration/admission.js'
import { MemberForks } from './member-forks.js'
import type { ForkGateway } from '../agent/host/forks.js'
import type { ForkChoice, ForkPreviewInput } from '../contracts/fork.js'

interface RoomLifecycle {
  forks?: ForkGateway
  planning?: boolean
  temporary?: RoomJournalState
  remember?(id: string, state: RoomJournalState): void
  scheduler?: Scheduler
  restored?: RoomRecord
  identityRef?: string
  shareKimiWithWeb?: boolean
  journal?: RoomJournalState
  save?(record: RoomRecord, changes?: JournalBatch): void | Promise<void>
  rosterChanged?(): void
  closed?(id: string): Promise<void>
  closing?(room: RoomService, done: Promise<void>): void
}

interface Reply {
  member: Member
  source: Source
  text?: string
  delegationBlocked?: boolean
  hop: number
}

const timestamp = () => new Date().toISOString()

/** One room with an optional host checkpoint sink. Only this host owns queues, visibility and result publication. */
export class RoomService {
  readonly id: string
  private readonly room: Room
  private readonly roster: Member[]
  private readonly messages: Message[]
  private readonly scheduler: Scheduler
  private readonly commands = new CommandReceipts()
  private readonly journal?: RoomJournal
  private readonly planning: PlanningState
  private readonly coordinator: Coordinator
  private readonly forks?: MemberForks
  private readonly budgets = new Map<string, Job['budget']>()
  private readonly jobs = new Map<string, Job>()
  private readonly waiters = new RoomWaiters()
  private readonly lanes = new Map<string, Lane>()
  private readonly events: RoomEvents
  private readonly idle = new Set<() => void>()
  private readonly limit: number
  private readonly adapters: RoomAdapters
  private readonly lifecycle: RoomLifecycle
  private storageFailed = false
  private writing?: Promise<void>
  private readonly deferred = new Set<() => void>()
  private readonly postponed = new Set<Lane>()
  private archiving = false
  private sealed = false
  private closing?: Promise<void>
  private stopped = false

  constructor(options: RoomOptions, adapters: RoomAdapters, lifecycle: RoomLifecycle = {}) {
    this.lifecycle = lifecycle
    if (lifecycle.journal) this.journal = new RoomJournal(lifecycle.journal)
    this.scheduler = lifecycle.scheduler ?? new Scheduler()
    const { restored } = lifecycle
    this.planning = structuredClone(restored?.orchestration ?? { revision: 0, plans: [], requests: [], enabled: false, since: 0 })
    this.id = restored?.room.id ?? options.id ?? randomUUID()
    this.limit = restored?.queueLimit ?? options.queueLimit ?? 20
    if (!Number.isSafeInteger(this.limit) || this.limit < 1) invalid('invalid-queue-limit')
    if (!this.id.trim() || this.id.length > 256 || !options.name.trim() || !isAbsolute(options.cwd)) invalid('invalid-room')
    const contextMode = restored?.room.contextMode ?? options.mode ?? 'group'
    if (!['full', 'group', 'direct'].includes(contextMode)) invalid('invalid-mode')
    this.room = restored ? { ...restored.room } : {
      id: this.id, name: options.name, cwd: options.cwd, contextMode, nextSeq: 1, createdAt: timestamp(),
    }
    if (restored?.archivedAt) invalid('archived-room')
    const requested = restored ? restored.room.historyPolicy : options.historyPolicy
    if (contextMode === 'full') {
      // Make the previous full-room budgets visible and editable on upgrade.
      const defaults = restored ? { maxMessages: 15, maxCharacters: 14_000 } : {}
      const policy = historyPolicy.safeParse(requested === undefined ? defaults : requested)
      if (!policy.success) invalid('invalid-history-policy')
      this.room.historyPolicy = policy.data
      this.room.historyRevision ??= 0
    } else if (requested !== undefined) invalid('invalid-history-policy')
    this.events = new RoomEvents(this.id, restored?.cursor)
    // Managed journal messages are private validated snapshots, and are never mutated in place.
    this.messages = lifecycle.journal ? restored?.messages.slice() ?? [] : structuredClone(restored?.messages ?? [])
    this.adapters = adapters
    this.roster = []
    if (lifecycle.forks) this.forks = new MemberForks({
      room: this.room, identityRef: lifecycle.identityRef,
      check: () => this.checkAdding(),
      describe: config => this.describe(config),
      commit: () => { this.checkpoint(); return this.flush() },
      attach: (member, config, prior) => this.insertMember(member, config, prior),
      flush: () => this.flush(),
    }, lifecycle.forks, restored?.pendingFork)
    this.coordinator = new Coordinator({
      room: this.room, adapters, scheduler: this.scheduler, state: this.planning, identityRef: lifecycle.identityRef,
      available: () => !this.stopped && !this.storageFailed && !this.archiving && !this.sealed,
      flush: () => this.flush(), changed: save => this.coordinationChanged(save), idle: () => this.notifyIdle(),
      frame: r => coordinationFrame(this.planning, r, this.messages, this.roster, this.planSnapshot().plans, lockedTasks(this.jobs.values())),
      finish: (r, frame, result, modelInfo) => this.finishCoordination(r, frame, result, modelInfo),
    })
    const inputs = (restored?.members.map(m => m.options) ?? options.members).map(config => this.normalize(config))
    for (const [i, config] of inputs.entries()) this.roster.push(this.describe(config, restored?.members[i]))
    try {
      for (const [i, member] of this.roster.entries()) this.attach(member, inputs[i]!, restored?.members[i])
      if (lifecycle.journal) this.restoreTasks(lifecycle.journal)
      else if (lifecycle.temporary) this.restoreTasks(lifecycle.temporary)
      validateRestoredPlans(this.planning.plans, [...this.jobs.values()], this.messages, this.roster, this.room)
      if (!restored) this.checkpoint()
    } catch (error) {
      void this.dispose().catch(() => {})
      throw error
    }
  }

  private restoreTasks(state: RoomJournalState) {
    const budgets = this.budgets
    for (const b of state.budget) budgets.set(b.root, { rootMessageId: b.root, remaining: b.remaining })
    const messages = new Map(this.messages.map(m => [m.id, m]))
    for (const row of state.tasks) {
      const d = row.delivery
      const trigger = messages.get(d.messageId)
      const budget = row.root ? budgets.get(row.root) : { remaining: 0 }
      const lane = this.lanes.get(d.memberId)
      if (!trigger || !budget || trigger.seq !== d.seq || d.roomId !== this.id || d.state === 'running') {
        invalid('invalid-execution-fence')
      }
      const queued = d.state === 'accepted'
      const job: Job = {
        ...row, trigger, budget, cancelling: false, historical: !queued, awaitingReview: queued,
        uncertain: row.phase === 'interrupted',
      }
      this.jobs.set(d.id, job)
      if (queued) {
        const expected = trigger.segments.filter(s => s.groupId === d.groupId && s.recipients.includes(d.memberId))
        if (!lane || !row.root || (!job.assignment && (!d.segmentIds.length || expected.length !== d.segmentIds.length ||
          expected.some((s, i) => s.id !== d.segmentIds[i]))) || job.after !== undefined && job.after >= this.room.nextSeq) {
          invalid('invalid-execution-fence')
        }
        lane.queue.push(job)
      }
      if (row.phase === 'interrupted') {
        if (lane?.blocked?.delivery.id !== d.id || !d.executionId) invalid('invalid-execution-fence')
        lane.blocked = job
        lane.grant = this.scheduler.reserve(this.id, d.memberId, d.id, d.executionId, lane.options.cwd ?? this.room.cwd)
      }
    }
  }

  private normalize(input: MemberOptions): MemberOptions {
    const config = memberOptions.safeParse(input)
    if (!config.success) invalid('invalid-member')
    return config.data
  }

  private describe(config: MemberOptions, prior?: StoredMember): Member {
    const { handle } = config
    if (this.forks?.reserved === handle) invalid('member-busy')
    if (this.roster.some(m => m.handle === handle)) invalid('invalid-handle')
    return {
      id: prior?.id ?? randomUUID(), roomId: this.id, handle, name: config.name ?? handle,
      role: config.role ?? '', brief: config.brief ?? '', createdAt: prior?.createdAt ?? timestamp(),
      status: 'idle', lastError: null,
      ...(config.interactions && { interactions: { ...config.interactions } }),
      adapter: config.kind !== 'dsh' && config.transport === 'cli' ? { kind: config.kind, transport: 'cli' }
        : config.kind === 'kimi' || config.kind === 'mcode' || config.kind === 'agy' ? { kind: config.kind, transport: 'acp' }
        : config.kind === 'codex' ? { kind: 'codex', transport: 'app-server' }
          : { kind: 'dsh', provider: config.provider, preset: config.preset, permission: config.permission },
    }
  }

  private attach(member: Member, config: MemberOptions, prior?: StoredMember): void {
    const lane = new Lane({
      room: this.room, member, config, prior, identityRef: this.lifecycle.identityRef,
      shareKimiWithWeb: this.lifecycle.shareKimiWithWeb,
      adapters: this.adapters, current: target => !this.stopped && this.lanes.get(member.id) === target,
      preview: event => this.preview(event), model: target => this.displayModel(target),
      evidence: event => {
        if (!this.journal || this.storageFailed || this.stopped || this.sealed) return
        const job = this.jobs.get(event.taskId)
        if (!job || job.delivery.memberId !== member.id) return
        if (event.kind === 'ack') {
          this.journal.ack(event.executionId, event.status)
          this.checkpoint()
          return
        }
        if (job.delivery.executionId !== event.executionId || job.delivery.state !== 'running' || job.cancelling) return
        if (event.kind === 'route') {
          job.route = { serverGeneration: event.serverGeneration, sessionGeneration: event.sessionGeneration }
        } else if (event.kind === 'accepted' && job.phase === 'intent') {
          this.journal.phase(job, 'accepted')
          this.checkpoint()
        } else if (event.kind === 'located') {
          job.route = { ...job.route, nativeTurn: event.turn }
          this.journal.locate(job)
          this.checkpoint()
        }
      },
      policy: target => this.publishMember(target),
      health: target => {
        const job = target.running
        if (job?.delivery.state === 'running') this.events.publish({ type: 'delivery', delivery: this.deliveryView(job) })
      },
      checkpoint: () => this.checkpoint(), wake: target => this.drain(target),
    })
    this.lanes.set(member.id, lane)
    if (prior?.pending) {
      const delivery: Delivery = { ...prior.pending, state: 'failed', outcome: 'interrupted',
        error: 'interrupted', completedAt: prior.pending.completedAt ?? Date.now() }
      const trigger = this.messages.find(m => m.id === delivery.messageId)
      if (!trigger) invalid('invalid-execution-fence')
      member.status = 'error'
      member.lastError = 'interrupted'
      lane.blocked = { revision: 0, delivery, trigger, budget: { remaining: 0 }, cancelling: false,
        historical: true, uncertain: true, attempts: [] }
      this.jobs.set(delivery.id, lane.blocked)
    }
  }

  /** Only the storage acknowledgement may release observable effects. */
  afterCommit(effect: () => void): void {
    if (this.storageFailed || this.stopped) return
    if (this.writing) this.deferred.add(effect)
    else effect()
  }

  async flush(): Promise<void> {
    while (this.writing) await this.writing
    if (this.storageFailed) invalid('storage-failed')
  }

  private failedWrite() {
    this.storageFailed = true
    this.deferred.clear()
    this.postponed.clear()
    this.events.close()
    this.waiters.close()
    for (const lane of this.lanes.values()) this.scheduler.withdraw(this.id, lane.member.id)
    this.notifyIdle()
  }

  private trackWrite(saving: Promise<void>) {
    const release = this.events.hold()
    const writing = saving.catch(() => this.failedWrite()).then(() => {
      if (this.writing === writing) this.writing = undefined
      release()
      if (this.writing || this.storageFailed || this.stopped) return
      const effects = [...this.deferred]
      this.deferred.clear()
      for (const effect of effects) effect()
      const lanes = [...this.postponed]
      this.postponed.clear()
      for (const lane of lanes) this.drain(lane)
      this.notifyIdle()
    })
    this.writing = writing
  }

  private checkpoint(): void {
    if (!this.lifecycle.save || this.stopped || this.sealed) return
    if (this.storageFailed) invalid('storage-failed')
    const members = [...this.lanes.values()].map(lane => lane.record())
    try {
      const saving = this.lifecycle.save({ room: { ...this.room }, members, messages: this.messages.slice(),
        ...(this.forks?.pending && { pendingFork: { ...this.forks.pending } }),
        ...(this.planning.revision && { orchestration: structuredClone(this.planning) }),
        cursor: this.events.cursor, queueLimit: this.limit }, this.journal?.take())
      if (saving) this.trackWrite(saving)
    } catch {
      this.failedWrite()
      invalid('storage-failed')
    }
  }

  private checkAdding() {
    this.check(this.id)
    if (this.archiving || this.sealed) invalid('room-closing')
  }

  previewMemberFork(actor: string, input: ForkPreviewInput) {
    if (!this.forks || input.room !== this.id) invalid('unsupported-action')
    return this.forks.preview(actor, input)
  }

  addForkedMember(actor: string, input: MemberOptions, choice: ForkChoice, validate: (config: MemberOptions) => Promise<void>) {
    if (!this.forks) invalid('unsupported-action')
    return this.forks.add(actor, this.normalize(input), choice, validate)
  }

  addMember(input: MemberOptions, expectedCwd?: string): Member {
    this.checkAdding()
    const config = this.normalize(input)
    if (!config.cwd && expectedCwd !== undefined && expectedCwd !== this.room.cwd) invalid('stale-configuration')
    return this.insertMember(this.describe(config), config)
  }

  private insertMember(member: Member, config: MemberOptions, prior?: StoredMember): Member {
    this.roster.push(member)
    try {
      this.attach(member, config, prior)
      this.checkpoint()
    } catch (error) {
      this.roster.pop()
      const lane = this.lanes.get(member.id)
      if (lane) {
        this.lanes.delete(member.id)
        void lane.release().catch(() => {})
      }
      throw error
    }
    this.publishMember(this.memberLane(member.id))
    for (const other of this.lanes.values()) if (other.queue.some(job => job.awaitingReview)) this.refresh(other)
    this.afterCommit(() => this.lifecycle.rosterChanged?.())
    return structuredClone(this.memberView(member))
  }

  async removeMember(memberId: string): Promise<boolean> {
    this.check(this.id)
    const lane = this.lanes.get(memberId)
    if (!lane) return false
    if (this.archiving) invalid('room-closing')
    await this.stopBeforeRemoval([lane])
    this.check(this.id)
    this.scheduler.withdraw(this.id,memberId)
    lane.retired = true
    this.lanes.delete(memberId)
    this.roster.splice(this.roster.indexOf(lane.member), 1)
    try {
      this.events.batch(() => {
        for (const job of lane.queue) {
          job.cancelling = true
          Object.assign(job.delivery, { state: 'cancelled', outcome: 'cancelled', partial: '', completedAt: Date.now() })
          this.transition(job)
        }
        this.events.publish({ type: 'invalidate', reason: 'roster' })
        this.checkpoint()
      })
      if (this.writing) await this.flush()
      this.waiters.close(memberId)
      for (const other of this.lanes.values()) if (other.queue.some(job => job.awaitingReview)) this.refresh(other)
      this.lifecycle.rosterChanged?.()
      this.notifyIdle()
    } finally {
      await lane.release().finally(() => this.releaseGrant(lane))
    }
    return true
  }

  private resumeLanes(lanes: Lane[]): void {
    for (const lane of lanes) lane.stopping = false
    if (this.journal && !this.stopped && !this.storageFailed) this.checkpoint()
    for (const lane of lanes) {
      this.drain(lane)
      this.refresh(lane)
    }
  }

  /** Keep an uncertain binding addressable even if interruption races a removal. */
  private async stopBeforeRemoval(lanes: Lane[]): Promise<void> {
    if (lanes.some(lane => lane.stopping || lane.control)) invalid('member-busy')
    if (lanes.some(lane => lane.grant && lane.blocked)) invalid('recovery-required')
    for (const lane of lanes) {
      lane.stopping = true
      this.scheduler.withdraw(this.id, lane.member.id)
    }
    let timeout: NodeJS.Timeout | undefined
    try {
      if (this.journal) {
        for (const lane of lanes) this.journal.event('member.stopping', { member: lane.member.id })
        this.checkpoint()
      }
      const cancelling: Promise<boolean>[] = []
      this.events.batch(() => {
        for (const lane of lanes) {
          const job = lane.running
          if (job && !job.cancelling) cancelling.push(this.cancel(job.delivery.id))
        }
      })
      // Bound only the administrative wait. The actual execution owns its terminal state.
      await Promise.race([
        Promise.resolve().then(() => Promise.all([...cancelling, ...lanes.map(lane => lane.settling)])),
        new Promise<void>(resolve => { timeout = setTimeout(resolve, 10_000) }),
      ])
      this.check(this.id)
      if (lanes.some(lane => lane.grant && lane.blocked)) invalid('recovery-required')
      if (lanes.some(lane => lane.running)) invalid('member-busy')
      if (this.writing) await this.flush()
    } catch (error) {
      this.resumeLanes(lanes)
      throw error
    } finally { clearTimeout(timeout) }
  }

  async prepareArchive(): Promise<() => void> {
    this.check(this.id)
    if (this.forks?.reserved) invalid('member-busy')
    if (this.archiving) invalid('room-closing')
    this.archiving = true
    const lanes = [...this.lanes.values()]
    try {
      await this.stopBeforeRemoval(lanes)
      while (this.writing) await this.writing
      this.check(this.id)
      // The archive transaction is now the only writer. Late ACKs must not re-save an active room.
      this.sealed = true
    }
    catch (error) { this.archiving = false; throw error }
    return () => {
      this.sealed = false
      this.archiving = false
      this.resumeLanes(lanes)
    }
  }

  private releaseGrant(lane: Lane): void {
    const grant = lane.grant
    if (!grant) return
    lane.grant = undefined
    this.scheduler.release(grant)
  }

  private check(id: string): void {
    if (this.storageFailed) invalid('storage-failed')
    if (id !== this.id || this.stopped) invalid('unknown-room')
  }

  subscribe(room: string, onEvent: (event: RoomEvent) => void, onConnection: (connected: boolean) => void = () => {}) {
    this.check(room)
    return this.events.subscribe(onEvent, onConnection)
  }

  async getState(room: string): Promise<Snapshot> {
    while (this.writing) await this.writing
    this.check(room)
    return structuredClone({ version: 2, ok: true, streamId: this.events.streamId, serverTime: Date.now(),
      capabilities: { singleRound: true, actions: ['cancel', 'retry', 'recover', 'reset', 'inspect', 'respond'],
        ...(this.canPlan && { orchestration: true as const }),
        ...(this.journal && { sendReceipts: true as const }),
        ...((this.journal || this.lifecycle.temporary) && { continueQueue: true as const })
      },
      cursor: this.events.cursor, room: this.room, members: this.roster.map(member => this.memberView(member)),
      ...(this.canPlan && { orchestration: this.planSnapshot() }),
      messages: this.messages, deliveries: [...this.jobs.values()].map(j => this.deliveryView(j)) })
  }

  async getHistory(room: string, since = 0) {
    while (this.writing) await this.writing
    this.check(room)
    validateRange(since, 1)
    return { version: 2, ok: true, messages: structuredClone(this.messages.filter(m => m.seq > since)) } as const
  }

  private memberLane(memberId: string): Lane {
    this.check(this.id)
    const lane = this.lanes.get(memberId)
    if (!lane) invalid('unknown-member')
    return lane
  }

  parse(text: string): SegmentInput[] {
    this.check(this.id)
    if (typeof text !== 'string') invalid('invalid-message')
    return parseMentions(text, this.roster)
  }

  /** Host-only lookup. A session ID alone is never a public room credential. */
  sessionMember(sessionId: string): string | undefined {
    if (this.stopped || !sessionId) return
    const matches = [...this.lanes.values()].filter(lane => lane.member.adapter.kind === 'dsh' &&
      lane.adapter.sessionId === sessionId && (!lane.priorSession || lane.priorSession === sessionId) &&
      !lane.adapter.unavailable)
    if (matches.length > 1) invalid('ambiguous-session')
    return matches[0]?.member.id
  }

  active(memberId: string): ActiveExecution | undefined {
    const job = this.lanes.get(memberId)?.running
    if (this.stopped || this.storageFailed || !job || job.cancelling ||
        job.delivery.state !== 'running' || !job.delivery.executionId) return
    const hop = this.handoffDepth(job)
    return {
      taskId: job.delivery.id, executionId: job.delivery.executionId,
      remaining: job.trigger.singleRound || hop >= 6 ? 0 :
        availableBudget(this.planning, job.budget.rootMessageId!, job.budget.remaining), hop,
      rootMessageId: job.budget.rootMessageId ?? job.trigger.id,
    }
  }

  async rosterFor(memberId: string) {
    while (this.writing) await this.writing
    this.memberLane(memberId)
    const members = this.roster.map(({ id, roomId, name, handle, role, status, createdAt, adapter }) => ({
      id, roomId, name, handle, role, status, createdAt, brief: '', lastError: null,
      adapter: { kind: adapter.kind, transport: adapter.transport },
    }))
    return { members }
  }

  /** Tool reads filter before the limit, and omit source and display metadata. */
  read(memberId: string | undefined, since = 0, limit = 50): ReadableMessage[] {
    this.check(this.id)
    validateRange(since, limit)
    const running = memberId === undefined ? undefined : this.memberLane(memberId).running
    const hidden = memberId === undefined ? undefined : withheldMessages(this.planning)
    const messages: ReadableMessage[] = []
    for (let i = this.messages.length - 1; i >= 0 && messages.length < limit; i--) {
      const message = this.messages[i]!
      if (message.seq <= since) break
      if (hidden?.has(message.id)) continue
      const view = readable(message, this.room.contextMode, memberId, running?.delivery)
      if (view) messages.push(view)
    }
    return messages.reverse()
  }

  async historyFor(memberId: string, since = 0, limit = 50) {
    while (this.writing) await this.writing
    this.memberLane(memberId)
    return { messages: this.read(memberId, since, limit) }
  }

  async waitFor(memberId: string | undefined, since = 0, timeoutMs = 60_000, signal?: AbortSignal, limit = 50,
    executionId?: string) {
    while (this.writing) await this.writing
    if (executionId && (!memberId || this.active(memberId)?.executionId !== executionId)) invalid('stale-execution')
    const initial = this.read(memberId, since, limit)
    if (signal?.aborted) return { messages: [] }
    if (initial.length) return { messages: initial }
    const messages = await this.waiters.wait(memberId, timeoutMs, signal, message => {
      if (message.seq <= since) return
      const active = memberId === undefined ? undefined : this.lanes.get(memberId)?.running
      return readable(message, this.room.contextMode, memberId, active?.delivery)
    }, executionId)
    return { messages }
  }

  getSessions(): MemberSession[] {
    this.check(this.id)
    return [...this.lanes.values()].map(lane => lane.session())
  }

  private memberView(member: Member): Member {
    const lane = this.lanes.get(member.id)
    return lane ? { ...member, ...(lane.fork && { forked: true as const }),
      modelSettings: lane.settings(), control: sessionControl(lane) } : { ...member }
  }

  private connection(lane?: Lane): ConnectionState {
    if (!lane) return 'disconnected'
    if (lane.adapter.connectionState) return lane.adapter.connectionState
    const status = lane.adapter.status
    if (status === 'connecting') return 'connecting'
    if (status === 'interrupted' || status === 'disconnected' || status === 'disposed') return 'disconnected'
    return status === 'created' ? 'unknown' : 'connected'
  }

  private deliveryView(job: Job): Delivery {
    const lane = this.lanes.get(job.delivery.memberId)
    const active = job.delivery.state === 'running'
    const control = taskControl(job, lane, this.limit)
    const conflict = control.waitReason === 'permission-blocked' && lane?.member.permissions?.mismatch
    return { ...job.delivery, control,
      ...(conflict && { permissionMismatch: conflict }),
      ...(active && job.workload?.shared && { workload: job.workload }),
      ...(active && !job.cancelling && job.observation?.interactions && { interactions: job.observation.interactions }),
      ...(active && job.observation && { progress: progressOf(job.observation, this.connection(lane), true) }) }
  }

  /** One choice per native interaction. Keep only keyed digests in the room. */
  respond(principal: string, input: ResponseInput): Promise<CommandReceipt> {
    this.check(input.room)
    if (input.streamId !== this.events.streamId) invalid('stale-stream')
    const lane = this.memberLane(input.memberId)
    const current = () => {
      this.check(input.room)
      const job = lane.running
      if (lane.retired || !job || job.cancelling || job.delivery.state !== 'running' ||
          job.delivery.id !== input.taskId || job.delivery.executionId !== input.executionId) invalid('stale-execution')
      const card = job.observation?.interactions?.find(c => c.interactionId === input.interactionId)
      if (!card || card.state === 'expired' || card.state === 'resolved' || card.state === 'unknown') invalid('interaction-expired')
      return { job, card }
    }
    current()
    return this.commands.run(principal, 'respond', input, async () => {
      const { job, card } = current()
      const answer: Decision = input.kind === 'approval'
        ? { kind: 'approval', decision: input.decision } : { kind: 'input', answers: input.answers }
      if (!validAnswer(card, answer)) invalid('invalid-request')
      if (!lane.adapter.respond) invalid('unsupported-action')
      const decisions = job.decisions ??= new Map()
      const digest = this.commands.fingerprint(answer)
      if (decisions.has(card.interactionId)) {
        if (decisions.get(card.interactionId) !== digest) invalid('interaction-handled')
        return
      }
      if (card.revision !== input.expectedRevision) invalid('stale-control')
      if (card.state !== 'pending' || !card.allowedActions.includes('respond')) invalid('interaction-handled')
      if (answer.kind === 'approval' && answer.decision === 'allow_once' && (lane.applying || lane.policy.blocked ||
          lane.policy.pending && lane.policy.immediate)) invalid('member-busy')
      decisions.set(card.interactionId, digest)
      card.state = 'submitting'
      card.allowedActions = []
      card.revision++
      if (this.journal) {
        this.journal.card(job, card, answer.kind === 'approval' ? answer.decision : 'answered')
        this.checkpoint()
      }
      this.events.publish({ type: 'delivery', delivery: this.deliveryView(job) })
      if (this.writing) {
        await this.flush()
        const target = current()
        if (target.card.state !== 'submitting' || target.card.revision !== card.revision) invalid('interaction-expired')
        if (answer.kind === 'approval' && answer.decision === 'allow_once' &&
            (lane.applying || lane.policy.blocked || lane.policy.pending && lane.policy.immediate)) invalid('member-busy')
      }
      const status = await lane.adapter.respond({ answer, interactionId: input.interactionId,
        memberId: lane.member.id, taskId: input.taskId, executionId: input.executionId }).catch(() => 'unknown' as const)
      if (this.stopped || lane.retired || lane.running !== job || job.cancelling ||
          job.delivery.executionId !== input.executionId || job.delivery.state !== 'running') return
      const same = job.observation?.interactions?.find(c => c.interactionId === input.interactionId)
      if (same && same.state === 'submitting') {
        same.state = status
        same.revision++
        if (this.journal) {
          this.journal.card(job, same)
          this.checkpoint()
        }
        this.events.publish({ type: 'delivery', delivery: this.deliveryView(job) })
      }
      if (this.writing) await this.flush()
      if (status === 'expired') invalid('interaction-expired')
    })
  }

  async inspectTask(input: TaskQuery): Promise<TaskDetail> {
    while (this.writing) await this.writing
    this.check(input.room)
    if (this.events.streamId !== input.streamId) invalid('stale-stream')
    const job = this.jobs.get(input.taskId)
    if (!job) invalid('unknown-task')
    const d = job.delivery
    if (d.executionId !== input.executionId) invalid('stale-execution')
    const lane = this.lanes.get(d.memberId)
    const revision = job.revision
    const live = d.state === 'running' && lane?.running === job
      ? await lane.adapter.snapshot().catch(() => null) : null
    this.check(input.room)
    if (revision !== job.revision || d.executionId !== input.executionId || this.lanes.get(d.memberId) !== lane) invalid('stale-execution')
    const matched = live && live.taskId === d.id && live.memberId === d.memberId && live.executionId === d.executionId
      && live.sequence >= (job.sequence ?? 0) && live.status !== 'settled'
    const current = matched ? live : job.observation
    return structuredClone({ ...input, revision, attempts: job.attempts.slice(-20),
      attemptsOmitted: Math.max(0, job.attempts.length - 20),
      ...(current && { progress: progressOf(current, d.state === 'running' ? this.connection(lane) : 'unknown', !!matched) }),
      ...(current?.files && { files: current.files }), ...(current?.filesOmitted && { filesOmitted: current.filesOmitted }),
      ...(current?.usage && { usage: current.usage }) })
  }

  private publishMember(lane: Lane, force = true): void {
    if (lane.retired || this.stopped) return
    const next = sessionControl(lane)
    const key = JSON.stringify({ ...next, revision: undefined,
      ...(next.recovery && { config: lane.member.permissions?.configRevision, modelRevision: lane.modelRevision,
        historyRevision: this.room.historyRevision, peers: this.roster.map(m => m.id) }) })
    if (key !== lane.lastControl) {
      lane.lastControl = key
      lane.revision++
    } else if (!force) return
    this.events.publish({ type: 'member', member: this.memberView(lane.member) })
  }

  private transition(job: Job, force = true): void {
    const lane = this.lanes.get(job.delivery.memberId)
    const view = taskControl(job, lane, this.limit)
    const signature = JSON.stringify({ ...view, revision: undefined,
      ...(view.waitReason === 'permission-blocked' && { mismatch: lane?.member.permissions?.mismatch }) })
    if (!force && signature === job.lastControl) return
    job.lastControl = signature
    job.revision++
    if (job.delivery.state === 'failed' || job.delivery.state === 'cancelled') lane?.retryCandidates.add(job)
    else lane?.retryCandidates.delete(job)
    this.events.publish({ type: 'delivery', delivery: this.deliveryView(job) })
  }

  /** Standalone execution changes also affect the plan's parent nodes.
   * Queue edits and settlement publish once after the whole batch is scheduled. */
  private publishExecution(job: Job): void {
    this.transition(job)
    if (job.assignment) this.publishPlans()
  }

  /** Update all affected actions when the queue, binding or a recovery fence changes. */
  private refresh(lane: Lane): void {
    if (this.stopped || lane.retired) return
    this.events.batch(() => {
      this.publishMember(lane, false)
      for (const job of lane.queue) this.transition(job, false)
      for (const job of lane.retryCandidates) this.transition(job, false)
    })
  }

  mutate(principal: string, action: TaskAction | SessionAction, input: TaskMutation | MemberMutation): Promise<CommandReceipt> {
    this.check(input.room)
    if (input.streamId !== this.events.streamId) invalid('stale-stream')
    return this.commands.run(principal, action, input, async () => {
      this.check(input.room)
      if ('taskId' in input) {
        const job = this.jobs.get(input.taskId)
        if (!job) invalid('unknown-task')
        if (job.delivery.executionId !== input.executionId) invalid('stale-execution')
        if (job.revision !== input.expectedRevision) invalid('stale-control')
        if (action === 'retry') {
          this.retry(input.taskId)
          if (this.writing) await this.flush()
        }
        else if (action !== 'cancel' || !await this.cancel(input.taskId)) invalid('not-cancellable')
      } else {
        const lane = this.memberLane(input.memberId)
        const current = sessionControl(lane)
        if (current.revision !== input.expectedRevision || current.interruptedTaskId !== input.interruptedTaskId) invalid('stale-control')
        if (action !== 'reset' && action !== 'recover') invalid('unknown-control')
        if (!current.allowedActions.includes(action)) invalid(lane.control || lane.running || lane.applying ? 'member-busy' : 'unsupported-action')
        await this.control(input.memberId, action)
      }
    })
  }

  private summary(job: Job): TaskSummary {
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    const state = d.state === 'accepted' ? (job.busyDelay || lane?.policy.blocked ? 'deferred' : 'queued')
      : d.state === 'running' ? (job.cancelling ? 'cancelling' : 'running') : d.outcome ?? 'failed'
    return {
      taskId: d.id, handle: d.handle, messageSeq: d.seq, executionId: d.executionId, state, error: d.error,
      retryable: canRetry(job, lane, this.limit), completedAttempts: job.attempts.length,
    }
  }

  getTasks(): TaskSummary[] {
    this.check(this.id)
    return [...this.jobs.values()].map(job => this.summary(job))
  }

  async getTask(taskId: string): Promise<TaskDetails> {
    this.check(this.id)
    const job = this.jobs.get(taskId)
    if (!job) invalid('unknown-task')
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    if (!lane) invalid('member-removed')
    const live = lane.running === job ? await lane.adapter.snapshot().catch(() => null) : null
    this.check(this.id)
    const details: TaskDetails = {
      ...this.summary(job), messageId: d.messageId, groupId: d.groupId, segmentIds: [...d.segmentIds],
      replyMessageId: d.replyMessageId, attempts: structuredClone(job.attempts), session: lane.session(),
    }
    const snapshot = live ?? lane.adapter.lastSnapshot
    if ((d.state === 'running' || lane.blocked === job) && snapshot?.taskId === taskId &&
        snapshot.memberId === d.memberId && snapshot.executionId === d.executionId) {
      details.snapshot = { ...snapshot }
      details.observation = live && d.state === 'running' ? 'live' : 'last_known'
    }
    return details
  }

  /** The room directory is a default at member creation, never a move operation. */
  async setRoomCwd(input: RoomCwdUpdate) {
    const parsed = roomCwdUpdate.safeParse(input)
    if (!parsed.success) invalid('invalid-workspace')
    const { room, expectedCwd, cwd } = parsed.data
    const checkCurrent = () => {
      this.check(room)
      if (this.archiving || this.sealed) invalid('room-closing')
      if (this.room.cwd !== expectedCwd) invalid('stale-configuration')
    }
    checkCurrent()
    if (cwd !== expectedCwd) {
      // Do not require the old directory to exist, or change files in either directory.
      try {
        if (!(await stat(cwd)).isDirectory()) invalid('workspace-unavailable')
        await access(cwd, constants.R_OK | constants.X_OK)
      } catch { invalid('workspace-unavailable') }
      checkCurrent()
      // Older records can omit options.cwd even when a session is already
      // bound. Pin their original path in the same checkpoint as the new default.
      for (const lane of this.lanes.values()) lane.options.cwd ??= expectedCwd
      if (this.planning.binding) this.planning.binding.cwd ??= expectedCwd
      this.room.cwd = cwd
      this.events.batch(() => {
        this.journal?.event('room.cwd', {})
        this.events.publish({ type: 'invalidate', reason: 'actions' })
        this.checkpoint()
      })
    }
    await this.flush()
    return { cwd }
  }

  /** Only newly prepared inputs use an edited policy. No message or member cursor changes here. */
  async setHistoryPolicy(input: HistoryPolicyUpdate) {
    const parsed = historyPolicyUpdate.safeParse(input)
    if (!parsed.success || this.room.contextMode !== 'full') invalid('invalid-history-policy')
    const { room, historyPolicy: next, expectedRevision } = parsed.data
    this.check(room)
    if (this.archiving || this.sealed) invalid('room-closing')
    if (this.room.historyRevision !== expectedRevision || !Number.isSafeInteger(expectedRevision + 1)) {
      invalid('stale-configuration')
    }
    const before = this.room.historyPolicy!
    if (before.maxMessages !== next.maxMessages || before.maxCharacters !== next.maxCharacters) {
      this.room.historyPolicy = next
      this.room.historyRevision++
      this.events.batch(() => {
        this.journal?.event('room.history-policy', {})
        this.events.publish({ type: 'invalidate', reason: 'actions' })
        for (const lane of this.lanes.values()) {
          if (lane.queue.some(job => job.awaitingReview)) this.publishMember(lane)
        }
        this.checkpoint()
      })
    }
    const result = { historyPolicy: { ...this.room.historyPolicy }, historyRevision: this.room.historyRevision }
    await this.flush()
    return result
  }

  /** Replace the desired route atomically. An already dispatched job owns its original selection. */
  async setModel(input: ModelUpdate): Promise<ModelSettings> {
    const checked = modelUpdate.safeParse(input)
    if (!checked.success) invalid('invalid-configuration')
    const update = checked.data
    this.check(update.room)
    const lane = this.memberLane(update.memberId)
    if (this.archiving || lane.stopping || lane.control || lane.applying) invalid('member-busy')
    if (lane.blocked) invalid('recovery-required')
    if (lane.modelRevision !== update.expectedRevision || !Number.isSafeInteger(lane.modelRevision + 1)) {
      invalid('stale-configuration')
    }
    const next = modelValues(update)
    if (lane.settings().providerLocked && lane.options.provider !== next.provider) invalid('model-provider-locked')
    const config = { ...lane.options, provider: next.provider, model: next.model, reasoningEffort: next.reasoningEffort }
    this.normalize(config)
    if (config.kind === 'dsh' && !!config.provider !== !!config.model) invalid('invalid-model')
    if (JSON.stringify(next) === JSON.stringify(modelValues(lane.options))) return lane.settings()
    lane.adapter.stageModel?.(next)
    Object.assign(lane.options, config)
    lane.modelRevision++
    lane.configured = configuredModel(config.model, config.reasoningEffort)
    const { member } = lane
    if (config.model) member.adapter.model = config.model
    else delete member.adapter.model
    if (config.provider) member.adapter.provider = config.provider
    else delete member.adapter.provider
    if (!lane.running) {
      lane.selected = undefined
      member.modelInfo = lane.configured ?? null
    }
    const result = lane.settings()
    this.journal?.event('member.model', { member: member.id })
    this.publishPolicy(lane)
    await this.flush()
    return result
  }

  /** Store the user's intent before any driver RPC. A pending setting never interrupts an active turn. */
  async setPermissions(input: PermissionUpdate): Promise<MemberPermissions> {
    const checked = permissionUpdate.safeParse(input)
    if (!checked.success) invalid('invalid-configuration')
    this.check(checked.data.room)
    const lane = this.memberLane(checked.data.memberId)
    if (lane.blocked) invalid('recovery-required')
    if (lane.member.permissions && lane.member.permissions.configRevision !== checked.data.expectedRevision) {
      invalid('stale-configuration')
    }
    if (lane.stopping || lane.control || lane.applying) invalid('member-busy')
    lane.policy.request(checked.data)
    this.journal?.event('member.permissions', { member: lane.member.id })
    this.publishPolicy(lane)
    if (this.writing) await this.flush()
    this.drain(lane)
    if (lane.policy.immediate && lane.applying) await lane.applying
    if (this.writing) await this.flush()
    this.check(this.id)
    if (lane.retired) invalid('unknown-member')
    return structuredClone(lane.member.permissions!)
  }

  private publishPolicy(lane: Lane): void {
    this.events.batch(() => {
      this.publishMember(lane)
      this.checkpoint()
    })
  }

  continueQueue(principal: string, input: ContinueQueue) {
    this.check(input.room)
    if (this.events.streamId !== input.streamId) invalid('stale-stream')
    return this.commands.run(principal, 'continue', input, async () => {
      this.check(input.room)
      const lane = this.memberLane(input.memberId)
      const control = sessionControl(lane)
      if (control.revision !== input.expectedRevision || !control.recovery?.canContinue ||
          !input.taskIds.length || input.taskIds.some((id, i) => control.recovery?.taskIds[i] !== id)) invalid('stale-control')
      const prefix = lane.queue.slice(0, input.taskIds.length)
      for (const job of prefix) {
        if (!job.awaitingReview || job.delivery.state !== 'accepted') invalid('stale-control')
        if (job.peerIds) {
          const peers = this.roster.filter(m => m !== lane.member).map(m => m.id)
          if (peers.length !== job.peerIds.length || job.peerIds.some((id, i) => id !== peers[i])) invalid('input-changed')
        }
      }
      lane.paused = false
      for (const job of prefix) {
        job.awaitingReview = false
        this.journal?.task(job, 'task.continued')
      }
      this.checkpoint()
      this.refresh(lane)
      await this.flush()
      this.drain(lane)
    })
  }

  /** Controls serialize with dispatch. Explicit cancellation precedes any destructive switch. */
  async control(memberId: string, operation: MemberControl): Promise<void> {
    this.check(this.id)
    const lane = this.lanes.get(memberId)
    if (!lane) invalid('unknown-member')
    if (!['disconnect', 'reconnect', 'recover', 'reset'].includes(operation)) invalid('unknown-control')
    if (lane.stopping || lane.running || lane.control || lane.applying) invalid('member-busy')
    if (lane.blocked && operation !== 'recover' && operation !== 'reset') invalid('recovery-required')
    if (operation === 'recover' && !lane.blocked) invalid('no-interrupted-task')
    const boundary = this.room.nextSeq - 1
    if (operation === 'reset' && lane.queue.some(job => job.attempts.length && (job.input !== undefined || job.after !== undefined))) invalid('member-busy')
    this.scheduler.withdraw(this.id,memberId)
    lane.control = operation
    lane.revision++
    this.refresh(lane)
    try {
      if (this.journal && operation === 'reset') {
        lane.paused = true
        this.journal.event('member.reset-requested', { member: memberId })
        this.checkpoint()
        await this.flush()
      }
      if (operation === 'recover') {
        if (!await lane.adapter.recover() || !await lane.verifyNative()) invalid('recovery-unconfirmed')
        lane.blocked!.uncertain = false
      } else {
        lane.paused = true
        if (operation === 'disconnect') {
          await lane.adapter.disconnect()
          this.journal?.event('member.paused', { member: memberId })
          return
        }
        if (operation === 'reconnect') {
          await lane.adapter.reconnect()
          if (!await lane.verifyNative()) invalid('resume_failed')
        }
        else {
          await lane.adapter.reset()
          lane.priorSession = lane.adapter.sessionId
          lane.fork = undefined
          lane.firstTurnPending = true
          lane.instructionVersion = ROOM_INSTRUCTION_VERSION
          lane.peerIds = undefined
          // A new conversation starts at the reset boundary. Keep queued
          // requests, but drop any cached, never-admitted history prefix.
          lane.after = boundary
          for (const job of lane.queue) {
            if (this.journal && (job.phase === 'busy' || job.phase === 'prepared')) {
              this.journal.phase(job, 'released')
              job.delivery.executionId = null
              job.phase = undefined
              job.busyDelay = undefined
              clearTimeout(lane.wake)
              lane.wake = undefined
            }
            job.input = undefined
            job.peerIds = undefined
            job.after = undefined
            job.historyPolicy = undefined
            delete job.delivery.historyTruncated
            job.needsPeers = undefined
            this.journal?.task(job)
          }
          for (const job of lane.retryCandidates) {
            job.retiredInput = true
            job.input = undefined
          }
        }
      }
      if (this.stopped || lane.retired) return
      lane.paused = false
      if (this.journal && lane.blocked) this.journal.phase(lane.blocked, 'released')
      lane.blocked = undefined
      this.journal?.event(operation === 'reset' ? 'member.reset' : operation === 'recover'
        ? 'member.recovered' : 'member.resumed', { member: memberId })
      lane.member.status = 'idle'
      lane.member.lastError = null
    } finally {
      lane.control = undefined
      lane.revision++
      this.checkpoint()
      if (this.writing) await this.flush()
      if (!lane.blocked) this.releaseGrant(lane)
      this.publishMember(lane)
      this.refresh(lane)
      this.drain(lane)
      this.notifyIdle()
    }
  }

  send(text: string, options: { singleRound?: boolean; requestId?: string } = {}, actor = 'owner', canControl = true) {
    // Keep syntax errors synchronous. Room/storage failures belong to the
    // asynchronous submission, just like a structured say() request.
    let segments: SegmentInput[]
    try { segments = parseMentions(text, this.roster) }
    catch (error) {
      if (!this.planning.enabled || !text.trim() || text.trimStart().startsWith('@') ||
        !(error instanceof Error) || error.message !== 'missing-address') throw error
      return this.askCoordinator({
        room: this.id, text, requestId: options.requestId ?? randomUUID(),
        singleRound: options.singleRound
      }, actor, canControl).then(result => ({ version: 2, ok: true, ...result } as const))
    }
    return this.say({ room: this.id, segments, singleRound: options.singleRound, requestId: options.requestId }, actor, canControl)
  }

  /** Idempotent sends are negotiated only for a persistent journal. */
  get supportsReceipts() { return !!this.journal }

  async sendReceipt(actor: string, requestId: string) {
    while (this.writing) await this.writing
    this.check(this.id)
    if (!this.journal) invalid('unsupported-action')
    if (!requestId?.trim() || requestId.length > 256) invalid('invalid-request')
    const id = this.journal.receipt(actor, requestId)
    const message = id && this.messages.find(m => m.id === id)
    return message ? { known: true as const, requestId, messageId: message.id, seq: message.seq }
      : { known: false as const, requestId }
  }

  async say(input: { room: string; segments: SegmentInput[]; requestId?: string; singleRound?: boolean }, actor = 'owner', canControl = true) {
    this.check(input?.room)
    if (this.archiving) invalid('room-closing')
    if (Object.keys(input).some(key => !['room', 'segments', 'requestId', 'singleRound'].includes(key)) ||
        (input.singleRound !== undefined && typeof input.singleRound !== 'boolean')) invalid('invalid-message')
    if (input.requestId !== undefined && !this.journal) invalid('unsupported-action')
    const key = input.requestId === undefined ? undefined : operationKey(actor, input.requestId, input.segments, input.singleRound)
    const message = this.append(input.segments, null, { remaining: input.singleRound ? 0 : 24 }, key, input.singleRound, canControl)
    if (this.writing) await this.flush()
    return { version: 2, ok: true, message: structuredClone(message), ...(key && { requestId: key.request }) } as const
  }

  async sayAs(memberId: string, input: SegmentInput[] | string, binding: ExecutionRef, callId?: string) {
    const lane = this.memberLane(memberId)
    const active = this.active(memberId)
    const job = lane.running
    if (!active || !job || active.taskId !== binding?.taskId || active.executionId !== binding.executionId) {
      invalid('stale-execution')
    }
    if (job.trigger.singleRound || job.assignment && this.planFor(job).singleRound) invalid('delegation-disabled')
    const segments = typeof input === 'string' ? parseDelegations(input, this.roster).segments : input
    if (typeof input === 'string' && !segments.length) invalid('missing-delegation')
    const d = job.delivery
    const source: Source = { taskId: d.id, executionId: active.executionId, messageId: d.messageId,
      groupId: d.groupId, segmentIds: d.segmentIds, returnAudienceIds: d.returnAudienceIds }
    const key = this.journal && callId ? operationKey('member:' + active.executionId, callId, segments) : undefined
    const message = this.append(segments, { member: lane.member, source, hop: active.hop + 1 }, job.budget, key)
    if (this.writing) await this.flush()
    return { message: { id: message.id, seq: message.seq } }
  }

  private append(inputs: SegmentInput[], reply: Reply | null, budget: Job['budget'],
    key?: Omit<Receipt, 'msg'>, singleRound = false, canControl = true): Message {
    if (key) {
      const id = this.journal?.receipt(key.actor, key.request, key.digest)
      if (id) {
        const saved = this.messages.find(m => m.id === id)
        if (!saved) invalid('storage-failed')
        return saved
      }
    }
    if (reply && (!budget.remaining || reply.hop > 6)) invalid('budget-exhausted')
    return this.events.batch(() => {
      const work = new Set<Lane>()
      const message = this.recordMessage(inputs, reply, budget, work, key, singleRound, true, canControl)
      this.checkpoint()
      this.releaseMessage(message, work)
      return message
    })
  }

  private releaseMessage(message: Message, work: Set<Lane>) {
    this.afterCommit(() => {
      const held = withheldMessages(this.planning).has(message.id)
      this.waiters.send(message, held ? 'owner' : 'all')
      for (const lane of work) {
        this.drain(lane)
        this.refresh(lane)
      }
      this.coordinator.pump()
    })
  }

  /** Wake existing readers only after the request and any associated tool
   * transfers are visible to a fresh history read. */
  private releaseRequestMessages(turn: TurnRecord) {
    if (turn.state !== 'applied') return
    const original = priorQuestions(this.planning.requests, turn).at(-1) ?? turn
    const ids = new Set([...original.toolIds, original.messageId])
    this.afterCommit(() => {
      for (const id of ids) {
        const message = this.messages.find(m => m.id === id)
        if (message) this.waiters.send(message, 'members')
      }
    })
  }

  private recordMessage(inputs: SegmentInput[], reply: Reply | null, budget: Job['budget'],
    work: Set<Lane>, key?: Omit<Receipt, 'msg'>, singleRound = false, distribute = true, canControl = true): Message {
    const source = reply?.source ?? null
    const { segments, groups } = planSegments(inputs, this.roster, this.room.contextMode, source, reply?.member.id)
    if (reply && reply.text === undefined) {
      if (!groups.length) invalid('missing-recipient')
      if (groups.reduce((n, g) => n + g.recipients.length, 0) > budget.remaining) invalid('budget-exhausted')
    }
    const modelInfo = reply?.member.modelInfo
    const message: Message = {
      id: randomUUID(), seq: this.room.nextSeq++, createdAt: timestamp(), kind: 'chat', source,
      from: reply ? { kind: 'member', id: reply.member.id, name: reply.member.name, handle: reply.member.handle,
        role: reply.member.role, ...(modelInfo && { modelInfo: { ...modelInfo } }) } : { kind: 'human', name: 'User' },
      text: reply?.text ?? segments.map(s => s.labels.join('') + ' ' + s.text).join('\n'),
      segments, hop: reply?.hop ?? 0, ...(singleRound && { singleRound: true as const }),
      ...(reply?.delegationBlocked && { delegationBlocked: true as const }),
    }
    this.messages.push(message)
    budget.rootMessageId ??= message.id
    this.journal?.message(message, reply ? reply.text === undefined ? 'transfer' : 'final' : 'user',
      budget.rootMessageId, key)
    this.events.publish({ type: 'message', message })
    if (!distribute || message.hop > 6) return message
    if (reply) {
      const job = this.jobs.get(reply.source.taskId)
      if (job && (job.assignment || this.planning.enabled)) {
        if (reply.text === undefined && !job.toolMessages?.some(m => m.id === message.id)) {
          job.toolMessages ??= []
          job.toolMessages.push(message)
          // A tool can send long before its execution has a final reply.
          // Keep the transfer private across concurrent reads and restarts.
          this.planning.pendingTransfers ??= []
          this.planning.pendingTransfers.push(message.id)
        }
        return message
      }
    } else if (this.planning.enabled) {
      const ids = targets(message)
      if (ids.length === 1) {
        const member = this.memberLane(ids[0]!).member
        const tree = bindPlan({ agent: member.handle, prompt: segments.map(s => s.text).join('\n') },
          memberMap(this.roster), () => randomUUID())
        const plan = newPlan(tree, message, message.id)
        this.planning.plans.push(plan)
        this.budgets.set(message.id, budget)
        this.planning.revision++
        this.schedulePlan(plan, budget, work)
        this.publishPlans()
      } else this.scheduleCoordination(message, budget, undefined, undefined, canControl)
      return message
    }
    for (const group of groups) {
      for (const member of this.roster) {
        if (!group.recipients.includes(member.id)) continue
        if (reply && budget.remaining === 0) return message
        this.queueDelivery(this.lanes.get(member.id)!, message, group, budget, work)
      }
    }
    return message
  }

  private get canPlan(): boolean {
    return this.lifecycle.planning !== false && this.room.contextMode !== 'direct'
  }

  private coordinationChanged(save: boolean) {
    if (this.stopped || this.sealed || this.storageFailed) return
    if (!save) {
      const request = this.planning.requests.find(r => r.state === 'running')
      if (request) this.events.publish({ type: 'coordination-preview', requestId: request.id, text: this.coordinator.view().preview ?? '' })
      return
    }
    this.events.batch(() => {
      this.planning.revision++
      this.publishPlans()
      this.checkpoint()
    })
  }

  private scheduleCoordination(message: Message, budget: Job['budget'], source?: Job, question?: TurnRecord, canControl = true) {
    const root = budget.rootMessageId!
    this.budgets.set(root, budget)
    this.journal?.budget(root, budget.remaining)
    requestDecision(this.planning, this.roster, message, root, this.planSnapshot().plans, {
      sourcePlan: source?.assignment?.planId, tools: source?.toolMessages, question, canControl,
    })
    this.planning.revision++
    // A plan task publishes the request together with its settlement.
    if (!source?.assignment) this.publishPlans()
  }

  private wakePlans(work: Set<Lane>, affected: StoredPlan[]) {
    if (affected.length) {
      const facts = planFacts(this.jobs.values())
      for (const plan of new Set(affected)) {
        const budget = this.budgets.get(plan.rootMessageId)
        if (budget) this.schedulePlan(plan, budget, work, facts)
      }
    }
    for (const lane of this.lanes.values()) if (lane.queue.length) work.add(lane)
  }

  /** Only the verified owner channel may submit unaddressed messages. */
  async askCoordinator(input: CoordinatorInput, actor = 'owner', canControl = true) {
    const parsed = coordinatorInput.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const data = parsed.data
    this.check(data.room)
    if (this.archiving) invalid('room-closing')
    const key = operationKey(actor, data.requestId, [{ to: [], text: JSON.stringify([data.questionId, data.text]) }], data.singleRound)
    const id = this.journal?.receipt(key.actor, key.request, key.digest)
    if (id) {
      await this.flush()
      const saved = this.messages.find(m => m.id === id)
      if (!saved) invalid('storage-failed')
      return { message: structuredClone(saved), requestId: data.requestId }
    }
    if (!this.canPlan || !this.planning.enabled) invalid('unsupported-action')
    const question = data.questionId ? this.planning.requests.find(r => r.id === data.questionId) : undefined
    if (data.questionId && question?.state !== 'waiting') invalid('stale-control')
    const message = this.events.batch(() => {
      const m: Message = {
        id: randomUUID(), seq: this.room.nextSeq++, createdAt: timestamp(), kind: 'chat', source: null,
        from: { kind: 'human', name: 'User' }, text: data.text, segments: [], hop: 0,
        ...((data.singleRound || question?.singleRound) && { singleRound: true })
      }
      this.messages.push(m)
      this.journal?.message(m, 'user', m.id, key)
      this.events.publish({ type: 'message', message: m })
      this.scheduleCoordination(m, { rootMessageId: m.id, remaining: m.singleRound ? 0 : 24 }, undefined, question, canControl)
      this.checkpoint()
      this.releaseMessage(m, new Set())
      return m
    })
    await this.flush()
    return { message: structuredClone(message), requestId: data.requestId }
  }

  orchestrate(principal: string, input: OrchestrationCommand): Promise<CommandReceipt> {
    const parsed = orchestrationCommand.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const cmd = parsed.data
    this.check(cmd.room)
    if (!this.canPlan) invalid('unsupported-action')
    if (this.events.streamId !== cmd.streamId) invalid('stale-stream')
    return this.commands.run(principal, 'orchestration', cmd, async () => {
      this.check(cmd.room)
      if (this.archiving) invalid('room-closing')
      if (this.planning.revision !== cmd.expectedRevision) invalid('stale-control')
      const cancel: string[] = []
      const affected: StoredPlan[] = []
      this.events.batch(() => {
        if (cmd.action === 'configure') this.coordinator.configure(cmd.config, cmd.interrupt)
        else if (cmd.action === 'disable') this.coordinator.configure(undefined)
        else if ('coordinationId' in cmd) {
          const turn = this.planning.requests.find(r => r.id === cmd.coordinationId)
          if (cmd.action === 'approve' || cmd.action === 'reject') {
            if (turn?.state !== 'awaiting_approval' || !turn.review) invalid('stale-control')
            if (cmd.action === 'reject') return this.rejectPlan(turn)
            return this.approvePlan(turn)
          }
          if (!turn || !['waiting', 'failed', 'interrupted'].includes(turn.state)) invalid('stale-control')
          if (cmd.action === 'abandon') {
            turn.state = 'abandoned'
            affected.push(...releaseRequest(this.planning, turn.id))
          } else {
            if (!this.planning.enabled || turn.state === 'waiting') invalid('unsupported-action')
            turn.state = 'pending'
            delete turn.error
          }
        } else if ('planId' in cmd) {
          const plan = this.planning.plans.find(p => p.id === cmd.planId)
          if (!plan || plan.cancelled || planView(plan, planFacts(this.jobs.values()).get(plan.id)).state === 'completed') {
            invalid('stale-control')
          }
          if (cmd.action === 'cancel') this.stopPlan(plan, cancel)
          else plan.paused = cmd.action === 'pause'
          if (cmd.action === 'resume') affected.push(plan)
        } else invalid('unsupported-action')
        this.commitPlanControl(affected)
      })
      await this.flush()
      for (const task of cancel) await this.cancel(task)
      this.coordinator.pump()
    })
  }

  private commitPlanControl(affected: StoredPlan[]) {
    const work = new Set<Lane>()
    this.wakePlans(work, affected)
    this.coordinationChanged(true)
    this.afterCommit(() => { for (const lane of work) { this.drain(lane); this.refresh(lane) } })
  }

  private spendReservation(job: Job) {
    const plan = this.planFor(job)
    const index = plan.reservations.indexOf(job.assignment!.nodeId)
    if (index < 0) return
    if (!job.budget.remaining) invalid('budget-exhausted')
    plan.reservations.splice(index, 1)
    job.budget.remaining--
  }

  /** Called inside a plan commit. Retire the queue ticket before publishing
   * any new grant. A stale scheduler callback also checks queue membership. */
  private retireQueued(job: Job) {
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)
    if (!lane || d.state !== 'accepted') invalid('invalid-target')
    const index = lane.queue.indexOf(job)
    if (index < 0) invalid('invalid-target')
    this.scheduler.withdraw(this.id, d.memberId)
    if (index === 0) {
      clearTimeout(lane.wake)
      lane.wake = undefined
    }
    lane.queue.splice(index, 1)
    job.retiredInput = true
    job.input = undefined
    d.state = 'cancelled'
    d.outcome = 'cancelled'
    d.completedAt = Date.now()
    if (d.executionId) this.journal?.phase(job, 'settled', { status: 'cancelled' })
    this.transition(job)
    this.journal?.task(job, 'task.cancelled')
  }

  private stopPlan(plan: StoredPlan, cancel: string[]) {
    plan.cancelled = true
    plan.reservations = []
    for (const turn of this.planning.requests) {
      if (turn.sourcePlan !== plan.id && !plan.holds.includes(turn.id)) continue
      if (turn.state === 'applied' || turn.state === 'abandoned' || turn.state === 'rejected') continue
      if (turn.sourcePlan !== plan.id && turn.review?.edit?.planId !== plan.id &&
        this.planning.plans.some(other => other !== plan && other.holds.includes(turn.id))) {
        plan.holds = plan.holds.filter(id => id !== turn.id)
        continue
      }
      turn.state = 'abandoned'
      delete turn.review
      this.coordinator.abandonActive(turn)
      releaseRequest(this.planning, turn.id)
    }
    for (const job of this.jobs.values()) {
      if (job.assignment?.planId !== plan.id) continue
      job.retiredInput = true
      if (job.delivery.state === 'accepted') this.retireQueued(job)
      else if (job.delivery.state === 'running') {
        cancel.push(job.delivery.id)
      } else this.transition(job)
    }
  }

  private finishCoordination(turn: TurnRecord, frame: Frame, result: DispatchResult, modelInfo?: ModelInfo) {
    if (turn.state !== 'running') return
    const parsed = result.status === 'completed' && parseCoordinatorReply(result.text)
    const source = this.messages.find(m => m.id === turn.messageId)
    const budget = this.budgets.get(turn.root)
    const binding = this.planning.binding
    this.events.batch(() => {
      if (!parsed || !source || !budget || !binding || turn.bindingId !== binding.id) {
        const error = result.status === 'completed' ? 'invalid-decision' :
          result.status === 'failed' ? result.code : result.status
        this.coordinator.reject(turn, error, result.status === 'interrupted')
        return
      }
      let decision: Resolution
      try {
        decision = prepareDecision(this.planning, turn, frame, source, parsed, this.roster, [...this.jobs.values()], budget.remaining)
        this.checkAmendment(decision)
      } catch (error) {
        const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'invalid-decision'
        this.coordinator.reject(turn, code)
        return
      }
      const name = binding.config.name ?? 'Coordinator'
      if (decision.review) {
        turn.action = decision.action
        this.coordinator.discardConversation(turn)
        if (this.planning.config?.planApproval === 'strict') return this.rejectPlan(turn, decision.review.issues[0]!.code)
        turn.state = 'awaiting_approval'
        turn.review = { ...decision.review, name, modelInfo }
        // While interpreting an owner message any active plan may be the
        // target. Once the proposal is known, hold only the affected plan.
        const target = turn.review.edit?.planId ?? turn.sourcePlan
        this.commitPlanControl(releaseRequest(this.planning, turn.id, target))
        return
      }
      binding.after = Math.max(binding.after, source.seq)
      this.applyDecision(turn, decision, name, modelInfo)
    })
  }

  private checkAmendment(decision: Resolution) {
    if (decision.amendment?.retired.some(job => !this.lanes.get(job.delivery.memberId)?.queue.includes(job))) {
      invalid('invalid-target')
    }
  }

  private approvePlan(turn: TurnRecord) {
    if (!this.planning.enabled) invalid('unsupported-action')
    const source = this.messages.find(m => m.id === turn.messageId)
    const budget = this.budgets.get(turn.root)
    const review = turn.review
    if (!source || !budget || !review) invalid('stale-control')
    const decision = prepareDecision(this.planning, turn, undefined, source, review,
      this.roster, [...this.jobs.values()], budget.remaining)
    this.checkAmendment(decision)
    this.applyDecision(turn, decision, review.name, review.modelInfo)
  }

  private rejectPlan(turn: TurnRecord, error?: string) {
    turn.state = 'rejected'
    turn.error = error
    delete turn.review
    this.commitPlanControl(releaseRequest(this.planning, turn.id))
  }

  private applyDecision(turn: TurnRecord, decision: Resolution, name: string, modelInfo?: ModelInfo) {
    if (decision.amendment) {
      const { active, updated, retired } = decision.amendment
      for (const job of retired) this.retireQueued(job)
      if (active) this.planning.plans[this.planning.plans.indexOf(active)] = updated
      else this.planning.plans.push(updated)
      turn.planId = updated.id
    }
    delete turn.review
    turn.options = decision.options
    const m: Message = {
      id: randomUUID(), seq: this.room.nextSeq++, createdAt: timestamp(), kind: 'chat', coordinator: true,
      from: { kind: 'system', name, ...(modelInfo && { modelInfo }) },
      text: decision.text, segments: [], source: null, hop: 0
    }
    this.messages.push(m)
    this.journal?.message(m, 'coordinator', turn.root)
    this.events.publish({ type: 'message', message: m })
    turn.responseId = m.id
    turn.action = decision.action
    turn.state = decision.action === 'ask_user' ? 'waiting' : 'applied'
    const affected = turn.state === 'waiting' ? [] : releaseRequest(this.planning, turn.id)
    if (decision.amendment) affected.push(decision.amendment.updated)
    const work = new Set<Lane>()
    this.wakePlans(work, affected)
    this.coordinationChanged(true)
    this.releaseRequestMessages(turn)
    this.releaseMessage(m, work)
  }

  private planSnapshot(): OrchestrationView {
    const facts = planFacts(this.jobs.values())
    return {
      ...this.coordinator.view(),
      plans: this.planning.plans.map(p => planView(p, facts.get(p.id)))
    }
  }

  /** A new task binding changes the view without editing the plan revision. */
  private publishPlans(): void {
    this.events.publish(() => ({ type: 'orchestration', orchestration: this.planSnapshot() }))
  }

  /** Trusted runtime entry for fixed plans. A user message supplies the group;
   * the plan (never the raw message) releases member tasks. */
  async submitPlan(text: string, input: Plan): Promise<string> {
    this.check(this.id)
    if (this.archiving) invalid('room-closing')
    if (this.lifecycle.planning === false || this.room.contextMode === 'direct') invalid('unsupported-action')
    const segments = parseMentions(text, this.roster)
    const tree = bindPlan(input, memberMap(this.roster), () => randomUUID())
    const recipients = new Set(segments.flatMap(s => s.to))
    if (!recipients.has('all') && calls(tree).some(c => !recipients.has(c.memberId))) invalid('unknown-recipient')
    const plan = this.events.batch(() => {
      const work = new Set<Lane>()
      const budget: Job['budget'] = { remaining: 24 }
      const source = this.recordMessage(segments, null, budget, work, undefined, false, false)
      const plan = newPlan(tree, source, source.id)
      this.planning.plans.push(plan)
      this.budgets.set(source.id, budget)
      this.planning.revision++
      this.schedulePlan(plan, budget, work)
      this.publishPlans()
      this.checkpoint()
      this.releaseMessage(source, work)
      return plan
    })
    await this.flush()
    return plan.id
  }

  private planFor(job: Job): StoredPlan {
    const plan = this.planning.plans.find(item => item.id === job.assignment?.planId)
    if (!plan) invalid('invalid-execution-fence')
    return plan
  }

  private handoffDepth(job: Job) {
    if (!job.assignment) return job.trigger.hop
    const plan = this.planFor(job)
    return plan.handoffs.find(h => h.nodeId === job.assignment!.nodeId)?.depth ?? plan.depth
  }

  private schedulePlan(plan: StoredPlan, budget: Job['budget'], work: Set<Lane>, facts = planFacts(this.jobs.values())): void {
    if (!permitsDispatch(plan)) return
    const source = this.messages.find(m => m.id === plan.sourceMessageId)
    if (!source) invalid('invalid-execution-fence')
    const ready = evaluatePlan(plan, facts.get(plan.id)).ready
    for (const { call, rounds, judgment } of ready) {
      const lane = this.lanes.get(call.memberId)
      if (!lane || lane.member.handle !== call.agent || lane.retired) {
        if (!plan.holds.includes('member-removed')) plan.holds.push('member-removed')
        break
      }
      const assignment: Assignment = {
        planId: plan.id, revision: plan.revision, nodeId: call.id,
        rounds, judgment, through: this.room.nextSeq - 1
      }
      this.queueDelivery(lane, source, groupForPlan(this.room, plan, source, call.memberId), budget, work, assignment)
    }
  }

  private canDispatch(job: Job): boolean {
    return !job.assignment || permitsDispatch(this.planFor(job))
  }

  private nextJob(lane: Lane) {
    for (const job of lane.queue) {
      if (job.awaitingReview) return
      if (this.canDispatch(job)) return job
      // Frozen inputs may already have reserved this member's execution slot.
      if (job.delivery.executionId) return
    }
    return undefined
  }

  private queueDelivery(lane: Lane, message: Message, group: Group, budget: Job['budget'],
    work: Set<Lane>, assignment?: Assignment): void {
    const member = lane.member
    const delivery: Delivery = {
      id: randomUUID(), roomId: this.id, messageId: message.id, memberId: member.id, seq: message.seq,
      handle: member.handle, name: member.name, role: member.role,
      groupId: group.groupId, segmentIds: group.segmentIds, returnAudienceIds: group.returnAudienceIds,
      executionId: null, state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null,
      replyMessageId: null,
    }
    const job: Job = { revision: 0, delivery, trigger: message, budget, assignment, cancelling: false, attempts: [] }
    this.jobs.set(delivery.id, job)
    if (lane.stopping) {
      job.retiredInput = true
      delivery.state = 'cancelled'
      delivery.outcome = 'cancelled'
      delivery.error = 'member_removing'
      delivery.completedAt = Date.now()
    } else if (lane.queue.length >= this.limit) {
      delivery.state = 'failed'
      delivery.outcome = 'failed'
      delivery.error = 'queue_full'
      delivery.completedAt = Date.now()
    } else {
      if (assignment) this.spendReservation(job)
      else if (message.source) budget.remaining--
      if (lane.queue.some(other => other.awaitingReview)) job.awaitingReview = true
      lane.queue.push(job)
    }
    this.transition(job)
    this.journal?.task(job, delivery.state === 'failed' ? 'task.full'
      : delivery.state === 'cancelled' ? 'task.cancelled' : 'task.queued', true)
    work.add(lane)
  }

  private displayModel(lane: Lane): void {
    const fallback = lane.running?.modelRevision !== undefined ? lane.running.configured : lane.configured
    const model = lane.running?.selection ?? lane.selected ?? fallback ?? null
    const previous = lane.member.modelInfo
    if (previous?.model === model?.model && previous?.reasoningEffort === model?.reasoningEffort &&
        previous?.source === model?.source) return
    lane.member.modelInfo = model
    this.publishMember(lane)
  }

  private preview(event: AgentEvent): void {
    const job = this.lanes.get(event.memberId)?.running
    if (!job || job.cancelling || this.stopped) return
    const d = job.delivery
    if (event.taskId !== d.id || event.executionId !== d.executionId || d.state !== 'running') return
    if (!Number.isSafeInteger(event.sequence) || event.sequence <= (job.sequence ?? 0)) return
    const first = !job.sequence
    if (first && this.journal && job.phase === 'intent') {
      this.journal.phase(job, 'accepted')
      this.checkpoint()
    }
    job.sequence = event.sequence
    const now = event.observedAt ?? Date.now()
    if (event.restoredSnapshot) {
      const restored = event.restoredSnapshot
      if (restored.memberId !== d.memberId || restored.taskId !== d.id || restored.executionId !== d.executionId ||
          restored.sequence !== event.sequence) return
      const previous = job.observation?.interactions
      job.observation = structuredClone(restored)
      if (restored.interactions) job.observation.interactions = restored.interactions.map(card => {
        const old = previous?.find(item => item.interactionId === card.interactionId)
        return old && old.revision > card.revision ? old : structuredClone(card)
      })
    } else if (job.observation) {
      observe(job.observation, event, now)
      job.observation.sequence = event.sequence
    }
    if (this.journal && (event.name === 'interaction.changed' || event.restoredSnapshot)) {
      for (const card of job.observation?.interactions ?? []) this.journal.card(job, card)
      this.checkpoint()
    }
    if (this.journal && event.name === 'activity.changed' && event.activity === 'retrying') {
      this.journal.event('execution.retrying', this.journal.ref(job))
      this.checkpoint()
    }
    if (job.decisions && (event.name === 'interaction.changed' || event.restoredSnapshot)) {
      const cards = job.observation?.interactions
      for (const id of job.decisions.keys()) {
        if (!cards?.some(card => card.interactionId === id)) job.decisions.delete(id)
      }
    }
    if (event.name === 'model.reported') {
      const lane = this.lanes.get(event.memberId)!
      const selection = reportedModel(event.model, event.reasoningEffort)
      if (event.scope === 'turn') job.selection = selection
      else lane.selected = selection
      this.displayModel(lane)
    } else if (event.name === 'text.delta') {
      d.partial = (d.partial + event.text).slice(-4000)
      this.events.publish({ type: 'delta', deliveryId: d.id, executionId: event.executionId, text: event.text })
    } else if (event.name === 'text.replace') {
      if (event.restoredModel) {
        job.selection = projectModel(event.restoredModel)
        this.displayModel(this.lanes.get(event.memberId)!)
      }
      d.partial = event.text.slice(-4000)
    }
    if (first || event.name !== 'text.delta' || now - (job.lastReportedAt ?? 0) >= 1000) {
      job.lastReportedAt = now
      this.events.publish({ type: 'delivery', delivery: this.deliveryView(job) })
    }
  }

  private blocked(lane: Lane): boolean {
    return !!(this.storageFailed || lane.retired || lane.stopping || lane.blocked || lane.paused || lane.control || lane.wake ||
      lane.acks.full || lane.applying || lane.policy.blocked || this.stopped)
  }

  private drain(lane: Lane): void {
    if (this.writing && !this.storageFailed && !this.stopped) {
      this.postponed.add(lane)
      return
    }
    const memberId = lane.member.id
    if (this.blocked(lane)) {
      this.scheduler.withdraw(this.id,memberId)
      return
    }
    if (lane.policy.pending) {
      this.scheduler.withdraw(this.id,memberId)
      if (lane.running && (!lane.policy.immediate || !lane.adapter.sessionId || lane.adapter.status !== 'running')) return
      if (!lane.policy.immediate && !lane.queue.length) return
      lane.applying = Promise.resolve().then(async () => {
        if (lane.retired || this.stopped) return
        await lane.policy.apply()
        if (lane.retired || this.stopped) return
        lane.priorSession ??= lane.adapter.sessionId
        lane.applying = undefined
        this.publishPolicy(lane)
      }).catch(() => {
        lane.applying = undefined
        this.storageFailed = true
      }).finally(() => {
        this.drain(lane)
        this.refresh(lane)
        this.notifyIdle()
      })
      return
    }
    if (lane.running) return
    const job = this.nextJob(lane)
    if (!job) return this.scheduler.withdraw(this.id,memberId)
    const eligible = () => !job.awaitingReview && !this.blocked(lane) && !lane.policy.pending && !lane.running &&
      this.nextJob(lane) === job
    this.scheduler.offer({
      room:this.id, memberId, taskId:job.delivery.id, executionId:job.delivery.executionId,
      cwd:lane.options.cwd ?? this.room.cwd, eligible,
      dispatch: grant => this.dispatch(lane,job,grant),
      unavailable: () => {
        lane.queue.splice(lane.queue.indexOf(job), 1)
        const d = job.delivery
        job.capacity = undefined
        d.state = 'failed'
        d.outcome = 'failed'
        d.error = 'workspace_unavailable'
        d.completedAt = Date.now()
        if (this.journal) {
          if (d.executionId) this.journal.phase(job, 'settled', { status: 'failed', code: 'unavailable' })
          else this.journal.task(job, 'execution.failed')
          this.checkpoint()
        }
        this.publishExecution(job)
        this.drain(lane)
        this.refresh(lane)
        this.notifyIdle()
      },
      waiting: reason => {
        if (!eligible() || job.capacity === reason) return
        job.capacity = reason
        this.transition(job, false)
      },
      overlap: workload => {
        if (lane.retired || this.stopped || lane.running !== job || job.delivery.state !== 'running') return
        job.workload = workload
        this.events.publish({ type:'delivery', delivery:this.deliveryView(job) })
      },
    })
  }

  private dispatch(lane: Lane, job: Job, grant: Grant): void {
    lane.queue.splice(lane.queue.indexOf(job), 1)
    lane.running = job
    lane.grant = grant
    job.capacity = undefined
    job.admission = grant.grantId
    job.route = undefined
    job.workload = undefined
    lane.settling = this.perform(lane, job, grant.executionId).catch(() => {
      // A failed checkpoint must stop further dispatch and withhold ACK.
      this.storageFailed = true
    }).finally(() => {
      if (lane.grant !== grant) return
      lane.running = undefined
      lane.settling = undefined
      if (this.stopped || lane.retired) return // release after the adapter has actually been disposed
      if (lane.blocked === job) this.scheduler.hold(grant)
      else this.releaseGrant(lane)
      this.drain(lane)
      this.refresh(lane)
      this.notifyIdle()
    })
  }

  private async perform(lane: Lane, job: Job, executionId: string): Promise<void> {
    const { member, adapter } = lane
    const { delivery: d, trigger } = job
    job.modelRevision = lane.modelRevision
    job.configured = lane.configured
    const selection = lane.modelRevision ? modelValues(lane.options) : undefined
    job.selection = undefined
    job.sequence = 0
    d.executionId = executionId
    d.state = 'running'
    d.startedAt = Date.now()
    job.lastReportedAt = undefined
    job.decisions = undefined
    job.observation = { memberId: member.id, taskId: d.id, executionId, sequence: 0, status: 'running',
      activity: 'initializing', startedAt: d.startedAt, lastActivityAt: 0, preview: '' }
    member.status = 'running'
    member.lastError = null
    if (job.input === undefined) {
      const current = this.roster.filter(m => m !== member).map(m => m.id)
      const prior = lane.peerIds
      const changed = !prior || (job.needsPeers ?? (current.length !== prior.length || current.some((id, i) => prior[i] !== id)))
      job.peerIds = current
      job.after ??= lane.after
      job.needsPeers = changed
      const update = changed ? (job.after ? 'Updated peers: ' : 'Peers: ') + peers(member, this.roster) + '\n\n' : ''
      job.historyPolicy ??= this.room.historyPolicy
      delete d.historyTruncated
      job.input = update + buildInput(this.room.contextMode, member.id, job.after, this.messages, trigger, d.groupId,
        job.historyPolicy, () => { d.historyTruncated = true }, job.assignment && {
          ...job.assignment, prompt: assignedCall(this.planFor(job), job.assignment).prompt,
        }, withheldMessages(this.planning))
    }
    this.journal?.phase(job, 'prepared')
    this.checkpoint()
    this.publishMember(lane)
    this.publishExecution(job)
    if (this.writing) await this.flush()
    if (this.journal && !job.cancelling && !this.stopped && !lane.retired) {
      this.journal.phase(job, 'intent')
      this.checkpoint()
      await this.flush()
    }
    if (this.stopped || lane.retired || this.storageFailed) return
    let outcome: DispatchResult
    let confirm: PostCommitAck | undefined
    let requiresAck = false
    try {
      const prefix = member.adapter.kind === 'agy' && lane.fork && lane.firstTurnPending
        ? forkIntroduction + '\n\n'
        : member.adapter.kind === 'dsh' && !adapter.usesSessionInstructions && lane.firstTurnPending
          ? instructions(this.room.name, member) + '\n\n'
          : lane.instructionVersion < ROOM_INSTRUCTION_VERSION
            ? 'Updated room rules (replace earlier collaboration and delegation rules):\n' + roomRules + '\n\n' : ''
      const verified = member.adapter.kind !== 'dsh' || !lane.priorSession || await lane.verifyNative()
      if (this.stopped || lane.retired || this.storageFailed) return
      if (job.cancelling) outcome = { status: 'cancelled' }
      else if (!verified) outcome = { status: 'failed', code: 'resume_failed' }
      else {
        outcome = await adapter.execute({ taskId: d.id, executionId, input: prefix + job.input, ...(selection && { selection }) })
        requiresAck = adapter.requiresAck?.(executionId, outcome) === true
        confirm = lane.acks.afterCommit(executionId, outcome)
      }
    } catch {
      // An injected adapter can throw after handing work to a backend.
      // Without a terminal result the original execution remains uncertain.
      outcome = { status: 'interrupted' }
    }
    // The Host owns the commit decision even if a backend finishes during cancellation.
    if (this.stopped || lane.retired || this.storageFailed) return
    lane.priorSession ??= adapter.sessionId
    if ('text' in outcome || adapter.firstPromptPending === false) lane.firstTurnPending = false
    if (outcome.status === 'interrupted') {
      lane.blocked = job
      job.uncertain = true
    } else if (job.cancelling) outcome = { status: 'cancelled' }
    if (outcome.status === 'busy') {
      // This attempt never started. Keep identity, input and budget, and let
      // other members run while this one waits at the head of its lane.
      d.state = 'accepted'
      d.startedAt = null
      job.observation = undefined
      d.partial = ''
      member.status = 'idle'
      lane.queue.unshift(job)
      this.journal?.phase(job, 'busy')
      this.checkpoint()
      job.busyDelay = Math.min((job.busyDelay ?? 25) * 2, 2000)
      lane.wake = setTimeout(() => {
        lane.wake = undefined
        this.drain(lane)
      }, job.busyDelay)
      this.publishMember(lane)
      this.publishExecution(job)
      if (this.writing) await this.flush()
      return
    }
    const committed = this.events.batch(() => {
      const work = new Set<Lane>()
      if (!this.settle(lane, job, executionId, outcome, work, requiresAck)) return false
      this.checkpoint()
      this.afterCommit(() => this.waiters.close(member.id, executionId))
      if (d.replyMessageId) this.releaseMessage(this.messages.at(-1)!, work)
      else this.afterCommit(() => {
        for (const item of work) {
          this.drain(item)
          this.refresh(item)
        }
        this.coordinator.pump()
      })
      return true
    })
    if (this.writing) await this.flush()
    if (committed) confirm?.()
  }

  private settle(lane: Lane, job: Job, executionId: string, result: ExecutionResult, work: Set<Lane>, needsAck: boolean): boolean {
    const { member } = lane
    const d = job.delivery
    if (d.executionId !== executionId || d.state !== 'running') return false
    if ('text' in result && result.modelInfo) member.modelInfo = projectModel(result.modelInfo) ?? member.modelInfo
    // Never route a locally clipped response or a backend's unfinished output.
    if (result.status === 'completed' && result.text.trim().length > 16_000) {
      result = { status: 'truncated', reason: 'max_tokens', text: result.text }
    }
    lane.policy.onResult(result)
    d.outcome = result.status
    this.journal?.expireCards(job)
    if (job.observation) {
      job.observation.preview = ''
      job.decisions = undefined
      delete job.observation.interactions
      job.observation.status = 'settled'
      delete job.observation.retry
      job.observation.activity = 'unknown'
    }
    d.partial = ''
    d.completedAt = Date.now()
    this.journal?.phase(job, result.status === 'interrupted' ? 'interrupted' : 'settled', result, needsAck)
    member.status = 'idle'
    if (result.status === 'failed' || result.status === 'interrupted') {
      d.state = 'failed'
      d.error = result.status === 'failed' ? result.code : 'interrupted'
      if (result.status === 'failed' && result.permissionMismatch) d.permissionMismatch = result.permissionMismatch
      if (result.status === 'failed' && member.adapter.kind === 'dsh' && result.nativeFailure) {
        const detail = nativeFailure.safeParse(result.nativeFailure)
        if (detail.success) d.nativeFailure = detail.data
      }
      member.status = 'error'
      member.lastError = d.error
    } else if (result.status === 'cancelled') {
      d.state = 'cancelled'
    } else {
      d.state = 'replied'
      lane.instructionVersion = Math.max(lane.instructionVersion, ROOM_INSTRUCTION_VERSION)
      if (job.peerIds) lane.peerIds = job.peerIds
      lane.after = Math.max(lane.after, job.assignment?.through ?? job.trigger.seq)
      const judgment = result.status === 'completed' && job.assignment?.judgment ? parseJudgment(result.text) : undefined
      if (job.assignment && judgment) job.assignment.decision = judgment.decision
      const reply = result.status === 'completed' ? parseDelegations(judgment?.text ?? result.text, this.roster, member.id)
        : { text: result.text, segments: [] }
      const body = reply.text.trim()
      const note = result.status === 'truncated' ? '[truncated]' : result.status === 'refused' ? '[refused]' : ''
      const text = [body.slice(0, 16_000), note].filter(Boolean).join('\n')
      if (text) {
        const source: Source = { taskId: d.id, executionId, messageId: d.messageId, groupId: d.groupId,
          segmentIds: d.segmentIds, returnAudienceIds: d.returnAudienceIds }
        // Keep the answer visible, but never project a blocked command into addressed history or the queue.
        const delegationBlocked = job.trigger.singleRound && reply.segments.length > 0
        const hop = this.handoffDepth(job) + 1
        d.replyMessageId = this.recordMessage(delegationBlocked ? [] : reply.segments,
          { member, source, text, delegationBlocked, hop }, job.budget, work, undefined, false, !job.assignment).id
      }
      if (result.status === 'completed' && (job.assignment || this.planning.enabled) && !job.trigger.singleRound &&
        !(job.assignment && this.planFor(job).cancelled) &&
        availableBudget(this.planning, job.budget.rootMessageId!, job.budget.remaining) > 0 &&
        (!job.assignment?.judgment || judgment?.decision !== undefined)) {
        const message = d.replyMessageId ? this.messages.at(-1) : job.toolMessages?.at(-1)
        if (message && message.hop <= 6 && (message.segments.length || job.toolMessages?.length)) {
          this.scheduleCoordination(message, job.budget, job)
        }
      }
    }
    delete job.toolMessages
    // Replied jobs cannot be retried. Avoid retaining a second copy of potentially large history.
    if (d.state === 'replied') job.input = undefined
    if (lane.modelRevision !== job.modelRevision) lane.selected = undefined
    member.modelInfo = lane.selected ?? lane.configured ?? null
    job.selection = undefined
    job.attempts.push({ executionId, startedAt: d.startedAt!, completedAt: d.completedAt,
      outcome: result.status, error: d.error, ...(d.nativeFailure && { nativeFailure: d.nativeFailure }) })
    this.publishMember(lane)
    this.transition(job)
    this.journal?.task(job)
    if (job.assignment) {
      this.schedulePlan(this.planFor(job), job.budget, work)
      this.publishPlans()
    }
    return true
  }

  async cancel(taskId: string): Promise<boolean> {
    const job = this.jobs.get(taskId)
    if (!job || this.sealed || this.stopped || this.storageFailed || job.cancelling) return false
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    if (d.state === 'accepted') {
      const index = lane.queue.indexOf(job)
      if (index < 0) return false
      lane.queue.splice(index, 1)
      if (index === 0) this.scheduler.withdraw(this.id,d.memberId)
      job.capacity = undefined
      if (index === 0) {
        clearTimeout(lane.wake)
        lane.wake = undefined
      }
      d.state = 'cancelled'
      d.outcome = 'cancelled'
      d.completedAt = Date.now()
      if (this.journal) {
        if (d.executionId) this.journal.phase(job, 'settled', { status: 'cancelled' })
        this.journal.task(job, 'task.cancelled')
        this.checkpoint()
      }
      this.publishExecution(job)
      if (this.writing) await this.flush()
      this.drain(lane)
      this.refresh(lane)
      this.notifyIdle()
      return true
    }
    if (d.state !== 'running') return false
    job.cancelling = true
    d.partial = ''
    this.journal?.expireCards(job)
    if (job.observation) delete job.observation.interactions
    if (this.journal) {
      this.journal.phase(job, 'cancelling')
      this.checkpoint()
    }
    this.publishExecution(job)
    if (this.writing) await this.flush()
    if (d.executionId) this.waiters.close(d.memberId, d.executionId)
    if (lane.running === job && d.state === 'running') await lane.adapter.cancel(taskId).catch(() => false)
    return true
  }

  retry(taskId: string): void {
    const job = this.jobs.get(taskId)
    if (!job || this.stopped || this.storageFailed) invalid('unknown-task')
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    if (!canRetry(job, lane, this.limit)) invalid('not-retryable')
    if (job.assignment) {
      const plan = this.planFor(job)
      if (plan.cancelled || !calls(plan.tree).some(c => c.id === job.assignment!.nodeId)) invalid('not-retryable')
      this.spendReservation(job)
    }
    // A queue-full job was recorded for display but never spent its budget.
    if (!job.assignment && d.error === 'queue_full' && job.trigger.source) {
      if (!job.budget.remaining) invalid('budget-exhausted')
      job.budget.remaining--
    }
    this.journal?.event('task.retry', this.journal.ref(job))
    job.cancelling = false
    job.phase = undefined
    job.busyDelay = undefined
    job.observation = undefined
    d.state = 'accepted'
    d.startedAt = d.completedAt = null
    d.executionId = d.error = null
    delete d.permissionMismatch
    delete d.nativeFailure
    delete d.outcome
    if (lane.queue.some(other => other.awaitingReview)) job.awaitingReview = true
    lane.queue.push(job)
    if (this.journal) {
      this.journal.task(job, undefined, true)
      this.checkpoint()
    }
    this.publishExecution(job)
    this.drain(lane)
    this.refresh(lane)
  }

  private hasRunnable(): boolean {
    if (this.writing && !this.storageFailed) return true
    if (!this.stopped && !this.storageFailed && this.coordinator.running) return true
    return !this.stopped && !this.storageFailed && [...this.lanes.values()].some(lane =>
      lane.running || lane.control || lane.applying || (!lane.blocked && !lane.paused && !lane.policy.blocked &&
        this.nextJob(lane)))
  }

  private notifyIdle(): void {
    if (this.hasRunnable()) return
    for (const resolve of this.idle) resolve()
    this.idle.clear()
  }

  /** Quiescent includes tasks queued behind a pause or an uncertain turn. */
  waitForIdle(): Promise<void> {
    if (!this.hasRunnable()) return Promise.resolve()
    return new Promise(resolve => this.idle.add(resolve))
  }

  dispose(): Promise<void> {
    if (this.closing) return this.closing
    this.stopped = true
    for (const id of this.lanes.keys()) this.scheduler.withdraw(this.id,id)
    // Publish the same promise before any cleanup callback can re-enter.
    this.closing = Promise.resolve().then(() => this.closeAll())
    this.lifecycle.closing?.(this, this.closing)
    return this.closing
  }

  private async closeAll(): Promise<void> {
    this.waiters.close()
    this.events.close()
    this.postponed.clear()
    this.deferred.clear()
    while (this.writing) await this.writing
    if (this.lifecycle.remember && this.planning.revision && !this.sealed) {
      // Memory rooms keep a directory record when unmounted. Retain the
      // corresponding task facts, never an adapter or an assembled prompt.
      const memory = new RoomJournal()
      for (const [root, budget] of this.budgets) memory.budget(root, budget.remaining)
      for (const job of this.jobs.values()) if (job.assignment) memory.task(job)
      const { tasks, budget } = memory.take()
      for (const row of tasks) {
        if (row.delivery.state === 'running') {
          row.phase = 'interrupted'
          Object.assign(row.delivery, { state: 'failed', outcome: 'interrupted', error: 'interrupted', completedAt: Date.now() })
        }
      }
      this.lifecycle.remember(this.id, { tasks, budget, receipts: [] })
    }
    await this.coordinator.dispose()
    const results = await Promise.allSettled([...this.lanes.values()].map(lane => lane.release().finally(() => {
      if (this.journal && lane.grant && (lane.blocked ||
          (lane.running?.delivery.state === 'running' && lane.running.phase !== 'prepared'))) {
        this.scheduler.hold(lane.grant)
      } else this.releaseGrant(lane)
    })))
    if (!this.storageFailed) await this.lifecycle.closed?.(this.id)
    this.notifyIdle()
    if (results.some(r => r.status === 'rejected')) throw new Error('Member cleanup failed')
  }
}
