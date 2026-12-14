/**
 * Room application service: every command and query runs with the caller's identity.
 * v2 rooms go through the Runtime's own application; v1 rooms use the legacy store and hub.
 */
import type { RoomCaller } from '../../../vendor/agent-room-runtime/index.js'
import { refusal } from './errors.js'
import { memberView, type SegmentInput } from './http.js'
import { HOST_CALLER, type Runtime } from './runtime.js'

export type Caller = RoomCaller

export class Refusal extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

export interface LegacyMember {
  id: string
  roomId: string
  handle: string
  name: string
  role: string
  adapter: { kind: string; transport?: string; sessionId?: string; [key: string]: unknown }
}

export interface LegacyMessage {
  id: string
  seq: number
  from: { kind: string; id?: string; [key: string]: unknown }
  text: string
  [key: string]: unknown
}

export interface LegacyRooms {
  listRooms(): Array<{ id: string; name: string }>
  getRoom(roomId: string): { id: string; name: string; policy?: string } | undefined
  createRoom(spec: { name: string; cwd?: string; policy?: string }): { id: string; name: string }
  members(roomId: string): LegacyMember[]
  findMember(roomId: string, reference: string): LegacyMember | undefined
  addMember(roomId: string, spec: Record<string, unknown>): LegacyMember
  messages(roomId: string, since: number): LegacyMessage[]
  post(input: { roomId: string; from: Record<string, unknown>; text: string }): { id: string; seq: number }
  removeMember(roomId: string, reference: string): boolean
  subscribe(roomId: string, listener: (event: unknown) => void): () => void
}

export interface ToolExec {
  agent?: { session?: { id?: unknown } } | unknown
  signal?: AbortSignal
  callId?: string
  rootCallId?: string
}

const HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/
const SENSITIVE = ['home', 'command', 'env', 'args', 'timeoutMs', 'profileRef', 'bindingKey', 'sessionId', 'firstTurnPending'] as const

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/**
 * The caller's identity comes from the host binding table, never from the request arguments.
 * A call without an agent is the trusted host; an agent whose session is unknown is refused.
 */
export function resolveCaller(exec: ToolExec | undefined, runtime: Runtime): RoomCaller {
  if (exec === undefined || exec.agent === undefined || exec.agent === null) return HOST_CALLER
  const sessionId = fields(fields(exec.agent).session).id
  if (typeof sessionId !== 'string' || sessionId === '') return { kind: 'unknown' }
  return runtime.application.callerFor(sessionId)
}

/** v1 rooms keep their own session bindings; the Runtime only knows v2 members. */
function legacyCaller(exec: ToolExec | undefined, legacy: LegacyRooms): RoomCaller {
  if (exec === undefined || exec.agent === undefined || exec.agent === null) return HOST_CALLER
  const sessionId = fields(fields(exec.agent).session).id
  if (typeof sessionId !== 'string' || sessionId === '') return { kind: 'unknown' }
  for (const room of legacy.listRooms()) {
    const member = legacy.members(room.id).find(entry => entry.adapter.sessionId === sessionId)
    if (member !== undefined) return { kind: 'member', roomId: room.id, memberId: member.id }
  }
  return { kind: 'external-agent' }
}

function stripLabels(message: LegacyMessage): Record<string, unknown> {
  const view = { ...message } as Record<string, unknown>
  const from = { ...fields(message.from) }
  delete from.modelInfo
  delete view.modelInfo
  view.from = from
  return view
}

function fromRoom(cause: unknown): Refusal {
  const safe = refusal(cause)
  return new Refusal(safe.code, safe.message)
}

export class RoomApplication {
  private readonly waiters = new Set<(messages: Array<Record<string, unknown>>) => void>()
  private closed = false

  constructor(private readonly deps: { legacy: LegacyRooms; runtime: Runtime }) {}

  /** Stop every wait; used when the plugin unloads. */
  close(): void {
    this.closed = true
    for (const stop of [...this.waiters]) stop([])
    this.waiters.clear()
  }

  private isV2(roomId: string): boolean {
    return this.deps.runtime.rooms.protocolOf(roomId) === 2
  }

  /** The caller is resolved against the room's own protocol: v2 members through the Runtime. */
  private callerFor(exec: ToolExec | undefined, roomId: string): RoomCaller {
    return this.isV2(roomId) ? resolveCaller(exec, this.deps.runtime) : legacyCaller(exec, this.deps.legacy)
  }

  private admin(caller: RoomCaller): void {
    if (caller.kind !== 'human') throw new Refusal('forbidden', 'only the room administrator may change rooms and members')
  }

  private async v2<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run()
    } catch (error) {
      throw fromRoom(error)
    }
  }

  async createRoom(exec: ToolExec | undefined, input: { name?: unknown; cwd?: unknown; policy?: unknown; contextMode?: unknown; protocol?: unknown }): Promise<{ room: { id: string; name: string } }> {
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name === '') throw new Refusal('invalid-room', 'a room needs a name')
    const cwd = typeof input.cwd === 'string' && input.cwd.trim() !== '' ? input.cwd.trim() : process.cwd()
    const v2 = input.protocol === 2 || input.contextMode !== undefined
    const caller = v2 ? resolveCaller(exec, this.deps.runtime) : legacyCaller(exec, this.deps.legacy)
    this.admin(caller)
    if (v2) {
      const contextMode = input.contextMode === 'full' || input.contextMode === 'direct' ? input.contextMode : 'group'
      return await this.v2(() => this.deps.runtime.application.createRoom(caller, { name, cwd, contextMode, protocol: 2 }))
    }
    const spec: { name: string; cwd?: string; policy?: string } = { name, cwd }
    if (input.policy === 'broadcast' || input.policy === 'mention-only') spec.policy = input.policy
    return { room: this.deps.legacy.createRoom(spec) }
  }

  async addMember(exec: ToolExec | undefined, input: Record<string, unknown>): Promise<{ member: Record<string, unknown> }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const caller = this.callerFor(exec, roomId)
    this.admin(caller)
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name === '') throw new Refusal('invalid-member', 'a member needs a name')
    const handle = (typeof input.handle === 'string' && input.handle.trim() !== '' ? input.handle.trim() : name).replace(/^@+/, '').toLowerCase()
    if (handle === 'all') throw new Refusal('invalid-handle', 'all is reserved')
    if (!HANDLE.test(handle)) throw new Refusal('invalid-handle', 'a handle is 1-32 characters of a-z, 0-9, "-" or "_"')
    const kind = typeof input.kind === 'string' ? input.kind : 'dsh'
    const transport = typeof input.transport === 'string' ? input.transport : undefined
    // Private process settings never come from a tool argument, even from the administrator's agent.
    for (const key of SENSITIVE) if (input[key] !== undefined) throw new Refusal('forbidden', 'private process settings cannot be set through a tool')
    const text = (key: string): string | undefined => typeof input[key] === 'string' && String(input[key]).trim() !== '' ? String(input[key]).trim() : undefined
    if (this.isV2(roomId)) {
      if (kind === 'mcode') throw new Refusal('unsupported-backend', 'this backend is not available in a v2 room')
      if (kind !== 'dsh' && transport !== undefined && transport !== (kind === 'kimi' ? 'acp' : 'app-server')) {
        throw new Refusal('invalid-member', 'the transport does not belong to this backend')
      }
      const added = await this.v2(() => this.deps.runtime.application.addMember(caller, {
        room: roomId, kind: kind as 'dsh' | 'kimi' | 'codex', handle, name,
        ...(text('role') === undefined ? {} : { role: text('role') }),
        ...(text('brief') === undefined ? {} : { brief: text('brief') }),
        ...(text('cwd') === undefined ? {} : { cwd: text('cwd') }),
        ...(text('model') === undefined ? {} : { model: text('model') }),
        ...(text('provider') === undefined ? {} : { provider: text('provider') }),
        ...(text('preset') === undefined ? {} : { preset: text('preset') }),
        ...(text('permission') === undefined ? {} : { permission: text('permission') }),
      }))
      return { member: memberView(added.member) }
    }
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    const members = this.deps.legacy.members(roomId)
    if (members.some(member => member.handle === handle)) throw new Refusal('invalid-handle', 'that handle is taken in this room')
    const allowed = kind === 'codex' ? ['cli', 'app-server'] : kind === 'kimi' || kind === 'mcode' ? ['cli', 'acp'] : []
    if (transport !== undefined && !allowed.includes(transport)) throw new Refusal('invalid-member', 'that product does not support the selected transport')
    const spec: Record<string, unknown> = { name, handle, kind }
    for (const key of ['role', 'brief', 'cwd', 'model', 'provider', 'preset', 'permission'] as const) {
      const value = text(key)
      if (value !== undefined) spec[key] = value
    }
    if (transport !== undefined) spec.transport = transport
    return { member: memberView(this.deps.legacy.addMember(roomId, spec)) }
  }

  async removeMember(exec: ToolExec | undefined, input: { room?: unknown; member?: unknown }): Promise<{ removed: boolean }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const caller = this.callerFor(exec, roomId)
    this.admin(caller)
    const reference = typeof input.member === 'string' ? input.member.trim() : ''
    if (reference === '') throw new Refusal('unknown-member', 'name one member to remove')
    if (this.isV2(roomId)) {
      return await this.v2(() => this.deps.runtime.application.removeMember(caller, { room: roomId, member: reference }))
    }
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    const matches = this.deps.legacy.members(roomId).filter(member =>
      member.id === reference || member.handle === reference.replace(/^@+/, '').toLowerCase() || member.name.toLowerCase() === reference.toLowerCase())
    if (matches.length === 0) throw new Refusal('unknown-member', 'no such member in this room')
    if (matches.length > 1) throw new Refusal('ambiguous-member', 'more than one member matches; use its id')
    // The room service cancels waiting work and keeps the history.
    return { removed: this.deps.legacy.removeMember(roomId, matches[0]!.id) }
  }

  async roster(exec: ToolExec | undefined, roomId: string): Promise<{ members: Array<Record<string, unknown>> }> {
    const caller = this.callerFor(exec, roomId)
    if (this.isV2(roomId)) {
      const result = await this.v2(() => this.deps.runtime.application.roster(caller, roomId))
      return { members: result.members.map(memberView) }
    }
    if (caller.kind === 'human') {
      if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
      return { members: this.deps.legacy.members(roomId).map(memberView) }
    }
    if (caller.kind === 'member' && caller.roomId === roomId) return { members: this.deps.legacy.members(roomId).map(memberView) }
    throw new Refusal('forbidden', 'this caller may not read the roster')
  }

  async say(exec: ToolExec | undefined, input: { room?: unknown; text?: unknown }): Promise<{ message: { id: string; seq: number } }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const caller = this.callerFor(exec, roomId)
    const text = typeof input.text === 'string' ? input.text.trim() : ''
    if (this.isV2(roomId)) {
      if (text === '') throw new Refusal('invalid-message', 'the message has no text')
      // The Runtime's parser decides the recipients; a member speaks bound to its own execution.
      return await this.v2(() => this.deps.runtime.application.say(caller, { room: roomId, text }))
    }
    if (caller.kind === 'unknown') throw new Refusal('forbidden', 'the caller could not be identified')
    if (caller.kind === 'external-agent') throw new Refusal('forbidden', 'an agent outside the room may not speak in it')
    if (caller.kind === 'member') {
      if (caller.roomId !== roomId) throw new Refusal('forbidden', 'a member speaks only in its own room')
      // A v1 room has no execution record to bind a member's speech to, so it is refused
      // rather than given a fresh reply budget.
      throw new Refusal('unsupported-backend', 'a member speaks through its own turn in a v2 room')
    }
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    if (text === '') throw new Refusal('invalid-message', 'the message has no text')
    const message = this.deps.legacy.post({ roomId, from: { kind: 'human', name: 'user' }, text })
    return { message: { id: message.id, seq: message.seq } }
  }

  /** Human callers read the public log; a member reads only what its own context mode allows. */
  async history(exec: ToolExec | undefined, input: { room?: unknown; sinceSeq?: unknown; limit?: unknown }): Promise<{ messages: Array<Record<string, unknown>> }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const caller = this.callerFor(exec, roomId)
    const since = Number.isFinite(Number(input.sinceSeq)) ? Math.max(0, Math.trunc(Number(input.sinceSeq))) : 0
    const limit = Number.isFinite(Number(input.limit)) ? Math.min(Math.max(Math.trunc(Number(input.limit)), 1), 200) : 50
    if (this.isV2(roomId)) {
      const result = await this.v2(() => this.deps.runtime.application.history(caller, { room: roomId, sinceSeq: since, limit }))
      return { messages: result.messages.map(message => ({ ...message })) }
    }
    if (caller.kind === 'human') {
      if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
      return { messages: this.deps.legacy.messages(roomId, since).slice(-limit) }
    }
    if (caller.kind !== 'member' || caller.roomId !== roomId) throw new Refusal('forbidden', 'this caller may not read this room')
    // Model reads carry no display labels.
    return { messages: this.deps.legacy.messages(roomId, since).slice(-limit).map(stripLabels) }
  }

  /** Wait for the next message this caller may read. Unrelated messages never wake it. */
  async wait(exec: ToolExec | undefined, input: { room?: unknown; sinceSeq?: unknown; timeoutMs?: unknown }, signal?: AbortSignal): Promise<{ messages: Array<Record<string, unknown>> }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const caller = this.callerFor(exec, roomId)
    const since = Number.isFinite(Number(input.sinceSeq)) ? Math.max(0, Math.trunc(Number(input.sinceSeq))) : 0
    const timeoutMs = Number.isFinite(Number(input.timeoutMs)) ? Math.min(Math.max(Math.trunc(Number(input.timeoutMs)), 0), 600_000) : 300_000
    if (this.isV2(roomId)) {
      const result = await this.v2(() => this.deps.runtime.application.wait(caller, { room: roomId, sinceSeq: since, timeoutMs }, signal))
      return { messages: result.messages.map(message => ({ ...message })) }
    }
    if (this.closed) return { messages: [] }
    const buffered: unknown[] = []
    let ready = false
    let done = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let listen = (): void => {}
    let settle: (value: { messages: Array<Record<string, unknown>> }) => void = () => {}
    const finish = (messages: Array<Record<string, unknown>>): void => {
      if (done) return
      done = true
      this.waiters.delete(finish)
      if (timer !== undefined) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      listen()
      settle({ messages })
    }
    function onAbort(): void {
      finish([])
    }
    const handle = (event: unknown): void => {
      const data = fields(event)
      if (data.type !== 'message') return
      const seq = Number(fields(data.message).seq)
      if (!Number.isFinite(seq) || seq <= since) return
      // The same visibility rule as history decides whether this wakes the caller.
      void this.history(exec, { room: roomId, sinceSeq: seq - 1, limit: 1 }).then(result => {
        if (result.messages.length > 0) finish(result.messages)
      }).catch(() => finish([]))
    }
    const onEvent = (event: unknown): void => {
      if (ready) handle(event)
      else buffered.push(event)
    }
    const result = new Promise<{ messages: Array<Record<string, unknown>> }>(resolve => { settle = resolve })
    // Subscribe first, so a message posted while the caller is being checked is not lost.
    listen = this.deps.legacy.subscribe(roomId, onEvent)
    this.waiters.add(finish)
    timer = setTimeout(() => finish([]), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      await this.history(exec, { room: roomId, sinceSeq: since, limit: 1 })
    } catch (error) {
      finish([])
      throw error
    }
    ready = true
    for (const event of buffered.splice(0)) handle(event)
    return await result
  }
}

export type { SegmentInput }
