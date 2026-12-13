import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import type { AdapterBinding, AgentAdapter, AgentEvent, AgentSpec, DispatchResult, ExecutionResult, ModelInfo } from '../contracts/agent.js'
import { configuredModel, projectModel, reportedModel } from '../contracts/model.js'
import type {
  Delivery, FeedUpdate, Member, MemberControl, MemberOptions, MemberSession, Message, Room, RoomEvent, RoomOptions,
  SegmentInput, Snapshot, Source, TaskAttempt, TaskDetails, TaskSummary,
} from '../contracts/room.js'
import type { RoomRecord, StoredMember } from '../contracts/storage.js'
import type { ActiveExecution, ExecutionRef, ReadableMessage } from '../contracts/application.js'
import { readable, RoomWaiters, validateRange } from './reads.js'
import { bindingOwner, memberOptions } from '../storage/records.js'
import { Acknowledgements } from './acknowledgements.js'
import { buildInput, instructions, peers } from './context.js'
import { invalid, parseMentions, planSegments } from './segments.js'

export interface RoomAdapters {
  register(spec: AgentSpec, binding?: AdapterBinding): AgentAdapter
  remove(memberId: string): Promise<void>
}

interface RoomLifecycle {
  restored?: RoomRecord
  identityRef?: string
  save?(record: RoomRecord): void
  rosterChanged?(): void
}

interface Job {
  sequence?: number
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
}

interface Lane {
  options: MemberOptions
  priorSession?: string
  firstTurnPending: boolean
  instructionPeers: string[]
  owner: string
  peerIds: string[]
  retired?: boolean
  member: Member
  adapter: AgentAdapter
  unsubscribe: () => void
  after: number
  queue: Job[]
  running?: Job
  blocked?: Job
  paused: boolean
  control?: MemberControl
  configured?: ModelInfo
  selected?: ModelInfo
  acks: Acknowledgements
  wake?: NodeJS.Timeout
}

const timestamp = () => new Date().toISOString()

/** One room with an optional host checkpoint sink. Only this host owns queues, visibility and result publication. */
export class RoomService {
  readonly id: string
  private readonly room: Room
  private readonly roster: Member[]
  private readonly messages: Message[]
  private readonly jobs = new Map<string, Job>()
  private readonly waiters = new RoomWaiters()
  private readonly lanes = new Map<string, Lane>()
  private readonly listeners = new Map<(event: RoomEvent) => void, (connected: boolean) => void>()
  private readonly idle = new Set<() => void>()
  private readonly limit: number
  private readonly adapters: RoomAdapters
  private readonly lifecycle: RoomLifecycle
  private storageFailed = false
  private cursor = 0
  private closing?: Promise<void>
  private stopped = false

  constructor(options: RoomOptions, adapters: RoomAdapters, lifecycle: RoomLifecycle = {}) {
    this.lifecycle = lifecycle
    const { restored } = lifecycle
    this.id = restored?.room.id ?? options.id ?? randomUUID()
    this.limit = restored?.queueLimit ?? options.queueLimit ?? 20
    if (!Number.isSafeInteger(this.limit) || this.limit < 1) invalid('invalid-queue-limit')
    if (!this.id.trim() || this.id.length > 256 || !options.name.trim() || !isAbsolute(options.cwd)) invalid('invalid-room')
    const contextMode = options.mode ?? 'group'
    if (!['full', 'group', 'direct'].includes(contextMode)) invalid('invalid-mode')
    this.room = restored ? { ...restored.room } : {
      id: this.id, name: options.name, cwd: options.cwd, contextMode, nextSeq: 1, createdAt: timestamp(),
    }
    if (restored?.archivedAt) invalid('archived-room')
    this.cursor = restored?.cursor ?? 0
    this.messages = structuredClone(restored?.messages ?? [])
    this.adapters = adapters
    this.roster = []
    const inputs = (restored?.members.map(m => m.options) ?? options.members).map(config => this.normalize(config))
    for (const [i, config] of inputs.entries()) this.roster.push(this.describe(config, restored?.members[i]))
    try {
      for (const [i, member] of this.roster.entries()) this.attach(member, inputs[i]!, restored?.members[i])
      if (!restored) this.checkpoint()
    } catch (error) {
      void this.dispose()
      throw error
    }
  }

  private normalize(input: MemberOptions): MemberOptions {
    const config = memberOptions.safeParse(input)
    if (!config.success) invalid('invalid-member')
    return config.data
  }

  private describe(config: MemberOptions, prior?: StoredMember): Member {
    const { handle } = config
    if (this.roster.some(m => m.handle === handle)) invalid('invalid-handle')
    return {
      id: prior?.id ?? randomUUID(), roomId: this.id, handle, name: config.name ?? handle,
      role: config.role ?? '', brief: config.brief ?? '', createdAt: prior?.createdAt ?? timestamp(),
      status: 'idle', lastError: null,
      adapter: config.kind === 'kimi' ? { kind: 'kimi', transport: 'acp' }
        : config.kind === 'codex' ? { kind: 'codex', transport: 'app-server' }
          : { kind: 'dsh', provider: config.provider, preset: config.preset, permission: config.permission },
    }
  }

  private attach(member: Member, config: MemberOptions, prior?: StoredMember): void {
    const owner = bindingOwner(config, this.lifecycle.identityRef)
    if (prior?.binding && (prior.binding.owner !== owner || prior.binding.roomId !== this.id)) {
      invalid('binding-owner-mismatch')
    }
    const common = {
      memberId: member.id, cwd: config.cwd ?? this.room.cwd, model: config.model || undefined,
      instructions: instructions(this.room.name, member, this.roster),
    }
    const spec: AgentSpec = config.kind === 'dsh'
      ? { ...common, kind: config.kind, roomId: this.id, provider: config.provider,
          preset: config.preset, permission: config.permission }
      : { ...common, kind: config.kind }
    const adapter = this.adapters.register(spec, prior?.binding)
    if (adapter.unavailable) {
      member.status = 'error'
      member.lastError = adapter.unavailable
    }
    const configured = configuredModel(config.model)
    const selected = projectModel(adapter.modelInfo)
    member.modelInfo = selected ?? configured ?? null
    if (configured) member.adapter.model = configured.model
    const stop = adapter.subscribe(event => {
      if (event.memberId === member.id && this.lanes.get(member.id)?.adapter === adapter) this.preview(event)
    })
    const unwatch = adapter.subscribeModel?.(info => {
      const lane = this.lanes.get(member.id)
      if (!lane || lane.adapter !== adapter || this.stopped) return
      lane.selected = projectModel(info)
      if (!lane.running?.selection) this.displayModel(lane)
    })
    const unbind = adapter.subscribeBinding?.(() => {
      const current = this.lanes.get(member.id)
      if (current?.adapter !== adapter || this.stopped) return
      if (adapter.sessionId !== undefined || current.control === 'reset') current.priorSession = adapter.sessionId
      this.checkpoint()
    })
    const lane: Lane = {
      member, adapter, configured, selected, options: config, owner,
      priorSession: prior?.binding?.sessionId, firstTurnPending: prior?.binding?.firstTurnPending ?? true,
      instructionPeers: this.roster.filter(m => m !== member).map(m => m.id),
      peerIds: prior?.peerIds ?? this.roster.filter(m => m !== member).map(m => m.id),
      unsubscribe() { stop(); unwatch?.(); unbind?.() },
      after: prior?.lastSeq ?? 0, queue: [], paused: prior?.paused ?? false,
      acks: new Acknowledgements(adapter, () => this.drain(lane)),
    }
    this.lanes.set(member.id, lane)
    if (prior?.pending) {
      const delivery: Delivery = { ...prior.pending, state: 'failed', outcome: 'interrupted',
        error: 'interrupted', completedAt: prior.pending.completedAt ?? Date.now() }
      const trigger = this.messages.find(m => m.id === delivery.messageId)
      if (!trigger) invalid('invalid-execution-fence')
      member.status = 'error'
      member.lastError = 'interrupted'
      lane.blocked = { delivery, trigger, budget: { remaining: 0 }, cancelling: false,
        historical: true, uncertain: true, attempts: [] }
      this.jobs.set(delivery.id, lane.blocked)
    }
  }

  private checkpoint(): void {
    if (!this.lifecycle.save || this.stopped) return
    if (this.storageFailed) invalid('storage-failed')
    const members = [...this.lanes.values()].map((lane): StoredMember => {
      const { member, adapter, options } = lane
      const pending = lane.blocked?.delivery ??
        (lane.running?.delivery.state === 'running' ? lane.running.delivery : undefined)
      const binding: StoredMember['binding'] = {
        roomId: this.id, owner: lane.owner,
        memberId: member.id, kind: options.kind, cwd: options.cwd ?? this.room.cwd,
        sessionId: adapter.sessionId ?? lane.priorSession,
        firstTurnPending: lane.firstTurnPending && (adapter.firstPromptPending ?? !adapter.sessionId),
        interruptedExecutionId: pending?.executionId ?? undefined,
      }
      return { id: member.id, createdAt: member.createdAt, options, lastSeq: lane.after, peerIds: lane.peerIds,
        paused: lane.paused, binding, pending: pending && { ...pending, partial: '' } }
    })
    try {
      // Completed messages are immutable. The manager clones only at the external store boundary.
      this.lifecycle.save({ room: { ...this.room }, members, messages: this.messages.slice(),
        cursor: this.cursor, queueLimit: this.limit })
    } catch {
      this.storageFailed = true
      this.waiters.close()
      this.notifyIdle()
      invalid('storage-failed')
    }
  }

  addMember(input: MemberOptions): Member {
    this.check(this.id)
    const config = this.normalize(input)
    const member = this.describe(config)
    this.roster.push(member)
    try {
      this.attach(member, config)
      this.checkpoint()
    } catch (error) {
      this.roster.pop()
      const lane = this.lanes.get(member.id)
      if (lane) {
        this.lanes.delete(member.id)
        lane.unsubscribe()
        lane.acks.dispose()
        void this.adapters.remove(member.id).catch(() => {})
      }
      throw error
    }
    this.emit({ type: 'member', member })
    this.lifecycle.rosterChanged?.()
    return structuredClone(member)
  }

  async removeMember(memberId: string): Promise<boolean> {
    this.check(this.id)
    const lane = this.lanes.get(memberId)
    if (!lane) return false
    lane.retired = true
    this.waiters.close(memberId)
    this.lanes.delete(memberId)
    this.roster.splice(this.roster.indexOf(lane.member), 1)
    clearTimeout(lane.wake)
    lane.unsubscribe()
    lane.acks.dispose()
    for (const job of [lane.running, ...lane.queue]) {
      if (!job || !['running', 'accepted'].includes(job.delivery.state)) continue
      job.cancelling = true
      Object.assign(job.delivery, { state: 'cancelled', outcome: 'cancelled', partial: '', completedAt: Date.now() })
      this.emit({ type: 'delivery', delivery: job.delivery })
    }
    lane.queue.length = 0
    const retiring = this.adapters.remove(memberId)
    try {
      this.checkpoint()
      this.lifecycle.rosterChanged?.()
      this.notifyIdle()
    } finally {
      await retiring
    }
    return true
  }

  private check(id: string): void {
    if (this.storageFailed) invalid('storage-failed')
    if (id !== this.id || this.stopped) invalid('unknown-room')
  }

  subscribe(room: string, onEvent: (event: RoomEvent) => void, onConnection: (connected: boolean) => void = () => {}) {
    this.check(room)
    this.listeners.set(onEvent, onConnection)
    onConnection(true)
    return () => { this.listeners.delete(onEvent) }
  }

  private emit(update: FeedUpdate): void {
    const event: RoomEvent = { version: 2, roomId: this.id, cursor: ++this.cursor, ...update }
    for (const listener of this.listeners.keys()) {
      try { listener(structuredClone(event)) } catch { /* observers cannot abort a commit */ }
    }
  }

  async getState(room: string): Promise<Snapshot> {
    this.check(room)
    return structuredClone({ version: 2, ok: true, cursor: this.cursor, room: this.room,
      members: this.roster, messages: this.messages, deliveries: [...this.jobs.values()].map(j => j.delivery) })
  }

  async getHistory(room: string, since = 0) {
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
      lane.adapter.sessionId === sessionId && !lane.adapter.unavailable)
    if (matches.length > 1) invalid('ambiguous-session')
    return matches[0]?.member.id
  }

  active(memberId: string): ActiveExecution | undefined {
    const job = this.lanes.get(memberId)?.running
    if (this.stopped || this.storageFailed || !job || job.cancelling ||
        job.delivery.state !== 'running' || !job.delivery.executionId) return
    return {
      taskId: job.delivery.id, executionId: job.delivery.executionId,
      remaining: job.trigger.hop >= 6 ? 0 : job.budget.remaining, hop: job.trigger.hop,
      rootMessageId: job.budget.rootMessageId ?? job.trigger.id,
    }
  }

  async rosterFor(memberId: string) {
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
    const messages: ReadableMessage[] = []
    for (let i = this.messages.length - 1; i >= 0 && messages.length < limit; i--) {
      const message = this.messages[i]!
      if (message.seq <= since) break
      const view = readable(message, this.room.contextMode, memberId, running?.delivery)
      if (view) messages.push(view)
    }
    return messages.reverse()
  }

  async historyFor(memberId: string, since = 0, limit = 50) {
    this.memberLane(memberId)
    return { messages: this.read(memberId, since, limit) }
  }

  async waitFor(memberId: string | undefined, since = 0, timeoutMs = 60_000, signal?: AbortSignal, limit = 50,
    executionId?: string) {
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

  private session(lane: Lane): MemberSession {
    return {
      memberId: lane.member.id, handle: lane.member.handle, status: lane.adapter.status,
      bound: !!(lane.adapter.sessionId ?? lane.priorSession), paused: lane.paused, control: lane.control,
      interruptedTaskId: lane.blocked?.delivery.id, runningTaskId: lane.running?.delivery.id,
      queued: lane.queue.length, pendingAcks: lane.acks.size,
    }
  }

  getSessions(): MemberSession[] {
    this.check(this.id)
    return [...this.lanes.values()].map(lane => this.session(lane))
  }

  private retryable(job: Job, lane?: Lane): boolean {
    if (!lane || job.historical || lane.retired) return false
    const d = job.delivery
    return (d.state === 'cancelled' || d.state === 'failed') && !job.uncertain &&
      !lane.blocked && !lane.control && lane.queue.length < this.limit &&
      !(d.error === 'queue_full' && job.trigger.source && !job.budget.remaining)
  }

  private summary(job: Job): TaskSummary {
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    const state = d.state === 'accepted' ? (job.busyDelay ? 'deferred' : 'queued')
      : d.state === 'running' ? (job.cancelling ? 'cancelling' : 'running') : d.outcome ?? 'failed'
    return {
      taskId: d.id, handle: d.handle, messageSeq: d.seq, executionId: d.executionId, state, error: d.error,
      retryable: this.retryable(job, lane), completedAttempts: job.attempts.length,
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
      replyMessageId: d.replyMessageId, attempts: structuredClone(job.attempts), session: this.session(lane),
    }
    const snapshot = live ?? lane.adapter.lastSnapshot
    if ((d.state === 'running' || lane.blocked === job) && snapshot?.taskId === taskId &&
        snapshot.memberId === d.memberId && snapshot.executionId === d.executionId) {
      details.snapshot = { ...snapshot }
      details.observation = live && d.state === 'running' ? 'live' : 'last_known'
    }
    return details
  }

  /** Controls serialize with dispatch. Explicit cancellation precedes any destructive switch. */
  async control(memberId: string, operation: MemberControl): Promise<void> {
    this.check(this.id)
    const lane = this.lanes.get(memberId)
    if (!lane) invalid('unknown-member')
    if (!['disconnect', 'reconnect', 'recover', 'reset'].includes(operation)) invalid('unknown-control')
    if (lane.running || lane.control) invalid('member-busy')
    if (lane.blocked && operation !== 'recover' && operation !== 'reset') invalid('recovery-required')
    if (operation === 'recover' && !lane.blocked) invalid('no-interrupted-task')
    const boundary = this.room.nextSeq - 1
    lane.control = operation
    try {
      if (operation === 'recover') {
        if (!await lane.adapter.recover()) invalid('recovery-unconfirmed')
        lane.blocked!.uncertain = false
      } else {
        lane.paused = true
        if (operation === 'disconnect') {
          await lane.adapter.disconnect()
          return
        }
        if (operation === 'reconnect') await lane.adapter.reconnect()
        else {
          await lane.adapter.reset()
          lane.priorSession = lane.adapter.sessionId
          lane.firstTurnPending = true
          lane.peerIds = lane.instructionPeers
          // A new conversation starts at the reset boundary. Keep queued
          // requests, but drop any cached, never-admitted history prefix.
          lane.after = boundary
          for (const job of lane.queue) if (job.busyDelay && !job.attempts.length) job.input = undefined
        }
      }
      if (this.stopped || lane.retired) return
      lane.paused = false
      lane.blocked = undefined
      lane.member.status = 'idle'
      lane.member.lastError = null
      this.emit({ type: 'member', member: lane.member })
    } finally {
      lane.control = undefined
      this.checkpoint()
      this.drain(lane)
      this.notifyIdle()
    }
  }

  send(text: string) {
    // Keep syntax errors synchronous. Room/storage failures belong to the
    // asynchronous submission, just like a structured say() request.
    return this.say({ room: this.id, segments: parseMentions(text, this.roster) })
  }

  async say(input: { room: string; segments: SegmentInput[] }) {
    this.check(input?.room)
    if (Object.keys(input).some(key => key !== 'room' && key !== 'segments')) invalid('invalid-message')
    const message = this.append(input.segments, null, { remaining: 24 })
    return { version: 2, ok: true, message: structuredClone(message) } as const
  }

  async sayAs(memberId: string, segments: SegmentInput[], binding: ExecutionRef) {
    const lane = this.memberLane(memberId)
    const active = this.active(memberId)
    const job = lane.running
    if (!active || !job || active.taskId !== binding?.taskId || active.executionId !== binding.executionId) {
      invalid('stale-execution')
    }
    if (!active.remaining) invalid('budget-exhausted')
    const d = job.delivery
    const source: Source = { taskId: d.id, executionId: active.executionId, messageId: d.messageId,
      groupId: d.groupId, segmentIds: d.segmentIds, returnAudienceIds: d.returnAudienceIds }
    const message = this.append(segments, { member: lane.member, source, hop: job.trigger.hop + 1 }, job.budget)
    return { message: { id: message.id, seq: message.seq } }
  }

  private append(inputs: SegmentInput[], reply: { member: Member; source: Source; text?: string; hop: number } | null,
    budget: Job['budget']): Message {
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
      segments, hop: reply?.hop ?? 0,
    }
    this.messages.push(message)
    budget.rootMessageId ??= message.id
    this.checkpoint()
    this.waiters.send(message)
    this.emit({ type: 'message', message })
    if (message.hop > 6) return message
    for (const group of groups) {
      for (const member of this.roster) {
        if (!group.recipients.includes(member.id)) continue
        if (reply && budget.remaining === 0) return message
        const lane = this.lanes.get(member.id)!
        const delivery: Delivery = {
          id: randomUUID(), roomId: this.id, messageId: message.id, memberId: member.id, seq: message.seq,
          handle: member.handle, name: member.name, role: member.role,
          groupId: group.groupId, segmentIds: group.segmentIds, returnAudienceIds: group.returnAudienceIds,
          executionId: null, state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null,
          replyMessageId: null,
        }
        const job: Job = { delivery, trigger: message, budget, cancelling: false, attempts: [] }
        this.jobs.set(delivery.id, job)
        if (lane.queue.length >= this.limit) {
          delivery.state = 'failed'
          delivery.error = 'queue_full'
          delivery.completedAt = Date.now()
        } else {
          if (reply) budget.remaining--
          lane.queue.push(job)
        }
        this.emit({ type: 'delivery', delivery })
        this.drain(lane)
      }
    }
    return message
  }

  private displayModel(lane: Lane): void {
    const model = lane.running?.selection ?? lane.selected ?? lane.configured ?? null
    const previous = lane.member.modelInfo
    if (previous?.model === model?.model && previous?.reasoningEffort === model?.reasoningEffort &&
        previous?.source === model?.source) return
    lane.member.modelInfo = model
    this.emit({ type: 'member', member: lane.member })
  }

  private preview(event: AgentEvent): void {
    const job = this.lanes.get(event.memberId)?.running
    if (!job || job.cancelling || this.stopped) return
    const d = job.delivery
    if (event.taskId !== d.id || event.executionId !== d.executionId || d.state !== 'running') return
    if (!Number.isSafeInteger(event.sequence) || event.sequence <= (job.sequence ?? 0)) return
    job.sequence = event.sequence
    if (event.name === 'model.reported') {
      const lane = this.lanes.get(event.memberId)!
      const selection = reportedModel(event.model, event.reasoningEffort)
      if (event.scope === 'turn') job.selection = selection
      else lane.selected = selection
      this.displayModel(lane)
    } else if (event.name === 'text.delta') {
      d.partial = (d.partial + event.text).slice(-4000)
      this.emit({ type: 'delta', deliveryId: d.id, executionId: event.executionId, text: event.text })
    } else if (event.name === 'text.replace') {
      if (event.restoredModel) {
        job.selection = projectModel(event.restoredModel)
        this.displayModel(this.lanes.get(event.memberId)!)
      }
      d.partial = event.text.slice(-4000)
      this.emit({ type: 'delivery', delivery: d })
    }
  }

  private drain(lane: Lane): void {
    if (this.storageFailed || lane.retired || lane.running || lane.blocked || lane.paused || lane.control || lane.wake || lane.acks.full || this.stopped) return
    const job = lane.queue.shift()
    if (!job) return
    lane.running = job
    void this.perform(lane, job).catch(() => {
      // A failed checkpoint must stop further dispatch and withhold ACK.
      this.storageFailed = true
    }).finally(() => {
      lane.running = undefined
      this.drain(lane)
      this.notifyIdle()
    })
  }

  private async perform(lane: Lane, job: Job): Promise<void> {
    const { member, adapter } = lane
    const { delivery: d, trigger } = job
    const executionId = d.executionId ?? randomUUID()
    job.selection = undefined
    job.sequence = 0
    d.executionId = executionId
    d.state = 'running'
    d.startedAt = Date.now()
    member.status = 'running'
    member.lastError = null
    this.checkpoint()
    this.emit({ type: 'member', member })
    this.emit({ type: 'delivery', delivery: d })
    if (job.input === undefined) {
      const current = this.roster.filter(m => m !== member).map(m => m.id)
      const changed = current.length !== lane.peerIds.length || current.some((id, i) => lane.peerIds[i] !== id)
      job.peerIds = current
      const update = changed ? 'Updated peers: ' + (peers(member, this.roster) || '(none)') + '\n\n' : ''
      job.input = update + buildInput(this.room.contextMode, member.id, lane.after, this.messages, trigger, d.groupId)
    }
    let outcome: DispatchResult
    try {
      const prefix = member.adapter.kind === 'dsh' && !adapter.usesSessionInstructions && lane.firstTurnPending
        ? instructions(this.room.name, member, this.roster) + '\n\n' : ''
      outcome = job.cancelling ? { status: 'cancelled' }
        : await adapter.execute({ taskId: d.id, executionId, input: prefix + job.input })
    } catch {
      // An injected adapter can throw after handing work to a backend.
      // Without a terminal result the original execution remains uncertain.
      outcome = { status: 'interrupted' }
    }
    // The Host owns the commit decision even if a backend finishes during cancellation.
    if (this.stopped || lane.retired || this.storageFailed) return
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
      d.partial = ''
      member.status = 'idle'
      lane.queue.unshift(job)
      this.checkpoint()
      job.busyDelay = Math.min((job.busyDelay ?? 25) * 2, 2000)
      lane.wake = setTimeout(() => {
        lane.wake = undefined
        this.drain(lane)
      }, job.busyDelay)
      this.emit({ type: 'member', member })
      this.emit({ type: 'delivery', delivery: d })
      return
    }
    this.settle(lane, job, executionId, outcome)
    this.checkpoint()
    // The in-memory commit is complete. ACK retries must not block this lane.
    lane.acks.commit(executionId)
  }

  private settle(lane: Lane, job: Job, executionId: string, result: ExecutionResult): void {
    const { member } = lane
    const d = job.delivery
    if (d.executionId !== executionId || d.state !== 'running') return
    this.waiters.close(member.id, executionId)
    if ('text' in result && result.modelInfo) member.modelInfo = projectModel(result.modelInfo) ?? member.modelInfo
    // Never route a locally clipped response or a backend's unfinished output.
    if (result.status === 'completed' && result.text.trim().length > 16_000) {
      result = { status: 'truncated', reason: 'max_tokens', text: result.text }
    }
    d.outcome = result.status
    d.partial = ''
    d.completedAt = Date.now()
    member.status = 'idle'
    if (result.status === 'failed' || result.status === 'interrupted') {
      d.state = 'failed'
      d.error = result.status === 'failed' ? result.code : 'interrupted'
      member.status = 'error'
      member.lastError = d.error
    } else if (result.status === 'cancelled') {
      d.state = 'cancelled'
    } else {
      d.state = 'replied'
      if (job.peerIds) lane.peerIds = job.peerIds
      lane.after = Math.max(lane.after, job.trigger.seq)
      const body = result.text.trim()
      const routable = result.status === 'completed'
      const note = result.status === 'truncated' ? '[truncated]' : result.status === 'refused' ? '[refused]' : ''
      const text = [body.slice(0, 16_000), note].filter(Boolean).join('\n')
      if (text) {
        const source: Source = { taskId: d.id, executionId, messageId: d.messageId, groupId: d.groupId,
          segmentIds: d.segmentIds, returnAudienceIds: d.returnAudienceIds }
        const inputs = routable ? parseMentions(text, this.roster, false) : []
        d.replyMessageId = this.append(inputs, { member, source, text, hop: job.trigger.hop + 1 }, job.budget).id
      }
    }
    member.modelInfo = lane.selected ?? lane.configured ?? null
    job.selection = undefined
    job.attempts.push({ executionId, startedAt: d.startedAt!, completedAt: d.completedAt,
      outcome: result.status, error: d.error })
    this.emit({ type: 'member', member })
    this.emit({ type: 'delivery', delivery: d })
  }

  async cancel(taskId: string): Promise<boolean> {
    const job = this.jobs.get(taskId)
    if (!job || this.stopped || job.cancelling) return false
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    if (d.state === 'accepted') {
      const head = lane.queue[0] === job
      lane.queue = lane.queue.filter(j => j !== job)
      if (head) {
        clearTimeout(lane.wake)
        lane.wake = undefined
      }
      d.state = 'cancelled'
      d.outcome = 'cancelled'
      d.completedAt = Date.now()
      this.emit({ type: 'delivery', delivery: d })
      this.drain(lane)
      this.notifyIdle()
      return true
    }
    if (d.state !== 'running') return false
    job.cancelling = true
    if (d.executionId) this.waiters.close(d.memberId, d.executionId)
    await lane.adapter.cancel(taskId).catch(() => false)
    return true
  }

  retry(taskId: string): void {
    const job = this.jobs.get(taskId)
    if (!job || this.stopped) invalid('unknown-task')
    const d = job.delivery
    const lane = this.lanes.get(d.memberId)!
    if (!this.retryable(job, lane)) invalid('not-retryable')
    // A queue-full job was recorded for display but never spent its budget.
    if (d.error === 'queue_full' && job.trigger.source) {
      if (!job.budget.remaining) invalid('budget-exhausted')
      job.budget.remaining--
    }
    job.cancelling = false
    job.busyDelay = undefined
    d.state = 'accepted'
    d.startedAt = d.completedAt = null
    d.executionId = d.error = null
    delete d.outcome
    lane.queue.push(job)
    this.emit({ type: 'delivery', delivery: d })
    this.drain(lane)
  }

  private hasRunnable(): boolean {
    return !this.stopped && !this.storageFailed && [...this.lanes.values()].some(lane =>
      lane.running || lane.control || (!lane.blocked && !lane.paused && lane.queue.length))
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
    this.closing = this.closeAll()
    return this.closing
  }

  private async closeAll(): Promise<void> {
    this.waiters.close()
    for (const disconnect of this.listeners.values()) {
      try { disconnect(false) } catch { /* Keep releasing the other clients. */ }
    }
    this.listeners.clear()
    const results = await Promise.allSettled([...this.lanes.values()].map(async lane => {
      clearTimeout(lane.wake)
      lane.acks.dispose()
      lane.queue.length = 0
      try { lane.unsubscribe() } finally { await this.adapters.remove(lane.member.id) }
    }))
    this.notifyIdle()
    if (results.some(r => r.status === 'rejected')) throw new Error('Member cleanup failed')
  }
}
