import { isAgyFork } from '../../contracts/fork.js'
import type { ModelSelection } from '../../contracts/models.js'
import { supportedSelection } from '../../contracts/configuration.js'
import { Interactions } from './interactions.js'
import { observe } from '../observation.js'
import { isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { agyMode, scalarPermission, approvalPolicy, localEffective, localPermission, terminalSandbox,
  PermissionMismatchError } from '../../contracts/permissions.js'
import { resolveRemoteBackend } from '../../contracts/configuration.js'
import type { Mode, RemoteKind, AgentUpdate, RemoteAgentSpec, ExecutionResult, ExecutionSnapshot } from '../../contracts/agent.js'
import { result, version, type Command, type Notice, type Response } from '../../contracts/ipc.js'
import { SessionError, type AgentSession, type SessionDriver } from './session.js'
import { RetiredIds } from '../retired-ids.js'
import { RESULT_CAPACITY } from '../../contracts/agent.js'

type Binding = { spec: RemoteAgentSpec; sessionGeneration: string; resumeId?: string; firstTurnPending?: boolean }
type Execute = Extract<Command, {method:'task.execute'}>
type Slot = {
  spec: RemoteAgentSpec
  selection?: ModelSelection
  generation: string
  firstTurnPending: boolean
  resumeId?: string
  session?: AgentSession
  opening?: Promise<AgentSession>
  configuring?: Promise<Response>
  configRevision?: number
  lifetime: AbortController
  active?: Run
  uncertain?: string
  removing?: Promise<void>
}
type Run = {
  command: Execute
  controller: AbortController
  snapshot: ExecutionSnapshot
  result?: ExecutionResult
  rerouted?: boolean
  nativeTurn?: string
  interactions?: Interactions
  resend?: NodeJS.Timeout
  done?: Promise<void>
}

function failure(error: unknown): Omit<Extract<ExecutionResult, { status: 'failed' }>, 'status'> {
  if (error instanceof PermissionMismatchError) return { code: error.code, permissionMismatch: error.mismatch }
  return { code: error instanceof SessionError ? error.code : 'backend_failure' }
}

/** One server per kind. Capacity is admission control, never a second task queue. */
export class AgentServer {
  private readonly members = new Map<string, Slot>()
  private readonly runs = new Map<string, Run>()
  // Bounded tombstones also reject stale execute frames after an ACK.
  private readonly retired = new RetiredIds()
  private readonly retiredBindings = new RetiredIds()
  private readonly retryMs: number
  private readonly kind: RemoteKind
  private readonly mode: Mode
  private readonly generation: string
  private readonly open: SessionDriver
  private readonly publish: (event: Notice) => void
  private ready = false
  private closing = false

  constructor(kind: RemoteKind, mode: Mode, generation: string, open: SessionDriver, publish: (event: Notice) => void, retryMs = 1000) {
    this.retryMs = retryMs
    this.kind = kind
    this.mode = mode
    this.generation = generation
    this.open = open
    this.publish = publish
  }

  private bind({ spec, sessionGeneration, resumeId, firstTurnPending }: Binding): Slot {
    if (spec.kind !== this.kind || !isAbsolute(spec.cwd) ||
        resolveRemoteBackend({ kind: spec.kind, transport: spec.transport }).mode !== this.mode) {
      throw new SessionError('invalid_request')
    }
    if (this.retiredBindings.has(JSON.stringify([spec.memberId, sessionGeneration]))) throw new SessionError('disposed')
    const existing = this.members.get(spec.memberId)
    if (existing) {
      if (existing.lifetime.signal.aborted) throw new SessionError('disposed')
      if (existing.generation !== sessionGeneration || !isDeepStrictEqual(existing.spec, spec)) {
        throw new SessionError('invalid_request')
      }
      return existing
    }
    const slot: Slot = { spec, generation: sessionGeneration, resumeId, firstTurnPending: firstTurnPending ?? !resumeId,
      lifetime: new AbortController() }
    this.members.set(spec.memberId, slot)
    return slot
  }

  private async ensure(slot: Slot, signal: AbortSignal, purpose: 'execute' | 'control' = 'control'): Promise<AgentSession> {
    signal.throwIfAborted()
    if (slot.session && !slot.session.closed && !slot.uncertain) return slot.session
    if (slot.opening) return slot.opening
    slot.opening = this.reopen(slot, signal, purpose).then(async session => {
      if (signal.aborted || slot.lifetime.signal.aborted || this.closing) {
        await session.dispose()
        throw new SessionError('disposed')
      }
      if (slot.resumeId && session.id !== slot.resumeId) {
        await session.dispose()
        throw new SessionError('resume_failed')
      }
      this.attach(slot, session, true)
      return session
    }).finally(() => { slot.opening = undefined })
    return slot.opening
  }

  private attach(slot: Slot, session: AgentSession, announce: boolean): void {
    slot.resumeId = session.id
    slot.session = session
    if (announce) this.publish({ version, type: 'session.bound', serverGeneration: this.generation,
      memberId: slot.spec.memberId, sessionGeneration: slot.generation, sessionId: session.id,
      permission: session.permission, approvalPolicy: session.approvalPolicy,
      ...(session.mode && { mode: session.mode }),
      ...(session.terminalSandbox && { terminalSandbox: session.terminalSandbox }),
      ...(session.kimiWebShared !== undefined && { kimiWebShared: session.kimiWebShared }) })
    if (session.models) {
      session.models.onChange = modelInfo => {
        if (slot.session !== session || session.closed || slot.lifetime.signal.aborted) return
        this.publish({ version, type: 'session.model', serverGeneration: this.generation,
          memberId: slot.spec.memberId, sessionGeneration: slot.generation, sessionId: session.id,
          modelInfo: modelInfo ?? null })
        if (slot.active && !slot.active.rerouted && (modelInfo || slot.active.snapshot.modelInfo)) {
          this.update(slot.active, { name: 'model.reported', scope: 'session',
            model: modelInfo?.model ?? null, reasoningEffort: modelInfo?.reasoningEffort ?? null })
        }
      }
      if (announce) session.models.onChange(session.models.current)
    }
  }

  private selected(slot: Slot, spec = slot.spec): RemoteAgentSpec {
    const target = slot.selection
    if (!target) return spec
    return { ...spec, modelProvider: target.provider, model: target.model, reasoningEffort: target.reasoningEffort }
  }

  private async reopen(slot: Slot, signal: AbortSignal, purpose: 'execute' | 'control'): Promise<AgentSession> {
    // A lost stream can begin closing before the next task gets here.
    // Never start a second writer while the previous lease is retiring.
    if (slot.session) await slot.session.dispose()
    signal.throwIfAborted()
    if (typeof this.open !== 'function') throw new SessionError('unsupported')
    return this.open(this.selected(slot), slot.resumeId, signal, slot.firstTurnPending, purpose)
  }

  /** Changes carry the old binding. No preview or model request is issued by this control. */
  private async configure(slot: Slot, command: Extract<Command, { method: 'session.configure' }>): Promise<Response> {
    const { configRevision, values } = command
    const { kind, transport, memberId } = slot.spec
    const { permissionFields } = resolveRemoteBackend({ kind, transport })
    const field = permissionFields[0]
    if (!field?.updateAt || configRevision <= (slot.configRevision ?? 0) || slot.uncertain) {
      throw new SessionError('invalid_request')
    }
    let value: string | undefined
    try { value = scalarPermission(permissionFields, values) } catch { throw new SessionError('unsupported') }
    const { permission: _prior, approvalPolicy: _oldPolicy, mode: _oldMode, terminalSandbox: _oldSandbox, ...base } = slot.spec
    const policy = approvalPolicy(values)
    const mode = agyMode(values)
    const sandbox = terminalSandbox(values)
    const next = { ...base, ...(value !== undefined && { permission: value }), ...(policy && { approvalPolicy: policy }),
      ...(mode && { mode }), ...(sandbox && { terminalSandbox: sandbox }) }
    const receipt = { status: 'configured' as const, memberId, sessionGeneration: slot.generation, configRevision }
    const signal = slot.lifetime.signal
    if (localPermission(field, slot.spec, values) &&
        (sandbox !== 'enabled' || (slot.session?.terminalSandbox === 'enabled' && !slot.session.closed)) &&
        (!mode || mode === 'default' || (slot.session?.mode === mode && !slot.session.closed))) {
      if (slot.opening) await slot.opening
      signal.throwIfAborted()
      if (slot.session && !slot.session.closed) {
        if (!slot.session.setLocalPermission) throw new SessionError('unsupported')
        if (value !== 'ask') slot.active?.interactions?.expire(true)
        slot.session.setLocalPermission(value)
      }
      slot.spec = next
      slot.configRevision = configRevision
      return { ...receipt, effective: localEffective(kind, value, sandbox, mode) }
    }
    if (slot.active || slot.opening) return { status: 'busy' }
    if (this.mode === 'oneshot') {
      slot.spec = next
      slot.configRevision = configRevision
      return { ...receipt, effective: null }
    }
    if (kind === 'agy' && slot.session && !slot.session.closed && slot.session.setMode &&
        (slot.spec.terminalSandbox ?? 'default') === (sandbox ?? 'default') &&
        (slot.spec.permission === 'bypassPermissions') === (value === 'bypassPermissions')) {
      const targetMode = mode ?? 'default'
      await slot.session.setMode(targetMode, signal)
      signal.throwIfAborted()
      if (slot.session.closed || slot.session.mode !== targetMode || !slot.session.setLocalPermission) {
        throw new SessionError('unsupported')
      }
      slot.session.setLocalPermission(value)
      slot.spec = next
      slot.configRevision = configRevision
      return { ...receipt, effective: { [field.name]: slot.session.permission!,
        mode: slot.session.mode, terminalSandbox: slot.session.terminalSandbox! }, sessionId: slot.session.id }
    }
    if (typeof this.open !== 'function') throw new SessionError('unsupported')
    // Close only this member's lease. Reopen the same conversation and verify
    // native settings before replacing the confirmed binding or dispatching.
    const old = slot.session
    slot.session = undefined
    await old?.dispose()
    signal.throwIfAborted()
    const session = await this.open(this.selected(slot, next), slot.resumeId, signal, slot.firstTurnPending)
    try {
      signal.throwIfAborted()
      if (slot.resumeId && slot.resumeId !== session.id) throw new SessionError('resume_failed')
      if (session.closed || !session.permission || (value !== undefined && value !== session.permission) ||
          !field.options.some(o => o.value === session.permission)) throw new SessionError('unsupported')
      if (kind === 'codex' && session.approvalPolicy !== (policy ?? 'never')) throw new SessionError('unsupported')
      if (kind === 'agy' && (session.terminalSandbox !== (sandbox ?? 'default') ||
          session.mode !== (mode ?? 'default') ||
          session.permission !== (value ?? 'reject'))) throw new SessionError('unsupported')
      slot.spec = next
      slot.configRevision = configRevision
      this.attach(slot, session, false)
      return { ...receipt, effective: { [field.name]: session.permission,
        ...(session.mode && { mode: session.mode }),
        ...(session.terminalSandbox && { terminalSandbox: session.terminalSandbox }),
        ...(session.approvalPolicy && { approvalPolicy: session.approvalPolicy }) }, sessionId: session.id }
    } catch (error) {
      await session.dispose()
      throw error
    }
  }

  private identity(run: Run) {
    const { memberId, taskId, executionId, sequence } = run.snapshot
    return { version, serverGeneration: this.generation, sessionGeneration: run.command.sessionGeneration,
      memberId, taskId, executionId, sequence } as const
  }

  private update(run: Run, update: AgentUpdate): void {
    if (run.result || run.controller.signal.aborted) return
    const snapshot = run.snapshot
    const observedAt = Date.now()
    snapshot.sequence++
    if (update.name === 'model.reported') run.rerouted = update.scope === 'turn'
    observe(snapshot, update, observedAt)
    if (update.name === 'interaction.changed') this.publish({ ...this.identity(run), type: 'interaction', observedAt, update })
    else this.publish({ ...this.identity(run), type: 'event', observedAt, update })
  }

  private async runPersistent(slot: Slot, run: Run): Promise<ExecutionResult> {
    const { signal } = run.controller
    const session = await this.ensure(slot, signal, 'execute')
    signal.throwIfAborted()
    if (session.models?.current && !run.snapshot.modelInfo) {
      const { model, reasoningEffort } = session.models.current
      this.update(run, { name: 'model.reported', scope: 'session', model, reasoningEffort })
    }
    this.prompted(slot, session.id)
    const interactions = run.interactions = new Interactions(run.snapshot,
      interaction => this.update(run, { name: 'interaction.changed', interaction }))
    const close = () => interactions.expire()
    signal.addEventListener('abort', close, { once: true })
    try {
      return await session.execute(run.command.request, signal, event => this.update(run, event), interactions, turn => {
        if (this.kind !== 'codex' || run.nativeTurn || signal.aborted || run.result || !turn || turn.length > 256) return
        run.nativeTurn = turn
        const { memberId, taskId, executionId } = run.snapshot
        this.publish({ version, type:'turn.reference', serverGeneration:this.generation,
          sessionGeneration:run.command.sessionGeneration, memberId, taskId, executionId, turn })
      })
    } finally {
      signal.removeEventListener('abort', close)
      close()
      run.interactions = undefined
    }
  }

  private prompted(slot: Slot, sessionId: string): void {
    if (!slot.firstTurnPending) return
    slot.firstTurnPending = false
    this.publish({ version, type: 'session.prompted', serverGeneration: this.generation,
      memberId: slot.spec.memberId, sessionGeneration: slot.generation, sessionId })
  }

  private async runOnce(slot: Slot, run: Run): Promise<ExecutionResult> {
    if (typeof this.open === 'function') throw new SessionError('unsupported')
    const { signal } = run.controller
    const { result: reply, sessionId } = await this.open.runOnce(
      this.selected(slot), slot.resumeId, slot.firstTurnPending, run.command.request, signal)
    if (signal.aborted || reply.status !== 'completed') return reply
    if (!sessionId || (slot.resumeId && sessionId !== slot.resumeId)) throw new SessionError('resume_failed')
    if (!slot.resumeId) {
      slot.resumeId = sessionId
      this.publish({ version, type: 'session.bound', serverGeneration: this.generation,
        memberId: slot.spec.memberId, sessionGeneration: slot.generation, sessionId })
    }
    this.prompted(slot, sessionId)
    if (reply.modelInfo) {
      this.update(run, { name: 'model.reported', scope: 'turn', model: reply.modelInfo.model,
        reasoningEffort: reply.modelInfo.reasoningEffort })
    }
    return reply
  }

  private async execute(slot: Slot, run: Run): Promise<void> {
    const { signal } = run.controller
    let outcome: ExecutionResult
    try {
      this.update(run, { name: 'task.started' })
      signal.throwIfAborted()
      const reply = this.mode === 'oneshot'
        ? await this.runOnce(slot, run)
        : await this.runPersistent(slot, run)
      const selection = run.snapshot.modelInfo
      outcome = result.parse(selection && 'text' in reply ? { ...reply, modelInfo: selection } : reply)
    } catch (error) {
      outcome = { status: 'failed', ...failure(error) }
    }
    if (signal.aborted && outcome.status !== 'interrupted') outcome = { status: 'cancelled' }
    if (outcome.status === 'interrupted') {
      slot.uncertain = run.snapshot.executionId
      // Never reuse a wire that cannot prove the turn stopped.
      try {
        await slot.session?.dispose()
        slot.session = undefined
      } catch {
        // Keep the failed lease. Reopening must also await its cleanup.
      }
    }
    if (slot.active === run) slot.active = undefined
    run.result = outcome
    run.snapshot.status = 'settled'
    run.snapshot.sequence++
    run.snapshot.preview = ''
    this.sendResult(run, this.retryMs)
  }

  private sendResult(run: Run, delay: number): void {
    const id = run.snapshot.executionId
    if (this.closing || !run.result || this.runs.get(id) !== run) return
    // Install the retry before notifying to allow synchronous in-process ACKs.
    run.resend = setTimeout(() => this.sendResult(run, Math.min(delay * 2, 30_000)), delay)
    run.resend.unref()
    this.publish({ ...this.identity(run), type: 'task.result', result: run.result })
  }

  private submit(command: Execute): Response {
    const { taskId, executionId } = command.request
    if (this.retired.has(executionId)) return { status: 'rejected', code: 'invalid_request' }
    const prior = this.runs.get(executionId)
    if (prior) {
      if (!isDeepStrictEqual(prior.command, command)) return { status: 'rejected', code: 'invalid_request' }
      if (prior.result) {
        this.publish({ ...this.identity(prior), type: 'task.result', result: prior.result })
      }
      return { status: 'accepted' }
    }
    if (this.runs.size >= RESULT_CAPACITY) return { status: 'busy' }
    const slot = this.bind(command)
    if (slot.uncertain) return { status: 'rejected', code: 'resume_failed' }
    if (slot.active || slot.opening || slot.configuring) return { status: 'busy' }
    const selection = command.request.selection
    if (selection) {
      if (!supportedSelection({ ...slot.spec, modelProvider: selection.provider, reasoningEffort: selection.reasoningEffort })) {
        return { status: 'rejected', code: 'unsupported' }
      }
      if (slot.resumeId && (slot.selection ? slot.selection.provider : slot.spec.modelProvider) !== selection.provider) {
        return { status: 'rejected', code: 'unsupported' }
      }
      slot.selection = selection
    }
    const now = Date.now()
    const run: Run = {
      command, controller: new AbortController(),
      snapshot: { memberId: slot.spec.memberId, taskId, executionId, sequence: 0, status: 'running',
        activity: 'initializing', startedAt: now, lastActivityAt: now, preview: '' },
    }
    this.runs.set(executionId, run)
    slot.active = run
    // Register before any async setup, including process startup.
    run.done = new Promise<void>(resolve => setImmediate(resolve)).then(() => this.execute(slot, run))
    return { status: 'accepted' }
  }

  private retire(executionId: string): void {
    clearTimeout(this.runs.get(executionId)?.resend)
    this.runs.delete(executionId)
    this.retired.add(executionId)
  }

  private remove(memberId: string, slot: Slot): Promise<void> {
    return slot.removing ??= this.release(memberId, slot)
  }

  private async release(memberId: string, slot: Slot): Promise<void> {
    slot.lifetime.abort()
    slot.active?.controller.abort()
    await Promise.allSettled([slot.opening, slot.configuring, slot.active?.done])
    await slot.session?.dispose()
    for (const [id, run] of this.runs) {
      if (run.snapshot.memberId === memberId && run.command.sessionGeneration === slot.generation) this.retire(id)
    }
    this.retireBinding(memberId, slot.generation)
    if (this.members.get(memberId) === slot) this.members.delete(memberId)
  }

  private retireBinding(memberId: string, generation: string): void {
    this.retiredBindings.add(JSON.stringify([memberId, generation]))
  }

  async handle(command: Command): Promise<Response> {
    if (this.closing) return { status: 'rejected', code: 'disposed' }
    try {
      if (command.method === 'server.initialize' && command.kind === this.kind && command.mode === this.mode) {
        this.ready = true
        return { status: 'ready', kind: this.kind, mode: this.mode, pid: process.pid, capabilities:
          this.mode === 'persistent' && this.kind === 'codex' ? ['observation','interaction','turn-reference'] :
          this.mode === 'persistent' && (this.kind === 'kimi' || this.kind === 'agy') ? ['observation','interaction'] : ['observation'] }
      }
      if (!this.ready) return { status: 'rejected', code: 'invalid_request' }
      switch (command.method) {
        case 'server.initialize': return { status: 'rejected', code: 'invalid_request' }
        case 'server.ping': return { status: 'ok' }
        case 'server.fork': {
          const kind = isAgyFork(command.operation) ? 'agy' : 'codex'
          if (this.kind !== kind || this.mode !== 'persistent' || typeof this.open !== 'function' || !this.open.forks) {
            return { status: 'rejected', code: 'unsupported' }
          }
          return { status: 'fork', result: await this.open.forks.run(command.operation) }
        }
        case 'server.models': {
          if (this.mode !== 'persistent' || typeof this.open !== 'function' || !this.open.describeModels ||
              !isAbsolute(command.cwd) || (command.profileRef && this.kind !== 'kimi')) {
            return { status: 'rejected', code: 'unsupported' }
          }
          const slot = command.memberId ? this.members.get(command.memberId) : undefined
          if (slot && !command.discover && !slot.uncertain && !slot.lifetime.signal.aborted &&
              slot.spec.cwd === command.cwd && slot.spec.profileRef === command.profileRef &&
              slot.session?.catalog && !slot.session.closed) {
            const catalog = slot.session.catalog()
            if (catalog.models.length) return { status: 'models', catalog }
          }
          // Changing a preview selection must never call a setter on a real member's session.
          return { status: 'models', catalog: await this.open.describeModels(command) }
        }
        case 'server.status': {
          let running = 0
          for (const run of this.runs.values()) if (!run.result) running++
          return { status: 'stats', stats: {
            sessions: this.members.size, running, awaitingAck: this.runs.size - running,
            retiredExecutions: this.retired.size, retiredBindings: this.retiredBindings.size,
            heapUsedBytes: process.memoryUsage().heapUsed,
          } }
        }
        case 'server.shutdown':
          await this.dispose()
          return { status: 'ok' }
        case 'session.configure': {
          const slot = this.bind(command)
          if (slot.configuring) return { status: 'busy' }
          slot.configuring = this.configure(slot, command)
          try { return await slot.configuring } finally { slot.configuring = undefined }
        }
        case 'session.ensure': {
          const slot = this.bind(command)
          if (slot.configuring) return { status: 'busy' }
          if (slot.uncertain) throw new SessionError('resume_failed')
          if (this.mode === 'persistent') await this.ensure(slot, slot.lifetime.signal)
          return { status: 'ok' }
        }
        case 'session.recover': {
          if (this.mode === 'oneshot') return { status: 'rejected', code: 'resume_failed' }
          const slot = this.bind(command)
          if (slot.active || slot.opening || slot.configuring) return { status: 'busy' }
          if (slot.resumeId !== command.resumeId || (slot.uncertain && slot.uncertain !== command.executionId)) {
            throw new SessionError('resume_failed')
          }
          // Loading a dedicated conversation or observing an idle owned
          // thread is the only way to lift the fence. No prompt is sent.
          await this.ensure(slot, slot.lifetime.signal)
          slot.uncertain = undefined
          return { status: 'ok' }
        }
        case 'session.dispose': {
          const slot = this.members.get(command.memberId)
          if (slot?.generation === command.sessionGeneration) await this.remove(command.memberId, slot)
          else this.retireBinding(command.memberId, command.sessionGeneration)
          return { status: 'ok' }
        }
        case 'task.execute': return this.submit(command)
      }
      const run = this.runs.get(command.executionId)
      if (!run) {
        if (command.method === 'task.ack') return { status: 'ok' }
        return command.method === 'task.snapshot' ? { status: 'snapshot', snapshot: null }
          : { status: 'rejected', code: 'disposed' }
      }
      if (run.snapshot.memberId !== command.memberId || command.sessionGeneration !== run.command.sessionGeneration) {
        return { status: 'rejected', code: 'invalid_request' }
      }
      switch (command.method) {
        case 'interaction.respond': {
          if (run.result || run.controller.signal.aborted || run.snapshot.taskId !== command.taskId) {
            return { status: 'interaction', state: 'expired' }
          }
          const state = run.interactions?.respond(command.interactionId, command.answer) ?? 'expired'
          return { status: 'interaction', state }
        }
        case 'task.snapshot':
          if (run.result) this.publish({ ...this.identity(run), type: 'task.result', result: run.result })
          return { status: 'snapshot', snapshot: { ...run.snapshot } }
        case 'task.cancel':
          if (run.result) return { status: 'rejected', code: 'disposed' }
          run.snapshot.status = 'cancelling'
          run.controller.abort()
          return { status: 'ok' }
        case 'task.ack':
          if (!run.result) return { status: 'rejected', code: 'busy' }
          this.retire(command.executionId)
          return { status: 'ok' }
      }
    } catch (error) {
      return { status: 'rejected', ...failure(error) }
    }
  }

  async dispose(): Promise<void> {
    this.closing = true
    if (typeof this.open === 'function') await this.open.forks?.dispose()
    if (typeof this.open === 'function') await this.open.closeCatalog?.().catch(() => {})
    await Promise.allSettled([...this.members].map(([id, slot]) => this.remove(id, slot)))
    for (const run of this.runs.values()) clearTimeout(run.resend)
    this.runs.clear()
  }
}
