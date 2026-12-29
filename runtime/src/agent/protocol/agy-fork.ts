import { realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { agyPoint, isAgyFork, threadId, type AgyPoint, type ForkFailure, type ForkOperation, type ForkResult } from '../../contracts/fork.js'
import type { BackendLease, BackendProvider } from '../server/backend.js'
import { fields, type RpcPeer } from '../transport/json-rpc.js'

class Failure extends Error {
  constructor(readonly code: ForkFailure) { super(code) }
}

/** Inspect metadata only. Never load, prompt, or subscribe to the source conversation. */
async function inspect(rpc: RpcPeer, sessionId: string, cwd: string, signal: AbortSignal): Promise<AgyPoint> {
  let cursor: string | undefined
  for (let page = 0; page < 100; page++) {
    const result = await rpc.request('session/list', { cursor }, { signal })
    if (!Array.isArray(result.sessions)) throw new Failure('fork-unavailable')
    const row = result.sessions.map(fields).find(s => s.sessionId === sessionId)
    if (row) {
      if (typeof row.cwd !== 'string' || !isAbsolute(row.cwd) ||
          await realpath(row.cwd) !== await realpath(cwd)) throw new Failure('fork-workspace')
      return agyPoint.parse({ sessionId, updatedAt: row.updatedAt })
    }
    if (!result.nextCursor) throw new Failure('fork-not-found')
    if (typeof result.nextCursor !== 'string' || result.nextCursor === cursor) break
    cursor = result.nextCursor
  }
  throw new Failure('fork-unavailable')
}

/** ACP forks the current head. Check the source on both sides of the write. */
export function agyForks(provider: BackendProvider) {
  const lifetime = new AbortController()
  return {
    async dispose() { lifetime.abort() },
    async run(op: ForkOperation): Promise<ForkResult> {
      if (!isAgyFork(op) || !isAbsolute(op.cwd)) {
        return { type: 'failed', code: 'fork-unavailable' }
      }
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(25_000)])
      let lease: BackendLease | undefined
      let writing = false
      try {
        const { cwd } = op
        lease = await provider.acquire({ kind: 'agy', transport: 'acp', cwd, memberId: 'agy-fork' }, signal)
        const rpc = lease.connect(true)
        const init = await rpc.request('initialize', {
          protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'agent-room', version: '0.1.0' },
        }, { signal })
        const capabilities = fields(init.agentCapabilities)
        const sessions = fields(capabilities.sessionCapabilities)
        if (init.protocolVersion !== 1 || !sessions.list || !sessions.fork || capabilities.loadSession !== true) {
          throw new Failure('fork-unavailable')
        }
        if (op.action === 'agy-preview') {
          return { type: 'agy-preview', point: await inspect(rpc, op.sessionId, cwd, signal) }
        }
        const { sessionId, updatedAt } = op.point
        if ((await inspect(rpc, sessionId, cwd, signal)).updatedAt !== updatedAt) throw new Failure('fork-changed')
        writing = true
        const fork = await rpc.request('session/fork', { sessionId, cwd, mcpServers: [] }, { signal })
        const target = threadId.parse(fork.sessionId)
        if (target === sessionId || (await inspect(rpc, sessionId, cwd, signal)).updatedAt !== updatedAt) {
          throw new Failure('fork-changed')
        }
        if (sessions.close) await rpc.request('session/close', { sessionId: target }, { signal })
        return { type: 'created', target }
      } catch (error) {
        return { type: 'failed', code: error instanceof Failure ? error.code :
          writing ? 'fork-uncertain' : 'fork-unavailable' }
      } finally {
        await lease?.release().catch(() => {})
      }
    },
  }
}
