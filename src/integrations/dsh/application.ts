/**
 * Room application service: every command and query runs with the caller's identity.
 * v1 rooms use the legacy store and hub; v2 rooms use the room port.
 */
import { memberView, messageView, type SegmentInput, type V2Room, type V2Rooms } from './http.js'

export type Caller =
  | { kind: 'human' }
  | { kind: 'member'; memberId: string; roomId: string; taskId?: string; executionId?: string }
  | { kind: 'external-agent' }
  | { kind: 'unknown' }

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

/** The member's running execution and what its reply tree may still trigger. */
export interface ExecutionLedger {
  active(memberId: string): { taskId: string; executionId: string; remaining: number } | undefined
}

export interface ToolExec {
  agent?: { session?: { id?: unknown } } | unknown
  signal?: AbortSignal
  callId?: string
  rootCallId?: string
}

const HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/
const SENSITIVE = ['home', 'command', 'env', 'args', 'timeoutMs'] as const

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

/** The caller's identity comes from the host binding table, never from the request arguments. */
export function resolveCaller(
  exec: ToolExec | undefined,
  deps: { sessionMember(sessionId: string): { memberId: string; roomId: string } | undefined; ledger: ExecutionLedger },
): Caller {
  if (exec === undefined || exec.agent === undefined || exec.agent === null) return { kind: 'human' }
  const sessionId = fields(fields(exec.agent).session).id
  if (typeof sessionId !== 'string' || sessionId === '') return { kind: 'unknown' }
  const member = deps.sessionMember(sessionId)
  if (member === undefined) return { kind: 'external-agent' }
  const active = deps.ledger.active(member.memberId)
  return {
    kind: 'member', memberId: member.memberId, roomId: member.roomId,
    ...(active === undefined ? {} : { taskId: active.taskId, executionId: active.executionId }),
  }
}

/** Display labels are for humans; a model read carries neither the sender's nor the message's. */
function stripLabels(message: LegacyMessage): Record<string, unknown> {
  const view = { ...message } as Record<string, unknown>
  const from = { ...fields(message.from) }
  delete from.modelInfo
  delete view.modelInfo
  view.from = from
  return view
}

export class RoomApplication {
  private readonly waiters = new Set<(messages: Array<Record<string, unknown>>) => void>()
  private closed = false

  constructor(private readonly deps: {
    legacy: LegacyRooms
    rooms: V2Rooms
    ledger: ExecutionLedger
    /** 待联调: the Runtime's unified text parser for v2 rooms. */
    parse?: (text: string) => SegmentInput[]
  }) {}

  /** Stop every wait; used when the plugin unloads. */
  close(): void {
    this.closed = true
    for (const stop of [...this.waiters]) stop([])
    this.waiters.clear()
  }

  private admin(caller: Caller): void {
    if (caller.kind !== 'human') throw new Refusal('forbidden', 'only the room administrator may change rooms and members')
  }

  private v2(roomId: string): V2Room | undefined {
    return this.deps.rooms.protocolOf(roomId) === 2 ? this.deps.rooms.get(roomId) : undefined
  }

  createRoom(caller: Caller, input: { name?: unknown; cwd?: unknown; policy?: unknown }): { room: { id: string; name: string } } {
    this.admin(caller)
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name === '') throw new Refusal('invalid-room', 'a room needs a name')
    const spec: { name: string; cwd?: string; policy?: string } = { name }
    if (typeof input.cwd === 'string' && input.cwd.trim() !== '') spec.cwd = input.cwd.trim()
    if (input.policy === 'broadcast' || input.policy === 'mention-only') spec.policy = input.policy
    return { room: this.deps.legacy.createRoom(spec) }
  }

  addMember(caller: Caller, input: Record<string, unknown>): { member: Record<string, unknown> } {
    this.admin(caller)
    const roomId = typeof input.room === 'string' ? input.room : ''
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (name === '') throw new Refusal('invalid-member', 'a member needs a name')
    const handle = (typeof input.handle === 'string' && input.handle.trim() !== '' ? input.handle.trim() : name).replace(/^@+/, '').toLowerCase()
    if (handle === 'all') throw new Refusal('reserved-handle', 'all is reserved')
    if (!HANDLE.test(handle)) throw new Refusal('invalid-handle', 'a handle is 1-32 characters of a-z, 0-9, "-" or "_"')
    const members = this.deps.legacy.members(roomId)
    if (members.some(member => member.handle === handle)) throw new Refusal('duplicate-handle', 'that handle is taken in this room')
    const kind = typeof input.kind === 'string' ? input.kind : 'dsh'
    const transport = typeof input.transport === 'string' ? input.transport : undefined
    const allowed = kind === 'codex' ? ['cli', 'app-server'] : kind === 'kimi' || kind === 'mcode' ? ['cli', 'acp'] : []
    if (transport !== undefined && !allowed.includes(transport)) throw new Refusal('invalid-transport', 'that product does not support the selected transport')
    // Private process settings never come from a tool argument, even from the administrator's agent.
    for (const key of SENSITIVE) if (input[key] !== undefined) throw new Refusal('forbidden-setting', 'private process settings cannot be set through a tool')
    const spec: Record<string, unknown> = { name, handle, kind }
    for (const key of ['role', 'brief', 'cwd', 'model', 'provider', 'preset', 'permission'] as const) {
      if (typeof input[key] === 'string' && String(input[key]).trim() !== '') spec[key] = input[key]
    }
    if (transport !== undefined) spec.transport = transport
    return { member: memberView(this.deps.legacy.addMember(roomId, spec)) }
  }

  removeMember(caller: Caller, input: { room?: unknown; member?: unknown }): { removed: boolean } {
    this.admin(caller)
    const roomId = typeof input.room === 'string' ? input.room : ''
    const reference = typeof input.member === 'string' ? input.member.trim() : ''
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    if (reference === '') throw new Refusal('unknown-member', 'name one member to remove')
    const matches = this.deps.legacy.members(roomId).filter(member =>
      member.id === reference || member.handle === reference.replace(/^@+/, '').toLowerCase() || member.name.toLowerCase() === reference.toLowerCase())
    if (matches.length === 0) throw new Refusal('unknown-member', 'no such member in this room')
    if (matches.length > 1) throw new Refusal('ambiguous-member', 'more than one member matches; use its id')
    // The room service cancels waiting work and keeps the history.
    return { removed: this.deps.legacy.removeMember(roomId, matches[0]!.id) }
  }

  async roster(caller: Caller, roomId: string): Promise<{ members: Array<Record<string, unknown>> }> {
    const room = this.v2(roomId)
    if (caller.kind === 'human') {
      if (room !== undefined) {
        const snapshot = fields(await room.getState())
        return { members: (Array.isArray(snapshot.members) ? snapshot.members : []).map(memberView) }
      }
      if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
      return { members: this.deps.legacy.members(roomId).map(memberView) }
    }
    if (caller.kind === 'member' && caller.roomId === roomId) {
      if (room !== undefined) {
        if (room.rosterFor === undefined) throw new Refusal('unsupported', 'this room cannot scope a roster yet')
        const scoped = fields(await room.rosterFor(caller.memberId))
        return { members: (Array.isArray(scoped.members) ? scoped.members : []).map(memberView) }
      }
      return { members: this.deps.legacy.members(roomId).map(memberView) }
    }
    throw new Refusal('forbidden', 'this caller may not read the roster')
  }

  async say(caller: Caller, input: { room?: unknown; text?: unknown; segments?: unknown }): Promise<{ message: { id: string; seq: number } }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    if (caller.kind === 'unknown') throw new Refusal('forbidden', 'the caller could not be identified')
    if (caller.kind === 'external-agent') throw new Refusal('forbidden', 'an agent outside the room may not speak in it')
    if (caller.kind === 'member' && caller.roomId !== roomId) throw new Refusal('forbidden', 'a member speaks only in its own room')
    const room = this.v2(roomId)
    if (room !== undefined) {
      const segments = Array.isArray(input.segments)
        ? input.segments as SegmentInput[]
        : this.deps.parse?.(typeof input.text === 'string' ? input.text : '')
      if (segments === undefined || segments.length === 0) throw new Refusal('missing-address', 'the message addresses no member')
      if (caller.kind === 'member') {
        const active = this.deps.ledger.active(caller.memberId)
        if (active === undefined || active.remaining <= 0) throw new Refusal('budget-exhausted', 'this reply tree may not trigger more work')
        if (room.sayAs === undefined) throw new Refusal('unsupported', 'this room cannot accept a member message yet')
        const result = fields(await room.sayAs(caller.memberId, segments, { taskId: active.taskId, executionId: active.executionId }))
        return { message: { id: String(fields(result.message).id ?? ''), seq: Number(fields(result.message).seq ?? 0) } }
      }
      const result = fields(await room.say(segments))
      return { message: { id: String(fields(result.message).id ?? ''), seq: Number(fields(result.message).seq ?? 0) } }
    }
    if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
    const text = typeof input.text === 'string' ? input.text.trim() : ''
    if (text === '') throw new Refusal('invalid-message', 'the message has no text')
    if (caller.kind === 'member') {
      // A member continues its own reply tree; it never speaks as the user and never broadcasts.
      const active = this.deps.ledger.active(caller.memberId)
      if (active === undefined || active.remaining <= 0) throw new Refusal('budget-exhausted', 'this reply tree may not trigger more work')
      const member = this.deps.legacy.findMember(roomId, caller.memberId)
      if (member === undefined) throw new Refusal('unknown-member', 'no such member in this room')
      const message = this.deps.legacy.post({ roomId, from: { kind: 'member', id: member.id, handle: member.handle, name: member.name, role: member.role }, text })
      return { message: { id: message.id, seq: message.seq } }
    }
    const message = this.deps.legacy.post({ roomId, from: { kind: 'human', name: 'user' }, text })
    return { message: { id: message.id, seq: message.seq } }
  }

  /** Human callers read the public log; a member reads only what its own context mode allows. */
  async visible(caller: Caller, roomId: string, since: number, limit: number): Promise<Array<Record<string, unknown>>> {
    const room = this.v2(roomId)
    if (caller.kind === 'human') {
      if (room !== undefined) {
        const history = fields(await room.getHistory(since))
        return (Array.isArray(history.messages) ? history.messages : []).slice(-limit).map(messageView)
      }
      if (this.deps.legacy.getRoom(roomId) === undefined) throw new Refusal('unknown-room', 'this room does not exist')
      return this.deps.legacy.messages(roomId, since).slice(-limit)
    }
    if (caller.kind !== 'member' || caller.roomId !== roomId) throw new Refusal('forbidden', 'this caller may not read this room')
    if (room !== undefined) {
      if (room.historyFor === undefined) throw new Refusal('unsupported', 'this room cannot scope history yet')
      const history = fields(await room.historyFor(caller.memberId, since, limit))
      // Model reads carry no display labels.
      return (Array.isArray(history.messages) ? history.messages : []).map(message => stripLabels(message as LegacyMessage))
    }
    return this.deps.legacy.messages(roomId, since).slice(-limit).map(stripLabels)
  }

  async history(caller: Caller, input: { room?: unknown; sinceSeq?: unknown; limit?: unknown }): Promise<{ messages: Array<Record<string, unknown>> }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const since = Number.isFinite(Number(input.sinceSeq)) ? Number(input.sinceSeq) : 0
    const limit = Number.isFinite(Number(input.limit)) ? Math.min(Math.max(Number(input.limit), 1), 200) : 50
    return { messages: await this.visible(caller, roomId, since, limit) }
  }

  /** Wait for the next message this caller may read. Unrelated messages never wake it. */
  async wait(caller: Caller, input: { room?: unknown; sinceSeq?: unknown; timeoutMs?: unknown }, signal?: AbortSignal): Promise<{ messages: Array<Record<string, unknown>> }> {
    const roomId = typeof input.room === 'string' ? input.room : ''
    const since = Number.isFinite(Number(input.sinceSeq)) ? Number(input.sinceSeq) : 0
    const timeoutMs = Number.isFinite(Number(input.timeoutMs)) ? Math.min(Math.max(Number(input.timeoutMs), 0), 600_000) : 300_000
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
      void this.visible(caller, roomId, seq - 1, 1).then(visible => {
        if (visible.length > 0) finish(visible)
      }).catch(() => finish([]))
    }
    const onEvent = (event: unknown): void => {
      if (ready) handle(event)
      else buffered.push(event)
    }
    const result = new Promise<{ messages: Array<Record<string, unknown>> }>(resolve => { settle = resolve })
    // Subscribe first, so a message posted while the caller is being checked is not lost.
    const room = this.v2(roomId)
    listen = room === undefined ? this.deps.legacy.subscribe(roomId, onEvent) : room.subscribe(onEvent)
    this.waiters.add(finish)
    timer = setTimeout(() => finish([]), timeoutMs)
    timer.unref?.()
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      await this.visible(caller, roomId, since, 1)
    } catch (error) {
      finish([])
      throw error
    }
    ready = true
    for (const event of buffered.splice(0)) handle(event)
    return await result
  }
}
