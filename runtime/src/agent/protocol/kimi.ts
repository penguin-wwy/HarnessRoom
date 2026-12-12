import type { AgentSpec, ExecutionResult } from '../../contracts/agent.js'
import { SessionError, type OpenSession } from '../server/session.js'
import { fields, RpcPeer, type Wire } from '../transport/json-rpc.js'
import { stdio } from '../transport/stdio.js'

type ConnectionFactory = (spec: AgentSpec) => Wire
const startKimi: ConnectionFactory = spec => stdio('kimi', ['acp'], spec.cwd)

function classify(stopReason: unknown, text: string): ExecutionResult {
  switch (stopReason) {
    case 'end_turn': return { status: 'completed', text }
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
export function kimiProvider(connect: ConnectionFactory = startKimi): OpenSession {
  return async (spec, resumeId, signal) => {
    const rpc = new RpcPeer(connect(spec))
    const setup = { signal, timeoutMs: 30_000 }
    // No capability to act on behalf of the user in this minimal runtime.
    rpc.onRequest = method => method === 'session/request_permission'
      ? { outcome: { outcome: 'cancelled' } } : undefined
    try {
      const init = await rpc.request('initialize', {
        protocolVersion: 1, clientCapabilities: {},
        clientInfo: { name: 'agent-room', version: '0.1.0' },
      }, setup)
      if (init.protocolVersion !== 1) throw new SessionError('unsupported')
      let id: string
      const params = { cwd: spec.cwd, mcpServers: [] }
      if (resumeId) {
        if (fields(init.agentCapabilities).loadSession !== true) throw new SessionError('resume_failed')
        try {
          await rpc.request('session/load', { ...params, sessionId: resumeId }, setup)
        } catch (error) {
          if (error instanceof SessionError && error.code === 'rejected') throw new SessionError('resume_failed')
          throw error
        }
        id = resumeId
      } else {
        const created = await rpc.request('session/new', params, setup)
        if (typeof created.sessionId !== 'string' || !created.sessionId || created.sessionId.length > 256) {
          throw new SessionError('backend_failure')
        }
        id = created.sessionId
      }
      if (spec.model) await rpc.request('session/set_model', { sessionId: id, modelId: spec.model }, setup)
      let needsInstructions = !resumeId && !!spec.instructions
      return {
        id,
        get closed() { return rpc.closed },
        dispose: () => rpc.close(),
        async execute(request, abort, emit) {
          let draft = ''
          let overflow = false
          const cancel = () => rpc.notify('session/cancel', { sessionId: id })
          abort.addEventListener('abort', cancel, { once: true })
          rpc.onNotification = (method, params) => {
            if (method !== 'session/update' || params.sessionId !== id || abort.aborted || overflow) return
            const update = fields(params.update)
            if (update.sessionUpdate === 'tool_call') emit({ name: 'activity.changed', activity: 'executing_tool' })
            if (update.sessionUpdate !== 'agent_message_chunk') return
            const delta = contentText(update.content)
            if (!delta) return
            if (!draft) emit({ name: 'activity.changed', activity: 'generating' })
            const accepted = delta.slice(0, 256_000 - draft.length)
            overflow = accepted.length < delta.length
            draft += accepted
            if (accepted) emit({ name: 'text.delta', text: accepted })
          }
          try {
            // Kimi ACP has no generic system-prompt field. Prefix only a fresh conversation.
            const text = needsInstructions ? spec.instructions + '\n\n' + request.input : request.input
            const response = await rpc.request('session/prompt', {
              sessionId: id, prompt: [{ type: 'text', text }],
            }, { signal: abort })
            needsInstructions = false
            const outcome = classify(response.stopReason, draft.trim())
            if (abort.aborted || outcome.status === 'cancelled' || outcome.status === 'failed') {
              // ACP session/update identifies only the session, not the turn.
              await rpc.close()
              return abort.aborted ? { status: 'cancelled' } : outcome
            }
            if (overflow && outcome.status === 'completed') {
              return { status: 'truncated', text: draft.trim(), reason: 'max_tokens' }
            }
            return outcome
          } catch (error) {
            await rpc.close()
            if (abort.aborted) return { status: 'cancelled' }
            if (error instanceof SessionError && error.code === 'unavailable') return { status: 'interrupted' }
            throw error
          } finally {
            rpc.onNotification = undefined
            abort.removeEventListener('abort', cancel)
          }
        },
      }
    } catch (error) {
      await rpc.close()
      throw error
    }
  }
}
