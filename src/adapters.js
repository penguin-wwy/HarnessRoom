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
import { publicFailure } from './failure.js'
import { memberEnvironment } from './member-env.js'

/** Prompt characters one member may receive. */
const PROMPT_CHARS = 20000

/** Bounded stdout kept from one CLI run. */
const STDOUT_BYTES = 8_000_000

/** Bounded stderr kept from one CLI run. */
const STDERR_BYTES = 2_000_000

/** Grace period between SIGTERM and SIGKILL for one cancelled CLI task. */
const PROCESS_GRACE_MS = 1000

/** Fixed collaboration rules every member prompt carries. */
const RULES = '规则：只回复与你相关的内容；要通知队友时写 @handle；回复保持简短；不要回复自己。'

/** Closing reminder placed after the current request. */
const REPLY_HINT = '请以你的角色直接回复（纯文本；要通知队友时写 @handle）。'

/**
 * Keep the beginning of one section within a character budget.
 * @param {string} text - the section text.
 * @param {number} limit - the character budget.
 * @param {string} [note] - marker appended when text is dropped.
 * @returns {string} at most `limit` characters.
 */
function clipHead(text, limit, note = '…（已截断）') {
  if (limit <= 0) return ''
  if (text.length <= limit) return text
  if (limit <= note.length) return text.slice(0, limit)
  return `${text.slice(0, limit - note.length)}${note}`
}

/**
 * Keep the newest end of one section within a character budget.
 * @param {string} text - the section text.
 * @param {number} limit - the character budget.
 * @param {string} [note] - marker prepended when text is dropped.
 * @returns {string} at most `limit` characters.
 */
function clipTail(text, limit, note = '…（更早消息省略）\n') {
  if (limit <= 0) return ''
  if (text.length <= limit) return text
  if (limit <= note.length) return text.slice(-limit)
  return `${note}${text.slice(-(limit - note.length))}`
}

/**
 * Render the roster within a character budget, dropping whole teammates first.
 * @param {{ handle: string, role: string }[]} roster - the other members.
 * @param {number} limit - the character budget.
 * @returns {string} the roster line, possibly empty.
 */
function rosterText(roster, limit) {
  if (roster.length === 0) return '当前没有其他队友。'
  const prefix = '队友：'
  const names = []
  let length = prefix.length
  for (const entry of roster) {
    const label = `@${entry.handle}${entry.role === '' ? '' : `（${entry.role}）`}`
    const addition = names.length === 0 ? label : `、${label}`
    if (length + addition.length > limit) break
    names.push(label)
    length += addition.length
  }
  if (names.length === 0) return ''
  const omitted = names.length < roster.length ? ` 等 ${roster.length} 名队友` : ''
  const line = `${prefix}${names.join('、')}`
  return line.length + omitted.length <= limit ? `${line}${omitted}` : line
}

/**
 * Render the room context as the prompt one member receives.
 * @param {object} context - the hub context.
 * @returns {string} the prompt.
 */
function promptText(context) {
  if (context.member !== undefined) return structuredPromptText(context)
  return legacyPromptText(context)
}

/**
 * Render the structured context the hub builds. Identity, fixed rules and the
 * complete current request are reserved before the role card, roster and
 * history are allowed to consume the rest of the budget.
 * @param {object} context - structured room context.
 * @returns {string} the prompt, never longer than {@link PROMPT_CHARS}.
 */
function structuredPromptText(context) {
  const roomLine = `[小队房间 #${context.room?.name ?? ''}]`
  const member = context.member
  const role = member.role === undefined || member.role === '' ? '' : `，角色：${member.role}`
  const identity = `你是 @${member.handle}（${member.name}${role}）。`
  const header = [roomLine, identity, RULES].join('\n')
  const requestPrefix = '\n\n最近的房间消息：\n'
  const suffix = `\n\n${REPLY_HINT}`
  const fixed = header.length + requestPrefix.length + suffix.length
  const maxRequest = Math.max(PROMPT_CHARS - fixed, 0)
  const rawRequest = String(context.request ?? '')
  const request = rawRequest === ''
    ? '（暂无）'
    : rawRequest.length <= maxRequest
      ? rawRequest
      : clipHead(rawRequest, maxRequest, '\n…（请求过长截断）')
  let remaining = Math.max(PROMPT_CHARS - fixed - request.length, 0)
  const blocks = []

  const brief = String(member.brief ?? '')
  if (brief !== '' && remaining > 2) {
    const text = clipHead(brief, Math.min(4000, remaining - 2))
    if (text !== '') {
      const block = `\n\n角色说明：\n${text}`
      blocks.push(block)
      remaining -= block.length
    }
  }

  const roster = Array.isArray(context.roster) ? context.roster : []
  if (roster.length > 0 && remaining > 2) {
    const text = rosterText(roster, remaining - 2)
    if (text !== '') {
      const block = `\n\n${text}`
      blocks.push(block)
      remaining -= block.length
    }
  }

  const history = String(context.history ?? '')
  let transcript = request
  if (history !== '' && remaining > 1) {
    const text = clipTail(history, remaining - 1)
    if (text !== '') transcript = `${text}\n${request}`
  }

  const prompt = `${header}${blocks.join('')}${requestPrefix}${transcript}${suffix}`
  // Every section was clipped against `remaining`; no blind final slice here.
  return prompt
}

/**
 * Render one legacy `head` / `transcript` context. Internal callers use the
 * structured form; this keeps direct adapter callers working.
 * @param {object} context - legacy room context.
 * @returns {string} the prompt.
 */
function legacyPromptText(context) {
  const roomLine = `[小队房间 #${context.room.name}]`
  const head = clipHead(String(context.head ?? ''), 4000, '\n…（角色信息截断）')
  const prefix = [roomLine, head, '', '最近的房间消息：'].join('\n')
  const suffix = `\n\n${RULES}\n${REPLY_HINT}`
  const available = Math.max(PROMPT_CHARS - prefix.length - suffix.length, 1000)
  let transcript = String(context.transcript ?? '')
  if (transcript.length > available) {
    transcript = clipTail(transcript, available)
  }
  const prompt = `${prefix}\n${transcript === '' ? '（暂无）' : transcript}${suffix}`
  return prompt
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

/**
 * Map a member permission onto a sandbox value accepted by `codex exec`.
 * Approval-only modes have no CLI equivalent; use the default sandbox.
 * @param {string | undefined} permission - the member permission.
 * @returns {string | undefined} the `-s` value, or undefined to omit it.
 */
function codexCliSandbox(permission) {
  if (permission === 'read-only' || permission === 'danger-full-access' || permission === 'workspace-write') {
    return permission
  }
  if (permission === 'on-request' || permission === 'approve-for-me') return 'workspace-write'
  return undefined
}

/** Join the text blocks of an assistant message. */
function textOf(content) {
  if (!Array.isArray(content)) return ''
  return content.filter(block => block?.type === 'text').map(block => block.text).join('')
}

/**
 * Send one signal to the process group a CLI task started. A detached child is
 * its own group leader on POSIX, so the group never includes the Host.
 * @param {object} record - the task record.
 * @param {NodeJS.Signals} signal - signal to send.
 * @param {object} logger - Host logger.
 */
function signalProcessTree(record, signal, logger) {
  if (record.groupGone) return
  if (process.platform === 'win32') {
    if (record.childExited) {
      record.groupGone = true
      return
    }
    if (record.taskkillSent === true) return
    record.taskkillSent = true
    try {
      const killer = spawn('taskkill', ['/pid', String(record.child.pid), '/T', '/F'], { stdio: 'ignore' })
      killer.on('error', (error) => {
        logger?.warn('harness-room: could not terminate CLI process tree: %s', String(error?.message ?? error))
      })
    } catch (error) {
      logger?.warn('harness-room: could not terminate CLI process tree: %s', String(error?.message ?? error))
    }
    return
  }
  if (record.detached && Number.isInteger(record.pgid) && record.pgid > 1 && record.pgid !== process.pid) {
    try {
      process.kill(-record.pgid, signal)
      return
    } catch (error) {
      if (error?.code === 'ESRCH') {
        record.groupGone = true
        return
      }
      logger?.warn('harness-room: could not signal CLI process group: %s', String(error?.message ?? error))
    }
  }
  if (record.childExited) return
  try {
    record.child.kill(signal)
  } catch (error) {
    if (error?.code !== 'ESRCH') {
      logger?.warn('harness-room: could not signal CLI process: %s', String(error?.message ?? error))
    }
  }
}

/**
 * Probe one process group without signalling it.
 * @param {object} record - the task record.
 * @returns {{ state: 'present'|'gone'|'error', error?: Error }} the probe result.
 */
function probeProcessGroup(record) {
  try {
    process.kill(-record.pgid, 0)
    return { state: 'present' }
  } catch (error) {
    if (error?.code === 'ESRCH') return { state: 'gone' }
    return { state: 'error', error }
  }
}

/** Delays between process-group liveness probes. */
const VERIFY_DELAYS = [200, 500, 1000]

/**
 * Confirm one process group is gone. This only probes; it never sends a signal.
 * A group that survives the retries, or a probe that cannot be trusted, is
 * marked unconfirmed and removed from the termination set.
 * @param {object} record - the task record.
 * @param {object} logger - Host logger.
 * @param {Map<object, object>} processes - live task records by child.
 * @param {{ probe?: Function, delays?: number[] }} [options] - test injection.
 */
export function verifyProcessTreeGone(record, logger, processes, options = {}) {
  if (record.groupGone || record.unconfirmed) {
    processes.delete(record.child)
    return
  }
  if (record.verifyTimer !== undefined) return
  if (process.platform === 'win32' || !record.detached
    || !Number.isInteger(record.pgid) || record.pgid <= 1) {
    if (record.childExited) {
      record.groupGone = true
      processes.delete(record.child)
    }
    return
  }
  const probe = options.probe ?? probeProcessGroup
  const delays = options.delays ?? VERIFY_DELAYS
  const finish = (confirmed) => {
    clearTimeout(record.verifyTimer)
    record.verifyTimer = undefined
    record.groupGone = confirmed
    record.unconfirmed = !confirmed
    record.cleanupFailed = !confirmed
    processes.delete(record.child)
  }
  const attempt = (index) => {
    const delay = delays[index]
    if (delay === undefined) {
      logger?.warn('harness-room: could not confirm CLI process group cleanup for member %s (pgid %s, last probe %s)',
        record.memberId, String(record.pgid), record.lastProbe ?? 'unknown')
      finish(false)
      return
    }
    record.verifyTimer = setTimeout(() => {
      record.verifyTimer = undefined
      const result = probe(record)
      record.lastProbe = result.state
      if (result.state === 'gone') {
        finish(true)
        return
      }
      if (result.state === 'error') {
        logger?.warn('harness-room: could not confirm CLI process group cleanup for member %s (pgid %s): %s',
          record.memberId, String(record.pgid), String(result.error?.message ?? result.error))
        finish(false)
        return
      }
      attempt(index + 1)
    }, delay)
    record.verifyTimer.unref?.()
  }
  attempt(0)
}

/**
 * Terminate one CLI task idempotently: SIGTERM first, SIGKILL after the grace
 * period. `immediate` is used for an already-expired timeout.
 * @param {object} record - the task record.
 * @param {{ immediate?: boolean, cancel?: boolean }} [options] - termination mode.
 * @param {object} logger - Host logger.
 * @param {Map<object, object>} processes - live task records by child.
 */
function terminateProcessTree(record, { immediate = false, cancel = true } = {}, logger, processes) {
  if (record.groupGone || record.unconfirmed) {
    processes.delete(record.child)
    return
  }
  if (cancel) record.cancelled = true
  if (record.terminating && !immediate) return
  record.terminating = true
  clearTimeout(record.verifyTimer)
  record.verifyTimer = undefined
  signalProcessTree(record, immediate ? 'SIGKILL' : 'SIGTERM', logger)
  if (immediate) {
    clearTimeout(record.forceTimer)
    record.forceTimer = undefined
    verifyProcessTreeGone(record, logger, processes)
    return
  }
  record.forceTimer = setTimeout(() => {
    record.forceTimer = undefined
    if (record.groupGone) {
      processes.delete(record.child)
      return
    }
    // The direct child may already have exited; the group can still contain
    // descendants that ignored SIGTERM, so keep targeting the group.
    signalProcessTree(record, 'SIGKILL', logger)
    verifyProcessTreeGone(record, logger, processes)
  }, PROCESS_GRACE_MS)
  record.forceTimer.unref?.()
}

/**
 * Spawn one CLI process in its own process group, capture bounded output, and
 * terminate the whole group on timeout or cancellation.
 * @param {{ command: string, args: string[], cwd: string, env: object,
 *   stdin?: string, timeoutMs: number }} spec - process input.
 * @param {Map<object, object>} processes - live task records by child.
 * @param {string} memberId - the member that owns this process.
 * @param {object} logger - Host logger.
 * @returns {Promise<{ code: number|null, stdout: string, stderr: string,
 *   timedOut: boolean, cancelled: boolean }>} the bounded result.
 */
function execProcess({ command, args, cwd, env, stdin, timeoutMs }, processes, memberId, logger) {
  return new Promise((resolve, reject) => {
    const detached = process.platform !== 'win32'
    let child
    try {
      child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached })
    } catch (error) {
      reject(error)
      return
    }
    const record = {
      child,
      memberId,
      detached,
      pgid: detached ? child.pid : undefined,
      childExited: false,
      groupGone: false,
      terminating: false,
      cancelled: false,
      cleanupFailed: false,
      unconfirmed: false,
      lastProbe: undefined,
      taskkillSent: false,
      forceTimer: undefined,
      verifyTimer: undefined,
    }
    processes.set(child, record)
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false
    const timer = setTimeout(() => {
      timedOut = true
      terminateProcessTree(record, { immediate: true, cancel: false }, logger, processes)
    }, timeoutMs)
    timer.unref?.()
    child.stdout.on('data', (chunk) => {
      if (stdout.length < STDOUT_BYTES) stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < STDERR_BYTES) stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(record.forceTimer)
      clearTimeout(record.verifyTimer)
      record.verifyTimer = undefined
      record.childExited = true
      record.groupGone = true
      processes.delete(child)
      reject(error)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      record.childExited = true
      // A cancelled task may still have group members that ignored SIGTERM.
      // Keep its record and force timer until the group is confirmed gone.
      if (!record.terminating || record.groupGone || !record.detached) {
        clearTimeout(record.forceTimer)
        clearTimeout(record.verifyTimer)
        record.verifyTimer = undefined
        processes.delete(child)
      }
      resolve({ code, stdout, stderr, timedOut, cancelled: record.cancelled })
    })
    if (typeof stdin === 'string') child.stdin.end(stdin)
    else child.stdin.end()
  })
}

/** Public failure reason for one CLI run; raw output never enters this text. */
function failure(kind, result) {
  if (result.timedOut) return `${kind} 超时`
  if (result.code === null) return `${kind} 失败（信号退出）`
  return `${kind} 失败（退出码 ${result.code}）`
}

/**
 * Reject a CLI turn that was cancelled, timed out, or exited non-zero before
 * any of its output can be treated as an answer.
 * @param {string} kind - backend name for the error text.
 * @param {{ code: number|null, timedOut: boolean, cancelled: boolean }} result - process result.
 * @param {object} logger - Host logger.
 * @param {string} memberId - the member that owns this task.
 */
function assertCliSuccess(kind, result, logger, memberId) {
  if (result.cancelled) throw new Error('member was removed')
  if (result.timedOut || result.code !== 0) {
    const message = failure(kind, result)
    logger?.warn('harness-room: CLI %s for member %s failed: %s', kind, memberId, message)
    throw new Error(message)
  }
}

/**
 * Create the adapter registry the hub calls.
 * @param {{ ctx: object, logger: object }} deps - Host dependencies.
 * @returns {{ run: Function, dispose: Function }} the registry.
 */
export function createAdapters({ ctx, logger }) {
  /** DSH agent handles this plugin created, by session id. */
  const dshHandles = new Map()
  /** DSH session id selected for one member id. */
  const dshMemberSessions = new Map()
  /** DSH tasks that are starting or running, by member id. */
  const dshTasks = new Map()
  /** The turn currently awaited per DSH session id. */
  const pendingTurns = new Map()
  /** Running CLI tasks, for member and unload cleanup. */
  const processes = new Map()
  /** Long-lived ACP sessions by member id. */
  const acpSessions = new Map()
  /** Long-lived Codex app-server sessions by member id. */
  const codexSessions = new Map()

  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    const pending = pendingTurns.get(agent.session.id)
    if (pending === undefined) return
    if (frame?.type === 'start') {
      const turn = Number(frame.turn)
      const step = Number(frame.step)
      const revision = Number(frame.revision)
      if (!Number.isInteger(turn) || turn <= pending.afterTurn) return
      if (!Number.isInteger(step) || step <= 0) return
      if (!Number.isInteger(revision) || revision <= 0) return
      if (typeof frame.attemptId !== 'string' || frame.attemptId === '') return
      // A later turn, an earlier step, a duplicate start of the running attempt
      // and a regressing revision all describe an event that is not the request
      // this task is waiting for.
      if (pending.turn !== undefined && turn !== pending.turn) return
      if (pending.step !== undefined && step < pending.step) return
      if (pending.attemptId !== undefined && !pending.ended && step === pending.step) return
      if (pending.revision !== undefined && revision <= pending.revision) return
      if (pending.draft !== '' && pending.draft !== pending.committed) {
        pending.onReplace?.(pending.committed)
      }
      pending.turn = turn
      pending.step = step
      pending.attemptId = frame.attemptId
      pending.revision = revision
      pending.draft = ''
      pending.ended = false
      pending.replaceNextChunk = true
      return
    }
    if (frame?.type === 'chunk') {
      if (pending.ended) return
      if (typeof frame.attemptId !== 'string' || frame.attemptId === ''
        || frame.attemptId !== pending.attemptId) return
      const revision = Number(frame.revision)
      // DSH increments the revision for every frame of one attempt, so a chunk
      // only has to be newer than the last accepted frame, not equal to start.
      if (!Number.isInteger(revision) || revision <= pending.revision) return
      if (frame.chunk?.type !== 'text-delta' || typeof frame.chunk.text !== 'string') return
      if (frame.chunk.text === '') return
      pending.revision = revision
      if (pending.replaceNextChunk) {
        // The first text of a new step replaces the previous step's preview
        // instead of being appended to it.
        pending.replaceNextChunk = false
        pending.draft = frame.chunk.text
        if (typeof pending.onReplace === 'function') {
          pending.onReplace(pending.draft)
        } else {
          pending.onDelta?.(pending.draft)
        }
      } else {
        pending.draft += frame.chunk.text
        pending.onDelta?.(frame.chunk.text)
      }
      return
    }
    if (frame?.type !== 'end') return
    if (typeof frame.attemptId !== 'string' || frame.attemptId === ''
      || frame.attemptId !== pending.attemptId) return
    const revision = Number(frame.revision)
    if (!Number.isInteger(revision) || revision <= pending.revision) return
    if (pending.ended) return
    pending.revision = revision
    pending.ended = true
    const committed = frame.outcome?.kind === 'committed' && frame.outcome?.eventType === 'assistant/message'
    if (committed) {
      if (pending.draft !== '') pending.committed = pending.draft
    } else {
      pending.onReplace?.(pending.committed)
    }
    pending.draft = ''
    pending.replaceNextChunk = false
  })
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'turn/end') return
    const pending = pendingTurns.get(session.id)
    if (pending === undefined) return
    const turn = Number(event.data?.turn)
    if (Number.isFinite(turn)) {
      if (turn <= pending.afterTurn) return
      if (pending.turn !== undefined && turn !== pending.turn) return
      if (pending.turn === undefined) pending.turn = turn
    }
    pendingTurns.delete(session.id)
    const reason = event.data?.reason
    if (reason?.kind !== undefined && reason.kind !== 'completed') {
      pending.error = reason.kind === 'error'
        ? String(reason.error?.message ?? 'turn failed')
        : `turn ended with ${String(reason.kind)}`
    }
    pending.resolve()
  })
  ctx.on('agent/error', ({ agent, turn: errorTurn, error }) => {
    const pending = pendingTurns.get(agent.session.id)
    if (pending === undefined) return
    const turn = Number(errorTurn)
    if (Number.isFinite(turn)) {
      if (turn <= pending.afterTurn) return
      if (pending.turn !== undefined && turn !== pending.turn) return
    }
    pending.error = String(error?.message ?? error)
  })
  ctx.on('agent/disposed', ({ agent }) => {
    const pending = pendingTurns.get(agent.session.id)
    if (pending === undefined) return
    pendingTurns.delete(agent.session.id)
    pending.error = 'DSH member was disposed'
    pending.resolve()
  })

  /** Highest turn the session has recorded so far. */
  function latestTurn(session) {
    const events = typeof session.snapshotEvents === 'function'
      ? session.snapshotEvents()
      : session.events ?? []
    let turn = 0
    for (const event of events) {
      if (event?.type !== 'turn/start' && event?.type !== 'turn/end') continue
      const value = Number(event.data?.turn)
      if (Number.isFinite(value) && value > turn) turn = value
    }
    return turn
  }

  /**
   * Last assistant text written by this run, as a fallback for quiet streams.
   * Only events recorded after the run started and after its turn are read.
   */
  function lastAssistantText(agent, fromIndex = 0, afterTurn = 0, targetTurn) {
    const events = typeof agent.session.snapshotEvents === 'function'
      ? agent.session.snapshotEvents()
      : agent.session.events ?? []
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]
      if (index < fromIndex) break
      if (event?.type !== 'assistant/message') continue
      const turn = Number(event.data?.turn)
      if (Number.isFinite(turn) && turn <= afterTurn) continue
      if (targetTurn !== undefined && Number.isFinite(turn) && turn !== targetTurn) continue
      const text = textOf(event.data?.message?.content).trim()
      if (text !== '') return text
    }
    return ''
  }

  /**
   * Release one DSH agent handle without letting a synchronous throw or an
   * asynchronous rejection escape.
   * @param {object} handle - the host handle.
   */
  function releaseDshHandle(handle) {
    if (handle === undefined) return
    try {
      const released = handle.dispose?.()
      if (released !== undefined && typeof released.then === 'function') {
        released.catch((error) => {
          logger?.warn('harness-room: could not dispose DSH handle: %s', String(error?.message ?? error))
        })
      }
    } catch (error) {
      logger?.warn('harness-room: could not dispose DSH handle: %s', String(error?.message ?? error))
    }
  }

  /**
   * Cancel one DSH task before or during its turn. A handle that is still being
   * created is released by {@link ensureDshAgent} when it appears.
   * @param {object} task - the task record.
   * @param {string} reason - error text returned to the caller.
   */
  function cancelDshTask(task, reason) {
    if (task.cancelled) return
    task.cancelled = true
    task.error = reason
    const sessionId = task.sessionId ?? dshMemberSessions.get(task.memberId)
    if (sessionId !== undefined) {
      const pending = pendingTurns.get(sessionId)
      if (pending !== undefined) {
        pendingTurns.delete(sessionId)
        if (pending.error === null) pending.error = reason
        pending.resolve()
      }
    }
    const handle = task.handle
    task.handle = undefined
    if (handle === undefined) return
    if (sessionId !== undefined && dshHandles.get(sessionId) === handle) dshHandles.delete(sessionId)
    releaseDshHandle(handle)
  }

  /**
   * Cancel the task currently owned by one member, if any.
   * @param {string} memberId - member id.
   * @param {string} reason - error text returned to the caller.
   */
  function cancelDshMemberTask(memberId, reason) {
    const task = dshTasks.get(memberId)
    if (task === undefined) return
    dshTasks.delete(memberId)
    cancelDshTask(task, reason)
  }

  /**
   * Ensure one DSH member has a live agent.
   * @param {object} member - the room member.
   * @param {object} task - the run task that owns this creation.
   * @returns {Promise<object>} the live Agent.
   */
  async function ensureDshAgent(member, task) {
    const agents = ctx.get('agents')
    if (agents === undefined) throw new Error('this deployment has no agent registry (ctx.agents)')
    const presets = ctx.get('agentPresets')
    const sessionId = member.adapter.sessionId ?? dshSessionId(member.roomId, member.id)
    task.sessionId = sessionId
    const live = agents.get(sessionId)
    if (live !== undefined) {
      if (task.cancelled) throw new Error(task.error)
      dshMemberSessions.set(member.id, sessionId)
      return live
    }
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
    if (task.cancelled) throw new Error(task.error)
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
    if (task.cancelled) {
      try {
        await handle.dispose?.()
      } catch (error) {
        logger?.warn('harness-room: could not dispose a cancelled DSH handle: %s', String(error?.message ?? error))
      }
      throw new Error(task.error)
    }
    task.handle = handle
    dshHandles.set(sessionId, handle)
    dshMemberSessions.set(member.id, sessionId)
    member.adapter.sessionId = sessionId
    return handle.agent
  }

  /**
   * Run one DSH member turn.
   * @param {object} spec - room, member and context.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runDsh({ member, context, onDelta, onReplace, onModel }) {
    const task = {
      memberId: member.id,
      cancelled: false,
      error: null,
      sessionId: undefined,
      handle: undefined,
    }
    const previous = dshTasks.get(member.id)
    if (previous !== undefined) cancelDshTask(previous, 'DSH task superseded')
    dshTasks.set(member.id, task)
    let agent
    let timer
    try {
      agent = await ensureDshAgent(member, task)
      if (task.cancelled) throw new Error(task.error)
      const selection = agent.model?.current?.() ?? agent.options
      onModel?.({ model: selection?.model, reasoningEffort: selection?.reasoningEffort })
      const snapshot = typeof agent.session.snapshotEvents === 'function'
        ? agent.session.snapshotEvents()
        : agent.session.events ?? []
      const eventStart = snapshot.length
      const afterTurn = latestTurn(agent.session)
      const pending = {
        committed: '',
        draft: '',
        ended: false,
        replaceNextChunk: false,
        error: null,
        resolve: () => {},
        onDelta,
        onReplace,
        afterTurn,
        turn: undefined,
        step: undefined,
        attemptId: undefined,
        revision: undefined,
      }
      const done = new Promise((resolve) => { pending.resolve = resolve })
      pendingTurns.set(agent.session.id, pending)
      const timeoutMs = member.adapter.timeoutMs
      timer = setTimeout(() => {
        if (pendingTurns.get(agent.session.id) === pending) {
          pendingTurns.delete(agent.session.id)
          pending.error = 'DSH member timed out'
          try {
            agent.cancel?.({ kind: 'user' })
          } catch {
            // The agent is already gone.
          }
          pending.resolve()
        }
      }, timeoutMs)
      timer.unref?.()
      if (task.cancelled) throw new Error(task.error)
      agent.followup(userMessage(promptText(context), context))
      await done
      if (task.cancelled) throw new Error(task.error)
      if (pending.error !== null) throw new Error(pending.error)
      const text = (pending.committed.trim() !== ''
        ? pending.committed
        : lastAssistantText(agent, eventStart, afterTurn, pending.turn)).trim()
      return { text, sessionId: agent.session.id }
    } finally {
      clearTimeout(timer)
      if (agent !== undefined) pendingTurns.delete(agent.session.id)
      if (dshTasks.get(member.id) === task) dshTasks.delete(member.id)
    }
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
      const args = ['exec']
      if (member.adapter.model !== undefined) args.push('-m', member.adapter.model)
      const sandbox = codexCliSandbox(member.adapter.permission)
      if (sandbox !== undefined) args.push('-s', sandbox)
      args.push('--skip-git-repo-check', '--json', '-o', outFile)
      if (member.adapter.sessionId !== undefined) args.push('resume', member.adapter.sessionId)
      args.push('-')
      const result = await execProcess({
        command: member.adapter.command ?? 'codex',
        args: [...(member.adapter.args ?? []), ...args],
        cwd: member.adapter.cwd,
        env: memberEnvironment(member),
        stdin: prompt,
        timeoutMs: member.adapter.timeoutMs,
      }, processes, member.id, logger)
      assertCliSuccess('codex', result, logger, member.id)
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
      args: [...(member.adapter.args ?? []), ...args],
      cwd: member.adapter.cwd,
      env: memberEnvironment(member),
      timeoutMs: member.adapter.timeoutMs,
    }, processes, member.id, logger)
    assertCliSuccess('kimi', result, logger, member.id)
    const events = jsonLines(result.stdout)
    const hint = events.find(event => event?.type === 'session.resume_hint')
    let text = ''
    for (const event of events) {
      if (event?.role === 'assistant' && typeof event.content === 'string' && !event.tool_calls) text = event.content
    }
    if (text === '') {
      text = result.stdout.split('\n')
        .map(line => line.trim())
        .filter(line => line !== '' && !line.startsWith('{'))
        .map(line => line.replace(/^•\s*/, '').trim())
        .filter(line => line !== '')
        .filter(line => !/^(session|usage|tokens?|thinking|tool|progress)\b/i.test(line))
        .join('\n')
        .trim()
    }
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
      args: [...(member.adapter.args ?? []), ...args],
      cwd: member.adapter.cwd,
      env: memberEnvironment(member),
      stdin: prompt,
      timeoutMs: member.adapter.timeoutMs,
    }, processes, member.id, logger)
    assertCliSuccess('mcode', result, logger, member.id)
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
    return { text, sessionId: typeof parsed?.sessionId === 'string' ? parsed.sessionId : member.adapter.sessionId ?? '' }
  }

  /**
   * Run one turn over a long-lived ACP process.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runAcp(member, prompt, onDelta, onModel) {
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
      const result = await session.prompt(prompt, member.adapter.timeoutMs, onDelta, onModel)
      const stopReason = result?.stopReason
      const status = stopReason === undefined || stopReason === 'end_turn'
        ? 'ok'
        : stopReason === 'cancelled'
          ? 'cancelled'
          : stopReason === 'max_tokens'
            ? 'truncated'
            : stopReason === 'max_turn_requests'
              ? 'limited'
              : stopReason === 'refusal'
                ? 'refused'
                : undefined
      if (status === undefined) {
        throw publicFailure(`${member.adapter.kind} ACP`, '执行', { kind: 'failed' })
      }
      return {
        status,
        stopReason,
        text: status === 'cancelled' ? '' : result.text,
        sessionId: session.sessionId ?? member.adapter.sessionId ?? '',
      }
    } catch (error) {
      if (session.dead) acpSessions.delete(member.id)
      throw publicFailure(`${member.adapter.kind} ACP`, '执行', error)
    }
  }

  /**
   * Run one turn over a long-lived Codex app-server process.
   * @param {object} member - the room member.
   * @param {string} prompt - the turn prompt.
   * @returns {Promise<{ text: string, sessionId: string }>} the reply.
   */
  async function runCodexApp(member, prompt, onModel) {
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
      const result = await session.prompt(prompt, member.adapter.timeoutMs, undefined, onModel)
      return { text: result.text, sessionId: session.threadId ?? '' }
    } catch (error) {
      if (session.dead) codexSessions.delete(member.id)
      throw publicFailure('codex app-server', '执行', error)
    }
  }

  return {
    /** Render one hub context as the prompt a backend receives. */
    prompt: promptText,
    /**
     * Run one member turn with the adapter its definition selects.
     *
     * `onDelta` receives every accepted text block in order. Without
     * `onReplace` a caller cannot retract text from an earlier step or a failed
     * attempt. When `onReplace` is present, the first block of each step is
     * delivered through it and later blocks through `onDelta`, so the preview
     * can be replaced without appending the first block twice. The final answer
     * is always the `run()` return value.
     * @param {{ room: object, member: object, context: object,
     *   onDelta?: (text: string) => void,
     *   onReplace?: (text: string) => void, onModel?: Function }} spec - turn input and preview callbacks.
     * @returns {Promise<{ text: string, sessionId: string }>} the reply.
     */
    async run({ member, context, onDelta, onReplace, onModel }) {
      const prompt = promptText(context)
      const kind = member.adapter.kind
      if (kind === 'dsh') return runDsh({ member, context, onDelta, onReplace, onModel })
      if (kind === 'codex') {
        return member.adapter.transport === 'app-server'
          ? runCodexApp(member, prompt, onModel)
          : runCodex(member, prompt)
      }
      if (kind === 'kimi' || kind === 'mcode') {
        if (member.adapter.transport === 'acp') return runAcp(member, prompt, onDelta, onModel)
        return kind === 'kimi' ? runKimi(member, prompt) : runMc(member, prompt)
      }
      throw new Error(`unknown member kind ${kind}`)
    },
    /**
     * Retire the long-lived session of one removed member.
     * @param {string} memberId - the member id.
     */
    disposeMember(memberId) {
      cancelDshMemberTask(memberId, 'DSH member was disposed')
      for (const record of processes.values()) {
        if (record.memberId === memberId) terminateProcessTree(record, { cancel: true }, logger, processes)
      }
      const dshSession = dshMemberSessions.get(memberId)
      if (dshSession !== undefined) {
        dshMemberSessions.delete(memberId)
        const handle = dshHandles.get(dshSession)
        dshHandles.delete(dshSession)
        releaseDshHandle(handle)
      }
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
    /** Kill every CLI process tree this plugin started. */
    dispose() {
      for (const memberId of [...dshTasks.keys()]) {
        cancelDshMemberTask(memberId, 'harness-room was unloaded')
      }
      for (const handle of dshHandles.values()) {
        releaseDshHandle(handle)
      }
      dshHandles.clear()
      dshMemberSessions.clear()
      for (const session of acpSessions.values()) session.dispose()
      acpSessions.clear()
      for (const session of codexSessions.values()) session.dispose()
      codexSessions.clear()
      for (const record of processes.values()) {
        terminateProcessTree(record, { immediate: true, cancel: true }, logger, processes)
      }
    },
  }
}
