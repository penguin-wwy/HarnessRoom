/** DSH identity resolution and shared validation for panel and tool commands. */
import { z } from 'zod'
import type { ArchiveQuery, TimelineQuery, HistoryPage, ArchivePage, Backend } from '../../../contracts/room-ui/v2.js'
import { acceptsValues, forkChoice, historyPolicy, permissionUpdate, type MemberOptions, type RoomCaller } from '../../../vendor/agent-room-runtime/index.js'
import { allowedCreatePermission, listPublicBackends, NATIVE_BACKEND, projectRemoteBackend } from './backends.js'
import { memberView } from './http.js'
import { taskDetail } from './controls.js'
import { permissionView } from './permissions.js'
import { HOST_CALLER, type Runtime } from './runtime.js'
import type { NativeAdapter } from './native-adapter.js'

export interface ToolExec {
  agent?: unknown
  signal?: AbortSignal
  callId?: string
  rootCallId?: string
}

const value = z.string().trim().min(1).max(256)
const directory = z.string().trim().min(1).max(4096)
const roomInput = z.strictObject({
  name: value, cwd: directory.optional(), contextMode: z.enum(['full', 'group', 'direct']).default('group'),
  protocol: z.literal(2).optional(), historyPolicy: historyPolicy.optional(),
})
const memberInput = z.strictObject({
  room: value, name: value, handle: value.optional(),
  role: z.string().trim().max(256).optional(), brief: z.string().trim().max(4000).optional(),
  kind: z.enum(['dsh', 'kimi', 'codex', 'mcode', 'agy']), cwd: directory.optional(),
  reasoningEffort: value.optional(), model: value.optional(), provider: value.optional(), preset: value.optional(),
  permissionValues: z.record(z.string().min(1).max(256), z.json()).optional(),
  interactions: z.strictObject({input:z.boolean()}).optional(),
  transport: z.enum(['acp', 'app-server', 'cli']).optional(), permission: z.string().min(1).max(256).optional(),
})
const removeInput = z.strictObject({ room: value, member: value })
const archiveInput = z.strictObject({ room: value })
const privateFields = ['home', 'command', 'env', 'args', 'timeoutMs', 'profileRef', 'bindingKey', 'sessionId',
  'firstTurnPending', 'mode', 'ownership', 'workerKey', 'serverKey', 'serviceKey']

function reject(code: string): never {
  throw Object.assign(new Error(code), { code })
}

/** Only the host's own call context can supply a session or a trusted human. */
export function resolveCaller(exec: ToolExec | undefined, runtime: Runtime): RoomCaller {
  if (exec?.agent == null) return HOST_CALLER
  const session = (exec.agent as { session?: { id?: unknown } }).session
  if (typeof session?.id !== 'string' || !session.id) return { kind: 'unknown' }
  const caller = runtime.application.callerFor(session.id)
  if (caller.kind === 'member' && caller.executionId) {
    // A private turn can be using this same session while the room is still
    // preparing a delivery. Only a tool from the room turn can publish.
    const adapter: NativeAdapter = runtime.adapters.get(caller.memberId)
    if (!adapter.ownsToolCall?.(caller.executionId, exec.agent, exec.rootCallId ?? exec.callId)) {
      return { kind: 'member', roomId: caller.roomId, memberId: caller.memberId }
    }
  }
  return caller
}

type Input = Record<string, unknown>
function roomId(input: Input): string {
  if (typeof input.room !== 'string' || !input.room) reject('invalid-request')
  return input.room
}

export class RoomApplication {
  constructor(private readonly runtime: Runtime) {}

  private admin(exec: ToolExec | undefined) {
    const caller = resolveCaller(exec, this.runtime)
    if (caller.kind !== 'human' || (caller.permissions !== undefined && !caller.permissions.includes('manage'))) {
      reject('forbidden')
    }
    return caller
  }

  get hasHistory() { return this.runtime.rooms.hasHistory }
  get supportsNativeFork() { return this.runtime.supportsNativeFork }

  async listArchives(input: ArchiveQuery): Promise<ArchivePage> {
    return this.runtime.application.listArchives(HOST_CALLER,input)
  }

  async getTimeline(input: TimelineQuery): Promise<HistoryPage> {
    return this.runtime.application.getTimeline(HOST_CALLER,input)
  }

  listRooms() {
    return this.runtime.rooms.list()
  }

  async listBackends(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    const room = typeof input.room === 'string' ? input.room : ''
    if (room === '') reject('invalid-request')
    if (caller.roomIds !== undefined && !caller.roomIds.includes(room)) reject('forbidden')
    if (this.runtime.rooms.protocolOf(room) !== 2) reject('unknown-room')
    return { backends: listPublicBackends(this.runtime) }
  }

  async listModels(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    if (privateFields.some(key => Object.hasOwn(input, key))) reject('forbidden')
    return this.runtime.application.listModels(caller, input)
  }

  async setModel(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    if (privateFields.some(key => Object.hasOwn(input, key))) reject('forbidden')
    return this.runtime.application.setModel(caller, input)
  }

  async createRoom(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    if (input.protocol !== undefined && input.protocol !== 2) reject('unsupported-protocol')
    const parsed = roomInput.safeParse(input)
    if (!parsed.success) reject('invalid-room')
    const { name, cwd, contextMode, historyPolicy } = parsed.data
    return this.runtime.application.createRoom(caller, { name, cwd: cwd ?? process.cwd(), contextMode, historyPolicy })
  }

  async setRoomCwd(exec: ToolExec | undefined, input: Input) {
    return this.runtime.application.setRoomCwd(this.admin(exec), input)
  }

  async setHistoryPolicy(exec: ToolExec | undefined, input: Input) {
    return this.runtime.application.setHistoryPolicy(this.admin(exec), input)
  }

  async archiveRoom(input: Input) {
    const parsed = archiveInput.safeParse(input)
    if (!parsed.success) reject('invalid-request')
    return this.runtime.application.archive(HOST_CALLER, parsed.data.room)
  }

  private memberConfig(input: Input): MemberOptions & { room: string } {
    if (privateFields.some(key => Object.hasOwn(input, key))) reject('forbidden')
    const kind = input.kind
    let route: Backend
    if (kind === 'dsh') {
      if (input.transport !== undefined) reject('unsupported-transport')
      route = NATIVE_BACKEND
    } else if (typeof kind === 'string') {
      const transport = input.transport
      if (transport !== undefined && typeof transport !== 'string') reject('unsupported-transport')
      route = projectRemoteBackend(this.runtime.resolveRemoteBackend({ kind, transport }))
    } else {
      reject('unsupported-backend')
    }
    const parsed = memberInput.safeParse(input)
    if (!parsed.success) reject('invalid-member')
    const { permissionValues, interactions, ...spec } = parsed.data
    const handle = (spec.handle ?? spec.name).replace(/^@+/, '').toLowerCase()
    if (handle === 'all' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(handle)) reject('invalid-handle')
    if (!allowedCreatePermission(route.permissionFields, spec.permission)) reject('unsupported-permission')
    if (interactions && !route.interactions?.input) reject('unsupported-action')
    if (permissionValues && (spec.permission !== undefined || !Object.keys(permissionValues).length ||
        !acceptsValues(route.permissionFields.filter(field => field.onCreate), permissionValues))) reject('unsupported-permission')
    const primary = route.permissionFields[0]
    const value = primary ? permissionValues?.[primary.name] : undefined
    const policy = permissionValues?.approvalPolicy
    const mode = permissionValues?.mode
    const terminalSandbox = permissionValues?.terminalSandbox
    return { ...spec, handle,
      ...(typeof value === 'string' && { permission: value }),
      ...((mode === 'default' || mode === 'accept-edits' || mode === 'auto' || mode === 'plan') && { mode }),
      ...((terminalSandbox === 'default' || terminalSandbox === 'enabled') && { terminalSandbox }),
      ...((policy === 'never' || policy === 'on-request') && { approvalPolicy: policy }),
      ...(interactions?.input && {interactions}),
    }
  }

  async addMember(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    const { expectedCwd, ...fields } = input
    if (expectedCwd !== undefined && typeof expectedCwd !== 'string') reject('invalid-member')
    const { member } = await this.runtime.application.addMember(caller, { ...this.memberConfig(fields), expectedCwd })
    return { member: memberView(member) }
  }

  /** These two commands are exposed only to the authenticated owner panel, never to member tools. */
  previewMemberFork(input: Input) {
    return this.runtime.application.previewMemberFork(HOST_CALLER, input)
  }

  async addForkedMember(input: Input) {
    const { fork, ...fields } = input
    const choice = forkChoice.safeParse(fork)
    if (!choice.success) reject('invalid-request')
    const { member } = await this.runtime.application.addForkedMember(HOST_CALLER, {
      ...this.memberConfig(fields), fork: choice.data,
    })
    return memberView(member)
  }

  async setPermissions(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    if (privateFields.some(key => Object.hasOwn(input, key))) reject('forbidden')
    const update = permissionUpdate.safeParse(input)
    if (!update.success) reject('invalid-request')
    const result = await this.runtime.application.setPermissions(caller, update.data)
    const permissions = permissionView(result.permissions, update.data.memberId)
    if (!permissions) reject('internal')
    return { permissions }
  }

  async respond(input: Input) {
    return this.runtime.application.respond(HOST_CALLER, input)
  }

  async inspectTask(input: Input) {
    const detail = await this.runtime.application.inspectTask(HOST_CALLER, input)
    return { detail: taskDetail.parse(detail) }
  }

  async command(action: 'cancel' | 'retry' | 'recover' | 'reset', input: Input) {
    return this.runtime.application.command(HOST_CALLER, action, input)
  }

  async continueQueue(input: unknown) {
    return this.runtime.application.continueQueue(HOST_CALLER,input)
  }

  async orchestrate(input: unknown) {
    return this.runtime.application.orchestrate(HOST_CALLER, input)
  }

  async askCoordinator(input: unknown) {
    // Use the same principal as RoomFeed.say and its durable receipt lookup.
    return this.runtime.application.askCoordinator({ ...HOST_CALLER, kind: 'human', principalId: 'owner' }, input)
  }

  async removeMember(exec: ToolExec | undefined, input: Input) {
    const caller = this.admin(exec)
    const parsed = removeInput.safeParse(input)
    if (!parsed.success) reject('invalid-member')
    return this.runtime.application.removeMember(caller, parsed.data)
  }

  async roster(exec: ToolExec | undefined, room: string) {
    const { members } = await this.runtime.application.roster(resolveCaller(exec, this.runtime), room)
    return { members: members.map(memberView) }
  }

  async say(exec: ToolExec | undefined, input: Input) {
    const caller = resolveCaller(exec, this.runtime)
    if (typeof input.text !== 'string' || !input.text.trim() ||
        (input.singleRound !== undefined && typeof input.singleRound !== 'boolean')) reject('invalid-message')
    return this.runtime.application.say(caller, { room: roomId(input), text: input.text,
      ...(input.singleRound !== undefined && { singleRound: input.singleRound }),
      ...(exec?.callId && { requestId:exec.callId }) })
  }

  async history(exec: ToolExec | undefined, input: Input) {
    const { messages } = await this.runtime.application.history(resolveCaller(exec, this.runtime), {
      room: roomId(input), sinceSeq: Number(input.sinceSeq ?? 0), limit: Number(input.limit ?? 50),
    })
    return { messages }
  }

  async wait(exec: ToolExec | undefined, input: Input, signal?: AbortSignal) {
    return this.runtime.application.wait(resolveCaller(exec, this.runtime), {
      room: roomId(input), sinceSeq: Number(input.sinceSeq ?? 0), limit: 1, timeoutMs: Number(input.timeoutMs ?? 300_000),
    }, signal)
  }
}
