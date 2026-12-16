import { createHash } from 'node:crypto'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { realpathSync } from 'node:fs'
import { file, type BackendRetry, type ToolSummary, type Usage } from '../../contracts/observation.js'
import { fields, type Fields } from '../transport/json-rpc.js'

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/** A retry countdown requires a structured duration. Never parse diagnostic text. */
export function backendRetry(params: Fields, observedAt = Date.now()): BackendRetry {
  const delay = count(params.retryAfterMs)
  const nextRetryAt = delay === undefined ? undefined : count(observedAt + delay)
  const attempt = count(params.attempt)
  const maxAttempts = count(params.maxAttempts)
  const reason = params.reason
  return { observedAt, ...(attempt !== undefined && { attempt }), ...(maxAttempts !== undefined && { maxAttempts }),
    ...(nextRetryAt !== undefined && { nextRetryAt }),
    ...(reason === 'rate_limited' || reason === 'backend_unavailable' ? { reason } : {}) }
}

/** Stable per call, opaque on the wire. No command, title, arguments or result text. */
export function toolInfo(id: unknown, kind: unknown, status: unknown): ToolSummary | undefined {
  if (typeof id !== 'string' || !id || id.length > 1024) return
  const category = kind === 'read' || kind === 'search' ? 'read'
    : kind === 'edit' || kind === 'fileChange' || kind === 'delete' ? 'write'
      : kind === 'execute' || kind === 'commandExecution' ? 'command' : 'other'
  const state = status === 'failed' || status === 'declined' ? 'failed' : status === 'completed' ? 'completed'
    : status === 'pending' ? 'waiting' : 'running'
  return { toolCallId: createHash('sha256').update(id).digest('hex').slice(0,24), category, state }
}

export function tokenUsage(raw: unknown, scope: Usage['scope']): Usage | undefined {
  const source = fields(raw)
  const input = count(source.inputTokens)
  const output = count(source.outputTokens)
  if (input === undefined && output === undefined) return
  return { unit: 'tokens', scope, ...(input !== undefined && { input }), ...(output !== undefined && { output }) }
}

export function fileInfo(cwd: string, raw: unknown) {
  const item = fields(raw)
  const kind = fields(item.kind).type
  if (typeof item.path !== 'string' || !item.path || !['add','update','delete'].includes(String(kind))) return
  try {
    const candidate = resolve(cwd,item.path)
    const lexical = relative(cwd, candidate)
    if (isAbsolute(lexical) || lexical.split(sep).includes('..')) return
    // Suppress missing, ambiguous and symlink-escaped targets. Never include patches.
    const path = relative(realpathSync(cwd),realpathSync(candidate))
    if (path !== lexical) return
    return file.safeParse({ relativePath:path.split(sep).join('/'),
      change: kind === 'add' ? 'create' : kind === 'delete' ? 'delete' : 'modify',
      added: count(item.added), removed: count(item.removed) }).data
  } catch { return }
}
