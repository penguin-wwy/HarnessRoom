import { canShareKimiSession, type KimiImporter } from './kimi-web.js'
import { agyForks } from './agy-fork.js'
import { acpApproval, acpRejection, onceOption } from './prompts.js'
import type { Interactions } from '../server/interactions.js'
import type { AgyMode, ExecutionResult, RemoteAgentSpec } from '../../contracts/agent.js'
import { toolInfo, tokenUsage } from './telemetry.js'
import { SessionError, type OpenSession } from '../server/session.js'
import { fields, type Fields } from '../transport/json-rpc.js'
import { AcpModels, acpCatalog, type AcpSession } from './acp-model.js'
import { supportedSelection } from '../../contracts/configuration.js'
import type { BackendProvider } from '../server/backend.js'

type Denial = { offset: number; unavailable: boolean }

function classify(stopReason: unknown, text: string, agy: boolean, denial?: Denial): ExecutionResult {
  switch (stopReason) {
    case 'end_turn':
      // AGY may end a turn on a declined tool. Pre-tool commentary alone
      // must not become a routable reply.
      if (denial && !text.slice(denial.offset).trim()) {
        return { status: 'failed', code: denial.unavailable ? 'tool_approval_unavailable' : 'tool_permission_denied' }
      }
      if (agy && !text) return { status: 'failed', code: 'empty_response' }
      return { status: 'completed', text }
    case 'cancelled': return { status: 'cancelled' }
    case 'max_tokens':
    case 'max_turn_requests': return { status: 'truncated', reason: stopReason, text }
    case 'refusal': return { status: 'refused', text }
    default: return { status: 'failed', code: 'backend_failure' }
  }
}

function contentText(content: unknown): string {
  if (Array.isArray(content)) return content.map(contentText).join('')
  const block = fields(content)
  return block.type === 'text' && typeof block.text === 'string' ? block.text : ''
}

/** A retired connection can never collect updates for another execution. */
export function acpProvider(product: 'kimi' | 'mcode' | 'agy', provider: BackendProvider, share?: KimiImporter): OpenSession {
  if (provider.ownership !== 'dedicated') throw new SessionError('unsupported')
  async function open(spec: RemoteAgentSpec, resumeId: string | undefined, signal: AbortSignal,
    firstTurnPending = !resumeId): Promise<AcpSession> {
    if (spec.kind !== product || spec.transport === 'cli' || !supportedSelection(spec)) throw new SessionError('unsupported')
    const lease = await provider.acquire(spec, signal)
    const rpc = lease.connect(true)
    const setup = { signal, timeoutMs: 30_000 }
    let policy = spec.permission ?? 'reject'
    let activeSession: string | undefined
    let current: Interactions | undefined
    let onDenial: ((unavailable: boolean) => void) | undefined
    // Permission RPCs can be partial tool updates. Keep the matching fields
    // only for this live execution, never from a session/load replay.
    const tools = new Map<string, Fields>()
    rpc.onRequest = (method, request, native) => {
      if (method !== 'session/request_permission') return undefined
      const deny = { outcome: { outcome: 'cancelled' } }
      if (product === 'mcode' || !activeSession || request.sessionId !== activeSession) return deny
      const call = fields(request.toolCall)
      const prior = typeof call.toolCallId === 'string' ? tools.get(call.toolCallId) : undefined
      const priorKind = prior?.kind
      const conflict = priorKind && call.kind !== undefined && priorKind !== call.kind
      const kind = call.kind ?? priorKind
      const options = Array.isArray(request.options) ? request.options.map(fields) : []
      if (product === 'agy') {
        const refusal = acpRejection(options)
        // Record both immediate refusals and deferred card answers, including policy changes.
        const denied = onDenial
        const observe = (result: unknown, unavailable = false) => {
          if (result === refusal) denied?.(unavailable)
          return result
        }
        // Some ACP integrations still forward individual requests under
        // native auto-approval. Never pick a persistent or ambiguous grant.
        if (policy === 'bypassPermissions' && current && !conflict) {
          const optionId = onceOption(options, 'allow_once')
          return optionId ? { outcome: { outcome: 'selected', optionId } } : observe(refusal)
        }
        if (policy !== 'ask' || !current) return observe(refusal)
        if (conflict) return observe(refusal, true)
        // AGY confirms completion by tool ID. Keep RPC correlation inside native.send.
        const key = call.toolCallId
        const id = typeof key === 'string' && key && key.length <= 1024
          ? 'tool:' + key : 'rpc:' + typeof native.id + ':' + native.id
        const tracked = { ...native, id, send: (result: unknown) => native.send(observe(result)) }
        // An immediate fallback here means no card was shown. Deferred answers
        // use tracked.send and are attributed to the actual decision.
        return observe(acpApproval(current, tracked, { ...prior, ...call, kind }, options, spec.cwd, refusal, product), true)
      }
      if (conflict) return deny
      if (policy === 'ask') {
        return current ? acpApproval(current, native, { ...call, kind }, options, spec.cwd, deny) : deny
      }
      const read = call.kind === 'read' || call.kind === 'search' || call.kind === 'think'
      if (policy !== 'allow' && !(read && policy === 'read-only')) return deny
      const once = options.find(option => option.kind === 'allow_once')
      // A persistent grant could outlive this execution or a later permission change.
      return typeof once?.optionId === 'string' && once.optionId
        ? { outcome: { outcome: 'selected', optionId: once.optionId } } : deny
    }
    try {
      const init = await rpc.request('initialize', {
        protocolVersion: 1, clientCapabilities: {},
        clientInfo: { name: 'agent-room', version: '0.1.0' },
      }, setup)
      if (init.protocolVersion !== 1) throw new SessionError('unsupported')
      let id: string
      const models = new AcpModels()
      let activeUpdate: ((update: Fields) => void) | undefined
      rpc.onNotification = (method, params) => {
        if (method !== 'session/update' || params.sessionId !== id) return
        const update = fields(params.update)
        if (update.sessionUpdate === 'config_option_update') models.read(update)
        else activeUpdate?.(update)
      }
      const params = { cwd: spec.cwd, mcpServers: [] }
      const load = async (sessionId: string) => {
        if (fields(init.agentCapabilities).loadSession !== true) throw new SessionError('resume_failed')
        try {
          const loaded = await rpc.request('session/load', { ...params, sessionId }, setup)
          if (loaded.sessionId !== undefined && loaded.sessionId !== sessionId) throw new SessionError('resume_failed')
          return loaded
        } catch (error) {
          if (error instanceof SessionError && error.code === 'rejected') throw new SessionError('resume_failed')
          throw error
        }
      }
      let settings: Fields
      let kimiWebShared: boolean | undefined
      if (resumeId) {
        id = resumeId
        settings = await load(id)
      } else {
        const created = await rpc.request('session/new', params, setup)
        if (typeof created.sessionId !== 'string' || !created.sessionId || created.sessionId.length > 256) {
          throw new SessionError('backend_failure')
        }
        id = created.sessionId
        settings = created
        if (product === 'kimi' && spec.shareKimiWithWeb) {
          kimiWebShared = false
          if (share && canShareKimiSession(init, id)) {
            // Release only this freshly created, empty session. A loaded session holds Kimi's write lock.
            const closed = await rpc.request('session/close', { sessionId: id }, setup).then(() => true, error => {
              // A rejected optional operation leaves the new session intact. A lost response is ambiguous.
              if (error instanceof SessionError && error.code === 'rejected') return false
              throw error
            })
            if (closed) {
              kimiWebShared = await share(spec, id, signal)
              signal.throwIfAborted()
              settings = await load(id)
            }
          }
        }
      }
      models.read(settings)
      let appliedModel = spec.model
      let appliedEffort = spec.reasoningEffort
      await models.configure(rpc, id, spec.model, spec.reasoningEffort, signal, true)
      // MiniMax exposes permissionMode at process scope. Each member owns a separate process.
      if (product === 'mcode' && spec.permission !== undefined) {
        const current = models.permissionMode
        if (!Array.isArray(current?.options) || !current.options.some(item => fields(item).value === spec.permission)) {
          throw new SessionError('unsupported')
        }
        if (current.currentValue !== spec.permission) {
          const changed = await rpc.request('session/set_config_option', {
            sessionId: id, configId: 'permissionMode', value: spec.permission,
          }, setup)
          models.read(changed)
          if (models.permissionMode?.currentValue !== spec.permission) throw new SessionError('unsupported')
        }
      }
      const nativeMode = models.permissionMode?.currentValue
      const confirmed = typeof nativeMode === 'string' &&
        supportedSelection({ kind: 'mcode', transport: 'acp', permission: nativeMode }) ? nativeMode : undefined
      let confirmedAgyMode: AgyMode | undefined
      if (product === 'agy') confirmedAgyMode = await models.configureAgyMode(rpc, id, spec.mode, signal)
      let needsInstructions = firstTurnPending && !!spec.instructions
      return {
        id, models, kimiWebShared, catalog: () => models.catalog(),
        async previewModel(model, abort) {
          await models.configure(rpc, id, model, undefined, abort)
        },
        async closePreview() {
          if (fields(fields(init.agentCapabilities).sessionCapabilities).close) {
            await rpc.request('session/close', { sessionId: id }, { timeoutMs: 900 }).catch(() => {})
          }
          await lease.release()
        },
        get permission() { return product === 'mcode' ? confirmed : policy },
        get mode() { return confirmedAgyMode },
        terminalSandbox: product === 'agy' ? spec.terminalSandbox ?? 'default' : undefined,
        setLocalPermission: product !== 'mcode' ? value => { policy = value ?? 'reject' } : undefined,
        setMode: product === 'agy' ? async (value, abort) => {
          confirmedAgyMode = await models.configureAgyMode(rpc, id, value, abort)
        } : undefined,
        get closed() { return lease.closed },
        dispose: () => lease.release(),
        async execute(request, abort, emit, interactions) {
          const choice = request.selection
          if (choice && (choice.model !== appliedModel || choice.reasoningEffort !== appliedEffort)) {
            try {
              await models.configure(rpc, id, choice.model, choice.reasoningEffort, abort)
              if (product === 'mcode' && confirmed && models.permissionMode?.currentValue !== confirmed) {
                throw new SessionError('unsupported')
              }
              appliedModel = choice.model
              appliedEffort = choice.reasoningEffort
            } catch (error) {
              await lease.invalidate()
              throw error
            }
          }
          abort.throwIfAborted()
          current = interactions
          let draft = ''
          let denial: Denial | undefined
          onDenial = unavailable => { denial = { offset: draft.length, unavailable } }
          let generating = false
          let overflow = false
          activeSession = id
          const cancel = () => {
            activeSession = undefined
            rpc.notify('session/cancel', { sessionId: id })
          }
          abort.addEventListener('abort', cancel, { once: true })
          activeUpdate = update => {
            if (abort.aborted || overflow) return
            if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
              generating = false
              const key = update.toolCallId
              const prior = typeof key === 'string' ? tools.get(key) : undefined
              if (typeof key === 'string' && key && key.length <= 1024 && (prior || tools.size < 64)) {
                const info: Fields = update.sessionUpdate === 'tool_call' ? {} : prior ?? {}
                if (typeof update.kind === 'string' && update.kind.length <= 64) info.kind = update.kind
                if (product === 'agy' && policy === 'ask') {
                  for (const field of ['name', 'toolName', 'rawInput', 'args', 'locations']) {
                    if (update[field] !== undefined) info[field] = update[field]
                  }
                }
                tools.set(key, info)
              }
              const tool = toolInfo(key, update.kind ?? prior?.kind, update.status)
              if (typeof key === 'string' && (update.status === 'completed' || update.status === 'failed')) {
                tools.delete(key)
                // Free a submitted card when its tool settles, even on a long multi-file turn.
                if (product === 'agy') current?.resolve('tool:' + key)
              }
              if (tool) emit({ name: 'tool.changed', tool })
              emit({ name: 'activity.changed', activity: tool && ['completed','failed'].includes(tool.state) ? 'unknown' : 'executing_tool' })
            }
            if (update.sessionUpdate !== 'agent_message_chunk') return
            const delta = contentText(update.content)
            if (!delta) return
            if (!generating) emit({ name: 'activity.changed', activity: 'generating' })
            generating = true
            const accepted = delta.slice(0, 256_000 - draft.length)
            overflow = accepted.length < delta.length
            draft += accepted
            if (accepted) emit({ name: 'text.delta', text: accepted })
          }
          try {
            // ACP has no generic system-prompt field. Prefix only a fresh conversation.
            const text = needsInstructions ? spec.instructions + '\n\n' + request.input : request.input
            const response = await rpc.request('session/prompt', {
              sessionId: id, prompt: [{ type: 'text', text }],
            }, { signal: abort })
            needsInstructions = false
            const usage = tokenUsage(response.usage,'execution')
            if (usage) emit({ name: 'usage.updated', usage })
            const outcome = classify(response.stopReason, draft.trimEnd(), product === 'agy', denial)
            if (abort.aborted || outcome.status === 'cancelled' || outcome.status === 'failed') {
              // ACP session/update identifies only the session, not the turn.
              await lease.invalidate()
              return abort.aborted ? { status: 'cancelled' } : outcome
            }
            if (overflow && outcome.status === 'completed') {
              return { status: 'truncated', text: draft.trim(), reason: 'max_tokens' }
            }
            return outcome
          } catch (error) {
            try {
              await lease.invalidate()
            } catch {
              return { status: 'interrupted' }
            }
            if (abort.aborted) return { status: 'cancelled' }
            if (error instanceof SessionError && error.code === 'unavailable') return { status: 'interrupted' }
            throw error
          } finally {
            activeSession = undefined
            activeUpdate = undefined
            current = undefined
            onDenial = undefined
            tools.clear()
            abort.removeEventListener('abort', cancel)
          }
        },
      }
    } catch (error) {
      await lease.invalidate()
      throw error
    }
  }
  return Object.assign(open, product === 'agy' ? { forks: agyForks(provider) } : {}, acpCatalog((query, signal) =>
    open({ kind: product, transport: 'acp', memberId: 'model-catalog', cwd: query.cwd, profileRef: query.profileRef }, undefined, signal)))
}
