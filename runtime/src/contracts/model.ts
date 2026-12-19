import type { ModelInfo } from './agent.js'

/** Explicit projection at both the protocol and host-injection boundaries. */
export function modelValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed && trimmed.length <= 256 && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : undefined
}

export function reportedModel(id: unknown, effort?: unknown): ModelInfo | undefined {
  const model = modelValue(id)
  return model ? { model, reasoningEffort: modelValue(effort) ?? null, source: 'reported' } : undefined
}

export function configuredModel(id: unknown, effort?: unknown): ModelInfo | undefined {
  const model = modelValue(id)
  return model ? { model, reasoningEffort: modelValue(effort) ?? null, source: 'configured' } : undefined
}

export function projectModel(info?: ModelInfo | null): ModelInfo | undefined {
  if (info?.source === 'reported') return reportedModel(info.model, info.reasoningEffort)
  if (info?.source === 'configured') return configuredModel(info.model, info.reasoningEffort)
  return undefined
}
