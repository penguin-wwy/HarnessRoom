import type { AdapterBinding, AgentAdapter } from '../../contracts/agent.js'

/** Preserve a private binding when this host cannot run a member as configured. */
export function unavailable(
  memberId: string, saved?: AdapterBinding, reason: 'unavailable' | 'unsupported' = 'unavailable',
): AgentAdapter {
  let disposed = false
  const refuse = async () => { throw new Error('Native adapter unavailable') }
  return {
    memberId, unavailable: reason,
    get status() { return disposed ? 'disposed' : 'disconnected' },
    get sessionId() { return disposed ? undefined : saved?.sessionId },
    firstPromptPending: saved?.firstTurnPending,
    connect: refuse, reconnect: refuse, reset: refuse,
    async disconnect() {},
    async recover() { return false },
    async execute() { return { status: 'failed', code: disposed ? 'disposed' : reason } },
    async cancel() { return false },
    async snapshot() { return null },
    requiresAck() { return false },
    async ack() {},
    subscribe() { return () => {} },
    async dispose() { disposed = true },
  }
}
