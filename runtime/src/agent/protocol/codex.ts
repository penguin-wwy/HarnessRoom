import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentUpdate, ExecutionResult } from '../../contracts/agent.js'
import { SessionError, SessionModels, type OpenSession } from '../server/session.js'
import { reportedModel } from '../../contracts/model.js'
import { codexModelId, lastTurnRejectedModel, missingModel } from './codex-model.js'
import { supportedSelection } from '../../contracts/configuration.js'
import { codexApproval, codexQuestion } from './prompts.js'
import type { Interactions } from '../server/interactions.js'
import { fields, RpcPeer, DEFERRED, type IncomingRequest, type Fields } from '../transport/json-rpc.js'
import { backendRetry, fileInfo, tokenUsage, toolInfo } from './telemetry.js'
import { ExternalProvider } from '../server/backend.js'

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

/** There is no public thread selector. Only a binding returned to this adapter is resumed. */
export function codexProvider(path = defaultCodexSocket()): OpenSession {
  const provider = new ExternalProvider(path)
  return async (spec, resumeId, signal, _firstTurnPending, purpose = 'control') => {
    if (spec.kind !== 'codex' || spec.transport === 'cli' || !supportedSelection(spec)) throw new SessionError('unsupported')
    const lease = await provider.acquire(spec, signal)
    const rpc = lease.connect(false)
    const setup = { signal, timeoutMs: 30_000 }
    rpc.onRequest = decline
    try {
      await initializeCodex(rpc, signal)
      const model = await codexModelId(rpc, spec.model, signal)
      const corrected = model !== spec.model
      const sandbox = spec.permission ?? 'read-only'
      // Enable questions only on this opted-in thread. Never alter the shared daemon's config.
      const settings = { cwd: spec.cwd, model, approvalPolicy: spec.approvalPolicy ?? 'never', sandbox,
        ...(spec.interactions?.input && { config: { 'features.default_mode_request_user_input': true } }) }
      const opened = resumeId
        ? await rpc.request('thread/resume', { ...settings, threadId: resumeId, excludeTurns: true }, setup)
        : await rpc.request('thread/start', { ...settings, developerInstructions: spec.instructions }, setup)
      if ((opened.approvalPolicy !== undefined || spec.approvalPolicy !== undefined) &&
          opened.approvalPolicy !== settings.approvalPolicy) throw new SessionError('unsupported')
      const thread = fields(opened.thread)
      const id = thread.id
      if (typeof id !== 'string' || !id || id.length > 256 || (resumeId && id !== resumeId)) {
        throw new SessionError(resumeId ? 'resume_failed' : 'backend_failure')
      }
      const status = fields(thread.status).type
      if (status === 'active') throw new SessionError('busy')
      if (resumeId && status !== 'idle') {
        if (status !== 'systemError' || !corrected || purpose !== 'execute' ||
            !await lastTurnRejectedModel(rpc, id, signal)) throw new SessionError('resume_failed')
      }
      // A loaded thread can ignore thread/resume overrides. Apply the corrected ID on its next explicit turn.
      let nextModel = corrected && opened.model !== model ? model : undefined
      const expected = sandbox === 'read-only' ? 'readOnly' : 'workspaceWrite'
      if ((opened.sandbox || spec.permission || spec.approvalPolicy || spec.interactions?.input) && fields(opened.sandbox).type !== expected) throw new SessionError('unsupported')
      const models = new SessionModels()
      models.set(reportedModel(opened.model, opened.reasoningEffort))
      rpc.onNotification = (method, params) => {
        if (method !== 'thread/settings/updated' || params.threadId !== id) return
        const settings = fields(params.threadSettings)
        const next = reportedModel(settings.model, settings.effort)
        if (next) {
          if (next.model === nextModel) nextModel = undefined
          models.set(next)
        }
      }
      return {
        id, models,
        approvalPolicy: opened.approvalPolicy === settings.approvalPolicy ? settings.approvalPolicy : undefined,
        permission: fields(opened.sandbox).type === expected ? sandbox : undefined,
        get closed() { return lease.closed },
        async execute(request, abort, emit, interactions, located) {
          const outcome = await turn(rpc, id, request.input, abort, emit, spec.cwd, interactions,
            spec.approvalPolicy === 'on-request', spec.interactions?.input === true, located, nextModel)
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
}

/** Bind notifications to both thread and turn, including responses received in one socket read. */
async function turn(
  rpc: RpcPeer, threadId: string, input: string, signal: AbortSignal, emit: (update: AgentUpdate) => void, cwd: string,
  port: Interactions | undefined, approvals: boolean, questions: boolean, located?: (turn: string) => void,
  overrideModel?: string,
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
      threadId, ...(overrideModel && { model: overrideModel }), input: [{ type: 'text', text: input, text_elements: [] }],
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
