import type { AgyMode } from '../../contracts/agent.js'
import { reportedModel, modelValue } from '../../contracts/model.js'
import { emptyCatalog, effortChoices, publicChoice, type ModelCatalog, type ModelOption } from '../../contracts/models.js'
import { SessionError, SessionModels, type AgentSession, type CatalogRequest } from '../server/session.js'
import { fields, type Fields, type RpcPeer } from '../transport/json-rpc.js'

function options(value: unknown): Fields[] {
  if (!Array.isArray(value)) return []
  // ACP supports both direct options and provider-grouped options. The value stays opaque.
  return value.flatMap(raw => {
    const item = fields(raw)
    return Array.isArray(item.options) ? item.options.map(fields) : [item]
  }).slice(0, 1000)
}

/** A setter may return an empty object and deliver the actual configuration as a session event. */
export class AcpModels extends SessionModels {
  private models: Fields[] = []
  private effort?: Fields
  private readonly defaults = new Map<string, string>()
  private initial?: string
  private notify?: () => void
  permissionMode?: Fields
  agyMode?: Fields

  read(response: Fields) {
    const config = Array.isArray(response.configOptions) ? response.configOptions.map(fields) : []
    const model = config.find(o => o.id === 'model' || o.category === 'model')
    const effort = config.find(o => o.id === 'thinking' || o.id === 'thinkingEffort' || o.id === 'thought_level')
    const mode = config.find(o => o.id === 'permissionMode')
    const agyMode = config.find(o => o.category === 'mode' || o.id === 'mode')
    if (mode) this.permissionMode = mode
    if (agyMode) this.agyMode = agyMode
    // A category-only report can be displayed but never authorizes a config setter.
    const report = effort ?? config.find(o => o.id === undefined && o.category === 'thought_level')
    const native = fields(response.models)
    const values = options(model?.options)
    if (values.length) this.models = values
    else if (Array.isArray(native.availableModels)) this.models = native.availableModels.map(fields)
    const id = modelValue(model?.currentValue ?? native.currentModelId)
    if (!id && !report) {
      if (agyMode) this.notify?.()
      return
    }
    this.initial ??= id
    this.effort = effort
    const next = reportedModel(id ?? this.current?.model, report?.currentValue)
    if (next?.reasoningEffort && !this.defaults.has(next.model)) this.defaults.set(next.model, next.reasoningEffort)
    if (next) this.set(next)
    this.notify?.()
  }

  /** Some servers acknowledge the setter before emitting config_option_update. */
  private async waitForSettings(signal: AbortSignal) {
    signal.throwIfAborted()
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer)
        this.notify = undefined
        signal.removeEventListener('abort', finish)
        resolve()
      }
      const timer = setTimeout(finish, 750)
      this.notify = finish
      signal.addEventListener('abort', finish, { once: true })
    })
    signal.throwIfAborted()
  }

  catalog(): ModelCatalog {
    const choices = new Map<string, ModelOption>()
    const efforts = effortChoices(options(this.effort?.options), row => publicChoice(row.value, row.name))
    for (const row of this.models) {
      const choice = publicChoice(row.value ?? row.modelId, row.name)
      if (!choice || choices.size >= 1000) continue
      const active = this.current?.model === choice.id
      const initial = this.defaults.get(choice.id)
      const defaultEffort = active ? efforts.find(item => item.id === initial)?.id : undefined
      choices.set(choice.id, { ...choice, efforts: active ? efforts : [], ...(defaultEffort && { defaultEffort }) })
    }
    const current = publicChoice(this.current?.model)
    if (current && !choices.has(current.id) && choices.size < 1000) choices.set(current.id, { ...current, efforts })
    return { source: 'acp', providers: [], status: this.models.length ? 'ready' : 'partial',
      ...(this.initial && choices.has(this.initial) && { defaultModel: this.initial }), models: [...choices.values()] }
  }

  async configure(rpc: RpcPeer, sessionId: string, requested: string | undefined, effort: string | undefined,
    signal: AbortSignal, initial = false) {
    const setup = { signal, timeoutMs: 30_000 }
    const model = requested ?? (!initial ? this.initial : undefined)
    if (model && (initial || model !== this.current?.model)) {
      if (model !== this.current?.model) {
        this.set(undefined)
        this.effort = undefined
      }
      this.read(await rpc.request('session/set_model', { sessionId, modelId: model }, setup))
      if (!this.current && (this.models.length || effort)) await this.waitForSettings(signal)
      if (this.current && this.current.model !== model) throw new SessionError('unsupported')
    }
    const target = effort ?? (!initial && model ? this.defaults.get(model) : undefined)
    if (!target) return
    const configId = this.effort?.id
    if (typeof configId !== 'string' || !options(this.effort?.options).some(o => o.value === target)) {
      throw new SessionError('unsupported')
    }
    if (target === this.current?.reasoningEffort) return
    const changed = await rpc.request('session/set_config_option', { sessionId, configId, value: target }, setup)
    this.read(changed)
    if (!changed.configOptions && this.current?.reasoningEffort !== target) await this.waitForSettings(signal)
    if (this.current?.reasoningEffort !== target || (model && this.current.model !== model)) {
      throw new SessionError('unsupported')
    }
  }

  async configureAgyMode(rpc: RpcPeer, sessionId: string, requested: AgyMode | undefined, signal: AbortSignal): Promise<AgyMode> {
    const target: AgyMode = requested ?? 'default'
    const current = this.agyMode
    if (!current) {
      if (target === 'default') return 'default'
      throw new SessionError('unsupported')
    }
    const configId = current.id
    if (typeof configId !== 'string' || !options(current.options).some(o => o.value === target)) {
      if (target === 'default' && current.currentValue === 'default') return 'default'
      throw new SessionError('unsupported')
    }
    if (current.currentValue === target) return target
    const changed = await rpc.request('session/set_config_option', { sessionId, configId, value: target }, { signal, timeoutMs: 30_000 })
    this.read(changed)
    if (!changed.configOptions && this.agyMode?.currentValue !== target) await this.waitForSettings(signal)
    if (this.agyMode?.currentValue !== target) throw new SessionError('unsupported')
    return target
  }
}

export interface AcpSession extends AgentSession {
  readonly models: AcpModels
  previewModel(model: string | undefined, signal: AbortSignal): Promise<void>
  closePreview(): Promise<void>
}

/** A preview has no prompt, tools, or room binding. Serialize dependent changes on this one short-lived lease. */
export function acpCatalog(create: (query: CatalogRequest, abort: AbortSignal) => Promise<AcpSession>) {
  let preview: { key: string; session: AcpSession } | undefined
  let timer: NodeJS.Timeout | undefined
  let tail = Promise.resolve()
  const lifetime = new AbortController()
  async function release() {
    clearTimeout(timer)
    const prior = preview
    preview = undefined
    await prior?.session.closePreview().catch(() => {})
  }
  async function describe(query: CatalogRequest): Promise<ModelCatalog> {
    const key = JSON.stringify([query.scope, query.cwd, query.profileRef])
    if (lifetime.signal.aborted) return emptyCatalog('acp')
    if (preview?.key !== key || preview.session.closed) {
      if (!query.discover) return emptyCatalog('acp', 'not-loaded')
      await release()
    }
    clearTimeout(timer)
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(12_000)])
    try {
      preview ??= { key, session: await create(query, signal) }
      signal.throwIfAborted()
      const { session } = preview
      const result = session.models.catalog()
      const target = query.model ?? result.defaultModel
      if (query.discover && target && result.models.some(m => m.id === target) && target !== session.models.current?.model) {
        await session.previewModel(target, signal)
      }
      return session.models.catalog()
    } catch (error) {
      await release()
      return emptyCatalog('acp', error instanceof SessionError && error.code === 'authentication_required'
        ? 'authentication_required' : 'unavailable')
    } finally {
      if (preview) {
        timer = setTimeout(() => { void release() }, 60_000)
        timer.unref()
      }
    }
  }
  return {
    describeModels(query: CatalogRequest) {
      const operation = tail.then(() => describe(query))
      tail = operation.then(() => {}, () => {})
      return operation
    },
    async closeCatalog() {
      lifetime.abort()
      await tail
      await release()
    },
  }
}
