import { realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { forkPoint, isAgyFork, threadId as codexThreadId, type ForkFailure, type ForkOperation, type ForkPoint, type ForkResult } from '../../contracts/fork.js'
import { effortId, publicChoice } from '../../contracts/models.js'
import type { PermissionMismatch } from '../../contracts/permissions.js'
import { fields, RpcPeer, type Fields } from '../transport/json-rpc.js'
import { unixWebSocket } from '../transport/unix-websocket.js'
import { SessionError } from '../server/session.js'
import { codexModelId } from './codex-model.js'

type Create = Extract<ForkOperation, { action: 'create' }>
type Held = { rpc: RpcPeer; id: string; request: Create; timer: NodeJS.Timeout }
class Failure extends Error {
  constructor(readonly code: ForkFailure) { super(code) }
}

async function sameDirectory(expected: string, path: unknown) {
  if (typeof path !== 'string' || !isAbsolute(path) || !isAbsolute(expected)) throw new Failure('fork-workspace')
  const [left, right] = await Promise.all([realpath(expected), realpath(path)])
    .catch(() => { throw new Failure('fork-workspace') })
  if (left !== right) throw new Failure('fork-workspace')
}

/** Neither read subscribes to the source. Never return a preview, title, path or message body. */
async function sourceMetadata(rpc: RpcPeer, threadId: string, cwd: string, signal: AbortSignal) {
  const list = await rpc.request('thread/list', {
    includedThreadIds: [threadId], currentAccountOnly: true, archived: false, limit: 1,
    sourceKinds: ['cli', 'vscode', 'exec', 'appServer'], modelProviders: [],
  }, { signal })
  if (!Array.isArray(list.data) || list.data.length !== 1 || fields(list.data[0]).id !== threadId) {
    throw new Failure('fork-not-found')
  }
  const { thread } = await rpc.request('thread/read', { threadId, includeTurns: false }, { signal })
  const t = fields(thread)
  if (t.id !== threadId || t.ephemeral !== false || t.parentThreadId || t.originator === 'agent-room') {
    throw new Failure('fork-not-found')
  }
  await sameDirectory(cwd, t.cwd)
  const state = fields(t.status).type
  if (state !== 'idle' && state !== 'active' && state !== 'notLoaded') throw new Failure('fork-unavailable')
  const provider = publicChoice(t.modelProvider)?.id
  if (!provider) throw new Failure('fork-provider')
  const model = publicChoice(t.model)?.id
  const effort = effortId.safeParse(t.reasoningEffort)
  return { threadId, provider, model, reasoningEffort: effort.success ? effort.data : undefined, active: state === 'active' }
}

async function lastCompleted(rpc: RpcPeer, threadId: string, signal: AbortSignal, headOnly = false) {
  let cursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const result = await rpc.request('thread/turns/list', {
      threadId, limit: headOnly ? 1 : 30, sortDirection: 'desc', itemsView: 'notLoaded', cursor,
    }, { signal })
    if (!Array.isArray(result.data)) throw new Failure('fork-unavailable')
    for (const row of result.data) {
      const turn = fields(row)
      if (turn.status === 'completed') {
        if (typeof turn.id !== 'string' || !turn.id || turn.id.length > 256 ||
          typeof turn.completedAt !== 'number' || !Number.isSafeInteger(turn.completedAt * 1000) ||
          turn.completedAt <= 0) throw new Failure('fork-unavailable')
        return { turnId: turn.id, completedAt: turn.completedAt * 1000 }
      }
      if (headOnly) throw new Failure('fork-changed')
    }
    if (headOnly || typeof result.nextCursor !== 'string' || !result.nextCursor || result.nextCursor === cursor) break
    cursor = result.nextCursor
  }
  throw new Failure(headOnly ? 'fork-changed' : 'fork-no-turn')
}

async function checkCut(rpc: RpcPeer, target: string, point: ForkPoint, signal: AbortSignal) {
  const head = await lastCompleted(rpc, target, signal, true)
  if (head.turnId !== point.turnId || head.completedAt !== point.completedAt) throw new Failure('fork-changed')
}

/** Hold only the newly forked connection until its ID has been saved by the Host.
 * There is deliberately no way to initialize an arbitrary thread ID. */
export class CodexForks {
  private readonly lifetime = new AbortController()
  private readonly held = new Map<string, Held>()
  private readonly creating = new Set<string>()

  constructor(
    private readonly path: string,
    private readonly connect: (rpc: RpcPeer, signal: AbortSignal) => Promise<void>,
    private readonly verify: (policy: PermissionMismatch['expected'], raw: Fields) => void,
  ) {}

  private take(previewId: string) {
    const entry = this.held.get(previewId)
    if (entry) {
      this.held.delete(previewId)
      clearTimeout(entry.timer)
    }
    return entry
  }

  async dispose() {
    this.lifetime.abort()
    await Promise.allSettled([...this.held.keys()].map(key => this.take(key)!.rpc.close()))
  }

  async run(op: ForkOperation): Promise<ForkResult> {
    if (isAgyFork(op)) return { type: 'failed', code: 'fork-unavailable' }
    if (op.action === 'create') {
      if (this.creating.has(op.previewId) || this.held.has(op.previewId) ||
          this.creating.size + this.held.size >= 16) return { type: 'failed', code: 'fork-unavailable' }
      this.creating.add(op.previewId)
    }
    const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(25_000)])
    let rpc: RpcPeer | undefined
    let writing = false
    try {
      if (op.action === 'release' || op.action === 'initialize') {
        const entry = this.take(op.previewId)
        rpc = entry?.rpc
        if (op.action === 'release') return { type: 'done' }
        if (!entry || !rpc || op.target !== entry.id) throw new Failure('fork-expired')
        const { thread } = await rpc.request('thread/read', { threadId: entry.id, includeTurns: false }, { signal })
        const live = fields(thread)
        if (live.id !== entry.id || live.forkedFromId !== entry.request.point.threadId ||
            fields(live.status).type !== 'idle') throw new Failure('fork-changed')
        await sameDirectory(entry.request.cwd, live.cwd)
        await checkCut(rpc, entry.id, entry.request.point, signal)
        writing = true
        await rpc.request('thread/inject_items', {
          threadId: entry.id,
          items: [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: op.instructions }] }],
        }, { signal })
        return { type: 'done' }
      }
      rpc = new RpcPeer(await unixWebSocket(this.path, signal), false)
      await this.connect(rpc, signal)
      if (op.action === 'preview') {
        const meta = await sourceMetadata(rpc, op.threadId, op.cwd, signal)
        const cut = await lastCompleted(rpc, op.threadId, signal)
        return { type: 'preview', point: forkPoint.parse({ ...meta, ...cut }) }
      }
      const { point, cwd, sandbox, approvalPolicy } = op
      const source = await sourceMetadata(rpc, point.threadId, cwd, signal)
      if (source.provider !== point.provider) throw new Failure('fork-provider')
      const model = await codexModelId(rpc, op.model ?? point.model, signal, point.provider)
      const effort = op.effort ?? (model === point.model ? point.reasoningEffort : undefined)
      const config = {
        ...(op.input && { 'features.default_mode_request_user_input': true }),
        ...(effort && { model_reasoning_effort: effort }),
      }
      writing = true
      const fork = await rpc.request('thread/fork', {
        threadId: point.threadId, lastTurnId: point.turnId, excludeTurns: true,
        model, modelProvider: point.provider, cwd, sandbox, approvalPolicy, config,
      }, { signal })
      const thread = fields(fork.thread)
      const target = codexThreadId.parse(thread.id)
      if (target === point.threadId || thread.forkedFromId !== point.threadId ||
          thread.ephemeral !== false || fields(thread.status).type !== 'idle') throw new Failure('fork-changed')
      await sameDirectory(cwd, fork.cwd)
      await sameDirectory(cwd, thread.cwd)
      if (fork.modelProvider !== point.provider || thread.modelProvider !== point.provider) throw new Failure('fork-provider')
      try { this.verify({ sandbox, approvalPolicy }, fork) } catch { throw new Failure('fork-permissions') }
      await checkCut(rpc, target, point, signal)
      signal.throwIfAborted()
      const timer = setTimeout(() => { void this.take(op.previewId)?.rpc.close().catch(() => {}) }, 60_000)
      timer.unref()
      this.held.set(op.previewId, { rpc, id: target, request: op, timer })
      rpc = undefined
      return { type: 'created', target }
    } catch (cause) {
      if (cause instanceof Failure) return { type: 'failed', code: cause.code }
      if (writing) return { type: 'failed', code: 'fork-uncertain' }
      return { type: 'failed', code: cause instanceof SessionError && cause.code === 'rejected'
        ? 'fork-not-found' : 'fork-unavailable' }
    } finally {
      if (op.action === 'create') this.creating.delete(op.previewId)
      await rpc?.close().catch(() => {})
    }
  }
}
