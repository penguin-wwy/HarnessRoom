import { choices, effortChoices, emptyCatalog, publicChoice, type ModelCatalog, type ModelOption } from '../../contracts/models.js'
import { fields, type RpcPeer } from '../transport/json-rpc.js'
import { SessionError } from '../server/session.js'

/** model/list advertises a recommendation, which can differ from the actual project default.
 * Discard all other fields immediately. Neither config layers nor credentials cross the boundary. */
async function projectDefaults(rpc: RpcPeer, cwd: string, signal: AbortSignal) {
  try {
    const response = await rpc.request('config/read', { cwd, includeLayers: false }, { signal, timeoutMs: 1800 })
    const config = fields(response.config)
    return {
      provider: publicChoice(config.model_provider)?.id,
      model: publicChoice(config.model)?.id,
      effort: publicChoice(config.model_reasoning_effort)?.id,
    }
  } catch {
    signal.throwIfAborted()
    return undefined
  }
}

export interface CodexOptions {
  catalog: ModelCatalog
  /** Execution only. A project may default to a private or hidden ID. */
  projectModel?: string
  projectEffort?: string
}

/** Read-only daemon requests. Never open a thread or write global settings. */
export async function codexCatalog(rpc: RpcPeer, signal: AbortSignal, cwd: string, provider?: string): Promise<CodexOptions> {
  const result = emptyCatalog('codex', 'ready')
  let first: string | undefined
  try {
    const list = await rpc.request('modelProvider/list', {}, { signal, timeoutMs: 1800 })
    result.providers = choices(list.data, row => publicChoice(row.id, row.name))
    if (result.providers.some(p => p.id === list.defaultProviderId)) result.defaultProvider = String(list.defaultProviderId)
    if (!Array.isArray(list.data) || list.data.length !== result.providers.length) result.status = 'partial'
  } catch {
    signal.throwIfAborted()
    result.status = 'partial'
  }
  const defaults = await projectDefaults(rpc, cwd, signal)
  if (defaults?.provider && result.providers.some(p => p.id === defaults.provider)) result.defaultProvider = defaults.provider
  result.provider = provider ?? result.defaultProvider
  if (provider && !result.providers.some(item => item.id === provider)) {
    return { catalog: { ...result, status: 'unavailable' } }
  }
  const modelProvider = provider ?? result.defaultProvider
  const seen = new Set<string>()
  let cursor: string | undefined
  const options = new Map<string, ModelOption>()
  for (let page = 0; page < 10; page++) {
    try {
      const response = await rpc.request('model/list', {
        limit: 100, includeHidden: false, ...(modelProvider && { modelProvider }), ...(cursor && { cursor }),
      }, { signal, timeoutMs: 2500 })
      if (!Array.isArray(response.data)) throw new SessionError('unsupported')
      for (const raw of response.data) {
        const row = fields(raw)
        if (row.hidden === true) continue
        const choice = publicChoice(row.model ?? row.id, row.displayName)
        if (!choice || options.size >= 1000) { result.status = 'partial'; continue }
        const efforts = effortChoices(row.supportedReasoningEfforts, value =>
          publicChoice(value.reasoningEffort, value.reasoningEffort))
        const defaultEffort = efforts.find(e => e.id === row.defaultReasoningEffort)?.id
        options.set(choice.id, { ...choice, efforts, ...(defaultEffort && { defaultEffort }) })
        if (row.isDefault === true) first = choice.id
      }
      const next = response.nextCursor
      if (next == null) break
      if (typeof next !== 'string' || !next || next.length > 4096 || seen.has(next) || page === 9) {
        result.status = 'partial'
        break
      }
      seen.add(next)
      cursor = next
    } catch {
      result.status = options.size ? 'partial' : 'unavailable'
      break
    }
  }
  result.models = [...options.values()]
  if (result.provider === result.defaultProvider && defaults) {
    // Keep a configured private alias off the public menu. It still applies to an empty selection.
    if (defaults.model && !options.has(defaults.model)) result.status = options.size ? 'partial' : 'unavailable'
    else result.defaultModel = defaults.model ?? first
    const current = result.defaultModel && options.get(result.defaultModel)
    if (current && defaults.effort && current.efforts.some(e => e.id === defaults.effort)) current.defaultEffort = defaults.effort
  } else if (result.provider !== result.defaultProvider) result.defaultModel = first
  else if (result.status === 'ready') result.status = 'partial'
  return result.provider === result.defaultProvider
    ? { catalog: result, projectModel: defaults?.model, projectEffort: defaults?.effort }
    : { catalog: result }
}
