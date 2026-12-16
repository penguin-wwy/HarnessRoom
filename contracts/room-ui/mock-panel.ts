/** Deterministic directory and member administration for the offline panel. */
import { selectBackend, todayBackends, validateBackend } from './m4-catalog.js'
import { createMockRoomHostV2 } from './mock-v2.js'
import type { Backend, Delivery, Member, MockInput, MockReply, PanelHost, PermissionField, TaskMutation, MemberMutation, Room, RoomRef } from './v2.js'

interface MockRoom {
  streamId: string
  info: RoomRef
  members: Member[]
  feed: ReturnType<typeof createMockRoomHostV2>
}

function confirm(member: Member, field: PermissionField): void {
  const state = member.permissions!
  const effective = { ...state.desired }
  if (!Object.hasOwn(effective, field.name) && field.defaultValue !== undefined) effective[field.name] = field.defaultValue
  member.permissions = { ...state, effective, effectiveRevision: state.configRevision, applyState: 'applied', error: null }
  const value = state.desired[field.name]
  if (typeof value === 'string') member.adapter.permission = value
  else delete member.adapter.permission
}

export function createMockPanelHost(options: {
  empty?: boolean
  reply?: (input: MockInput) => MockReply
  /** Fixture catalog. Production hosts always supply the real Host catalog. */
  backends?: readonly Backend[]
} = {}): PanelHost & { advance(): boolean } {
  const rooms = new Map<string, MockRoom>()
  const catalog = options.backends ?? todayBackends
  let nextRoom = 0
  let nextMember = 0
  const ok = <T extends object>(data: T) => ({ version: 2, ok: true, ...data } as const)
  const refuse = (code: string): never => { throw Object.assign(new Error(code), { code }) }
  const find = (id: string) => rooms.get(id) ?? refuse('unknown-room')
  const command = (action: 'cancel' | 'retry' | 'reset', input: TaskMutation | MemberMutation) => {
    const current = find(input.room)
    if (current.streamId !== input.streamId) refuse('stale-stream')
    if ('taskId' in input && action !== 'reset') current.feed.changeTask(action, input)
    else if ('memberId' in input && action === 'reset') {
      const control = current.members.find(m => m.id === input.memberId)?.control
      if (!control || !control.allowedActions.includes('reset') || control.revision !== input.expectedRevision ||
          input.interruptedTaskId !== control.interruptedTaskId) refuse('stale-control')
      current.feed.resetMember(input.memberId)
    } else refuse('unsupported-action')
    return ok({ requestId: input.requestId, accepted: true as const })
  }
  const editable = (member: Member) => selectBackend(catalog, member.adapter.kind, member.adapter.transport)
    .permissionFields.find(field => field.updateAt !== null)
  const started = new WeakMap<Member, number>()
  const onTurn = (member: Member, delivery: Delivery) => {
    const state = member.permissions
    if (!state) return
    const field = editable(member)
    if (!field) return
    if (delivery.state === 'running') {
      if (member.adapter.transport === 'cli') started.set(member, state.configRevision)
      else if (state.applyState !== 'applied') confirm(member, field)
    } else {
      const revision = started.get(member)
      started.delete(member)
      if (revision !== state.configRevision) return
      if (delivery.state === 'replied') confirm(member, field)
      else if (state.applyState === 'pending') {
        member.permissions = { ...state, applyState: 'unknown', error: 'confirmation-unavailable' }
      }
    }
  }
  const create = (name: string, mode: Room['contextMode'] = 'group', cwd = '/example') => {
    const id = 'room-' + ++nextRoom
    const members: Member[] = []
    const feed = createMockRoomHostV2({ roomId: id, name, mode, cwd, roster: members, reply: options.reply, onTurn })
    rooms.set(id, { streamId: 'stream-' + id, info: { id, name, protocol: 2, contextMode: mode }, members, feed })
    return id
  }
  const add = (input: Parameters<PanelHost['addMember']>[0]) => {
    const { room, kind, name, handle = name.toLowerCase(), role = '', brief = '', model, permission, provider, preset } = input
    for (const key of ['mode', 'ownership', 'workerKey', 'serverKey', 'home', 'command', 'env', 'args',
      'timeoutMs', 'profileRef', 'bindingKey', 'sessionId', 'firstTurnPending']) {
      if (Object.hasOwn(input, key)) refuse('forbidden')
    }
    const { members } = find(room)
    if (members.some(m => m.handle === handle)) refuse('invalid-handle')
    const route = validateBackend(catalog, {
      kind, ...(input.transport === undefined ? {} : { transport: input.transport }),
      ...(permission === undefined ? {} : { permission }),
    })
    const common = { ...(model === undefined ? {} : { model }), ...(permission === undefined ? {} : { permission }) }
    let adapter: Member['adapter']
    if (route.kind === 'dsh') {
      adapter = { kind: 'dsh', ...(provider === undefined ? {} : { provider }), ...(preset === undefined ? {} : { preset }) }
    } else if (route.kind === 'codex') {
      adapter = { kind: 'codex', transport: route.transport, ...common }
    } else if (route.kind === 'kimi') {
      adapter = { kind: 'kimi', transport: route.transport, ...common }
    } else {
      adapter = { kind: 'mcode', transport: route.transport, ...common }
    }
    const member: Member = { id: 'm' + ++nextMember, roomId: room, handle, role, brief, name,
      status: 'idle', lastError: null, createdAt: new Date(Date.UTC(2026, 0, 1) + nextMember).toISOString(),
      adapter }
    const field = editable(member)
    if (field) {
      member.permissions = {
        memberId: member.id, configRevision: 0, desired: permission === undefined ? {} : { [field.name]: permission },
        effective: null, effectiveRevision: null, applyState: 'unknown', error: null,
      }
      if (field.updateAt === 'immediate') confirm(member, field)
    }
    member.control = { revision: 0, queued: 0, interruptedTaskId: null, inProgress: null, allowedActions: ['reset'] }
    members.push(member)
    return structuredClone(member)
  }
  if (!options.empty) {
    const room = create('Compiler')
    if (catalog.some(backend => backend.kind === 'kimi' && backend.transport === 'acp')) add({ room, kind: 'kimi', name: 'Kimi', role: '评审员' })
    if (catalog.some(backend => backend.kind === 'codex' && backend.transport === 'app-server')) add({ room, kind: 'codex', name: 'Codex', role: '开发者' })
    if (catalog.some(backend => backend.kind === 'dsh')) add({ room, kind: 'dsh', name: 'Tester', role: '测试员' })
  }
  return {
    async listRooms() { return ok({ rooms: [...rooms.values()].reverse().map(r => ({ ...r.info })) }) },
    async listBackends({ room }) {
      find(room)
      return ok({ backends: structuredClone(catalog) })
    },
    async createRoom(input) {
      const id = create(input.name, input.contextMode, input.cwd)
      return ok({ room: (await find(id).feed.getState(id)).room })
    },
    async archiveRoom({ room }) { return ok({ removed: rooms.delete(room) }) },
    async addMember(input) { return ok({ member: add(input) }) },
    async setPermissions(input) {
      const { members, feed } = find(input.room)
      const member = members.find(row => row.id === input.memberId) ?? refuse('unknown-member')
      const state = member.permissions ?? refuse('unsupported-permission')
      const field = editable(member) ?? refuse('unsupported-permission')
      if (input.expectedRevision !== state.configRevision) refuse('stale-configuration')
      if (input.action === 'set') {
        if (Object.keys(input.values).length !== 1 || !Object.hasOwn(input.values, field.name) ||
            !field.options.some(option => JSON.stringify(option.value) === JSON.stringify(input.values[field.name]))) {
          refuse('unsupported-permission')
        }
      } else if (input.action !== 'reset' || 'values' in input) refuse('invalid-request')
      member.permissions = { ...state, desired: input.action === 'reset' ? {} : structuredClone(input.values),
        configRevision: state.configRevision + 1, applyState: 'pending', error: null }
      if (field.updateAt === 'immediate') confirm(member, field)
      feed.publishMember(member)
      return ok({ permissions: structuredClone(member.permissions) })
    },
    async removeMember({ room, member }) {
      const { members, feed } = find(room)
      const index = members.findIndex(m => m.id === member)
      if (index < 0) refuse('unknown-member')
      members.splice(index, 1)
      feed.release(member)
      return ok({ removed: true })
    },
    async getState(id) {
      const { feed, streamId } = find(id)
      return { ...await feed.getState(id), streamId, capabilities: { actions: ['cancel', 'retry', 'reset'] as const } }
    },
    async cancel(input) { return command('cancel',input) },
    async retry(input) { return command('retry',input) },
    async reset(input) { return command('reset',input) },
    async getHistory(id, since) { return find(id).feed.getHistory(id, since) },
    async say(input) { return find(input.room).feed.say(input) },
    subscribe(id, event, connection) {
      const { feed, streamId } = find(id)
      return feed.subscribe(id, frame => event({ ...frame, streamId }), connection)
    },
    advance() { return [...rooms.values()].some(r => r.feed.advance()) },
  }
}
