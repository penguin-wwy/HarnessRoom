/**
 * DSH Native Adapter: one host agent per room member, behind the Runtime's AgentAdapter contract.
 * The agent stays in the Node host; no external process is involved.
 */
import { randomUUID } from 'node:crypto'
import { unavailableAdapter } from '../../../vendor/agent-room-runtime/index.js'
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
  events?: unknown[]
  snapshotEvents?: () => unknown[]
}

interface AgentLike {
  session: SessionLike
  followup(message: unknown): void
  cancel?(options: unknown): void
  model?: { current?: () => unknown; select?: (selection: ModelRoute) => unknown }
  options?: unknown
}

interface Handle {
  agent: AgentLike
  dispose?: () => unknown
}

interface AgentsRegistry {
  create(options: unknown): Promise<Handle>
  resume(options: unknown): Promise<Handle>
  withoutInitiator<T>(callback: () => Promise<T>): Promise<T>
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
  settled: boolean
  lastActivityAt: number
  timer?: unknown
  resolve(result: DispatchResult): void
}

const PREVIEW_LIMIT = 4000

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function sessionEvents(session: SessionLike): unknown[] {
  return typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : session.events ?? []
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
function lastAssistantText(events: readonly unknown[], fromIndex: number, afterTurn: number, targetTurn?: number): string {
  for (let index = events.length - 1; index >= fromIndex; index -= 1) {
    const event = fields(events[index])
    if (event.type !== 'assistant/message') continue
    const data = fields(event.data)
    const turn = Number(data.turn)
    if (Number.isFinite(turn) && turn <= afterTurn) continue
    if (targetTurn !== undefined && Number.isFinite(turn) && turn !== targetTurn) continue
    const text = textOf(fields(data.message).content).trimEnd()
    if (text !== '') return text
  }
  return ''
}

export function createNativeAdapter(services: NativeServices, spec: NativeAgentSpec, binding?: AdapterBinding): AgentAdapter {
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
  let sessionId: string | undefined = binding?.sessionId
  let firstPrompt = binding?.firstTurnPending ?? true
  // An interrupted execution is a fence: nothing is sent until the binding is verified.
  let uncertain: string | undefined = binding?.interruptedExecutionId
  let pending: Pending | undefined
  let opening: { executionId: string; cancelled: boolean } | undefined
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

  const releaseHandle = async (): Promise<void> => {
    const owned = handle
    handle = undefined
    agent = undefined
    if (owned === undefined) return
    try {
      await owned.dispose?.()
    } catch (error) {
      services.logger?.warn('harness-room: could not dispose a DSH handle: %s', String(fields(error).message ?? error))
    }
  }

  /** Explicit route, host default, or a half that provably belongs to the default. */
  const resolveRoute = (selection: ModelSelection = spec): ModelRoute => {
    const provider = selection.provider?.trim() || undefined
    const model = selection.model?.trim() || undefined
    const defaultsSource = fields(ctx.get('agentDefaultModel'))
    const defaults = fields(typeof defaultsSource.currentSelection === 'function' ? (defaultsSource.currentSelection as () => unknown)() : undefined)
    const fallback = {
      provider: typeof defaults.provider === 'string' ? defaults.provider : undefined,
      model: typeof defaults.model === 'string' ? defaults.model : undefined,
      reasoningEffort: selection.reasoningEffort ??
        (typeof defaults.reasoningEffort === 'string' ? defaults.reasoningEffort : undefined),
    }
    if (provider !== undefined && model !== undefined) {
      return { provider, model, ...(selection.reasoningEffort && { reasoningEffort: selection.reasoningEffort }) }
    }
    if (provider === undefined && model === undefined) {
      if (fallback.provider === undefined || fallback.model === undefined) {
        throw new Error('this DSH member needs a model route: set its provider and model, or configure the deployment default model')
      }
      return { provider: fallback.provider, model: fallback.model, ...(fallback.reasoningEffort === undefined ? {} : { reasoningEffort: fallback.reasoningEffort }) }
    }
    // A custom model is never paired with an unrelated default provider or effort.
    const matches = provider !== undefined ? fallback.provider === provider : fallback.model === model
    if (!matches || fallback.provider === undefined || fallback.model === undefined) {
      throw new Error('this DSH member needs a complete model route: set both provider and model, or leave both blank for the deployment default')
    }
    return { provider: fallback.provider, model: fallback.model, ...(fallback.reasoningEffort === undefined ? {} : { reasoningEffort: fallback.reasoningEffort }) }
  }

  const ensure = async (selection?: ModelSelection): Promise<AgentLike> => {
    if (disposed) throw new Error('Member disposed')
    if (agent !== undefined) return agent
    const agents = ctx.get('agents') as AgentsRegistry | undefined
    if (agents === undefined) throw new Error('this deployment has no agent registry (ctx.agents)')
    const route = resolveRoute(selection)
    const presets = ctx.get('agentPresets') as { mount?: (agentCtx: unknown, preset?: string) => Promise<void> } | undefined
    const common = {
      agentOptions: { provider: route.provider, model: route.model, ...(route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort }) },
      setup: async (agentCtx: unknown) => {
        if (presets?.mount !== undefined) await presets.mount(agentCtx, spec.preset)
      },
    }
    const saved = sessionId
    let owned: Handle
    if (saved !== undefined) {
      // Only a persisted conversation of this member is resumed, and a failed resume is never
      // disguised as a new conversation. A live agent of unknown ownership is not adopted.
      const persistence = ctx.get('sessionPersistence') as { stat?: (id: string) => Promise<boolean> } | undefined
      const persisted = persistence?.stat === undefined ? false : await persistence.stat(saved)
      if (!persisted) throw new Error(`the saved DSH conversation ${saved} no longer exists; reset the member to start a new one`)
      owned = await agents.withoutInitiator(() => agents.resume({ ...common, resumeSessionId: saved }))
      if (owned.agent.session.id !== saved) throw new Error('the resumed DSH conversation is not the saved one')
    } else {
      const fresh = `harness-${randomUUID()}`
      owned = await agents.withoutInitiator(() => agents.create({ ...common, sessionId: fresh, meta: { cwd: spec.cwd, agentPreset: spec.preset } }))
    }
    handle = owned
    agent = owned.agent
    sessionId = owned.agent.session.id
    bindingChanged()
    if (status === 'created' || status === 'disconnected') status = 'ready'
    return owned.agent
  }

  const reportModel = (source: AgentLike, taskId: string, executionId: string): void => {
    const current = source.model?.current?.()
    const selection = fields(current === undefined ? source.options : current)
    const model = typeof selection.model === 'string' ? selection.model : null
    const reasoningEffort = typeof selection.reasoningEffort === 'string' ? selection.reasoningEffort : null
    // Only the two display fields are projected; the raw selection never leaves the host.
    reported = model === null ? undefined : { model, reasoningEffort, source: 'reported' }
    for (const listener of modelListeners) listener(reported)
    emit({ name: 'model.reported', model, reasoningEffort, scope: 'session' }, taskId, executionId)
  }

  const finish = (task: Pending, reason: Record<string, unknown> | undefined): void => {
    if (task.settled) return
    task.settled = true
    if (task.timer !== undefined) clock.clearTimeout(task.timer)
    const kind = typeof reason?.kind === 'string' ? reason.kind : undefined
    let result: DispatchResult
    if (task.cancelled) {
      // A confirmed stop is a cancellation; an unconfirmed one stays unknown.
      result = reason === undefined ? { status: 'interrupted' } : { status: 'cancelled' }
    } else if (kind === 'disposed') {
      result = { status: 'interrupted' }
    } else if (kind === 'cancelled' || kind === 'aborted') {
      // A committed stream never publishes when the turn itself was cancelled.
      result = { status: 'cancelled' }
    } else if (kind !== undefined && kind !== 'completed') {
      result = { status: 'failed', code: 'backend_failure' }
    } else {
      const events = agent === undefined ? [] : sessionEvents(agent.session)
      const text = (task.committed.trim() !== '' ? task.committed : lastAssistantText(events, task.eventStart, task.afterTurn, task.turn)).trimEnd()
      if (text === '') result = { status: 'failed', code: 'backend_failure' }
      else result = { status: 'completed', text, ...(reported === undefined ? {} : { modelInfo: reported }) }
    }
    if (pending === task) pending = undefined
    settled.add(task.executionId)
    if (!disposed) status = result.status === 'interrupted' ? 'interrupted' : 'ready'
    task.resolve(result)
  }

  const current = (source: unknown): Pending | undefined => {
    const session = fields(fields(source).session).id
    if (pending === undefined || pending.settled || pending.generation !== generation || session !== sessionId) return undefined
    return pending
  }

  const onStream = (payload: unknown): void => {
    const { agent: source, frame } = fields(payload)
    const task = current(source)
    if (task === undefined) return
    const data = fields(frame)
    if (data.type === 'start') {
      const turn = Number(data.turn)
      const step = Number(data.step)
      const revision = Number(data.revision)
      if (!Number.isInteger(turn) || turn <= task.afterTurn) return
      if (!Number.isInteger(step) || step <= 0) return
      if (!Number.isInteger(revision) || revision <= 0) return
      if (typeof data.attemptId !== 'string' || data.attemptId === '') return
      // A later turn, an earlier step, a duplicate start and a regressing revision
      // all describe something other than the request this execution waits for.
      if (task.turn !== undefined && turn !== task.turn) return
      if (task.step !== undefined && step < task.step) return
      if (task.attemptId !== undefined && !task.ended && step === task.step) return
      if (task.revision !== undefined && revision <= task.revision) return
      if (task.draft !== '' && task.draft !== task.committed) {
        // A tool step never clears the last valid text.
        emit({ name: 'text.replace', text: task.committed }, task.taskId, task.executionId)
      }
      if (task.turn === undefined) for (const listener of evidence) {
        listener({ kind:'located', turn:String(turn), taskId:task.taskId, executionId:task.executionId })
      }
      task.turn = turn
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
    const data = fields(event)
    if (data.type !== 'turn/end') return
    const task = current({ session })
    if (task === undefined) return
    const turn = Number(fields(data.data).turn)
    if (Number.isFinite(turn)) {
      if (turn <= task.afterTurn) return
      if (task.turn !== undefined && turn !== task.turn) return
      if (task.turn === undefined) for (const listener of evidence) {
        listener({ kind:'located', turn:String(turn), taskId:task.taskId, executionId:task.executionId })
      }
      task.turn = turn
    }
    finish(task, fields(fields(data.data).reason))
  }

  const onError = (payload: unknown): void => {
    const { agent: source, turn: errorTurn } = fields(payload)
    const task = current(source)
    if (task === undefined) return
    const turn = Number(errorTurn)
    if (Number.isFinite(turn)) {
      if (turn <= task.afterTurn) return
      if (task.turn !== undefined && turn !== task.turn) return
    }
  }

  const onDisposed = (payload: unknown): void => {
    const task = current(fields(payload).agent)
    if (task === undefined) return
    finish(task, { kind: 'disposed' })
  }

  const unsubscribers = [
    ctx.on('agent/assistant-stream', onStream),
    ctx.on('session/event', onSession),
    ctx.on('agent/error', onError),
    ctx.on('agent/disposed', onDisposed),
  ]

  const adapter: AgentAdapter = {
    memberId,
    // This adapter adds the session instructions to the first accepted followup.
    usesSessionInstructions: true,
    get status() { return status },
    get sessionId() { return sessionId },
    get firstPromptPending() { return firstPrompt },
    get modelInfo() { return reported },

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

    async connect() {
      await ensure()
    },

    async disconnect() {
      if (pending !== undefined) throw new Error('Member busy')
      // The resume reference stays; only the live handle is released.
      await releaseHandle()
      if (!disposed) status = 'disconnected'
    },

    async reconnect() {
      if (pending !== undefined) throw new Error('Member busy')
      await releaseHandle()
      await ensure()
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
      const persistence = ctx.get('sessionPersistence') as { stat?: (id: string) => Promise<boolean> } | undefined
      const verified = handle !== undefined && sessionId === saved
        ? true
        : persistence?.stat === undefined ? false : await persistence.stat(saved)
      if (verified) {
        uncertain = undefined
        if (status === 'interrupted') status = handle === undefined ? 'created' : 'ready'
      }
      return verified
    },

    async execute(request: ExecutionRequest) {
      if (disposed) return { status: 'failed', code: 'disposed' }
      if (uncertain !== undefined) return { status: 'interrupted' }
      if (pending !== undefined) return { status: 'busy' }
      const task: Pending = {
        taskId: request.taskId, executionId: request.executionId, generation,
        afterTurn: 0, eventStart: 0, startedAt: Date.now(), lastActivityAt: Date.now(),
        draft: '', committed: '', ended: false, replaceNextChunk: false,
        cancelled: false, settled: false,
        resolve: () => {},
      }
      pending = task
      opening = { executionId: request.executionId, cancelled: false }
      status = 'running'
      let source: AgentLike
      try {
        source = await ensure(request.selection)
        if (request.selection || spec.reasoningEffort) {
          const desired = resolveRoute(request.selection)
          const current = fields(source.model?.current?.() ?? source.options)
          if (current.provider !== desired.provider || current.model !== desired.model ||
              (current.reasoningEffort ?? undefined) !== desired.reasoningEffort) {
            const llm = ctx.get('llm') as { resolveCallConfig?(choice: ModelRoute): Promise<unknown> } | undefined
            if (!source.model?.select) throw new Error('unsupported-model')
            if (llm?.resolveCallConfig) await llm.resolveCallConfig(desired)
            if (!opening?.cancelled && !disposed && pending === task) {
              // Limit selection to this member. The DSH session controller would also save a global default.
              await source.model.select(desired)
              const applied = fields(source.model.current?.())
              if (source.model.current && (applied.provider !== desired.provider || applied.model !== desired.model ||
                  (applied.reasoningEffort ?? undefined) !== desired.reasoningEffort)) {
                throw new Error('unsupported-model')
              }
            }
          }
        }
      } catch (error) {
        pending = undefined
        opening = undefined
        status = 'ready'
        const message = String(fields(error).message ?? error)
        const code = message === 'unsupported-model' ? 'unsupported'
          : /model route/.test(message) ? 'invalid_request'
          : /no longer exists|not the saved one/.test(message) ? 'resume_failed'
            : /agent registry/.test(message) ? 'unavailable' : 'backend_failure'
        return { status: 'failed', code }
      }
      const gate = opening
      opening = undefined
      if (gate?.cancelled === true) {
        // The handle arrived after the cancellation: release it once and never send.
        await releaseHandle()
        pending = undefined
        settled.add(task.executionId)
        status = 'ready'
        return { status: 'cancelled' }
      }
      if (pending !== task) return { status: 'interrupted' }
      const events = sessionEvents(source.session)
      task.eventStart = events.length
      task.afterTurn = latestTurn(events)
      const done = new Promise<DispatchResult>(resolve => { task.resolve = resolve })
      emit({ name: 'task.started' }, task.taskId, task.executionId)
      reportModel(source, task.taskId, task.executionId)
      try {
        // The Runtime already selected the input; the room source is kept and the fixed
        // instructions are set once per logical session, not repeated each turn.
        const prefix = firstPrompt && spec.instructions !== undefined && spec.instructions !== ''
          ? spec.instructions + '\n\n'
          : ''
        source.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: prefix + request.input }],
          source: { kind: 'harness-room', form: 'relay', roomId: spec.roomId ?? '' },
        })
        if (firstPrompt) {
          firstPrompt = false
          bindingChanged()
        }
      } catch {
        finish(task, { kind: 'error' })
      }
      // No turn timeout: a silent task keeps running until it ends or the user cancels.
      return await done
    },

    async cancel(taskId: string) {
      const task = pending
      if (task === undefined || task.settled || task.taskId !== taskId) return false
      task.cancelled = true
      if (opening?.executionId === task.executionId) opening.cancelled = true
      try {
        agent?.cancel?.({ kind: 'user' })
      } catch {
        // The agent is already gone; the bound below decides the outcome.
      }
      task.timer = clock.setTimeout(() => finish(task, undefined), cancelConfirmMs)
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
      if (pending !== undefined) finish(pending, { kind: 'disposed' })
      disposed = true
      for (const unsubscribe of unsubscribers) unsubscribe()
      listeners.clear()
      modelListeners.clear()
      bindingListeners.clear()
      evidence.clear()
      await releaseHandle()
      status = 'disposed'
    },
  }
  return adapter
}
