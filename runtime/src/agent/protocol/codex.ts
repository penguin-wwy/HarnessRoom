import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentUpdate, ExecutionResult } from '../../contracts/agent.js'
import { SessionError, SessionModels, type OpenSession } from '../server/session.js'
import { reportedModel } from '../../contracts/model.js'
import { emptyCatalog } from '../../contracts/models.js'
import { unixWebSocket } from '../transport/unix-websocket.js'
import { codexCatalog, type CodexOptions } from './codex-catalog.js'
import { codexModelId, lastTurnRejectedModel, missingModel } from './codex-model.js'
import { supportedSelection } from '../../contracts/configuration.js'
import { codexPermissions, permissionMismatch, PermissionMismatchError, type PermissionMismatch } from '../../contracts/permissions.js'
import { codexApproval, codexQuestion } from './prompts.js'
import type { Interactions } from '../server/interactions.js'
import { fields, RpcPeer, DEFERRED, type IncomingRequest, type Fields } from '../transport/json-rpc.js'
import { backendRetry, fileInfo, tokenUsage, toolInfo } from './telemetry.js'
import { ExternalProvider } from '../server/backend.js'
import { CodexForks } from './codex-fork.js'

export function defaultCodexSocket(): string {
  return join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'app-server-control', 'app-server-control.sock')
}

/** Transport handshake only. Opening the member's thread is a separate operation. */
export async function initializeCodex(rpc: RpcPeer, signal: AbortSignal) {
  await rpc.request('initialize', {
    clientInfo: { name: 'agent-room', title: 'Agent Room', version: '0.1.0' },
    capabilities: { experimentalApi: false, requestAttestation: false },
  }, { signal, timeoutMs: 30_000 })
  rpc.notify('initialized')
}

function decline(method: string): unknown {
  switch (method) {
    case 'item/commandExecution/requestApproval':
    case 'item/fileChange/requestApproval': return { decision: 'decline' }
    case 'item/permissions/requestApproval': return { permissions: {}, scope: 'turn' }
    case 'item/tool/requestUserInput': return { answers: {} }
    case 'mcpServer/elicitation/request': return { action: 'decline' }
    default: return undefined
  }
}

const sandboxTypes = {
  'read-only': 'readOnly',
  'workspace-write': 'workspaceWrite',
  'danger-full-access': 'dangerFullAccess',
} as const

/** A loaded thread may ignore resume overrides. Only a matching native pair authorizes a turn. */
function mismatch(expected: PermissionMismatch['expected'], policy: unknown, sandbox: unknown): PermissionMismatch | undefined {
  const type = fields(sandbox).type
  if (policy === expected.approvalPolicy && type === sandboxTypes[expected.sandbox]) return
  const allowed = permissionMismatch.shape.actual.shape
  return { expected, actual: {
    sandbox: allowed.sandbox.safeParse(type).data ?? null,
    approvalPolicy: Object.hasOwn(fields(policy), 'granular') ? 'granular' : allowed.approvalPolicy.safeParse(policy).data ?? null,
  } }
}

function verifyPermissions(expected: PermissionMismatch['expected'], response: Fields): void {
  const conflict = mismatch(expected, response.approvalPolicy, response.sandbox)
  if (conflict) throw new PermissionMismatchError(conflict)
}

/** Only trusted member bindings enter the resume path. Source threads are never resumed here. */
export function codexProvider(path = defaultCodexSocket()): OpenSession {
  const provider = new ExternalProvider(path)
  const open: OpenSession = async (spec, resumeId, signal, _firstTurnPending, purpose = 'control') => {
    if (spec.kind !== 'codex' || spec.transport === 'cli' || !supportedSelection(spec)) throw new SessionError('unsupported')
    const lease = await provider.acquire(spec, signal)
    const rpc = lease.connect(false)
    const setup = { signal, timeoutMs: 30_000 }
    rpc.onRequest = decline
    try {
      await initializeCodex(rpc, signal)
      const model = await codexModelId(rpc, spec.model, signal, spec.modelProvider)
      const corrected = model !== spec.model
      const expected = codexPermissions.parse({
        sandbox: spec.permission ?? 'read-only', approvalPolicy: spec.approvalPolicy ?? 'never',
      })
      // Enable questions only on this opted-in thread. Never alter the shared daemon's config.
      const settings = { cwd: spec.cwd, model, ...(spec.modelProvider && { modelProvider: spec.modelProvider }),
        ...expected,
        ...(spec.interactions?.input && { config: { 'features.default_mode_request_user_input': true } }) }
      const opened = resumeId
        ? await rpc.request('thread/resume', { ...settings, threadId: resumeId, excludeTurns: true }, setup)
        : await rpc.request('thread/start', { ...settings, developerInstructions: spec.instructions }, setup)
      const thread = fields(opened.thread)
      const id = thread.id
      if (typeof id !== 'string' || !id || id.length > 256 || (resumeId && id !== resumeId)) {
        throw new SessionError(resumeId ? 'resume_failed' : 'backend_failure')
      }
      verifyPermissions(expected, opened)
      if (spec.modelProvider && (opened.modelProvider ?? thread.modelProvider) !== spec.modelProvider) {
        throw new SessionError('unsupported')
      }
      const status = fields(thread.status).type
      if (status === 'active') throw new SessionError('busy')
      if (resumeId && status !== 'idle') {
        if (status !== 'systemError' || (!corrected && (!model || model === opened.model)) || purpose !== 'execute' ||
            !await lastTurnRejectedModel(rpc, id, signal)) throw new SessionError('resume_failed')
      }
      // A loaded thread can ignore thread/resume overrides. Apply the corrected ID on its next explicit turn.
      let nextModel = corrected && opened.model !== model ? model : undefined
      const boundProvider = opened.modelProvider ?? thread.modelProvider
      let changedPermissions: PermissionMismatch | undefined
      // A newly started thread has no persisted turn to resume yet, even if
      // it was opened by a deferred permission edit. Its start verified both fields.
      let needsReadback = !!resumeId && purpose === 'control'
      let options: CodexOptions | undefined
      let effortOverridden = false
      let lastChoice: string | undefined
      const models = new SessionModels()
      models.set(reportedModel(opened.model, opened.reasoningEffort))
      rpc.onNotification = (method, params) => {
        if (method !== 'thread/settings/updated' || params.threadId !== id) return
        const settings = fields(params.threadSettings)
        if (settings.approvalPolicy !== undefined || settings.sandboxPolicy !== undefined) {
          changedPermissions = mismatch(expected, settings.approvalPolicy, settings.sandboxPolicy)
        }
        const next = reportedModel(settings.model, settings.effort)
        if (next) {
          if (next.model === nextModel) nextModel = undefined
          models.set(next)
        }
      }
      // The stable API does not guarantee settings notifications. For a cached
      // subscription, read the live pair without overrides or history. Sending
      // overrides here could overwrite another client's change before we see it.
      async function checkBeforeTurn(signal: AbortSignal) {
        try {
          if (needsReadback && !changedPermissions) {
            const current = await rpc.request('thread/resume', { threadId: id, excludeTurns: true }, { signal, timeoutMs: 30_000 })
            const live = fields(current.thread)
            if (live.id !== id) throw new SessionError('resume_failed')
            verifyPermissions(expected, current)
            if (fields(live.status).type === 'active') throw new SessionError('busy')
            if (boundProvider && (current.modelProvider ?? live.modelProvider) !== boundProvider) throw new SessionError('unsupported')
          }
          if (changedPermissions) throw new PermissionMismatchError(changedPermissions)
          if (resumeId) needsReadback = true
        } catch (error) {
          await lease.invalidate()
          throw error
        }
      }
      async function clearEffort(target: string, signal: AbortSignal) {
        // Omitting effort (even sending null) keeps the last override on a loaded Codex thread.
        // Detach this client only. Verify the same idle thread and policy before sending anything.
        const setup = { signal, timeoutMs: 30_000 }
        try {
          const detached = await rpc.request('thread/unsubscribe', { threadId: id }, setup)
          if (detached.status !== 'unsubscribed') throw new SessionError('resume_failed')
          const restored = await rpc.request('thread/resume', {
            ...settings, threadId: id, model: target, excludeTurns: true,
          }, setup)
          const thread = fields(restored.thread)
          if (thread.id !== id || fields(thread.status).type !== 'idle') throw new SessionError('resume_failed')
          verifyPermissions(expected, restored)
          if (restored.model !== target || (restored.modelProvider ?? thread.modelProvider) !== boundProvider ||
              (restored.reasoningEffort ?? undefined) !== options?.projectEffort) throw new SessionError('unsupported')
          models.set(reportedModel(restored.model, restored.reasoningEffort))
          effortOverridden = false
          needsReadback = false
        } catch (error) {
          await lease.invalidate()
          throw error
        }
      }
      return {
        id, models,
        approvalPolicy: expected.approvalPolicy,
        permission: expected.sandbox,
        get closed() { return lease.closed },
        async execute(request, abort, emit, interactions, located) {
          const change = request.selection
          if (change && change.provider !== spec.modelProvider) throw new SessionError('unsupported')
          let target = change ? await codexModelId(rpc, change.model, abort, change.provider) : nextModel
          let effort = change ? change.reasoningEffort : spec.reasoningEffort
          if (change || effort) {
            const choice = JSON.stringify([target, effort])
            if (!options || options.catalog.status === 'unavailable' || lastChoice !== choice) {
              options = await codexCatalog(rpc, AbortSignal.any([abort, AbortSignal.timeout(6000)]), spec.cwd, spec.modelProvider)
              lastChoice = choice
            }
            const { catalog } = options
            if (change && !target) {
              target = options.projectModel ?? catalog.defaultModel
              if (!target) throw new SessionError('unsupported')
            }
            const selected = target ?? model ?? models.current?.model ?? catalog.defaultModel
            const listed = catalog.models.find(option => option.id === selected)
            if (effort && !listed?.efforts.some(option => option.id === effort)) throw new SessionError('unsupported')
            if (change && !effort) {
              effort = listed?.defaultEffort
              if (!effort && effortOverridden && target) await clearEffort(target, abort)
            }
          }
          if ((target && target !== models.current?.model) || (effort && effort !== models.current?.reasoningEffort)) {
            // Await a settings notification before calling a requested value backend-confirmed.
            models.set(undefined)
          }
          await checkBeforeTurn(abort)
          if (effort) effortOverridden = true
          const outcome = await turn(rpc, id, request.input, abort, emit, spec.cwd, interactions,
            spec.approvalPolicy === 'on-request', spec.interactions?.input === true, turnId => {
              needsReadback = true
              located?.(turnId)
            }, target, effort)
          if (outcome.status === 'completed') nextModel = undefined
          if (outcome.status === 'interrupted') await lease.invalidate()
          return outcome
        },
        dispose: () => lease.release(),
      }
    } catch (error) {
      await lease.invalidate()
      if (resumeId && error instanceof SessionError && error.code === 'rejected') throw new SessionError('resume_failed')
      throw error
    }
  }
  open.forks = new CodexForks(path, initializeCodex, verifyPermissions)
  return open
}

/** Bind notifications to both thread and turn, including responses received in one socket read. */
async function turn(
  rpc: RpcPeer, threadId: string, input: string, signal: AbortSignal, emit: (update: AgentUpdate) => void, cwd: string,
  port: Interactions | undefined, approvals: boolean, questions: boolean, located?: (turn: string) => void,
  overrideModel?: string, effort?: string,
): Promise<ExecutionResult> {
  if (signal.aborted) return { status: 'cancelled' }
  let turnId: string | undefined
  let activeItem: string | undefined
  let generating = false
  let final = ''
  let plain = ''
  let settled = false
  let cancelTimer: NodeJS.Timeout | undefined
  let resolve!: (result: ExecutionResult) => void
  const completed = new Promise<ExecutionResult>(done => { resolve = done })
  const finish = (result: ExecutionResult) => {
    if (settled) return
    settled = true
    resolve(result)
  }
  const interrupted = () => finish({ status: 'interrupted' })
  const buffered: Array<[string, Fields]> = []
  let bufferedBytes = 0
  const changes = new Map<string,string[]>()
  const early = new Map<number | string, { method: string; params: Fields; native: IncomingRequest }>()
  const route = (method: string, params: Fields, native: IncomingRequest) => {
    if (!port || settled || signal.aborted || params.threadId !== threadId || params.turnId !== turnId ||
        !turnId || typeof params.itemId !== 'string' || !params.itemId) return decline(method)
    if (questions && method === 'item/tool/requestUserInput') return codexQuestion(port,native,params)
    if (approvals && (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval')) {
      return codexApproval(port,native,params,method,cwd,changes.get(params.itemId))
    }
    return decline(method)
  }
  rpc.onRequest = (method, params, native) => {
    if (turnId) return route(method,params,native)
    if (!port || settled || signal.aborted || params.threadId !== threadId ||
        typeof params.turnId !== 'string' || !params.turnId || early.size >= 8 ||
        !(method === 'item/tool/requestUserInput' ? questions : approvals && (
          method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval'))) return decline(method)
    bufferedBytes += JSON.stringify(params).length
    if (bufferedBytes > 2_000_000) return decline(method)
    early.set(native.id,{ method, params, native })
    return DEFERRED
  }

  function consume(method: string, params: Fields) {
    if (!turnId || settled) return
    if (method === 'turn/completed') {
      const turn = fields(params.turn)
      if (turn.id !== turnId) return
      if (turn.status === 'interrupted' || signal.aborted) return finish({ status: 'cancelled' })
      if (turn.status === 'failed' && missingModel(turn.error)) return finish({ status: 'failed', code: 'unsupported' })
      const answer = final || plain
      if (turn.status !== 'completed' || !answer.trim()) return finish({ status: 'failed', code: 'backend_failure' })
      if (answer.length > 256_000) return finish({ status: 'truncated', text: answer.slice(0, 256_000), reason: 'max_tokens' })
      return finish({ status: 'completed', text: answer })
    }
    if (signal.aborted || params.turnId !== turnId) return
    if (method === 'model/rerouted') {
      const modelInfo = reportedModel(params.toModel)
      if (modelInfo) emit({ name: 'model.reported', scope: 'turn', model: modelInfo.model, reasoningEffort: null })
    } else if (method === 'item/agentMessage/delta' && typeof params.delta === 'string'
        && typeof params.itemId === 'string' && params.delta) {
      if (!generating || activeItem !== params.itemId) emit({ name: 'activity.changed', activity: 'generating' })
      generating = true
      emit({ name: activeItem && activeItem !== params.itemId ? 'text.replace' : 'text.delta',
        text: params.delta.slice(-256_000) })
      activeItem = params.itemId
    } else if (method === 'thread/tokenUsage/updated') {
      const usage = tokenUsage(fields(params.tokenUsage).total, 'session')
      if (usage) emit({ name: 'usage.updated', usage })
    } else if (method === 'item/started' || method === 'item/completed') {
      const item = fields(params.item)
      if (item.type === 'commandExecution' || item.type === 'fileChange' || item.type === 'mcpToolCall') {
        generating = false
        const done = method === 'item/completed'
        if (item.type === 'fileChange' && typeof item.id === 'string') {
          changes.delete(item.id)
          if (!done && changes.size < 16 && Array.isArray(item.changes) && item.changes.length <= 4) {
            // A move has a second target. Never grant it from a one-path summary.
            const names = item.changes.map(raw => {
              const change = fields(raw)
              const kind = fields(change.kind)
              if (kind.type !== 'add' && kind.type !== 'update' && kind.type !== 'delete') return ''
              if (kind.move_path != null || kind.movePath != null || typeof change.path !== 'string') return ''
              return change.path
            })
            if (names.length && names.every(Boolean)) changes.set(item.id,names)
          }
        }
        const tool = toolInfo(item.id,item.type,done ? item.status === 'failed' ? 'failed' : 'completed' : 'running')
        if (tool) emit({ name: 'tool.changed', tool })
        emit({ name: 'activity.changed', activity: done ? 'unknown' : 'executing_tool' })
        if (done && item.type === 'fileChange' && item.status === 'completed' && Array.isArray(item.changes)) {
          for (const change of item.changes.slice(0, 100)) {
            const file = fileInfo(cwd,change)
            if (file) emit({ name: 'file.changed', file })
          }
        }
        return
      }
      if (method !== 'item/completed') return
      if (item.type !== 'agentMessage' || typeof item.text !== 'string') return
      if (item.phase === 'final_answer') final = item.text
      else if (item.phase == null) plain = item.text
    } else if (method === 'error' && params.willRetry === true) {
      generating = false
      emit({ name: 'activity.changed', activity: 'retrying', retry: backendRetry(params) })
    }
  }

  const interrupt = () => {
    if (!turnId || settled) return
    // The RPC acknowledges receipt. Only turn/completed confirms the end.
    void rpc.request('turn/interrupt', { threadId, turnId }, { timeoutMs: 2500 }).catch(interrupted)
  }
  const cancel = () => {
    if (settled) return
    cancelTimer = setTimeout(interrupted, 3000)
    interrupt()
  }
  rpc.onClose = interrupted
  const settings = rpc.onNotification
  rpc.onNotification = (method, params) => {
    settings?.(method, params)
    if (settled || params.threadId !== threadId) return
    if (method === 'thread/closed') return interrupted()
    if (method === 'serverRequest/resolved') {
      const id = params.requestId
      if (typeof id === 'string' || typeof id === 'number') {
        early.get(id)?.native.abandon()
        early.delete(id)
        port?.resolve(id)
      }
      return
    }
    if (!['turn/completed', 'item/completed', 'item/agentMessage/delta', 'item/started', 'error', 'model/rerouted', 'thread/tokenUsage/updated'].includes(method)) return
    if (turnId) return consume(method, params)
    bufferedBytes += JSON.stringify(params).length
    if (buffered.length >= 256 || bufferedBytes > 2_000_000) return interrupted()
    buffered.push([method, params])
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    // Keep waiting for the real ID during cancellation so an interrupt cannot
    // target another user's thread or a different turn on this daemon.
    void rpc.request('turn/start', {
      threadId, ...(overrideModel && { model: overrideModel }), ...(effort && { effort }), input: [{ type: 'text', text: input, text_elements: [] }],
    }, { timeoutMs: 30_000 }).then(started => {
      if (settled) return
      const id = fields(started.turn).id
      if (typeof id !== 'string' || !id) return interrupted()
      turnId = id
      located?.(id)
      for (const [method, params] of buffered) consume(method, params)
      buffered.length = 0
      for (const {method,params,native} of early.values()) {
        const value = route(method,params,native)
        if (value !== DEFERRED) native.send(value)
      }
      early.clear()
      if (signal.aborted) interrupt()
    }).catch(error => {
      if (error instanceof SessionError && error.code === 'rejected') finish({ status: 'failed', code: 'rejected' })
      else interrupted()
    })
    return await completed
  } finally {
    clearTimeout(cancelTimer)
    signal.removeEventListener('abort', cancel)
    rpc.onRequest = decline
    for (const {native,method} of early.values()) native.send(decline(method))
    early.clear()
    rpc.onNotification = settings
    rpc.onClose = undefined
  }
}

export async function readCodexCatalog(cwd: string, provider: string | undefined, lifetime: AbortSignal) {
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(7000)])
  let rpc: RpcPeer | undefined
  try {
    rpc = new RpcPeer(await unixWebSocket(defaultCodexSocket(), signal), false)
    await initializeCodex(rpc, signal)
    return (await codexCatalog(rpc, signal, cwd, provider)).catalog
  } catch { return emptyCatalog('codex') }
  finally { await rpc?.close().catch(() => {}) }
}
