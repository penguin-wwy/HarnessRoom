import { responseInput } from '../contracts/interactions.js'
import { taskQuery } from '../contracts/observation.js'
import type { ArchiveQuery, TimelineQuery } from '../contracts/history.js'
import type { PermissionUpdate } from '../contracts/permissions.js'
import type { ExecutionRef, HistoryQuery, RoomCaller, SayCommand, WaitQuery } from '../contracts/application.js'
import { taskMutation, memberMutation, continueQueue, type TaskMutation, type MemberMutation, type SessionAction } from '../contracts/controls.js'
import type { ContextMode, MemberOptions, RoomEvent, SegmentInput } from '../contracts/room.js'
import type { RoomManager } from './manager.js'
import type { RoomService } from './service.js'
import { invalid } from './segments.js'

type Permission = 'manage' | 'read' | 'say' | 'control' | 'respond'

function human(caller: RoomCaller, action: Permission, room?: string): asserts caller is Extract<RoomCaller, { kind: 'human' }> {
  if (caller?.kind !== 'human' || (caller.permissions && !caller.permissions.includes(action)) ||
      (caller.roomIds && (!room || !caller.roomIds.includes(room)))) invalid('forbidden')
}

function binding(caller: Extract<RoomCaller, { kind: 'member' }>, room: RoomService): ExecutionRef {
  const current = room.active(caller.memberId)
  if (!current || current.taskId !== caller.taskId || current.executionId !== caller.executionId) {
    invalid('stale-execution')
  }
  return { taskId: current.taskId, executionId: current.executionId }
}

function inputFor(room: RoomService, input: SayCommand): SegmentInput[] {
  if (Object.keys(input).some(k => !['room', 'segments', 'text', 'requestId'].includes(k)) ||
      ('text' in input) === ('segments' in input)) invalid('invalid-message')
  if (typeof input.text === 'string') return room.parse(input.text)
  if (!Array.isArray(input.segments)) invalid('invalid-message')
  return input.segments
}

export interface CreateRoomCommand {
  name: string
  cwd: string
  contextMode?: ContextMode
  protocol?: 2
}

/**
 * The trusted host authenticates a caller before invoking this application.
 * Neither request payloads nor assistant text can create a caller identity.
 */
export class RoomApplication {
  private readonly rooms: RoomManager

  constructor(rooms: RoomManager) { this.rooms = rooms }

  /** Bind a tool call to the execution observed when it started. */
  callerFor(sessionId?: string): RoomCaller {
    if (!sessionId) return { kind: 'unknown' }
    const member = this.rooms.sessionMember(sessionId)
    if (!member) return { kind: 'external-agent' }
    const active = this.rooms.activeExecution(member.memberId)
    return { kind: 'member', ...member,
      ...(active && { taskId: active.taskId, executionId: active.executionId }) }
  }

  private viewer(caller: RoomCaller, id: string, action: 'history' | 'wait' | 'roster') {
    let memberId: string | undefined
    if (caller?.kind === 'member') {
      if (caller.roomId !== id || !caller.memberId) invalid('forbidden')
      memberId = caller.memberId
    } else if (caller?.kind === 'external-agent') {
      const grant = caller.grant
      if (!grant || grant.roomId !== id || !grant.viewerId || !grant.actions.includes(action)) invalid('forbidden')
      memberId = grant.viewerId
    } else human(caller, 'read', id)
    const room = this.rooms.open(id)
    if (caller.kind === 'member' && (caller.taskId !== undefined || caller.executionId !== undefined)) {
      binding(caller, room)
    }
    return { room, memberId }
  }

  async createRoom(caller: RoomCaller, input: CreateRoomCommand) {
    human(caller, 'manage')
    if (input.protocol !== undefined && input.protocol !== 2) invalid('unsupported-protocol')
    const room = this.rooms.create({ name: input.name, cwd: input.cwd, mode: input.contextMode })
    return { room: (await room.getState(room.id)).room }
  }

  async addMember(caller: RoomCaller, input: MemberOptions & { room: string }) {
    human(caller, 'manage', input.room)
    if (input.profileRef !== undefined) invalid('forbidden-setting')
    const { room, ...config } = input
    const member = this.rooms.addMember(room, config)
    await this.rooms.open(room).flush()
    return { member }
  }

  async setPermissions(caller: RoomCaller, input: PermissionUpdate) {
    human(caller, 'manage', input.room)
    return { permissions: await this.rooms.open(input.room).setPermissions(input) }
  }

  async removeMember(caller: RoomCaller, input: { room: string; member: string }) {
    human(caller, 'manage', input.room)
    const room = this.rooms.open(input.room)
    const members = (await room.getState(room.id)).members
    const ref = input.member.trim()
    const exact = members.find(m => m.id === ref)
    const matches = exact ? [exact] : members.filter(m => m.handle === ref.replace(/^@/, '').toLowerCase() ||
      m.name.toLowerCase() === ref.toLowerCase())
    if (!matches.length) invalid('unknown-member')
    if (matches.length > 1) invalid('ambiguous-member')
    return { removed: await room.removeMember(matches[0]!.id) }
  }

  async archive(caller: RoomCaller, id: string) {
    human(caller, 'manage', id)
    return { removed: await this.rooms.archive(id) }
  }

  async roster(caller: RoomCaller, id: string) {
    const { room, memberId } = this.viewer(caller, id, 'roster')
    if (memberId) return room.rosterFor(memberId)
    return { members: (await room.getState(id)).members }
  }

  /** Independent of the active feed. This path never opens an adapter or resolves a model caller. */
  async listArchives(caller: RoomCaller, input: ArchiveQuery = {}) {
    return this.rooms.listArchives(caller,input)
  }

  async getTimeline(caller: RoomCaller, input: TimelineQuery) {
    return this.rooms.getTimeline(caller,input)
  }

  async history(caller: RoomCaller, query: HistoryQuery) {
    const { room, memberId } = this.viewer(caller, query.room, 'history')
    await room.flush()
    return { messages: room.read(memberId, query.sinceSeq, query.limit) }
  }

  async wait(caller: RoomCaller, query: WaitQuery, signal?: AbortSignal) {
    const { room, memberId } = this.viewer(caller, query.room, 'wait')
    return room.waitFor(memberId, query.sinceSeq, query.timeoutMs, signal, query.limit,
      caller.kind === 'member' ? caller.executionId : undefined)
  }

  async say(caller: RoomCaller, input: SayCommand) {
    if (caller?.kind === 'member') {
      if (caller.roomId !== input.room) invalid('forbidden')
      const room = this.rooms.open(input.room)
      const current = binding(caller, room)
      return room.sayAs(caller.memberId, inputFor(room, input), current, input.requestId)
    }
    human(caller, 'say', input.room)
    const room = this.rooms.open(input.room)
    const { message } = await room.say({ room: room.id, segments: inputFor(room, input),
      requestId: room.supportsReceipts ? input.requestId : undefined }, caller.principalId ?? 'owner')
    return { message: { id: message.id, seq: message.seq } }
  }

  /** Only the approved human panel can obtain the unfiltered room feed. */
  getState(caller: RoomCaller, room: string) {
    human(caller, 'read', room)
    return this.rooms.open(room).getState(room).then(state => {
      if (caller.permissions && !caller.permissions.includes('control')) {
        state.capabilities.actions = state.capabilities.actions.filter(a => a === 'inspect' || a === 'respond')
        delete state.capabilities.continueQueue
        for (const m of state.members) delete m.control
        for (const d of state.deliveries) delete d.control
      }
      if (!caller.permissions?.includes('respond')) {
        state.capabilities.actions = state.capabilities.actions.filter(a => a !== 'respond')
        for (const d of state.deliveries) delete d.interactions
      }
      return state
    })
  }

  subscribe(caller: RoomCaller, id: string, listener: (event: RoomEvent) => void, connection?: (up: boolean) => void) {
    human(caller, 'read', id)
    return this.rooms.open(id).subscribe(id, event => {
      if (caller.permissions && !caller.permissions.includes('control')) {
        if (event.type === 'member') delete event.member.control
        if (event.type === 'delivery') delete event.delivery.control
      }
      if (!caller.permissions?.includes('respond') && event.type === 'delivery') delete event.delivery.interactions
      listener(event)
    }, connection)
  }

  async respond(caller: RoomCaller, input: unknown) {
    const parsed = responseInput.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    human(caller, 'respond', parsed.data.room)
    if (!caller.permissions?.includes('respond') || !caller.permissions.includes('read')) invalid('forbidden')
    return this.rooms.open(parsed.data.room).respond(caller.principalId ?? 'local', parsed.data)
  }

  async inspectTask(caller: RoomCaller, input: unknown) {
    const parsed = taskQuery.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    human(caller, 'read', parsed.data.room)
    return this.rooms.open(parsed.data.room).inspectTask(parsed.data)
  }

  async continueQueue(caller: RoomCaller, input: unknown) {
    const parsed = continueQueue.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    human(caller, 'control', parsed.data.room)
    human(caller, 'read', parsed.data.room)
    return this.rooms.open(parsed.data.room).continueQueue(caller.principalId ?? 'local',parsed.data)
  }

  async cancel(caller: RoomCaller, input: TaskMutation) {
    return this.command(caller, 'cancel', input)
  }

  async retry(caller: RoomCaller, input: TaskMutation) {
    return this.command(caller, 'retry', input)
  }

  async control(caller: RoomCaller, operation: SessionAction, input: MemberMutation) {
    return this.command(caller, operation, input)
  }

  async command(caller: RoomCaller, action: SessionAction | 'cancel' | 'retry', input: unknown) {
    const schema = action === 'cancel' || action === 'retry' ? taskMutation : memberMutation
    const parsed = schema.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    human(caller, 'control', parsed.data.room)
    return this.rooms.open(parsed.data.room).mutate(caller.principalId ?? 'local', action, parsed.data)
  }
}
