import { historyPolicyUpdate, type HistoryPolicy } from '../contracts/history-policy.js'
import { roomCwdUpdate } from '../contracts/room-cwd.js'
import type { CatalogLookup } from '../agent/host/catalog.js'
import { resolveRemoteBackend } from '../contracts/configuration.js'
import { modelQuery, modelUpdate, type ModelQuery, type ModelSelection, type ModelCatalog } from '../contracts/models.js'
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
import { coordinatorInput, orchestrationCommand } from '../contracts/orchestration.js'
import { forkChoice, forkPreviewInput, type ForkChoice } from '../contracts/fork.js'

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

function messageBody(input: SayCommand): string | SegmentInput[] {
  if (Object.keys(input).some(k => !['room', 'segments', 'text', 'requestId', 'singleRound'].includes(k)) ||
      ('text' in input) === ('segments' in input)) invalid('invalid-message')
  if (typeof input.text === 'string') return input.text
  if (!Array.isArray(input.segments)) invalid('invalid-message')
  return input.segments
}

export interface CreateRoomCommand {
  name: string
  cwd: string
  contextMode?: ContextMode
  historyPolicy?: HistoryPolicy
  protocol?: 2
}

/**
 * The trusted host authenticates a caller before invoking this application.
 * Neither request payloads nor assistant text can create a caller identity.
 */
export class RoomApplication {
  private readonly rooms: RoomManager

  constructor(rooms: RoomManager, private readonly catalog?: CatalogLookup) { this.rooms = rooms }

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
    const room = this.rooms.create({ name: input.name, cwd: input.cwd, mode: input.contextMode,
      historyPolicy: input.historyPolicy })
    return { room: (await room.getState(room.id)).room }
  }

  async setRoomCwd(caller: RoomCaller, input: unknown) {
    const parsed = roomCwdUpdate.safeParse(input)
    if (!parsed.success) invalid('invalid-workspace')
    human(caller, 'manage', parsed.data.room)
    return this.rooms.open(parsed.data.room).setRoomCwd(parsed.data)
  }

  async setHistoryPolicy(caller: RoomCaller, input: unknown) {
    const parsed = historyPolicyUpdate.safeParse(input)
    if (!parsed.success) invalid('invalid-history-policy')
    human(caller, 'manage', parsed.data.room)
    return this.rooms.open(parsed.data.room).setHistoryPolicy(parsed.data)
  }

  async orchestrate(caller: RoomCaller, input: unknown) {
    const parsed = orchestrationCommand.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const command = parsed.data
    human(caller, command.action === 'configure' || command.action === 'disable' ? 'manage' : 'control', command.room)
    if (command.action === 'configure') {
      const { kind } = command.config
      await this.checkSelection(caller, {
        room: command.room, kind,
        transport: kind === 'dsh' ? undefined : kind === 'codex' ? 'app-server' : 'acp'
      }, command.config)
    }
    return this.rooms.open(command.room).orchestrate(caller.principalId ?? 'owner', command)
  }

  async askCoordinator(caller: RoomCaller, input: unknown) {
    const parsed = coordinatorInput.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    human(caller, 'say', parsed.data.room)
    if (parsed.data.questionId) human(caller, 'respond', parsed.data.room)
    return this.rooms.open(parsed.data.room).askCoordinator(parsed.data, caller.principalId ?? 'owner',
      !caller.permissions || caller.permissions.includes('control'))
  }

  async listModels(caller: RoomCaller, input: unknown): Promise<ModelCatalog> {
    const parsed = modelQuery.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const query = parsed.data
    human(caller, 'manage', query.room)
    human(caller, 'read', query.room)
    if (!this.catalog) invalid('unsupported-action')
    const scope = this.rooms.modelScope(query.room, query.memberId)
    if (scope.kind) {
      if (scope.kind !== query.kind) invalid('invalid-request')
      if (query.kind !== 'dsh') {
        const actual = resolveRemoteBackend({ kind: query.kind, transport: scope.transport })
        if (query.transport && query.transport !== actual.transport) invalid('invalid-request')
        query.transport = actual.transport
      }
    }
    const catalog = await this.catalog(query, scope)
    this.rooms.modelScope(query.room, query.memberId)
    return catalog
  }

  private async checkSelection(caller: RoomCaller, route: ModelQuery, target: ModelSelection) {
    const { model, provider, reasoningEffort } = target
    if (route.kind === 'dsh' && !!model !== !!provider) invalid('invalid-model')
    if (!reasoningEffort && !(route.kind === 'codex' && provider)) return
    if (route.kind === 'kimi' && route.transport === 'cli') invalid('unsupported-effort')
    // This read never opens an ACP session. A native setter confirms the choice before the first prompt.
    const catalog = await this.listModels(caller, { ...route, model, provider })
    if (provider && !catalog.providers.some(item => item.id === provider)) invalid('invalid-model')
    if (!reasoningEffort) return
    const selected = catalog.models.find(m => m.id === (model ?? catalog.defaultModel))
    if (catalog.source === 'acp' && !selected?.efforts.length) return
    if (!selected?.efforts.some(e => e.id === reasoningEffort)) invalid('unsupported-effort')
  }

  async setModel(caller: RoomCaller, input: unknown) {
    const parsed = modelUpdate.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const { room, memberId, expectedRevision } = parsed.data
    human(caller, 'manage', room)
    const target = this.rooms.modelScope(room, memberId)
    if (!target.kind) invalid('unknown-member')
    if (target.revision !== expectedRevision) invalid('stale-configuration')
    await this.checkSelection(caller, { room, memberId, kind: target.kind, transport: target.transport }, parsed.data)
    return { settings: await this.rooms.open(room).setModel(parsed.data) }
  }

  async addMember(caller: RoomCaller, input: MemberOptions & { room: string; expectedCwd?: string }) {
    human(caller, 'manage', input.room)
    if (input.profileRef !== undefined) invalid('forbidden-setting')
    const { room, expectedCwd, ...config } = input
    if (this.catalog) await this.checkSelection(caller, { room, kind: config.kind, transport: config.transport }, config)
    const service = this.rooms.open(room)
    const member = service.addMember(config, expectedCwd)
    await service.flush()
    return { member }
  }

  async previewMemberFork(caller: RoomCaller, input: unknown) {
    const parsed = forkPreviewInput.safeParse(input)
    if (!parsed.success) invalid('invalid-request')
    const { room } = parsed.data
    human(caller, 'manage', room)
    human(caller, 'read', room)
    return this.rooms.open(room).previewMemberFork(caller.principalId ?? 'owner', parsed.data)
  }

  async addForkedMember(caller: RoomCaller, input: MemberOptions & { room: string; fork: ForkChoice }) {
    const { room, fork, ...config } = input
    human(caller, 'manage', room)
    human(caller, 'read', room)
    const selected = forkChoice.safeParse(fork)
    if (!selected.success) invalid('invalid-request')
    const supported = config.kind === 'dsh' ? !config.transport && config.permission === undefined && !config.preset
      : config.kind === 'agy' ? config.transport === 'acp' && !config.provider
      : config.kind === 'codex' && config.transport === 'app-server'
    if (!supported || config.profileRef !== undefined) invalid('unsupported-action')
    return { member: await this.rooms.open(room).addForkedMember(caller.principalId ?? 'owner', config, selected.data,
      async effective => {
        // A private provider or model may be absent from the menu. Only an explicit effort needs catalog validation.
        if (this.catalog && config.reasoningEffort) {
          await this.checkSelection(caller, { room, kind: config.kind, transport: config.transport }, effective)
        }
      }) }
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
      if (input.singleRound !== undefined) invalid('invalid-message')
      return room.sayAs(caller.memberId, messageBody(input), current, input.requestId)
    }
    human(caller, 'say', input.room)
    const room = this.rooms.open(input.room)
    const body = messageBody(input)
    const options = { singleRound: input.singleRound, requestId: room.supportsReceipts ? input.requestId : undefined }
    const actor = caller.principalId ?? 'owner'
    const control = !caller.permissions || caller.permissions.includes('control')
    const { message } = typeof body === 'string' ? await room.send(body, options, actor, control)
      : await room.say({ room: room.id, segments: body, ...options }, actor, control)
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
