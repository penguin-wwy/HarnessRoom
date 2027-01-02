import type { RemoteAgentSpec, RemoteKind } from '../../contracts/agent.js'
import { supportedSelection } from '../../contracts/configuration.js'
import { reportedModel } from '../../contracts/model.js'
import { SessionError, type OneShotDriver } from '../server/session.js'
import type { ProcessManager } from '../transport/process-manager.js'
import { fields, type Fields } from '../transport/json-rpc.js'
import { agyFlags } from '../transport/agy.js'

interface Command { args: string[]; stdin?: string }
interface Answer { text: string; sessionId: string; model?: string }
interface CliDriver {
  command(spec: RemoteAgentSpec, resume: string | undefined, prompt: string): Command
  parse(output: string, resume?: string): Answer
}

function invalid(): never { throw new SessionError('backend_failure') }

function session(value: unknown, resume?: string): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,255}$/.test(value) ||
      (resume && value !== resume)) throw new SessionError('resume_failed')
  return value
}

function* events(text: string): Generator<Fields> {
  for (const line of text.split('\n')) {
    if (line.trim()) yield fields(JSON.parse(line))
  }
}

const codex: CliDriver = {
  command({ permission, model, modelProvider, reasoningEffort }, resume, prompt) {
    const args = ['exec', '--skip-git-repo-check', '--json']
    if (modelProvider) args.push('-c', 'model_provider=' + JSON.stringify(modelProvider))
    if (reasoningEffort) args.push('-c', 'model_reasoning_effort=' + JSON.stringify(reasoningEffort))
    if (model) args.push('--model=' + model)
    if (permission) args.push('--sandbox', permission)
    if (resume) args.push('resume', resume)
    return { args: [...args, '-'], stdin: prompt }
  },
  parse(output, resume) {
    let sessionId: string | undefined
    let text = ''
    let completed = false
    for (const event of events(output)) {
      if (event.type === 'thread.started') {
        if (sessionId) invalid()
        sessionId = session(event.thread_id, resume)
      }
      if (event.type === 'turn.failed' || event.type === 'error' || event.error) invalid()
      if (event.type === 'item.completed') {
        const item = fields(event.item)
        if (item.type === 'agent_message' && typeof item.text === 'string' && item.phase !== 'commentary') {
          if (!sessionId || completed) invalid()
          text = item.text
        }
      }
      if (event.type === 'turn.completed') {
        if (completed || !text) invalid()
        completed = true
      }
    }
    if (!completed || !sessionId) invalid()
    return { text, sessionId }
  },
}

const kimi: CliDriver = {
  command({ model }, resume, prompt) {
    const args = ['--output-format', 'stream-json']
    if (resume) args.push('--session', resume)
    if (model) args.push('--model=' + model)
    // Prompt mode takes a literal option argument. Do not assemble a shell command.
    return { args: [...args, '--prompt=' + prompt] }
  },
  parse(output, resume) {
    let sessionId = resume
    let text = ''
    for (const event of events(output)) {
      if (event.type === 'error' || event.error || event.is_error === true) invalid()
      if (event.type === 'session.resume_hint') sessionId = session(event.session_id ?? event.sessionId, sessionId)
      if (event.role === 'assistant') {
        text = typeof event.content === 'string' && !event.tool_calls ? event.content : ''
      }
    }
    return { text, sessionId: session(sessionId, resume) }
  },
}

const mcode: CliDriver = {
  command({ permission, model, reasoningEffort }, resume, prompt) {
    const args = ['exec', '--output-format', 'json', '--input', '-']
    if (reasoningEffort) args.push('--effort', reasoningEffort)
    if (model) args.push('--model=' + model)
    if (permission) args.push('--permission', permission)
    if (resume) args.push('--session', resume)
    return { args, stdin: prompt }
  },
  parse(output, resume) {
    const result = fields(JSON.parse(output))
    if (result.status !== 'succeeded' || result.error || typeof result.output !== 'string') invalid()
    const info = fields(result.model)
    const model = typeof result.model === 'string' ? result.model
      : typeof info.modelId === 'string' && typeof info.providerId === 'string' ? info.providerId + '/' + info.modelId : undefined
    return { text: result.output, sessionId: session(result.sessionId, resume), model }
  },
}

const agy: CliDriver = {
  command(spec, resume, prompt) {
    const { model, reasoningEffort, mode } = spec
    // One NDJSON user message followed by EOF keeps room history out of argv.
    const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands',
      ...agyFlags(spec)]
    if (mode && mode !== 'default') args.push('--mode=' + mode)
    if (model) args.push('--model=' + model)
    if (reasoningEffort) args.push('--effort=' + reasoningEffort)
    if (resume) args.push('--conversation', resume)
    return { args, stdin: JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n' }
  },
  parse(output, resume) {
    let answer: Answer | undefined
    let id = resume
    for (const event of events(output)) {
      if (answer || event.event === 'error' || event.error) invalid()
      if (event.event === 'init') id = session(event.conversation_id, id)
      if (event.event !== 'result') continue
      const result = fields(event.result)
      if (result.status !== 'SUCCESS' || result.error || typeof result.response !== 'string') invalid()
      answer = { text: result.response, sessionId: session(result.conversation_id, id) }
    }
    return answer ?? invalid()
  },
}

const products: Record<RemoteKind, CliDriver> = { kimi, codex, mcode, agy }
const outputLimit = 8 * 1024 * 1024

/** A CLI exit is a prerequisite for settlement. Reap descendants even if they retain stdout. */
async function collect(manager: ProcessManager, spec: RemoteAgentSpec, command: Command, signal: AbortSignal) {
  signal.throwIfAborted()
  if (command.args.some(arg => arg.includes('\0'))) throw new SessionError('invalid_request')
  // Some CLIs accept prompts only as a single argument. Never silently shorten or split a turn.
  let owned: ReturnType<ProcessManager['launch']>
  try {
    owned = manager.launch(spec.kind, command.args, spec.cwd)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'E2BIG') throw new SessionError('input_too_large')
    throw error
  }
  const { child, stdin, stdout } = owned
  const chunks: Buffer[] = []
  let size = 0
  let invalidOutput = false
  let tooLarge = false
  const stop = () => { void owned.close().catch(() => {}) }
  const failed = () => { invalidOutput = true; stop() }
  const ended = new Promise<void>(resolve => {
    stdout.once('end', resolve)
    stdout.once('close', resolve)
  })
  const exited = new Promise<number | null>(resolve => {
    child.once('exit', resolve)
    child.once('error', (error: NodeJS.ErrnoException) => {
      tooLarge = error.code === 'E2BIG'
      resolve(127)
    })
  })
  stdout.on('error', failed)
  stdin.on('error', () => { invalidOutput = true })
  stdout.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size > outputLimit) return failed()
    chunks.push(chunk)
  })
  signal.addEventListener('abort', stop, { once: true })
  let code: number | null
  try {
    stdin.end(command.stdin)
    code = await exited
  } finally {
    signal.removeEventListener('abort', stop)
    try { await owned.close() } catch { return undefined }
  }
  // A reparented process might still hold a pipe after the process group exited.
  // This bound applies only to draining a finished command.
  const drain = setTimeout(() => { invalidOutput = true; stdout.destroy() }, 1500)
  try { await ended } finally { clearTimeout(drain) }
  if (signal.aborted) throw new SessionError('disposed')
  if (tooLarge) throw new SessionError('input_too_large')
  if (code === 127 || code === 126) throw new SessionError('unavailable')
  if (code !== 0 || invalidOutput) invalid()
  return Buffer.concat(chunks, size).toString('utf8')
}

/** One process per turn, no draft events and no provisional conversation IDs. */
export function cliDriver(kind: RemoteKind, manager: ProcessManager): OneShotDriver {
  const driver = products[kind]
  return {
    async runOnce(spec, resumeId, firstTurnPending, request, signal) {
      if (spec.kind !== kind || spec.transport !== 'cli' || !supportedSelection(spec)) throw new SessionError('unsupported')
      if (resumeId !== undefined) session(resumeId)
      const prompt = firstTurnPending && spec.instructions ? spec.instructions + '\n\n' + request.input : request.input
      const output = await collect(manager, spec, driver.command(spec, resumeId, prompt), signal)
      if (output === undefined) return { result: { status: 'interrupted' } }
      const answer = driver.parse(output, resumeId)
      const text = answer.text.trimEnd()
      if (!text) invalid()
      if (text.length > 256_000) {
        return { result: { status: 'truncated', text: text.slice(0, 256_000), reason: 'max_tokens' } }
      }
      const modelInfo = reportedModel(answer.model)
      return { sessionId: answer.sessionId, result: { status: 'completed', text, ...(modelInfo && { modelInfo }) } }
    },
  }
}
