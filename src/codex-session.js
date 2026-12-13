/**
 * Long-lived Codex member over the app-server JSON-RPC protocol. One process
 * and one persisted thread per member; each turn starts on that thread, so the
 * conversation continues without `codex exec` restarting a thread each time.
 * @module dsh-harness-room/codex-session
 */
import { spawn } from 'node:child_process'
import { createLineRpc } from './jsonrpc.js'
import { memberEnvironment } from './member-env.js'
import { failureLogDetail, publicFailure } from './failure.js'

/** Client identity sent in the app-server handshake. */
const CLIENT_INFO = { name: 'dsh-harness-room', title: 'DSH Harness Room', version: '0.1.0' }

/** Fixed backend label used in public failures. */
const BACKEND = 'codex app-server'

/** Notifications buffered before the turn id is known. */
const MAX_BUFFERED_NOTIFICATIONS = 200

/**
 * Resolve one member permission into thread configuration and the approval
 * callback policy. Thread parameters and callbacks come from this one function
 * so they cannot disagree: only an explicit `approve-for-me` asks the server to
 * auto-review approvals, and only that mode accepts them.
 * @param {object} member - the room member.
 * @returns {{ thread: object, autoApprove: boolean }} one consistent policy.
 */
function codexPolicy(member) {
  const policy = member.adapter.permission
  if (policy === 'approve-for-me') {
    return {
      thread: { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandbox: 'workspace-write' },
      autoApprove: true,
    }
  }
  if (policy === 'read-only') {
    return { thread: { approvalPolicy: 'never', sandbox: 'read-only' }, autoApprove: false }
  }
  if (policy === 'danger-full-access') {
    return { thread: { approvalPolicy: 'never', sandbox: 'danger-full-access' }, autoApprove: false }
  }
  // Unset, unknown and `on-request` have no human approval entry point here:
  // keep the server from asking and let the sandbox alone decide.
  return { thread: { approvalPolicy: 'never', sandbox: 'workspace-write' }, autoApprove: false }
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
    this.closing = false
    this.generation = 0
    this.active = undefined
    this.policy = codexPolicy(member)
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
      throw publicFailure(BACKEND, '启动', error, { restage: true })
    } finally {
      this.starting = undefined
    }
  }

  /** Spawn `codex app-server`, initialize it, and start or resume the thread. */
  async start() {
    this.closing = false
    this.dead = false
    this.ready = false
    const generation = ++this.generation
    const child = spawn(this.member.adapter.command ?? 'codex', this.member.adapter.args ?? ['app-server'], {
      cwd: this.member.adapter.cwd,
      env: memberEnvironment(this.member),
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child = child
    // Keep a chatty server from blocking on a full stderr pipe without
    // retaining or logging its raw output.
    child.stderr.on('error', () => {})
    child.stderr.resume()
    child.on('error', () => {
      if (this.generation !== generation) return
      const failure = publicFailure(BACKEND, '执行', { kind: 'closed' })
      this.failActive(failure)
      this.rpc?.close(failure)
    })
    child.on('exit', () => {
      if (this.generation !== generation) return
      this.ready = false
      this.dead = true
      const failure = publicFailure(BACKEND, '执行', { kind: 'closed' })
      this.failActive(failure)
      this.rpc?.close(failure)
    })
    const rpc = createLineRpc({
      input: child.stdout,
      output: child.stdin,
      label: BACKEND,
      onRequest: (method, params) => this.handleRequest(method, params),
      onNotification: (method, params) => this.handleNotification(method, params),
      onClose: () => {
        this.ready = false
        if (this.generation !== generation) return
        // An explicit dispose already settled the turn with its own reason.
        if (this.closing) return
        this.failActive(publicFailure(BACKEND, '执行', { kind: 'closed' }))
        this.dispose()
      },
    })
    this.rpc = rpc
    await this.rpc.request('initialize', {
      clientInfo: CLIENT_INFO,
      capabilities: { experimentalApi: false, requestAttestation: false },
    }, { timeoutMs: 30_000 })
    this.rpc.notify('initialized')
    const permissions = this.policy.thread
    const model = this.member.adapter.model
    const selection = model === undefined ? {} : { model }
    let threadId
    let settings
    if (this.threadId !== undefined) {
      try {
        const resumed = await this.rpc.request('thread/resume', {
          threadId: this.threadId,
          cwd: this.member.adapter.cwd,
          excludeTurns: true,
          ...selection,
          ...permissions,
        }, { timeoutMs: 60_000 })
        threadId = resumed?.thread?.id ?? this.threadId
        settings = resumed
      } catch (error) {
        this.logger?.warn('harness-room: codex app-server member %s could not resume its thread: %s',
          this.member.id, failureLogDetail(error))
        this.threadId = undefined
      }
    }
    if (threadId === undefined) {
      const started = await this.rpc.request('thread/start', {
        cwd: this.member.adapter.cwd,
        ...selection,
        ...permissions,
      }, { timeoutMs: 60_000 })
      settings = started
      threadId = started?.thread?.id
      if (typeof threadId !== 'string' || threadId === '') {
        throw publicFailure(BACKEND, '启动', { kind: 'failed' })
      }
      this.threadId = threadId
      this.onSessionId(threadId)
    }
    this.selection = { model: settings?.model, reasoningEffort: settings?.reasoningEffort }
    this.ready = true
  }

  /**
   * Resolve one active turn once: either with its completed turn or with one
   * public failure. Every timeout, connection loss and notification goes
   * through this method, so a turn cannot settle twice.
   * @param {object} active - the active turn record.
   * @param {{ error?: Error, turn?: object }} [outcome] - the settlement.
   * @returns {boolean} whether this call settled the turn.
   */
  settleActive(active, outcome = {}) {
    if (active === undefined || active.settled) return false
    active.settled = true
    if (outcome.error !== undefined) {
      active.error = outcome.error
      active.reject(outcome.error)
    } else {
      active.resolve(outcome.turn)
    }
    return true
  }

  /** Fail the current turn, if one is waiting. */
  failActive(error) {
    if (this.active === undefined) return
    this.settleActive(this.active, { error })
  }

  /**
   * Consume one turn notification after the turn id is known.
   * @param {object} active - the active turn.
   * @param {string} method - notification method.
   * @param {object} params - notification parameters.
   */
  consumeNotification(active, method, params) {
    if (active.settled) return
    if (method === 'model/rerouted') {
      if (!active.turnId || params?.turnId !== active.turnId || typeof params.toModel !== 'string') return
      // Rerouting applies to this turn, not to the configured thread default.
      active.onModel?.({ model: params.toModel })
      return
    }
    if (method === 'item/completed') {
      if (active.turnId !== undefined && params?.turnId !== undefined && params.turnId !== active.turnId) return
      const item = params?.item
      if (item?.type !== 'agentMessage' && item?.type !== 'agent_message') return
      if (typeof item.text !== 'string') return
      if (item.phase === 'final_answer') active.final = item.text
      else if (item.phase === 'partial_answer') active.partial = item.text
      else if (item.phase === null || item.phase === undefined) active.plain = item.text
      return
    }
    if (method !== 'turn/completed') return
    const turn = params?.turn
    if (active.turnId !== undefined && turn?.id !== undefined && turn.id !== active.turnId) return
    this.settleActive(active, { turn })
  }

  /**
   * Consume notifications buffered before the turn/start response.
   * @param {object} active - the active turn.
   */
  drainNotifications(active) {
    const buffered = active.buffered.splice(0)
    for (const entry of buffered) {
      if (active.settled) break
      this.consumeNotification(active, entry.method, entry.params)
    }
  }

  /**
   * Run one turn on the member's thread.
   * @param {string} text - the prompt.
   * @param {number} timeoutMs - turn bound.
   * @param {Function} [_onDelta] - reserved for text streaming, as in AcpSession.
   * @param {Function} [onModel] - selected model and reasoning effort.
   * @returns {Promise<{ text: string }>} the reply.
   */
  async prompt(text, timeoutMs, _onDelta, onModel) {
    await this.ensure()
    onModel?.(this.selection)
    const active = {
      onModel,
      turnId: undefined,
      final: '',
      partial: '',
      plain: '',
      settled: false,
      error: undefined,
      buffered: [],
    }
    let resolveTurn
    let rejectTurn
    const completed = new Promise((resolve, reject) => {
      resolveTurn = resolve
      rejectTurn = reject
    })
    active.resolve = resolveTurn
    active.reject = rejectTurn
    // The deadline can reject this promise before turn/start settles. Keep
    // that rejection handled until the race below observes it.
    completed.catch(() => {})
    this.active = active
    const controller = new AbortController()
    const timeoutError = publicFailure(BACKEND, '执行', { kind: 'timeout' })
    const timer = setTimeout(() => {
      if (!this.settleActive(active, { error: timeoutError })) return
      controller.abort()
      if (active.turnId !== undefined) void this.interrupt(active)
    }, timeoutMs)
    timer.unref?.()
    try {
      const started = await this.rpc.request('turn/start', {
        threadId: this.threadId,
        input: [{ type: 'text', text, text_elements: [] }],
      }, { timeoutMs: Math.min(60_000, timeoutMs), signal: controller.signal })
      if (active.settled) throw active.error ?? publicFailure(BACKEND, '执行', { kind: 'failed' })
      active.turnId = started?.turn?.id
      this.drainNotifications(active)
      const turn = await completed
      const status = turn?.status
      if (status === 'completed') {
        const answer = selectAnswer(active).trim()
        if (answer === '') throw publicFailure(BACKEND, '执行', { kind: 'failed' })
        return { text: answer }
      }
      throw publicFailure(BACKEND, '执行', { kind: 'failed' })
    } catch (error) {
      const failure = publicFailure(BACKEND, '执行', active.error ?? error)
      this.logger?.warn('harness-room: codex app-server member %s failed: %s',
        this.member.id, failureLogDetail(failure))
      this.dispose()
      throw failure
    } finally {
      clearTimeout(timer)
      controller.abort()
      if (this.active === active) this.active = undefined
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
        const autoApprove = this.policy.autoApprove
        return { decision: autoApprove && decisions.includes('accept') ? 'accept' : 'decline' }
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
    if (!this.threadId || params?.threadId !== this.threadId) return
    const active = this.active
    if (method === 'thread/settings/updated' && params.threadSettings?.model) {
      const { model, effort } = params.threadSettings
      this.selection = { model, reasoningEffort: effort }
      if (active && !active.settled) active.onModel?.(this.selection)
      return
    }
    if (active === undefined || active.settled) return
    if (!['item/completed', 'turn/completed', 'model/rerouted'].includes(method)) return
    if (active.turnId === undefined) {
      if (active.buffered.length < MAX_BUFFERED_NOTIFICATIONS) {
        active.buffered.push({ method, params })
      }
      return
    }
    this.consumeNotification(active, method, params)
  }

  /** Retire the process. */
  dispose() {
    if (this.closing) return
    this.closing = true
    const failure = publicFailure(BACKEND, '执行', { kind: 'aborted' })
    this.failActive(failure)
    this.dead = true
    this.ready = false
    const rpc = this.rpc
    const child = this.child
    try {
      rpc?.close(failure)
    } catch {
      // Already closed.
    }
    try {
      child?.stdin.end()
    } catch {
      // The pipe is gone.
    }
    if (child !== undefined && child.exitCode === null) {
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {
          // Already exited.
        }
      }, 800)
      timer.unref?.()
    }
  }
}
