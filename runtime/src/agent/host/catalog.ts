import { createHash } from 'node:crypto'
import { emptyCatalog, modelCatalog, type ModelCatalog, type ModelQuery, type NativeModels } from '../../contracts/models.js'
import { resolveRemoteBackend } from '../../contracts/configuration.js'
import type { RemoteConfiguration } from './configuration.js'
import type { Supervisor } from './supervisor.js'
import { readCodexCatalog } from '../protocol/codex.js'
import { invalid } from '../../room/segments.js'

export interface ModelScope { cwd: string; profileRef?: string }
export type CatalogLookup = (query: ModelQuery, scope: ModelScope) => Promise<ModelCatalog>

/** The room determines identity and workspace. No executable, profile or raw backend object is public. */
export function catalogLookup(supervisor: Supervisor, configuration: RemoteConfiguration,
  native: () => NativeModels | undefined, lifetime: AbortSignal): CatalogLookup {
  const pending = new Map<string, Promise<ModelCatalog>>()
  return async (query, { cwd, profileRef }) => {
    const { kind, transport, provider, room, memberId, model, discover } = query
    if (kind === 'dsh') {
      if (transport || discover) invalid('invalid-request')
      const lookup = native()
      if (!lookup) return emptyCatalog('dsh')
      return modelCatalog.parse(await lookup(query))
    }
    const route = resolveRemoteBackend({ kind, transport })
    if (!configuration.current(kind)) invalid('binding-mismatch')
    if (kind !== 'codex' && provider) invalid('invalid-model')
    const scope = createHash('sha256').update(JSON.stringify([room, memberId, kind, cwd, profileRef])).digest('hex')
    const key = JSON.stringify([scope, route.transport, provider, model, discover])
    const read = async (): Promise<ModelCatalog> => {
      if (kind === 'codex') return readCodexCatalog(cwd, provider, lifetime)
      if (!discover && !supervisor.list().some(s => s.key === kind + ':persistent' && s.connected)) {
        return emptyCatalog('acp', 'not-loaded')
      }
      try {
        const worker = await supervisor.acquire(kind)
        const answer = await worker.call({ method: 'server.models', scope, cwd, memberId, profileRef, model, discover: !!discover }, 15_000)
        if (answer.status !== 'models') return emptyCatalog('acp')
        const result = answer.catalog
        if (kind === 'kimi' && route.transport === 'cli') {
          result.models = result.models.map(({ id, label }) => ({ id, label, efforts: [] }))
        }
        return result
      } catch { return emptyCatalog('acp') }
    }
    if (!pending.has(key)) {
      if (pending.size >= 16) invalid('member-busy')
      pending.set(key, read().finally(() => pending.delete(key)))
    }
    const result = await pending.get(key)!
    if (lifetime.aborted) invalid('directory-closed')
    if (!configuration.current(kind)) invalid('binding-mismatch')
    return modelCatalog.parse(result)
  }
}
