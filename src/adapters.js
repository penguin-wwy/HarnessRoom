/**
 * Member backends: one DSH agent session, one CLI process per turn, or a
 * long-lived ACP / Codex app-server process. Each adapter turns the bounded
 * room context into one prompt, runs the backend, and returns the reply text
 * plus the backend session id that makes the next turn a continuation.
 * @module dsh-harness-room/adapters
 */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpSession } from './acp-session.js'
import { CodexSession } from './codex-session.js'
import { memberEnvironment } from './member-env.js'

/** Prompt characters one member may receive. */
const PROMPT_CHARS = 20000

/** Bounded stdout kept from one CLI run. */
const STDOUT_BYTES = 8_000_000

/** Bounded stderr kept from one CLI run. */
const STDERR_BYTES = 2_000_000

/**
 * Render the room context as the prompt one member receives.
 * @param {object} context - the hub context.
 * @returns {string} the prompt.
 */
function promptText(context) {
  const prompt = [
    `[小队房间 #${context.room.name}]`,
    context.head,
    '',
    '最近的房间消息：',
    context.transcript === '' ? '（暂无）' : context.transcript,
    '',
    '请以你的角色直接回复（纯文本；要通知队友时写 @handle）。',
  ].join('\n')
  return prompt.length <= PROMPT_CHARS ? prompt : `${prompt.slice(0, PROMPT_CHARS)}\n…（截断）`
}

/** Build one user message for a DSH member. */
function userMessage(text, context) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: 'harness-room',
      form: 'relay',
      roomId: context.room.id,
      roomName: context.room.name,
    },
  }
}

/** Stable DSH session id for one member. */
function dshSessionId(roomId, memberId) {
  return `harness-${createHash('sha256').update(`${roomId}:${memberId}`).digest('hex').slice(0, 28)}`
}

/** Parse JSON lines, skipping malformed lines. */
function jsonLines(text) {
  const events = []
  for (const line of String(text).split('\n')) {
    const value = line.trim()
    if (value === '' || !value.startsWith('{')) continue
    try {
      events.push(JSON.parse(value))
    } catch {
      // A progress line that is not JSON; skip it.
    }
  }
  return events
}

/** Join the text blocks of an assistant message. */
function textOf(content) {
  if (!Array.isArray(content)) return ''
  return content.filter(block => block?.type === 'text').map(block => block.text).join('')
}

/**
 * Spawn one CLI process, capture bounded output, and kill it on timeout.
 * @param {{ command: string, args: string[], cwd: string, env: object,
 *   stdin?: string, timeoutMs: number }} spec - process input.
 * @param {Set<object>} children - live children of this registry, for unload cleanup.
 * @returns {Promise<{ code: number|null, stdout: string, stderr: string, timedOut: boolean }>}
 */
function execProcess({ command, args, cwd, env, stdin, timeoutMs }, children) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (error) {
      reject(error)
      return
    }
    children.add(child)
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)
    timer.unref?.()
    child.stdout.on('data', (chunk) => {
      if (stdout.length < STDOUT_BYTES) stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < STDERR_BYTES) stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      children.delete(child)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      children.delete(child)
      resolve({ code, stdout, stderr, timedOut })
    })
    if (typeof stdin === 'string') child.stdin.end(stdin)
    else child.stdin.end()
  })
}

/** Bounded failure text from one CLI run. */
function failure(kind, result) {
  const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-6).join('\n')
  return `${kind} ${result.timedOut ? '超时' : `失败（退出码 ${result.code}）`}${detail === '' ? '' : `：${detail.slice(0, 600)}`}`
}

/**
 * Create the adapter registry the hub calls.
 * @param {{ ctx: object, logger: object }} deps - Host dependencies.
 * @returns {{ run: Function, dispose: Function }} the registry.
 */
export function createAdapters({ ctx, logger }) {
  /** DSH agent handles this plugin created, by session id. */
  const dshHandles = new Map()
  /** The turn currently awaited per DSH session id. */
  const pendingTurns = new Map()
  /** Running child processes, for unload cleanup. */
  const children = new Set()
  /** Long-lived ACP sessions by member id. */
  const acpSessions = new Map()
  /** Long-lived Codex app-server sessions by member id. */
  const codexSessions = new Map()

  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    const pending = pendingTurns.get(agent.session.id)
    if (pending === undefined) return
    if (frame?.type === 'chunk' && frame.chunk?.type === 'text-delta') {
      pending.text += frame.chunk.text
      pending.onDelta?.(frame.chunk.text)
    }
  })
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/end') return
    const pending = pendingTurns.get(session.id)
    if (pending === undefined) return
    pendingTurns.delete(session.id)
    const reason = event.data?.reason
    if (reason?.kind === 'error') pending.error = String(reason.error?.message ?? 'turn failed')
    pending.resolve()
  })
  ctx.on('agent/error', ({ agent, error }) => {
    const pending = pendingTurns.get(agent.session.id)
    if (pending !== undefined) pending.error = String(error?.message ?? error)
  })

  /** Last assistant text of one agent session, as a fallback for quiet streams. */
  function lastAssistantText(agent) {
    const events = typeof agent.session.snapshotEvents === 'function'
      ? agent.session.snapshotEvents()
      : agent.session.events ?? []
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]
      if (event?.type !== 'assistant/message') continue
      const text = textOf(event.data?.message?.content).trim()
      if (text !== '') return text
    }
    return ''
  }

  /**
   * Ensure one DSH member has a live agent.
   * @param {object} member - the room member.
   * @returns {Promise<object>} the live Agent.
   */
  async function ensureDshAgent(member) {
    const agents = ctx.get('agents')
    if (agents === undefined) throw new Error('this deployment has no agent registry (ctx.agents)')
    const presets = ctx.get('agentPresets')
    const sessionId = member.adapter.sessionId ?? dshSessionId(member.roomId, member.id)
    const live = agents.get(sessionId)
    if (live !== undefined) return live
    let provider = member.adapter.provider
    let model = member.adapter.model
    let reasoningEffort
    if (provider === undefined || model === undefined) {
      const defaults = ctx.get('agentDefaultModel')?.currentSelection?.()
      if (defaults !== undefined) {
        provider ??= defaults.provider
        model ??= defaults.model
        reasoningEffort = defaults.reasoningEffort
      }
    }
    if (provider === undefined || model === undefined) {
      throw new Error('this DSH member needs a model route: set its provider and model, or configure the deployment default model')
    }
    const persistence = ctx.get('sessionPersistence')
    const persisted = persistence !== undefined && typeof persistence.stat === 'function'
      ? await persistence.stat(sessionId)
      : false
    const handle = await agents.withoutInitiator(async () => {
      const common = {
        agentOptions: { provider, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) },
        setup: async (agentCtx) => {
          if (presets !== undefined && typeof presets.mount === 'function') {
            await presets.mount(agentCtx, member.adapter.preset)
          }
        },
      }
      return persisted
        ? agents.resume({ ...common, resumeSessionId: sessionId })
        : agents.create({
          ...common,
          sessionId,
          meta: { cwd: member.adapter.cwd, agentPreset: member.adapter.preset },
        })
    })
    dshHandles.set(sessionId, handle)
    member.adapter.sessionId = sessionId
    return handle.agent
  }

  /**
   * Run one DSH member turn.
   * @param {object} spec - room, member and context.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runDsh({ member, context, onDelta }) {
    const agent = await ensureDshAgent(member)
    const pending = { text: '', error: null, resolve: () => {}, onDelta }
    const done = new Promise((resolve) => { pending.resolve = resolve })
    pendingTurns.set(agent.session.id, pending)
    const timeoutMs = member.adapter.timeoutMs
    const timer = setTimeout(() => {
      if (pendingTurns.get(agent.session.id) === pending) {
        pendingTurns.delete(agent.session.id)
        pending.resolve()
      }
    }, timeoutMs)
    timer.unref?.()
    try {
      agent.followup(userMessage(promptText(context), context))
      await done
    } finally {
      clearTimeout(timer)
      pendingTurns.delete(agent.session.id)
    }
    if (pending.error !== null) throw new Error(pending.error)
    const text = (pending.text.trim() !== '' ? pending.text : lastAssistantText(agent)).trim()
    return { text, sessionId: agent.session.id }
  }

  /**
   * Run one Codex turn through `codex exec` / `codex exec resume`.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runCodex(member, prompt) {
    const directory = mkdtempSync(join(tmpdir(), 'harness-codex-'))
    const outFile = join(directory, 'last.txt')
    try {
      const args = []
      if (member.adapter.sessionId === undefined) {
        args.push('exec')
      } else {
        args.push('exec', 'resume', member.adapter.sessionId)
      }
      if (member.adapter.model !== undefined) args.push('-m', member.adapter.model)
      if (member.adapter.permission !== undefined) args.push('-s', member.adapter.permission)
      args.push('--skip-git-repo-check', '--json', '-o', outFile, '-')
      const result = await execProcess({
        command: member.adapter.command ?? 'codex',
        args,
        cwd: member.adapter.cwd,
        env: memberEnvironment(member),
        stdin: prompt,
        timeoutMs: member.adapter.timeoutMs,
      }, children)
      const events = jsonLines(result.stdout)
      const started = events.find(event => event?.type === 'thread.started')
      let text = ''
      try {
        text = readFileSync(outFile, 'utf8').trim()
      } catch {
        // No last-message file; fall back to the event stream.
      }
      if (text === '') {
        for (const event of events) {
          if (event?.type === 'item.completed' && event.item?.type === 'agent_message' && typeof event.item.text === 'string') {
            text = event.item.text
          }
        }
      }
      if (text === '' && (result.code !== 0 || result.timedOut)) throw new Error(failure('codex', result))
      return { text, sessionId: typeof started?.thread_id === 'string' ? started.thread_id : member.adapter.sessionId ?? '' }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }

  /**
   * Run one Kimi Code turn through `kimi -p` / `kimi -S`.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runKimi(member, prompt) {
    const args = ['--output-format', 'stream-json']
    if (member.adapter.sessionId !== undefined) args.push('-S', member.adapter.sessionId)
    if (member.adapter.model !== undefined) args.push('-m', member.adapter.model)
    args.push('-p', prompt)
    const result = await execProcess({
      command: member.adapter.command ?? 'kimi',
      args,
      cwd: member.adapter.cwd,
      env: memberEnvironment(member),
      timeoutMs: member.adapter.timeoutMs,
    }, children)
    const events = jsonLines(result.stdout)
    const hint = events.find(event => event?.type === 'session.resume_hint')
    let text = ''
    for (const event of events) {
      if (event?.role === 'assistant' && typeof event.content === 'string' && !event.tool_calls) text = event.content
    }
    if (text === '') {
      text = result.stdout.split('\n').map(line => line.replace(/^•\s*/, '').trim()).filter(Boolean).join('\n').trim()
    }
    if (text === '' && (result.code !== 0 || result.timedOut)) throw new Error(failure('kimi', result))
    const sessionId = hint?.session_id ?? hint?.sessionId
    return { text, sessionId: typeof sessionId === 'string' ? sessionId : member.adapter.sessionId ?? '' }
  }

  /**
   * Run one MiniMax Code turn through `mcode exec`.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runMc(member, prompt) {
    const args = ['exec', '--output-format', 'json', '--permission', member.adapter.permission ?? 'smart']
    if (member.adapter.sessionId !== undefined) args.push('--session', member.adapter.sessionId)
    if (member.adapter.model !== undefined) args.push('--model', member.adapter.model)
    args.push('--input', '-')
    const result = await execProcess({
      command: member.adapter.command ?? 'mcode',
      args,
      cwd: member.adapter.cwd,
      env: memberEnvironment(member),
      stdin: prompt,
      timeoutMs: member.adapter.timeoutMs,
    }, children)
    let parsed
    const trimmed = result.stdout.trim()
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      const lines = trimmed.split('\n').filter(line => line.trim().startsWith('{'))
      for (let index = lines.length - 1; index >= 0 && parsed === undefined; index -= 1) {
        try {
          parsed = JSON.parse(lines[index])
        } catch {
          // Keep looking for the ExecResult line.
        }
      }
    }
    const text = typeof parsed?.output === 'string' ? parsed.output.trim() : ''
    if (text === '' && (result.code !== 0 || result.timedOut)) throw new Error(failure('mcode', result))
    return { text, sessionId: typeof parsed?.sessionId === 'string' ? parsed.sessionId : member.adapter.sessionId ?? '' }
  }

  /**
   * Run one turn over a long-lived ACP process.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runAcp(member, prompt, onDelta) {
    let session = acpSessions.get(member.id)
    if (session === undefined || session.dead) {
      session = new AcpSession({
        member,
        logger,
        onSessionId: (id) => {
          member.adapter.sessionId = id
        },
      })
      acpSessions.set(member.id, session)
    }
    try {
      const result = await session.prompt(prompt, member.adapter.timeoutMs, onDelta)
      return { text: result.text, sessionId: session.sessionId ?? member.adapter.sessionId ?? '' }
    } catch (error) {
      if (session.dead) acpSessions.delete(member.id)
      throw error
    }
  }

  /**
   * Run one turn over a long-lived Codex app-server process.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runCodexApp(member, prompt) {
    let session = codexSessions.get(member.id)
    if (session === undefined || session.dead) {
      session = new CodexSession({
        member,
        logger,
        onSessionId: (id) => {
          member.adapter.sessionId = id
        },
      })
      codexSessions.set(member.id, session)
    }
    try {
      const result = await session.prompt(prompt, member.adapter.timeoutMs)
      return { text: result.text, sessionId: session.threadId ?? '' }
    } catch (error) {
      if (session.dead) codexSessions.delete(member.id)
      throw error
    }
  }

  return {
    /**
     * Run one member turn with the adapter its definition selects.
     * @param {{ room: object, member: object, context: object }} spec - turn input.
     * @returns {Promise<{ text: string, sessionId: string }>} the reply.
     */
    async run({ member, context, onDelta }) {
      const prompt = promptText(context)
      const kind = member.adapter.kind
      if (kind === 'dsh') return runDsh({ member, context, onDelta })
      if (kind === 'codex') {
        return member.adapter.transport === 'app-server'
          ? runCodexApp(member, prompt)
          : runCodex(member, prompt)
      }
      if (kind === 'kimi' || kind === 'mcode') {
        if (member.adapter.transport === 'acp') return runAcp(member, prompt, onDelta)
        return kind === 'kimi' ? runKimi(member, prompt) : runMc(member, prompt)
      }
      throw new Error(`unknown member kind ${kind}`)
    },
    /**
     * Retire the long-lived session of one removed member.
     * @param {string} memberId - the member id.
     */
    disposeMember(memberId) {
      const acp = acpSessions.get(memberId)
      if (acp !== undefined) {
        acp.dispose()
        acpSessions.delete(memberId)
      }
      const codex = codexSessions.get(memberId)
      if (codex !== undefined) {
        codex.dispose()
        codexSessions.delete(memberId)
      }
    },
    /** Kill every child process this plugin started. */
    dispose() {
      for (const session of acpSessions.values()) session.dispose()
      acpSessions.clear()
      for (const session of codexSessions.values()) session.dispose()
      codexSessions.clear()
      for (const child of children) {
        try {
          child.kill('SIGKILL')
        } catch {
          // Already gone.
        }
      }
      children.clear()
    },
  }
}
