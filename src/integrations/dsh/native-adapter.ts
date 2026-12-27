/**
 * DSH Native Adapter: one host agent per room member, behind the Runtime's AgentAdapter contract.
 * The agent stays in the Node host; no external process is involved.
 */
import { randomUUID } from 'node:crypto'
import { forkIntroduction, unavailableAdapter } from '../../../vendor/agent-room-runtime/index.js'
import { resolveForkAgent } from './native-fork.js'
import { joinNativeWorkspace } from './native-workspace.js'
import { NativeSetupError, preparationFailure, warnNative, type Preparation } from './native-diagnostics.js'
import type {
  AdapterBinding, AdapterStatus, AgentAdapter, AgentEvent, AgentUpdate, DispatchResult, ExecutionRequest,
  ExecutionEvidence, ExecutionSnapshot, ModelInfo, ModelSelection, NativeAgentSpec,
} from '../../../vendor/agent-room-runtime/index.js'

export interface NativeClock {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

export interface NativeServices {
  ctx: {
    // The host event bus carries untyped payloads; each handler narrows its own.
    on(event: string, listener: (...args: any[]) => void): () => void
    get(name: string): unknown
  }
  logger?: { warn(...args: unknown[]): void }
  clock?: NativeClock
  /** Bound for the backend to confirm that a cancelled turn stopped. */
  cancelConfirmMs?: number
}

interface SessionLike {
  id: string
  header?: { id: string; cwd?: string; origin?: string; isSeeded?: boolean; agentPreset?: string }
  events?: unknown[]
  snapshotEvents?: () => unknown[]
}

interface AgentLike {
  id: string
  ctx?: unknown
  session: SessionLike
  status?: 'idle' | 'running'
  inbox: { remove(id: string): boolean }
  whenIdle(): Promise<void>
  followup(message: unknown): void
  cancel?(cause: unknown, options?: { keepInbox: boolean }): void
  model?: { current?: () => unknown; select?: (selection: ModelRoute) => unknown }
  options?: unknown
}

interface Handle {
  agent: AgentLike
  dispose?: () => unknown
}

interface AgentsRegistry {
  get?(sessionId: string): AgentLike | undefined
  create(options: unknown): Promise<Handle>
  resume(options: unknown): Promise<Handle>
  withoutInitiator<T>(callback: () => Promise<T>): Promise<T>
}

interface SessionController {
  resolveAgent?(id: string): Promise<{ agent?: AgentLike; error?: unknown }>
}

interface AgentPresets {
  mount?(ctx: unknown, preset?: string): Promise<void>
  composedPreset?(ctx: unknown): string | undefined
  presetForSession?(session: SessionLike): string | null
}

/** Apply both filters to this dedicated Agent's own scope. A personal
 * preset or an unscoped host registry must never be changed here. */
function restrictCoordinator(agentCtx: unknown) {
  const tools = fields(agentCtx).tools as {
    restrict?(policy: { allow: string[] }): () => void
    guard?(check: () => string): () => void
  } | undefined
  if (!tools?.restrict || !tools.guard) {
    throw new NativeSetupError({ stage: 'preset-mount', reason: 'preset-unavailable' })
  }
  tools.restrict({ allow: [] })
  tools.guard(() => 'The room coordinator may only propose a decision.')
}

/** DSH tool contexts also carry an Agent and the root model call's id. */
export interface NativeAdapter extends AgentAdapter {
  ownsToolCall?(executionId: string, source: unknown, callId?: string): boolean
}

interface ModelRoute {
  provider: string
  model: string
  reasoningEffort?: string
}

interface Pending {
  taskId: string
  executionId: string
  generation: number
  afterTurn: number
  eventStart: number
  startedAt: number
  turn?: number
  step?: number
  attemptId?: string
  revision?: number
  draft: string
  committed: string
  ended: boolean
  replaceNextChunk: boolean
  cancelled: boolean
  submitted: boolean
  /** The exact next-turn message dispatched for this room execution. */
  messageId: string
  calls: Set<string>
  settled: boolean
  lastActivityAt: number
  timer?: unknown
  resolve(result: DispatchResult): void
}

const PREVIEW_LIMIT = 4000
const ROOM_AUDIENCE = 'This reply goes to the room. Private chats and any direct messages inserted during this turn ' +
  'may inform your judgment. Keep them private, including in tool calls and delegations. Do not mention or quote them.'

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function sessionEvents(session: SessionLike): unknown[] {
  return typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : session.events ?? []
}

/** Require a previous relay recorded by the room, independently of the session title
 * or any user text. Older relays have only a room id and a trusted member binding. */
function hasRoomOrigin(session: SessionLike, spec: NativeAgentSpec): boolean {
  if (!spec.roomId || session.header?.id !== session.id || session.header.cwd !== spec.cwd ||
      session.header.origin !== undefined || session.header.isSeeded) return false
  let found = false
  for (const raw of sessionEvents(session)) {
    const event = fields(raw)
    if (event.type !== 'user/message') continue
    const source = fields(fields(event.data).source)
    if (source.kind !== 'harness-room') continue
    if (source.form !== 'relay' || source.roomId !== spec.roomId ||
        (source.memberId !== undefined && source.memberId !== spec.memberId)) return false
    found = true
  }
  return found
}

function latestTurn(events: readonly unknown[]): number {
  let turn = 0
  for (const raw of events) {
    const event = fields(raw)
    if (event.type !== 'turn/start' && event.type !== 'turn/end') continue
    const value = Number(fields(event.data).turn)
    if (Number.isFinite(value) && value > turn) turn = value
  }
  return turn
}

function textOf(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content.map(block => fields(block)).filter(block => block.type === 'text').map(block => String(block.text ?? '')).join('')
}

/** Last committed assistant text of this turn, read only from the events this run started with. */
function lastAssistantText(events: readonly unknown[], fromIndex: number, targetTurn: number): string {
  for (let index = events.length - 1; index >= fromIndex; index -= 1) {
    const event = fields(events[index])
    if (event.type !== 'assistant/message') continue
    const data = fields(event.data)
    if (data.turn !== targetTurn || data.interrupted === true) continue
    const text = textOf(fields(data.message).content).trimEnd()
    if (text !== '') return text
  }
  return ''
}

export function createNativeAdapter(services: NativeServices, spec: NativeAgentSpec, binding?: AdapterBinding): NativeAdapter {
  // Earlier hosts could persist a permission that DSH never applied. Preserve
  // that member without opening a session or granting it room access.
  if (spec.permission !== undefined) return unavailableAdapter(spec.memberId, binding, 'unsupported')
  const { ctx } = services
  const memberId = spec.memberId
  const clock = services.clock ?? { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) }
  const cancelConfirmMs = services.cancelConfirmMs ?? 5000
  const listeners = new Set<(event: AgentEvent) => void>()
  const modelListeners = new Set<(model: ModelInfo | undefined) => void>()
  const bindingListeners = new Set<() => void>()
  const evidence = new Set<(entry:ExecutionEvidence)=>void>()
  const settled = new Set<string>()
  let generation = 0
  let handle: Handle | undefined
  let agent: AgentLike | undefined
  let workspaceJoined = false
  let sessionId: string | undefined = binding?.sessionId
  let firstPrompt = binding?.firstTurnPending ?? true
  // An interrupted execution is a fence: nothing is sent until the binding is verified.
  let uncertain: string | undefined = binding?.interruptedExecutionId
  let pending: Pending | undefined
  let status: AdapterStatus = uncertain === undefined ? 'created' : 'interrupted'
  let disposed = false
  let sequence = 0
  let reported: ModelInfo | undefined

  const emit = (update: AgentUpdate, taskId: string, executionId: string): void => {
    const event: AgentEvent = { ...update, memberId, taskId, executionId, sequence: ++sequence } as AgentEvent
    for (const listener of listeners) {
      try {
        listener(event)
      } catch {
        // An observer cannot abort a turn.
      }
    }
  }

  const bindingChanged = (): void => {
    for (const listener of bindingListeners) {
      try {
        listener()
      } catch {
        // Observers cannot disrupt the host.
      }
    }
  }

  const disposeOwned = async (owned: Handle): Promise<void> => {
    try {
      await owned.dispose?.()
    } catch (error) {
      warnNative(services.logger, memberId, 'dispose', error)
    }
  }

  const releaseHandle = async (roomTurn = false): Promise<void> => {
    const owned = handle
    handle = undefined
    agent = undefined
    if (!owned) return
    // The standalone UI can also use a handle we originally created. Its
    // active private turn must finish before DSH's disposer cancels the loop.
    if (!roomTurn && owned.agent.status === 'running') await owned.agent.whenIdle()
    await disposeOwned(owned)
  }

  /** Explicit route, host default, or a half that provably belongs to the default. */
  const resolveRoute = (selection: ModelSelection = spec): ModelRoute => {
    const provider = selection.provider?.trim() || undefined
    const model = selection.model?.trim() || undefined
    if (provider !== undefined && model !== undefined) {
      return { provider, model, ...(selection.reasoningEffort && { reasoningEffort: selection.reasoningEffort }) }
    }
    const defaultsSource = fields(ctx.get('agentDefaultModel'))
    const defaults = fields(typeof defaultsSource.currentSelection === 'function' ? (defaultsSource.currentSelection as () => unknown)() : undefined)
    const fallback = {
      provider: typeof defaults.provider === 'string' ? defaults.provider : undefined,
      model: typeof defaults.model === 'string' ? defaults.model : undefined,
      reasoningEffort: selection.reasoningEffort ??
        (typeof defaults.reasoningEffort === 'string' ? defaults.reasoningEffort : undefined),
    }
    // A custom model is never paired with an unrelated default provider or effort.
    if (!fallback.provider || !fallback.model || (provider && fallback.provider !== provider) || (model && fallback.model !== model)) {
      throw new NativeSetupError({ stage: 'model-resolve', reason: 'route-incomplete' })
    }
    return { provider: fallback.provider, model: fallback.model, ...(fallback.reasoningEffort === undefined ? {} : { reasoningEffort: fallback.reasoningEffort }) }
  }

  const registry = (): AgentsRegistry => {
    const agents = ctx.get('agents') as AgentsRegistry | undefined
    if (!agents) throw new NativeSetupError({ stage: 'agent-register', reason: 'registry-unavailable' })
    return agents
  }

  const verifyAgent = (source: AgentLike, prep: Preparation): void => {
    prep.stage = 'agent-register'
    const agents = registry()
    if (agent !== source || !sessionId || source.id !== sessionId || source.session.id !== sessionId ||
        (agents.get && agents.get(sessionId) !== source)) {
      throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
    }
    if (typeof source.inbox?.remove !== 'function' || typeof source.whenIdle !== 'function') {
      throw new NativeSetupError({ stage: 'session-init', reason: 'initialization-failed' })
    }
    if (source.status === 'running') throw new NativeSetupError({ stage: 'session-init', reason: 'agent-running' })
    if (spec.preset) {
      // A private client can change the active preset after the session was
      // created. Never remount a different set of tools on a shared Agent.
      prep.stage = 'preset-mount'
      const presets = ctx.get('agentPresets') as AgentPresets | undefined
      const actual = presets?.composedPreset && source.ctx
        ? presets.composedPreset(source.ctx)
        : presets?.presetForSession ? presets.presetForSession(source.session) : source.session.header?.agentPreset
      if (actual !== spec.preset) throw new NativeSetupError({ stage: 'preset-mount', reason: 'preset-mismatch' })
    }
  }

  /** The standalone UI may have resumed our member before we did. The controller
   * must confirm the same ordinary Agent. We never acquire its disposal handle. */
  const share = async (id: string, live: AgentLike): Promise<AgentLike> => {
    if (spec.coordinator) throw new NativeSetupError({ stage: 'agent-register', reason: 'agent-already-registered' })
    const controller = ctx.get('sessionController') as SessionController | undefined
    if (!controller?.resolveAgent || !live.inbox || !live.whenIdle || live.id !== id ||
        (live.status !== 'idle' && live.status !== 'running')) {
      throw new NativeSetupError({ stage: 'agent-register', reason: 'agent-already-registered' })
    }
    if (sessionId !== id || live.session.id !== id ||
        (binding?.sessionId === id && (binding.kind !== 'dsh' || binding.memberId !== memberId || binding.cwd !== spec.cwd)) ||
        !hasRoomOrigin(live.session, spec)) {
      throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
    }
    const resolved = await controller.resolveAgent(id)
    if (resolved.error || resolved.agent !== live || disposed || registry().get?.(id) !== live) {
      throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
    }
    agent = live
    if (status === 'created' || status === 'disconnected') status = 'ready'
    return live
  }

  const acquire = async (prep: Preparation, selection?: ModelSelection): Promise<AgentLike> => {
    if (disposed) throw new Error('Member disposed')
    prep.stage = 'agent-register'
    const agents = registry()
    // Borrowed handles can be retired independently by DSH.
    if (agent && !handle && sessionId && agents.get?.(sessionId) !== agent) agent = undefined
    if (agent) return agent
    // A private Agent can outlive this room connection and its workspace.
    workspaceJoined = false
    const saved = sessionId
    const id = saved ?? `harness-${randomUUID()}`
    prep.sessionId = id
    if (binding?.nativeFork && saved && saved === binding.sessionId) {
      prep.stage = 'session-open'
      if (!spec.roomId || spec.coordinator || binding.kind !== 'dsh' || binding.memberId !== memberId ||
          binding.cwd !== spec.cwd) throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
      const resolved: unknown = await resolveForkAgent(ctx, saved, spec.cwd, binding.nativeFork)
        .catch(() => { throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' }) })
      const child = agents.get?.(saved)
      if (disposed || !child || child !== resolved) throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
      agent = child
      return child
    }
    const live = agents.get?.(id)
    if (live) return share(id, live)
    prep.stage = 'model-resolve'
    const route = resolveRoute(selection)
    const common = {
      agentOptions: { provider: route.provider, model: route.model, ...(route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort }) },
      setup: async (agentCtx: unknown) => {
        // The Coordinator has no room tool identity. Do not mount a user preset
        // (including the host's default project tools) on its private session.
        if (spec.coordinator) return restrictCoordinator(agentCtx)
        // DSH calls setup after acquiring the session and before publishing the Agent.
        prep.stage = 'preset-mount'
        const presets = ctx.get('agentPresets') as AgentPresets | undefined
        if (spec.preset && !presets?.mount) throw new NativeSetupError({ stage: 'preset-mount', reason: 'preset-unavailable' })
        if (presets?.mount !== undefined) await presets.mount(agentCtx, spec.preset)
        prep.stage = 'agent-register'
      },
    }
    let owned: Handle
    if (saved !== undefined) {
      // Only a persisted conversation of this member is resumed, and a failed resume is never
      // disguised as a new conversation. A live agent of unknown ownership is not adopted.
      prep.stage = 'session-open'
      const persistence = ctx.get('sessionPersistence') as { stat?: (id: string) => Promise<boolean> } | undefined
      if (!persistence?.stat) throw new NativeSetupError({ stage: 'session-open', reason: 'persistence-unavailable' })
      if (!await persistence.stat(saved)) throw new NativeSetupError({ stage: 'session-open', reason: 'session-missing' })
      // The private UI can win a concurrent resume during either await.
      const opened = agents.get?.(saved)
      if (opened) return share(saved, opened)
      try {
        owned = await agents.withoutInitiator(() => agents.resume({ ...common, resumeSessionId: saved }))
      } catch (error) {
        const winner = agents.get?.(saved)
        if (!winner) throw error
        return share(saved, winner)
      }
    } else {
      prep.stage = 'session-init'
      owned = await agents.withoutInitiator(() => agents.create({ ...common, sessionId: id, meta: { cwd: spec.cwd, agentPreset: spec.preset } }))
    }
    try {
      if (disposed || owned.agent.id !== id || owned.agent.session.id !== id || (agents.get && agents.get(id) !== owned.agent)) {
        throw new NativeSetupError({ stage: 'session-open', reason: 'binding-mismatch' })
      }
    } catch (error) {
      await disposeOwned(owned)
      throw error
    }
    handle = owned
    agent = owned.agent
    sessionId = owned.agent.session.id
    bindingChanged()
    if (status === 'created' || status === 'disconnected') status = 'ready'
    return owned.agent
  }

  const ensure = async (prep: Preparation, selection?: ModelSelection): Promise<AgentLike> => {
    const source = await acquire(prep, selection)
    verifyAgent(source, prep)
    if (!spec.coordinator && !workspaceJoined) {
      const joined = await joinNativeWorkspace(ctx, spec.cwd, source.id, memberId, services.logger)
      if (agent === source) workspaceJoined = joined
      // A private turn may have started while the registry was writing.
      verifyAgent(source, prep)
    }
    return source
  }

  const connect = async (): Promise<void> => {
    const prep: Preparation = { stage: 'session-init', sessionId }
    try {
      await ensure(prep)
    } catch (error) {
      const failed = preparationFailure(services.logger, memberId, prep, error, uncertain ? { executionId: uncertain } : undefined)
      throw Object.assign(new Error(failed.code), failed)
    }
  }

  const reportModel = (selection: Record<string, unknown>, taskId: string, executionId: string): void => {
    const model = typeof selection.model === 'string' ? selection.model : null
    const reasoningEffort = typeof selection.reasoningEffort === 'string' ? selection.reasoningEffort : null
    // Only the two display fields are projected; the raw selection never leaves the host.
    reported = model === null ? undefined : { model, reasoningEffort, source: 'reported' }
    for (const listener of modelListeners) {
      try { listener(reported) } catch { /* A display observer cannot block dispatch. */ }
    }
    emit({ name: 'model.reported', model, reasoningEffort, scope: 'session' }, taskId, executionId)
  }

  const finish = (task: Pending, reason: Record<string, unknown> | undefined): void => {
    if (task.settled) return
    task.settled = true
    if (task.timer !== undefined) clock.clearTimeout(task.timer)
    const kind = typeof reason?.kind === 'string' ? reason.kind : undefined
    let result: DispatchResult
    if (!reason || kind === 'disposed') {
      result = { status: 'interrupted' }
    } else if (task.cancelled || kind === 'cancelled' || kind === 'aborted') {
      // A committed stream never publishes when the turn itself was cancelled.
      result = { status: 'cancelled' }
    } else if (kind !== 'completed') {
      result = { status: 'failed', code: 'backend_failure' }
    } else {
      let text = task.committed.trimEnd()
      if (agent && task.turn !== undefined) {
        try {
          // A steer can add a final step after an earlier answer was streamed.
          text = lastAssistantText(sessionEvents(agent.session), task.eventStart, task.turn) || text
        } catch (error) {
          // This turn already ended. A snapshot failure here is not a preparation failure.
          warnNative(services.logger, memberId, 'result-read', error, task)
        }
      }
      if (text === '') result = { status: 'failed', code: 'backend_failure' }
      else result = { status: 'completed', text, ...(reported === undefined ? {} : { modelInfo: reported }) }
    }
    if (pending === task) pending = undefined
    if (result.status === 'interrupted') uncertain = task.executionId
    settled.add(task.executionId)
    if (!disposed) status = result.status === 'interrupted' ? 'interrupted' : 'ready'
    task.resolve(result)
  }

  const current = (source: unknown): Pending | undefined => {
    // A foreign agent may have the same persisted id. Its events cannot
    // establish a native turn for a request that has not even been sent.
    if (!pending?.submitted || pending.settled || pending.generation !== generation ||
        !agent || (source !== agent && source !== agent.session)) return undefined
    return pending
  }

  // Only the room's own followup can establish the destination. Subsequent
  // steers in that turn are private inputs and cannot change its destination.
  const onClaim = (payload: unknown): void => {
    const { agent: from, message, turn } = fields(payload)
    const task = current(from)
    if (!task || task.turn !== undefined || from !== agent || fields(message).id !== task.messageId ||
        typeof turn !== 'number' || !Number.isSafeInteger(turn) || turn <= task.afterTurn) return
    const source = fields(fields(message).source)
    if (source.kind !== 'harness-room' || source.form !== 'relay' ||
        source.roomId !== (spec.roomId ?? '') || source.memberId !== memberId) return
    task.turn = turn
    for (const listener of evidence) {
      listener({ kind: 'located', turn: String(turn), taskId: task.taskId, executionId: task.executionId })
    }
  }

  const onInsert = (payload: unknown): void => {
    const { agent: from, message } = fields(payload)
    const task = current(from)
    if (!agent || !task || task.turn === undefined || fields(message).id !== task.messageId) return
    // DSH returns a claim to the queue if a turn fails before step/start.
    // Retire just our message so a later private prompt cannot replay it.
    try { agent.inbox.remove(task.messageId) } catch (error) {
      warnNative(services.logger, memberId, 'inbox-remove', error, task)
      finish(task, undefined)
    }
  }

  const onDiscard = (payload: unknown): void => {
    const { agent: from, message } = fields(payload)
    const task = current(from)
    if (task && task.turn === undefined && fields(message).id === task.messageId) {
      finish(task, { kind: 'cancelled' })
    }
  }

  const onStream = (payload: unknown): void => {
    const { agent: source, frame } = fields(payload)
    const task = current(source)
    if (!task || task.cancelled || task.turn === undefined) return
    const data = fields(frame)
    if (data.type === 'start') {
      const step = Number(data.step)
      const revision = Number(data.revision)
      if (data.turn !== task.turn) return
      if (!Number.isInteger(step) || step <= 0) return
      if (!Number.isInteger(revision) || revision <= 0) return
      if (typeof data.attemptId !== 'string' || data.attemptId === '') return
      // A later turn, an earlier step, a duplicate start and a regressing revision
      // all describe something other than the request this execution waits for.
      if (task.step !== undefined && step < task.step) return
      if (task.attemptId !== undefined && !task.ended && step === task.step) return
      if (task.revision !== undefined && revision <= task.revision) return
      if (task.draft !== '' && task.draft !== task.committed) {
        // A tool step never clears the last valid text.
        emit({ name: 'text.replace', text: task.committed }, task.taskId, task.executionId)
      }
      task.step = step
      task.attemptId = data.attemptId
      task.revision = revision
      task.draft = ''
      task.ended = false
      task.replaceNextChunk = true
      task.lastActivityAt = Date.now()
      return
    }
    if (data.type === 'chunk') {
      if (task.ended) return
      if (typeof data.attemptId !== 'string' || data.attemptId === '' || data.attemptId !== task.attemptId) return
      const revision = Number(data.revision)
      if (!Number.isInteger(revision) || revision <= (task.revision ?? 0)) return
      const chunk = fields(data.chunk)
      if (chunk.type !== 'text-delta' || typeof chunk.text !== 'string' || chunk.text === '') return
      task.revision = revision
      task.lastActivityAt = Date.now()
      if (task.replaceNextChunk) {
        task.replaceNextChunk = false
        task.draft = chunk.text
        emit({ name: 'text.replace', text: task.draft }, task.taskId, task.executionId)
      } else {
        task.draft += chunk.text
        emit({ name: 'text.delta', text: chunk.text }, task.taskId, task.executionId)
      }
      return
    }
    if (data.type !== 'end') return
    if (typeof data.attemptId !== 'string' || data.attemptId === '' || data.attemptId !== task.attemptId) return
    const revision = Number(data.revision)
    if (!Number.isInteger(revision) || revision <= (task.revision ?? 0)) return
    if (task.ended) return
    task.revision = revision
    task.ended = true
    const outcome = fields(data.outcome)
    if (outcome.kind === 'committed' && outcome.eventType === 'assistant/message') {
      if (task.draft !== '') task.committed = task.draft
    } else {
      emit({ name: 'text.replace', text: task.committed }, task.taskId, task.executionId)
    }
    task.draft = ''
    task.replaceNextChunk = false
  }

  const onSession = (session: unknown, event: unknown): void => {
    const task = current(session)
    if (!task || task.turn === undefined) return
    const { type, data } = fields(event)
    const { turn, reason, callId, message } = fields(data)
    if (turn !== task.turn) return
    if (type === 'tool/call' && typeof callId === 'string') {
      task.calls.add(callId)
    } else if (type === 'tool/result') {
      const id = fields(message).toolCallId
      if (typeof id === 'string') task.calls.delete(id)
    } else if (type === 'turn/end') {
      finish(task, fields(reason))
    }
  }

  const onDisposed = (payload: unknown): void => {
    if (!agent || fields(payload).agent !== agent) return
    const task = current(agent)
    handle = undefined
    agent = undefined
    if (task) finish(task, { kind: 'disposed' })
    else if (!pending && !disposed && !uncertain) status = 'disconnected'
  }

  const unsubscribers = [
    ctx.on('agent/inbox/inserted', onInsert),
    ctx.on('agent/inbox/claimed', onClaim),
    ctx.on('agent/inbox/discarded', onDiscard),
    ctx.on('agent/assistant-stream', onStream),
    ctx.on('session/event', onSession),
    ctx.on('agent/disposed', onDisposed),
  ]

  const adapter: NativeAdapter = {
    memberId,
    // This adapter adds the session instructions to the first accepted followup.
    usesSessionInstructions: true,
    get status() { return status },
    get sessionId() { return sessionId },
    get firstPromptPending() { return firstPrompt },
    get modelInfo() { return reported },

    ownsToolCall(executionId, source, callId) {
      const task = pending
      if (!task?.submitted || task.cancelled || task.executionId !== executionId) return false
      return source === agent && task.turn !== undefined && callId !== undefined && task.calls.has(callId)
    },

    subscribeEvidence(listener) {
      evidence.add(listener)
      return () => { evidence.delete(listener) }
    },

    subscribeBinding(listener) {
      bindingListeners.add(listener)
      return () => { bindingListeners.delete(listener) }
    },

    subscribeModel(listener) {
      modelListeners.add(listener)
      return () => { modelListeners.delete(listener) }
    },

    connect,

    async disconnect() {
      if (pending !== undefined) throw new Error('Member busy')
      // The resume reference stays; only the live handle is released.
      await releaseHandle()
      if (!disposed) status = 'disconnected'
    },

    async reconnect() {
      if (pending !== undefined) throw new Error('Member busy')
      await releaseHandle()
      await connect()
    },

    async reset() {
      if (pending !== undefined) throw new Error('Member busy')
      await releaseHandle()
      // A new generation cannot be reached by events of the old conversation.
      generation += 1
      sessionId = undefined
      firstPrompt = true
      uncertain = undefined
      reported = undefined
      if (!disposed) status = 'created'
      bindingChanged()
    },

    async recover() {
      // Only the original binding is checked; nothing is sent.
      const saved = sessionId
      if (saved === undefined) return false
      if (pending || disposed) return false
      // A persisted record alone says nothing about current write ownership.
      try { await connect() } catch { return false }
      if (!agent || sessionId !== saved) return false
      uncertain = undefined
      status = 'ready'
      return true
    },

    async execute(request: ExecutionRequest) {
      if (disposed) return { status: 'failed', code: 'disposed' }
      if (uncertain !== undefined) return { status: 'interrupted' }
      if (pending !== undefined) return { status: 'busy' }
      const task: Pending = {
        taskId: request.taskId, executionId: request.executionId, generation,
        afterTurn: 0, eventStart: 0, startedAt: Date.now(), lastActivityAt: Date.now(),
        draft: '', committed: '', ended: false, replaceNextChunk: false,
        cancelled: false, settled: false, submitted: false, messageId: randomUUID(), calls: new Set(),
        resolve: () => {},
      }
      pending = task
      status = 'running'
      const prep: Preparation = { stage: 'session-init', sessionId }
      let source: AgentLike
      try {
        source = await ensure(prep, request.selection)
        prep.stage = 'model-select'
        let selection = fields(source.model?.current?.() ?? source.options)
        if (request.selection || spec.reasoningEffort || (!handle && (spec.provider || spec.model))) {
          prep.stage = 'model-resolve'
          const desired = resolveRoute(request.selection)
          const matches = () => selection.provider === desired.provider && selection.model === desired.model &&
            (selection.reasoningEffort ?? undefined) === desired.reasoningEffort
          if (!matches()) {
            const llm = ctx.get('llm') as { resolveCallConfig?(choice: ModelRoute): Promise<unknown> } | undefined
            if (!source.model?.select) throw new NativeSetupError({ stage: 'model-select', reason: 'select-unsupported' })
            if (llm?.resolveCallConfig) await llm.resolveCallConfig(desired)
            if (!task.cancelled && !disposed && pending === task) {
              verifyAgent(source, prep)
              prep.stage = 'model-select'
              // Limit selection to this member. The DSH session controller would also save a global default.
              await source.model.select(desired)
              selection = fields(source.model.current?.() ?? source.options)
              if (source.model.current && !matches()) throw new NativeSetupError({ stage: 'model-select', reason: 'selection-mismatch' })
            }
          }
        }
        verifyAgent(source, prep)
        prep.stage = 'session-init'
        const events = sessionEvents(source.session)
        task.eventStart = events.length
        task.afterTurn = latestTurn(events)
        if (pending === task && !disposed && !task.cancelled) {
          emit({ name: 'task.started' }, task.taskId, task.executionId)
          prep.stage = 'model-select'
          reportModel(selection, task.taskId, task.executionId)
        }
      } catch (error) {
        if (pending !== task || disposed) return { status: 'interrupted' }
        pending = undefined
        status = agent ? 'ready' : sessionId ? 'disconnected' : 'created'
        if (task.cancelled) return { status: 'cancelled' }
        // Not yet submitted. Let the room retain the FIFO entry and release
        // its scheduler slot while a private turn is in progress.
        if (error instanceof NativeSetupError && error.detail.reason === 'agent-running') {
          return { status: 'busy' }
        }
        return preparationFailure(services.logger, memberId, prep, error, request)
      }
      if (pending !== task || disposed) return { status: 'interrupted' }
      if (task.cancelled) {
        // The handle arrived after the cancellation: release it once and never send.
        await releaseHandle()
        pending = undefined
        settled.add(task.executionId)
        if (!disposed) status = 'disconnected'
        return { status: 'cancelled' }
      }
      const done = new Promise<DispatchResult>(resolve => { task.resolve = resolve })
      try {
        // The Runtime already selected the input; the room source is kept and the fixed
        // instructions are set once per logical session, not repeated each turn.
        const intro = binding?.nativeFork && sessionId === binding.sessionId ? forkIntroduction + '\n\n' : ''
        const prefix = firstPrompt && spec.instructions !== undefined && spec.instructions !== ''
          ? intro + spec.instructions + '\n\n'
          : ''
        task.submitted = true
        source.followup({
          id: task.messageId,
          role: 'user',
          content: [{ type: 'text', text: prefix + ROOM_AUDIENCE + '\n\n' + request.input }],
          source: { kind: 'harness-room', form: 'relay', roomId: spec.roomId ?? '', memberId },
        })
        // Idleness can only prove a missing receipt, never identify a reply.
        const check = () => { if (pending === task) finish(task, undefined) }
        void source.whenIdle().then(check, check)
        if (firstPrompt) {
          firstPrompt = false
          bindingChanged()
        }
      } catch (error) {
        // A throwing followup may already have queued the message. Do not
        // present this as a safe pre-dispatch retry.
        warnNative(services.logger, memberId, 'followup', error, request)
        finish(task, { kind: 'disposed' })
      }
      // No turn timeout: a silent task keeps running until it ends or the user cancels.
      return await done
    },

    async cancel(taskId: string) {
      const task = pending
      if (task === undefined || task.settled || task.taskId !== taskId) return false
      task.cancelled = true
      if (!task.submitted) return true
      try {
        if (task.turn === undefined) {
          if (agent?.inbox.remove(task.messageId)) finish(task, { kind: 'cancelled' })
        } else {
          agent?.cancel?.({ kind: 'user' }, { keepInbox: true })
        }
      } catch {
        // The agent is already gone; the bound below decides the outcome.
      }
      if (!task.settled) task.timer = clock.setTimeout(() => finish(task, undefined), cancelConfirmMs)
      return true
    },

    async snapshot(): Promise<ExecutionSnapshot | null> {
      const task = pending
      if (task === undefined) return null
      return {
        taskId: task.taskId, executionId: task.executionId, memberId,
        status: task.cancelled ? 'cancelling' : 'running', activity: task.ended ? 'unknown' : 'generating',
        sequence, startedAt: task.startedAt, lastActivityAt: task.lastActivityAt,
        preview: (task.draft !== '' ? task.draft : task.committed).slice(-PREVIEW_LIMIT),
        ...(reported === undefined ? {} : { modelInfo: reported }),
      }
    },

    async ack(executionId: string) {
      // Nothing crosses a process boundary here; only a delivered result is acknowledged.
      if (!settled.has(executionId)) return
      settled.delete(executionId)
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    async dispose() {
      if (disposed) return
      const roomTurn = pending?.turn !== undefined
      if (pending !== undefined) finish(pending, { kind: 'disposed' })
      disposed = true
      for (const unsubscribe of unsubscribers) unsubscribe()
      listeners.clear()
      modelListeners.clear()
      bindingListeners.clear()
      evidence.clear()
      await releaseHandle(roomTurn)
      status = 'disposed'
    },
  }
  return adapter
}
