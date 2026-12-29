import type { ModelCatalog, ModelChoice, ModelOption, ModelQuery } from './v2.js'

const choices = (...values: string[]): ModelChoice[] => values.map(id => ({ id, label: id }))
const option = (id: string, label: string, values: string[], defaultEffort?: string): ModelOption =>
  ({ id, label, efforts: choices(...values), ...(defaultEffort && { defaultEffort }) })

/** Deterministic UI examples. Production selectors receive values from the current backend only. */
export function mockModels(input: ModelQuery): ModelCatalog {
  const { kind, transport, discover, model } = input
  if (kind === 'kimi' || kind === 'mcode' || kind === 'agy') {
    if (!discover) return { source: 'acp', providers: [], models: [], status: 'not-loaded' }
    const first = kind === 'agy' ? 'gemini-demo' : kind === 'kimi' ? 'kimi-chat' : 'minimax/MiniMax-M4'
    const levels = kind === 'kimi' ? transport === 'cli' ? [] : ['off', 'on'] : ['default', 'medium', 'high']
    return { source: 'acp', status: 'ready', providers: [], defaultModel: first, models: [
      option(first, kind === 'agy' ? 'Gemini Demo' : kind === 'kimi' ? 'Kimi Chat' : 'MiniMax M4', model && model !== first ? [] : levels, levels[0]),
      option('custom/quick', 'Quick', []),
    ] }
  }
  const source = kind
  const defaultProvider = kind === 'dsh' ? 'demo' : 'openai'
  const providers = choices(defaultProvider, 'alternate')
  const provider = input.provider || defaultProvider
  const models = provider === 'alternate'
    ? [option('team/fast', 'Team Fast', ['off', 'on'], 'off')]
    : kind === 'codex'
    ? [option('gpt-6.3-astra', 'GPT-6.3-Astra', ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'], 'medium'),
       option('small', 'Small', ['low', 'medium'], 'low')]
    : [option('demo-chat', 'Chat', ['medium', 'high'], 'medium'), option('demo-lite', 'Lite', [])]
  return { source, status: 'ready', provider, defaultProvider, providers, defaultModel: models[0]?.id, models }
}
