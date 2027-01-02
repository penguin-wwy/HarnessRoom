/** Deterministic directory and member administration for the offline panel. */
import { MockHistory } from './mock-history.js'
import { selectBackend, todayBackends, validateBackend } from './m4-catalog.js'
import { mockModels } from './mock-models.js'
import { createMockRoomHostV2 } from './mock-v2.js'
import type { Backend, Delivery, Member, MockInput, MockReply, PanelHost, PermissionField, TaskMutation, MemberMutation, Room, RoomRef } from './v2.js'

interface MockRoom {
  streamId: string
  info: RoomRef
  members: Member[]
  feed: ReturnType<typeof createMockRoomHostV2>
}

function immediate(member: Member, field: PermissionField): boolean {
  const { desired, effective } = member.permissions!
  return field.updateAt === 'immediate' &&
    (desired.terminalSandbox ?? 'default') === (effective?.terminalSandbox ?? 'default') &&
    (desired.mode ?? 'default') === (effective?.mode ?? 'default') &&
    !field.options.some(o => o.updateAt === 'next-session' &&
      (o.value === effective?.[field.name] || o.value === desired[field.name]))
}

function confirm(member: Member, field: PermissionField): void {
  const state = member.permissions!
  const effective = { ...state.desired }
  if (!Object.hasOwn(effective, field.name) && field.defaultValue !== undefined) effective[field.name] = field.defaultValue
  if (member.adapter.transport === 'app-server') effective.approvalPolicy ??= 'never'
  if (member.adapter.kind === 'agy') {
    effective.mode ??= 'default'
    effective.terminalSandbox ??= 'default'
  }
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
  const history = new MockHistory()
  const catalog = options.backends ?? todayBackends
  let nextRoom = 0
  let nextMember = 0
  let nextFork = 0
  const forkChecks = new Map<string, { room: string; cwd?: string; kind: 'dsh' | 'codex' | 'agy' }>()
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
  const active = new WeakMap<Member,Delivery>()
  const onTurn = (member: Member, delivery: Delivery) => {
    if (delivery.state === 'running' && delivery.executionId) {
      const target = { taskId: delivery.id, memberId: member.id, executionId: delivery.executionId,
        interactionId: 'approval-' + delivery.executionId, openedAt: delivery.startedAt!, revision: 0,
        state: 'pending' as const, blocking: true, allowedActions: ['respond' as const] }
      if (member.adapter.kind === 'kimi' && member.adapter.permission === 'ask') {
        delivery.interactions = [{ ...target, kind:'approval', title:'Kimi ACP', scope:'Read · README.md',
          options:['allow_once','deny'] }]
      } else if (member.interactions?.input) {
        delivery.interactions = [{ ...target, kind:'input', title:'Codex',
          questions:[{questionId:'q1',format:'text',maxLength:2000,prompt:'Which tests should I run?'}] }]
      }
      active.set(member,delivery)
    } else {
      active.delete(member)
      delete delivery.interactions
    }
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
  const create = (name: string, mode: Room['contextMode'] = 'group', cwd = '/example', historyPolicy?: Room['historyPolicy']) => {
    const id = 'room-' + ++nextRoom
    const members: Member[] = []
    const feed = createMockRoomHostV2({ roomId: id, name, mode, cwd, historyPolicy, roster: members, reply: options.reply, onTurn })
    feed.subscribe(id,history.track(id),()=>{})
    rooms.set(id, { streamId: 'stream-' + id, info: { id, name, protocol: 2, contextMode: mode }, members, feed })
    return id
  }
  const add = (input: Parameters<PanelHost['addMember']>[0], forked = false) => {
    const { room, kind, name, handle = name.toLowerCase(), role = '', brief = '', model, permission, provider, preset } = input
    for (const key of ['mode', 'ownership', 'workerKey', 'serverKey', 'home', 'command', 'env', 'args',
      'timeoutMs', 'profileRef', 'bindingKey', 'sessionId', 'firstTurnPending', 'threadId', 'fork']) {
      if (Object.hasOwn(input, key)) refuse('forbidden')
    }
    const { members } = find(room)
    if (members.some(m => m.handle === handle)) refuse('invalid-handle')
    const route = validateBackend(catalog, {
      kind, ...(input.transport === undefined ? {} : { transport: input.transport }),
      ...(permission === undefined ? {} : { permission }),
    })
    if (input.interactions && !route.interactions?.input) refuse('unsupported-action')
    const values = input.permissionValues
    if (values && (permission !== undefined || !Object.keys(values).length || !Object.entries(values).every(([key,value]) =>
        route.permissionFields.some(f => f.onCreate && key === f.name && f.options.some(o => o.value === value))))) refuse('unsupported-permission')
    const scalar = permission ?? values?.[route.permissionFields[0]?.name ?? '']
    const common = { ...(model === undefined ? {} : { model }), ...(typeof scalar === 'string' ? { permission: scalar } : {}) }
    let adapter: Member['adapter']
    if (route.kind === 'dsh') {
      adapter = { kind: 'dsh', ...(provider === undefined ? {} : { provider }), ...(preset === undefined ? {} : { preset }) }
    } else if (route.kind === 'codex') {
      adapter = { kind: 'codex', transport: route.transport, ...common }
    } else if (route.kind === 'kimi') {
      adapter = { kind: 'kimi', transport: route.transport, ...common }
    } else {
      adapter = { kind: route.kind, transport: route.transport, ...common }
    }
    const member: Member = { id: 'm' + ++nextMember, roomId: room, handle, role, brief, name,
      status: 'idle', lastError: null, createdAt: new Date(Date.UTC(2026, 0, 1) + nextMember).toISOString(),
      ...(forked && { forked: true as const }),
      adapter, modelSettings: { revision: 0, ...(forked && { providerLocked: true as const }), ...(model && { model }), ...(provider && { provider }),
        ...(input.reasoningEffort && { reasoningEffort: input.reasoningEffort }) } }
    if (model) adapter.model = model
    if (provider) adapter.provider = provider
    if (input.interactions?.input) member.interactions = {input:true}
    const field = editable(member)
    if (field) {
      member.permissions = {
        memberId: member.id, configRevision: 0, desired: values ? structuredClone(values) : permission === undefined ? {} : { [field.name]: permission },
        effective: null, effectiveRevision: null, applyState: 'unknown', error: null,
      }
      if (immediate(member, field)) confirm(member, field)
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
    async listRooms() { return ok({ rooms: [...rooms.values()].reverse().map(r => ({ ...r.info })),
      capabilities: { memberFork: { codex: true as const, agy: true as const, dsh: true as const }, diagnostics: true as const, historyPolicy: true as const, roomCwd: true as const, models: { list: true, update: true }, history: { archives: true, timeline: true } } }) },
    async listModels(input) {
      find(input.room)
      return ok({ catalog: mockModels(input) })
    },
    async setModel(input) {
      const { members, feed } = find(input.room)
      const member = members.find(row => row.id === input.memberId) ?? refuse('unknown-member')
      if (member.modelSettings?.revision !== input.expectedRevision) refuse('stale-configuration')
      const { model, provider, reasoningEffort } = input
      const settings = { revision: input.expectedRevision + 1, ...(model && { model }), ...(provider && { provider }),
        ...(reasoningEffort && { reasoningEffort }) }
      member.modelSettings = settings
      if (model) member.adapter.model = model
      else delete member.adapter.model
      if (provider) member.adapter.provider = provider
      else delete member.adapter.provider
      if (member.status !== 'running') member.modelInfo = model ? { model, reasoningEffort: reasoningEffort ?? null, source: 'configured' } : null
      feed.publishMember(member)
      return ok({ settings: structuredClone(settings) })
    },
    async checkEnvironment() {
      return ok({ report: {
        node: '24.24.0', dsh: { version: '0.3.0-rc.3', nodeCompatible: true, native: true },
        storage: 'sqlite', sqlite: { supported: true, version: '3.54.1' },
        commands: {
          codex: { status: 'available', version: '0.178.0', login: 'authenticated' },
          kimi: { status: 'available', version: '2.9.0', login: 'unknown' },
          agy: { status: 'available', version: '1.6.5', login: 'authenticated' },
          mcode: { status: 'missing', login: 'unknown' },
        },
        daemon: { status: 'available', login: 'authenticated' },
      } as const })
    },
    listArchives: query=>history.listArchives(query),
    getTimeline: query=>history.getTimeline(query),
    async listBackends({ room }) {
      find(room)
      return ok({ backends: structuredClone(catalog) })
    },
    async createRoom(input) {
      const id = create(input.name, input.contextMode, input.cwd, input.historyPolicy)
      return ok({ room: (await find(id).feed.getState(id)).room })
    },
    async setRoomCwd({ room, cwd, expectedCwd }) {
      return ok(find(room).feed.setRoomCwd(cwd, expectedCwd))
    },
    async setHistoryPolicy({ room, historyPolicy, expectedRevision }) {
      return ok(find(room).feed.setHistoryPolicy(historyPolicy, expectedRevision))
    },
    async archiveRoom({ room }) {
      const row=rooms.get(room)
      if(row)history.archive(room,row.info.name)
      return ok({removed:rooms.delete(room)})
    },
    async addMember(input) {
      if (!input.cwd && input.expectedCwd !== undefined &&
        (await find(input.room).feed.getState(input.room)).room.cwd !== input.expectedCwd) refuse('stale-configuration')
      return ok({ member: add(input) })
    },
    async previewMemberFork(input) {
      const { room, cwd, kind } = input
      find(room)
      if (kind !== 'codex' ? !input.sessionId : input.transport !== 'app-server' || !input.threadId) refuse('invalid-request')
      const previewId = '00000000-0000-4000-8000-' + String(++nextFork).padStart(12, '0')
      forkChecks.set(previewId, { room, cwd, kind })
      return ok({ preview: { previewId, active: false,
        ...(kind === 'agy' ? { provider: 'Antigravity CLI' } : kind === 'dsh' ? { provider: 'demo', model: 'demo-chat', preset: 'standard' }
          : { provider: 'openai', model: 'gpt-6.3-astra' }),
        ...(kind !== 'agy' && { reasoningEffort: 'high' }), completedAt: Date.UTC(2026, 11, 25, 10, 32), expiresAt: Date.now() + 300_000 } })
    },
    async addForkedMember({ fork, ...input }) {
      const checked = forkChecks.get(fork.previewId)
      if (!checked || !fork.confirmed || checked.room !== input.room || checked.cwd !== input.cwd ||
          input.kind !== checked.kind) refuse('fork-expired')
      forkChecks.delete(fork.previewId)
      if (input.kind === 'agy') return ok({ member: add(input, true) })
      if (input.kind === 'dsh') return ok({ member: add({ ...input, preset: 'standard', provider: 'demo',
        model: input.model || 'demo-chat' }, true) })
      return ok({ member: add({ ...input, provider: 'openai', model: input.model || 'gpt-6.3-astra' }, true) })
    },
    async setPermissions(input) {
      const { members, feed } = find(input.room)
      const member = members.find(row => row.id === input.memberId) ?? refuse('unknown-member')
      const state = member.permissions ?? refuse('unsupported-permission')
      const field = editable(member) ?? refuse('unsupported-permission')
      if (input.expectedRevision !== state.configRevision) refuse('stale-configuration')
      if (input.action === 'set') {
        const fields = selectBackend(catalog, member.adapter.kind, member.adapter.transport).permissionFields
        if (!Object.keys(input.values).length || !Object.entries(input.values).every(([name,value]) =>
          fields.some(f => f.name === name && f.updateAt && f.options.some(o => JSON.stringify(o.value) === JSON.stringify(value))))) {
          refuse('unsupported-permission')
        }
      } else if (input.action !== 'reset' || 'values' in input) refuse('invalid-request')
      member.permissions = { ...state, desired: input.action === 'reset' ? {} : structuredClone(input.values),
        configRevision: state.configRevision + 1, applyState: 'pending', error: null }
      if (immediate(member, field)) {
        confirm(member, field)
        const running = active.get(member)
        if (running?.interactions && member.adapter.permission !== 'ask') {
          delete running.interactions
          feed.publishDelivery(running)
        }
      }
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
      return { ...await feed.getState(id), streamId, capabilities: { singleRound: true as const, actions: ['cancel', 'retry', 'reset', 'respond'] as const } }
    },
    async respond(input) {
      const room = find(input.room)
      const member = room.members.find(m=>m.id===input.memberId) ?? refuse('unknown-member')
      const running = active.get(member) ?? refuse('interaction-expired')
      const card = running.interactions?.find(c=>c.interactionId===input.interactionId) ?? refuse('interaction-expired')
      if (room.streamId !== input.streamId || running.executionId !== input.executionId ||
          running.id !== input.taskId || running.state !== 'running') refuse('stale-execution')
      if (card.state !== 'pending' || card.revision !== input.expectedRevision) refuse('interaction-handled')
      if (card.kind !== input.kind || (input.kind==='input' && (input.answers.length!==1 ||
          input.answers[0]?.questionId !== 'q1' || !input.answers[0]?.text?.trim()))) refuse('invalid-request')
      card.state = 'submitted'
      card.allowedActions = []
      card.revision++
      room.feed.publishDelivery(running)
      return ok({requestId:input.requestId,accepted:true as const})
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
