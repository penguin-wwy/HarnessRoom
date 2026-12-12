/**
 * Long-lived ACP member: one `kimi acp` or `mcode acp` process per member,
 * reused across turns. The session id is persisted, so a restarted process
 * loads the previous conversation instead of starting a new one.
 * @module dsh-harness-room/acp-session
 */
import { spawn } from 'node:child_process'
import { createLineRpc } from './jsonrpc.js'
import { memberEnvironment } from './member-env.js'

/** ACP protocol version this client speaks. */
const PROTOCOL_VERSION = 1

/** Client identity sent in `initialize`. */
const CLIENT_INFO = { name: 'dsh-harness-room', title: 'DSH Harness Room', version: '0.1.0' }

/** Tool kinds a read-only member may still run. */
const READ_ONLY_TOOLS = new Set(['read', 'search', 'think'])

/**
 * Join one ACP content value into text.
 * @param {unknown} content - one content block or an array of blocks.
 * @returns {string} the text of the content.
 */
function contentText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map(contentText).join('')
  if (content !== null && typeof content === 'object' && content.type === 'text' && typeof content.text === 'string') {
    return content.text
  }
  return ''
}

/**
 * One ACP-backed member session.
 */
export class AcpSession {
  /**
   * @param {{ member: object, logger: object, onSessionId: (id: string) => void }} spec - member and callbacks.
   */
  constructor({ member, logger, onSessionId }) {
    this.member = member
    this.logger = logger
    this.onSessionId = onSessionId
    this.sessionId = member.adapter.sessionId
    this.child = undefined
    this.rpc = undefined
    this.starting = undefined
    this.ready = false
    this.dead = false
    this.collecting = false
    this.text = ''
    this.stderr = ''
  }

  /** Ensure the process and its ACP session exist. */
  async ensure() {
    if (this.ready && this.rpc !== undefined && !this.rpc.closed) return
    if (this.starting !== undefined) return this.starting
    this.starting = this.start()
    try {
      await this.starting
    } catch (error) {
      this.dispose()
      throw error
    } finally {
      this.starting = undefined
    }
  }

  /** Spawn the ACP agent, initialize it, and load or create the session. */
  async start() {
    const kind = this.member.adapter.kind
    const command = this.member.adapter.command ?? kind
    const args = this.member.adapter.args ?? ['acp']
    const child = spawn(command, args, {
      cwd: this.member.adapter.cwd,
      env: memberEnvironment(this.member),
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child = child
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      this.stderr = `${this.stderr}${chunk}`.slice(-4000)
    })
    child.on('error', (error) => {
      this.rpc?.close(error instanceof Error ? error : new Error(String(error)))
    })
    child.on('exit', (code, signal) => {
      this.ready = false
      this.dead = true
      this.rpc?.close(new Error(`${kind} acp exited (${code ?? signal ?? 'unknown'})`))
    })
    this.rpc = createLineRpc({
      input: child.stdout,
      output: child.stdin,
      label: `${kind} acp`,
      onRequest: (method, params) => this.handleRequest(method, params),
      onNotification: (method, params) => this.handleNotification(method, params),
    })
    const initialized = await this.rpc.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
      clientInfo: CLIENT_INFO,
    }, { timeoutMs: 30_000 })
    const canLoad = initialized?.agentCapabilities?.loadSession === true
    if (this.sessionId !== undefined && canLoad) {
      try {
        await this.rpc.request('session/load', {
          sessionId: this.sessionId,
          cwd: this.member.adapter.cwd,
          mcpServers: [],
        }, { timeoutMs: 60_000 })
        this.ready = true
        return
      } catch (error) {
        this.logger?.warn('harness-room: @%s could not load its ACP session; starting a new one: %s',
          this.member.handle, String(error?.message ?? error))
        this.sessionId = undefined
      }
    }
    const created = await this.rpc.request('session/new', {
      cwd: this.member.adapter.cwd,
      mcpServers: [],
    }, { timeoutMs: 60_000 })
    if (typeof created?.sessionId !== 'string' || created.sessionId === '') {
      throw new Error(`${kind} acp returned no session id`)
    }
    this.sessionId = created.sessionId
    this.onSessionId(created.sessionId)
    this.ready = true
  }

  /**
   * Run one turn.
   * @param {string} text - the prompt.
   * @param {number} timeoutMs - turn bound.
   * @param {(text: string) => void} [onDelta] - live assistant text chunks.
   * @returns {Promise<{ text: string, stopReason?: string }>} the reply.
   */
  async prompt(text, timeoutMs, onDelta) {
    await this.ensure()
    this.text = ''
    this.collecting = true
    this.onDelta = typeof onDelta === 'function' ? onDelta : undefined
    try {
      const result = await this.rpc.request('session/prompt', {
        sessionId: this.sessionId,
        prompt: [{ type: 'text', text }],
      }, { timeoutMs })
      return { text: this.text.trim(), stopReason: result?.stopReason }
    } catch (error) {
      if (this.rpc !== undefined && !this.rpc.closed && this.sessionId !== undefined) {
        try {
          this.rpc.notify('session/cancel', { sessionId: this.sessionId })
        } catch {
          // The process is already gone.
        }
      }
      this.logger?.warn('harness-room: @%s ACP turn failed: %s', this.member.handle, this.stderr.trim().slice(-600))
      this.dispose()
      throw error
    } finally {
      this.collecting = false
      this.onDelta = undefined
    }
  }

  /** Answer one agent-initiated request. */
  async handleRequest(method, params) {
    if (method !== 'session/request_permission') {
      throw new Error(`unsupported ACP request ${method}`)
    }
    if (!this.allowTool(params?.toolCall?.kind)) {
      return { outcome: { outcome: 'cancelled' } }
    }
    const options = Array.isArray(params?.options) ? params.options : []
    const option = options.find(entry => entry.kind === 'allow_once')
      ?? options.find(entry => entry.kind === 'allow_always')
    if (option === undefined) return { outcome: { outcome: 'cancelled' } }
    return { outcome: { outcome: 'selected', optionId: option.optionId } }
  }

  /**
   * Whether one tool kind is allowed by the member's permission setting.
   * @param {string | undefined} kind - ACP tool kind.
   * @returns {boolean} whether the request may be allowed.
   */
  allowTool(kind) {
    const policy = this.member.adapter.permission
    if (policy === 'off' || policy === 'reject') return false
    if (policy === 'read-only') return typeof kind === 'string' && READ_ONLY_TOOLS.has(kind)
    return true
  }

  /** Consume one ACP notification. */
  handleNotification(method, params) {
    if (method !== 'session/update' || !this.collecting || params?.sessionId !== this.sessionId) return
    const update = params?.update
    if (update?.sessionUpdate === 'agent_message_chunk') {
      const chunk = contentText(update.content)
      if (chunk === '') return
      this.text += chunk
      this.onDelta?.(chunk)
    }
  }

  /** Retire the process and its session. */
  dispose() {
    if (this.dead) return
    this.dead = true
    this.ready = false
    const rpc = this.rpc
    const child = this.child
    if (rpc !== undefined && !rpc.closed && this.sessionId !== undefined) {
      try {
        void rpc.request('session/close', { sessionId: this.sessionId }, { timeoutMs: 1500 }).catch(() => {})
      } catch {
        // The process is gone.
      }
    }
    try {
      rpc?.close()
    } catch {
      // Already closed.
    }
    try {
      child?.stdin.end()
    } catch {
      // The pipe is gone.
    }
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {
        // Already exited.
      }
    }, 800)
    timer.unref?.()
  }
}
