import { z } from 'zod'

/** Identifiers are native values. Labels are presentation only. */
export const modelId = z.string().trim().min(1).max(256).regex(/^[^\u0000-\u001f\u007f]+$/)
export const effortId = modelId.max(80).regex(/^[\w.+:-]+$/)
export const selection = z.strictObject({
  provider: modelId.optional(), model: modelId.optional(), reasoningEffort: effortId.optional(),
})
export type ModelSelection = z.infer<typeof selection>
export const modelSettings = selection.extend({ revision: z.int().nonnegative(), providerLocked: z.literal(true).optional() })
export type ModelSettings = z.infer<typeof modelSettings>
export const modelUpdate = selection.extend({
  room: modelId, memberId: modelId, expectedRevision: z.int().nonnegative(),
})
export type ModelUpdate = z.infer<typeof modelUpdate>
export const modelQuery = z.strictObject({
  room: modelId, kind: z.enum(['dsh', 'codex', 'kimi', 'mcode', 'agy']),
  memberId: modelId.optional(), transport: z.enum(['app-server', 'acp', 'cli']).optional(),
  provider: modelId.optional(), model: modelId.optional(), discover: z.literal(true).optional(),
})
export type ModelQuery = z.infer<typeof modelQuery>
const choice = z.strictObject({ id: modelId, label: modelId })
const option = choice.extend({
  efforts: z.array(choice.extend({ id: effortId })).max(64), defaultEffort: effortId.optional(),
})
export type ModelChoice = z.infer<typeof choice>
export type ModelOption = z.infer<typeof option>
export const modelCatalog = z.strictObject({
  status: z.enum(['ready', 'partial', 'unavailable', 'authentication_required', 'not-loaded']),
  source: z.enum(['codex', 'acp', 'dsh']),
  providers: z.array(choice).max(256),
  provider: modelId.optional(),
  defaultProvider: modelId.optional(),
  defaultModel: modelId.optional(),
  models: z.array(option).max(1000),
})
export type ModelCatalog = z.infer<typeof modelCatalog>
export type NativeModels = (query: ModelQuery) => Promise<ModelCatalog>

export function emptyCatalog(source: ModelCatalog['source'], status: ModelCatalog['status'] = 'unavailable'): ModelCatalog {
  return { source, status, providers: [], models: [] }
}

export function modelValues(input: ModelSelection): ModelSelection {
  const { provider, model, reasoningEffort } = input
  return { ...(provider && { provider }), ...(model && { model }), ...(reasoningEffort && { reasoningEffort }) }
}

/** Whitelist only public identifiers and short display labels, never a raw provider object. */
export function publicChoice(raw: unknown, label?: unknown): ModelChoice | undefined {
  const identifier = modelId.safeParse(raw)
  const safe = (value: string) => !/(?:\w+:\/\/|^[~/]|\\|[?&](?:key|token|auth)=|^sk-[\w-]{16,}|bearer\s)/i.test(value)
  if (!identifier.success || !safe(identifier.data)) return undefined
  const name = modelId.safeParse(label)
  return { id: identifier.data, label: name.success && safe(name.data) ? name.data : identifier.data }
}

export function choices(items: unknown, read: (row: Record<string, unknown>) => ModelChoice | undefined, limit = 256) {
  const entries = new Map<string, ModelChoice>()
  if (Array.isArray(items)) for (const value of items) {
    if (entries.size >= limit) break
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const entry = read(value as Record<string, unknown>)
    if (entry && !entries.has(entry.id)) entries.set(entry.id, entry)
  }
  return [...entries.values()]
}

export function effortChoices(items: unknown, read: (row: Record<string, unknown>) => ModelChoice | undefined) {
  return choices(items, read, 64).filter(option => effortId.safeParse(option.id).success)
}
