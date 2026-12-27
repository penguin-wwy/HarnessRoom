import type { ExecutionRequest, FailureCode, NativeFailure } from '../../../vendor/agent-room-runtime/index.js'

type Stage = NativeFailure['stage']
type Logger = { warn(...args: unknown[]): void }
type Exception = {
  name?: unknown; code?: unknown; message?: unknown; stack?: unknown
  sessionId?: unknown; cause?: unknown; errors?: unknown
}

/** Local checks carry a classification, never a session id or a backend message. */
export class NativeSetupError extends Error {
  constructor(readonly detail: NativeFailure) {
    super(detail.reason)
    this.name = 'NativeSetupError'
  }
}

const names = new Set([
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'AggregateError', 'AbortError', 'TimeoutError',
  'NativeSetupError', 'HarnessError', 'RemoteError', 'LlmError', 'SessionAlreadyOwnedError', 'SessionOwnershipLostError',
  'SessionPersistenceNotFoundError', 'SessionPersistenceCorruptionError', 'SessionFormatUnsupportedError',
  'SessionAlreadyExistsError', 'SessionHandleClosedError', 'SessionReadOnlyError',
])
const codes = new Set([
  'EACCES', 'EPERM', 'ENOENT', 'EBUSY', 'EIO', 'ENOSPC', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET',
  'SQLITE_BUSY', 'SQLITE_LOCKED', 'SQLITE_CORRUPT', 'SQLITE_READONLY', 'ERR_SQLITE_ERROR',
  'SESSION_ALREADY_OWNED', 'SESSION_OWNERSHIP_LOST', 'SESSION_DATA_CORRUPT', 'AGENT_ALREADY_REGISTERED',
  'agent-preset/not-found', 'agent-preset/no-default', 'agent-preset/invalid', 'agent-preset/locked',
  'UNKNOWN_MODEL', 'MODEL_UNSUPPORTED', 'NO_ADAPTER', 'INVALID_CATALOG', 'UNSUPPORTED_REASONING_EFFORT',
  'MODEL_SWITCH_COMPACTION_FAILED', 'MISSING_CREDENTIAL', 'NO_CREDENTIAL_STORE', 'REGISTRATION_DISPOSED',
])

/** A factory can wrap an open or setup exception during rollback. Bound both depth and breadth. */
function causes(error: unknown): Exception[] {
  const queue = [error]
  const seen = new Set<unknown>()
  const result: Exception[] = []
  while (queue.length && result.length < 5) {
    const next = queue.shift()
    if (typeof next === 'string') {
      result.push({ name: 'Error', message: next })
      continue
    }
    if (!next || typeof next !== 'object' || seen.has(next)) continue
    seen.add(next)
    try {
      const { name, code, message, stack, sessionId, cause, errors } = next as Exception
      result.push({ name, code, message, stack, sessionId })
      if (cause) queue.push(cause)
      if (Array.isArray(errors)) queue.push(...errors.slice(0, 4))
    } catch { /* Unreadable error properties must not break settlement. */ }
  }
  return result
}

/** Keep known DSH exception text only as fixed templates. Even a short
 * unknown message can contain conversation text, tokens or private paths. */
function safeMessage(message: unknown): string | undefined {
  if (typeof message !== 'string') return
  if (/^session "[^"]+" is already owned by an active write handle$/.test(message)) return 'session [redacted] is already owned by an active write handle'
  if (/^agent "[^"]+" is already registered$/.test(message)) return 'agent [redacted] is already registered'
  if (/^session "[^"]+" not found$/.test(message)) return 'session [redacted] not found'
  if (message.startsWith('Unknown agent preset:')) return 'Unknown agent preset: [redacted]'
  if (message.startsWith('no agent factory registered')) return 'no agent factory registered'
  if (message.startsWith('no adapter registered for provider ')) return 'no adapter registered for provider [redacted]'
  if (/^provider "[^"]+" model "[^"]+" does not support reasoning effort "[^"]+"$/.test(message)) {
    return 'provider [redacted] model [redacted] does not support reasoning effort [redacted]'
  }
  return '[redacted]'
}

function safeException({ name, code, stack, message }: Exception) {
  const frame = typeof stack === 'string' && /^ +at .+?\.[cm]?[jt]s:\d{1,8}:\d{1,6}\)?$/m.exec(stack.slice(0, 8192))?.[0]
  const location = frame && /:(\d+:\d+)\)?$/.exec(frame)?.[1]
  const module = frame && /\/(dsh-(?:agent|agent-loop|agent-preset-registry|session-persistence(?:-sqlite|-jsonl)?|session-store|llm))\//.exec(frame)?.[1]
  return {
    name: typeof name === 'string' && names.has(name) ? name : 'Error',
    ...(typeof code === 'string' && codes.has(code) && { code }),
    message: safeMessage(message),
    ...(module && { module }),
    ...(location && { location }),
  }
}

function classify(stage: Stage, exceptions: Exception[], id?: string): NativeFailure {
  // A model change can itself write to the session. Attribute a nested
  // ownership error to this member only if its target matches.
  const opening = stage === 'session-open' || stage === 'session-init' || stage === 'agent-register'
  for (const { name, code, message, sessionId } of exceptions) {
    if (sessionId !== undefined && sessionId !== id) continue
    if (!opening && (!id || sessionId !== id)) continue
    if (name === 'SessionAlreadyOwnedError' || code === 'SESSION_ALREADY_OWNED' ||
        (id && message === `session "${id}" is already owned by an active write handle`)) {
      return { stage: 'session-write-owner', reason: 'writer-active' }
    }
    if (name === 'SessionOwnershipLostError' || code === 'SESSION_OWNERSHIP_LOST') {
      return { stage: 'session-write-owner', reason: 'ownership-lost' }
    }
    if (code === 'AGENT_ALREADY_REGISTERED' || (id && message === `agent "${id}" is already registered`)) {
      return { stage: 'agent-register', reason: 'agent-already-registered' }
    }
    if (name === 'SessionPersistenceNotFoundError' || (id && message === `session "${id}" not found`)) {
      return { stage: 'session-open', reason: 'session-missing' }
    }
    if (name === 'SessionPersistenceCorruptionError' || name === 'SessionFormatUnsupportedError' ||
        code === 'SESSION_DATA_CORRUPT') return { stage: 'session-open', reason: 'session-unreadable' }
    if (message === 'no agent factory registered (load an agent-loop plugin)') {
      return { stage: 'agent-register', reason: 'registry-unavailable' }
    }
  }
  if (opening && exceptions.some(e => e.name === 'LlmError' && typeof e.code === 'string' &&
      ['NO_ADAPTER', 'UNKNOWN_MODEL', 'MODEL_UNSUPPORTED', 'UNSUPPORTED_REASONING_EFFORT'].includes(e.code))) {
    return { stage: 'model-resolve', reason: 'resolve-failed' }
  }
  switch (stage) {
    case 'session-open': return { stage, reason: 'open-failed' }
    case 'agent-register': return { stage, reason: 'registration-failed' }
    case 'preset-mount': return { stage, reason: exceptions.some(e =>
      e.code === 'agent-preset/not-found' || e.code === 'agent-preset/no-default') ? 'preset-unavailable' : 'mount-failed' }
    case 'model-resolve': return { stage, reason: 'resolve-failed' }
    case 'model-select': return { stage, reason: 'select-failed' }
    default: return { stage: 'session-init', reason: 'initialization-failed' }
  }
}

function failureCode({ reason }: NativeFailure): FailureCode {
  switch (reason) {
    case 'writer-active':
    case 'agent-running':
    case 'agent-already-registered': return 'session_busy'
    case 'registry-unavailable':
    case 'persistence-unavailable': return 'unavailable'
    case 'session-missing':
    case 'session-unreadable':
    case 'binding-mismatch':
    case 'preset-mismatch':
    case 'open-failed':
    case 'ownership-lost': return 'resume_failed'
    case 'route-incomplete': return 'invalid_request'
    case 'select-unsupported':
    case 'selection-mismatch': return 'unsupported'
    default: return 'native_preparation_failed'
  }
}

export interface Preparation {
  stage: Stage
  sessionId?: string
}

export function preparationFailure(logger: Logger | undefined, memberId: string, prep: Preparation,
  error: unknown, request?: { taskId?: string; executionId: string }) {
  const chain = causes(error)
  const nativeFailure = error instanceof NativeSetupError ? error.detail : classify(prep.stage, chain, prep.sessionId)
  const code = failureCode(nativeFailure)
  try {
    logger?.warn('harness-room: DSH Native preparation failed %s', JSON.stringify({
      memberId, taskId: request?.taskId, executionId: request?.executionId,
      code, ...nativeFailure, exceptions: chain.map(safeException),
    }))
  } catch { /* Logging is best effort. */ }
  return { status: 'failed' as const, code, nativeFailure }
}

export function warnNative(logger: Logger | undefined, memberId: string | undefined,
  stage: 'dispose' | 'followup' | 'result-read' | 'inbox-remove' | 'workspace-attach', error: unknown,
  request?: Pick<ExecutionRequest, 'taskId' | 'executionId'>) {
  try {
    logger?.warn('harness-room: DSH Native %s', JSON.stringify({
      memberId, taskId: request?.taskId, executionId: request?.executionId, stage, exceptions: causes(error).map(safeException),
    }))
  } catch { /* A logger failure must not hold the member open. */ }
}
