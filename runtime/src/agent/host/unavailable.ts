import type { AdapterBinding, AgentAdapter } from '../../contracts/agent.js'

/** Keep a registered member and its private binding intact when this host has no driver. */
export function unavailable(memberId: string, saved?: AdapterBinding): AgentAdapter {
  let disposed = false
  const refuse = async () => { throw new Error('Native adapter unavailable') }
  return {
    memberId, unavailable: 'unavailable',
    get status() { return disposed ? 'disposed' : 'disconnected' },
    get sessionId() { return disposed ? undefined : saved?.sessionId },
    firstPromptPending: saved?.firstTurnPending,
    connect: refuse, reconnect: refuse, reset: refuse,
    async disconnect() {},
    async recover() { return false },
    async execute() { return { status: 'failed', code: disposed ? 'disposed' : 'unavailable' } },
    async cancel() { return false },
    async snapshot() { return null },
    requiresAck() { return false },
    async ack() {},
    subscribe() { return () => {} },
    async dispose() { disposed = true },
  }
}
