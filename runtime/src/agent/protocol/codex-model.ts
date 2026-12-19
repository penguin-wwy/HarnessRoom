import { modelValue } from '../../contracts/model.js'
import { fields, type RpcPeer } from '../transport/json-rpc.js'

/** Resolve a picker label only when this daemon confirms a unique, case-only match.
 * A private model ID is opaque. An incomplete catalog cannot authorize a substitution. */
export async function codexModelId(rpc: RpcPeer, requested: string | undefined, signal: AbortSignal, provider?: string) {
  if (!requested || !/[A-Z]/.test(requested) || /[/:]/.test(requested)) return requested
  const matches = new Set<string>()
  const cursors = new Set<string>()
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(1500)])
  let cursor: string | undefined
  try {
    for (let page = 0; page < 8; page++) {
      const response = await rpc.request('model/list', { limit: 100, includeHidden: true, cursor, ...(provider && { modelProvider: provider }) }, { signal: deadline })
      if (!Array.isArray(response.data)) return requested
      for (const row of response.data) {
        const { id, model, displayName } = fields(row)
        if (id === requested || model === requested) return requested
        if (displayName !== requested) continue
        const value = modelValue(model)
        if (!value || value !== model || value.toLowerCase() !== requested.toLowerCase()) return requested
        matches.add(value)
      }
      if (response.nextCursor == null) return matches.size === 1 ? [...matches][0]! : requested
      const next = response.nextCursor
      if (typeof next !== 'string' || !next || next.length > 4096 || cursors.has(next)) return requested
      cursors.add(next)
      cursor = next
    }
  } catch {
    signal.throwIfAborted()
    // Older servers can accept explicit IDs while lacking model/list.
  }
  return requested
}

export function missingModel(error: unknown) {
  return fields(error).codexErrorInfo === 'modelNotFound'
}

/** A known terminal rejection is distinct from losing contact with an active execution. */
export async function lastTurnRejectedModel(rpc: RpcPeer, threadId: string, signal: AbortSignal): Promise<boolean> {
  try {
    const { data } = await rpc.request('thread/turns/list', {
      threadId, limit: 1, sortDirection: 'desc', itemsView: 'notLoaded',
    }, { signal, timeoutMs: 2500 })
    if (!Array.isArray(data) || data.length !== 1) return false
    const turn = fields(data[0])
    return !!modelValue(turn.id) && turn.status === 'failed' && missingModel(turn.error)
  } catch {
    signal.throwIfAborted()
    return false
  }
}
