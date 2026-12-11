/**
 * Long-lived Codex member over the app-server JSON-RPC protocol. One process
 * and one persisted thread per member; each turn starts on that thread, so the
 * conversation continues without `codex exec` restarting a thread each time.
 * @module dsh-harness-room/codex-session
 */
import { spawn } from 'node:child_process'
import { createLineRpc } from './jsonrpc.js'
import { memberEnvironment } from './member-env.js'

/** Client identity sent in the app-server handshake. */
const CLIENT_INFO = { name: 'dsh-harness-room', title: 'DSH Harness Room', version: '0.1.0' }

/**
 * Map the member permission setting onto thread approval and sandbox fields.
 * @param {object} member - the room member.
 * @returns {object} thread parameters shared by start and resume.
 */
function threadPermissions(member) {
  const policy = member.adapter.permission
  if (policy === 'read-only') return { approvalPolicy: 'never', sandbox: 'read-only' }
  if (policy === 'danger-full-access') return { approvalPolicy: 'never', sandbox: 'danger-full-access' }
  if (policy === 'on-request' || policy === 'approve-for-me') {
    return { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandbox: 'workspace-write' }
  }
  return { approvalPolicy: 'never', sandbox: 'workspace-write' }
}

/**
 * Pick the assistant text a completed turn is credited with.
 * @param {{ final: string, partial: string, plain: string }} texts - collected messages by phase.
 * @returns {string} the selected answer.
 */
function selectAnswer(texts) {
  return texts.final.trim() !== ''
    ? texts.final
    : texts.partial.trim() !== ''
      ? texts.partial
      : texts.plain
}

/**
 * One Codex app-server-backed member session.
 */
export class CodexSession {
  /**
   * @param {{ member: object, logger: object, onSessionId: (id: string) => void }} spec - member and callbacks.
   */
  constructor({ member, logger, onSessionId }) {
    this.member = member
    this.logger = logger
    this.onSessionId = onSessionId
    this.threadId = member.adapter.sessionId
    this.child = undefined
    this.rpc = undefined
    this.starting = undefined
    this.ready = false
    this.dead = false
    this.active = undefined
    this.stderr = ''
  }

  /** Ensure the app-server process and its thread exist. */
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

  /** Spawn `codex app-server`, initialize it, and start or resume the thread. */
  async start() {
    const child = spawn(this.member.adapter.command ?? 'codex', this.member.adapter.args ?? ['app-server'], {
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
      this.rpc?.close(new Error(`codex app-server exited (${code ?? signal ?? 'unknown'})`))
    })
    this.rpc = createLineRpc({
      input: child.stdout,
      output: child.stdin,
      label: 'codex app-server',
      onRequest: (method, params) => this.handleRequest(method, params),
      onNotification: (method, params) => this.handleNotification(method, params),
    })
    await this.rpc.request('initialize', {
      clientInfo: CLIENT_INFO,
      capabilities: { experimentalApi: false, requestAttestation: false },
    }, { timeoutMs: 30_000 })
    this.rpc.notify('initialized')
    const permissions = threadPermissions(this.member)
    const model = this.member.adapter.model
    let threadId
    if (this.threadId !== undefined) {
      try {
        const resumed = await this.rpc.request('thread/resume', {
          threadId: this.threadId,
          cwd: this.member.adapter.cwd,
          excludeTurns: true,
          ...permissions,
        }, { timeoutMs: 60_000 })
        threadId = resumed?.thread?.id ?? this.threadId
      } catch (error) {
        this.logger?.warn('harness-room: @%s could not resume its Codex thread; starting a new one: %s',
          this.member.handle, String(error?.message ?? error))
        this.threadId = undefined
      }
    }
    if (threadId === undefined) {
      const started = await this.rpc.request('thread/start', {
        cwd: this.member.adapter.cwd,
        ...(model === undefined ? {} : { model }),
        ...permissions,
      }, { timeoutMs: 60_000 })
      threadId = started?.thread?.id
      if (typeof threadId !== 'string' || threadId === '') throw new Error('codex app-server returned no thread id')
      this.threadId = threadId
      this.onSessionId(threadId)
    }
    this.ready = true
  }

  /**
   * Run one turn on the member's thread.
   * @param {string} text - the prompt.
   * @param {number} timeoutMs - turn bound.
   * @returns {Promise<{ text: string }>} the reply.
   */
  async prompt(text, timeoutMs) {
    await this.ensure()
    const active = { turnId: undefined, final: '', partial: '', plain: '', settled: false }
    let rejectTurn
    let resolveTurn
    const completed = new Promise((resolve, reject) => {
      resolveTurn = resolve
      rejectTurn = reject
    })
    active.resolve = resolveTurn
    active.reject = rejectTurn
    this.active = active
    const timer = setTimeout(() => {
      void this.interrupt(active)
      active.reject(new Error('codex app-server turn timed out'))
    }, timeoutMs)
    timer.unref?.()
    try {
      const started = await this.rpc.request('turn/start', {
        threadId: this.threadId,
        input: [{ type: 'text', text, text_elements: [] }],
      }, { timeoutMs: 60_000 })
      active.turnId = started?.turn?.id
      const turn = await completed
      const status = turn?.status
      if (status === 'completed') {
        const answer = selectAnswer(active).trim()
        if (answer === '') throw new Error('codex app-server completed the turn with no answer')
        return { text: answer }
      }
      const reason = turn?.error?.message ?? `turn ended with status ${String(status)}`
      throw new Error(`codex app-server: ${String(reason).slice(0, 600)}`)
    } catch (error) {
      this.logger?.warn('harness-room: @%s Codex turn failed: %s', this.member.handle, this.stderr.trim().slice(-600))
      this.dispose()
      throw error
    } finally {
      clearTimeout(timer)
      this.active = undefined
    }
  }

  /** Ask the server to interrupt the active turn. */
  async interrupt(active) {
    if (this.rpc === undefined || this.rpc.closed || active.turnId === undefined) return
    try {
      await this.rpc.request('turn/interrupt', {
        threadId: this.threadId,
        turnId: active.turnId,
      }, { timeoutMs: 5000 })
    } catch {
      // Teardown is authoritative.
    }
  }

  /** Answer one server-initiated request. */
  async handleRequest(method, params) {
    switch (method) {
      case 'item/commandExecution/requestApproval':
      case 'item/fileChange/requestApproval': {
        const decisions = Array.isArray(params?.availableDecisions) ? params.availableDecisions : []
        return { decision: decisions.includes('accept') ? 'accept' : 'decline' }
      }
      case 'item/permissions/requestApproval':
        return { permissions: {}, scope: 'turn' }
      case 'item/tool/requestUserInput':
        return { answers: {} }
      case 'mcpServer/elicitation/request':
        return { action: 'decline', content: null, _meta: null }
      default:
        throw new Error(`unsupported Codex request ${method}`)
    }
  }

  /** Consume one app-server notification. */
  handleNotification(method, params) {
    const active = this.active
    if (active === undefined || params?.threadId !== this.threadId) return
    if (method === 'item/completed') {
      if (active.turnId !== undefined && params.turnId !== active.turnId) return
      const item = params.item
      if (item?.type !== 'agentMessage' && item?.type !== 'agent_message') return
      if (typeof item.text !== 'string') return
      if (item.phase === 'final_answer') active.final = item.text
      else if (item.phase === 'partial_answer') active.partial = item.text
      else if (item.phase === null || item.phase === undefined) active.plain = item.text
      return
    }
    if (method !== 'turn/completed' || active.settled) return
    const turn = params?.turn
    if (active.turnId !== undefined && turn?.id !== undefined && turn.id !== active.turnId) return
    active.settled = true
    active.resolve(turn)
  }

  /** Retire the process. */
  dispose() {
    if (this.dead) return
    this.dead = true
    this.ready = false
    const rpc = this.rpc
    const child = this.child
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
