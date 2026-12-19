import { choices, effortChoices, emptyCatalog, publicChoice, type ModelCatalog, type ModelOption,
  type ModelQuery } from '../../../vendor/agent-room-runtime/index.js'
import type { PluginContext } from './plugin.js'

type Row = Record<string, unknown>
const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
const list = (value: unknown) => Array.isArray(value) ? value.map(row) : []
interface Llm {
  listProviders?(): unknown
  listModels?(provider: string): Promise<unknown>
  resolveModelInfo?(provider: string, model: string): Promise<unknown>
}

function projectModels(models: Row[]): ModelOption[] {
  const seen = new Map<string, ModelOption>()
  for (const model of models) {
    const choice = publicChoice(model.id, model.name)
    if (!choice || seen.has(choice.id) || seen.size >= 1000) continue
    const reasoning = row(model.reasoning)
    const efforts = effortChoices(reasoning.efforts, option => publicChoice(option.id, option.name))
    const defaultEffort = efforts.find(e => e.id === reasoning.defaultEffort)?.id
    seen.set(choice.id, { ...choice, efforts, ...(defaultEffort && { defaultEffort }) })
  }
  return [...seen.values()]
}

/** Only project names, IDs and dependent choices. Provider failures may contain credentials. */
async function readNative(ctx: PluginContext, selection: ModelQuery): Promise<ModelCatalog> {
  const result = emptyCatalog('dsh', 'ready')
  const controller = ctx.get('modelController') as { catalog?(): Promise<unknown> } | undefined
  const llm = ctx.get('llm') as Llm | undefined
  const defaults = ctx.get('agentDefaultModel') as { currentSelection?(): unknown } | undefined
  let fallback = row(defaults?.currentSelection?.())
  let groups: Row[] = []
  if (controller?.catalog) {
    const catalog = row(await controller.catalog())
    groups = list(catalog.groups)
    if (catalog.default) fallback = row(catalog.default)
    if (list(catalog.failures).length) result.status = 'partial'
  } else if (llm?.listProviders) groups = list(await llm.listProviders())
  else return emptyCatalog('dsh')
  result.providers = choices(groups, group => publicChoice(group.id, group.name))
  result.defaultProvider = result.providers.find(p => p.id === fallback.provider)?.id
  result.provider = selection.provider ?? result.defaultProvider ?? result.providers[0]?.id
  const selected = groups.find(group => group.id === result.provider)
  if (!selected || !result.provider) return { ...result, status: 'unavailable' }
  let options = list(selected.models)
  if (!selected.models && llm?.listModels) {
    const provider = result.provider
    const models = list(await llm.listModels(provider)).slice(0, 1000)
    options = await Promise.all(models.map(async model => {
      const id = publicChoice(model.id)?.id
      if (!id || !llm.resolveModelInfo || model.reasoning) return model
      try {
        const details = row(await llm.resolveModelInfo(provider, id))
        return { ...model, reasoning: details.reasoning }
      } catch {
        result.status = 'partial'
        return model
      }
    }))
  }
  result.models = projectModels(options)
  if (result.provider === fallback.provider) {
    result.defaultModel = result.models.find(m => m.id === fallback.model)?.id
  }
  if (!result.models.length) result.status = 'partial'
  return result
}

export function nativeCatalog(ctx: PluginContext) {
  const requests = new Map<string, Promise<ModelCatalog>>()
  const read = (selection: ModelQuery): Promise<ModelCatalog> => {
    const key = selection.provider ?? ''
    const prior = requests.get(key)
    if (prior) return prior
    let timer: NodeJS.Timeout
    const pending = Promise.race([
      readNative(ctx, selection).catch(() => emptyCatalog('dsh')),
      new Promise<ModelCatalog>(resolve => { timer = setTimeout(() => resolve(emptyCatalog('dsh')), 8000) }),
    ]).finally(() => {
      clearTimeout(timer)
      if (requests.get(key) === pending) requests.delete(key)
    })
    requests.set(key, pending)
    return pending
  }
  return Object.assign(read, { invalidate: () => requests.clear() })
}
