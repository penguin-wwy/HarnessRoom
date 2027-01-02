import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import type { ForkGateway } from '../agent/host/forks.js'
import { nativeForkPoint, nativeSessionId, type AgyPoint, type ForkChoice, type ForkIntent, type ForkOrigin, type ForkPoint,
  type ForkPreview, type ForkPreviewInput, type NativeForkPoint } from '../contracts/fork.js'
import { codexPermissions } from '../contracts/permissions.js'
import type { Member, MemberOptions, Room } from '../contracts/room.js'
import type { StoredMember } from '../contracts/storage.js'
import { bindingOwner } from '../storage/records.js'
import { forkIntroduction, instructions, ROOM_INSTRUCTION_VERSION } from './context.js'
import { invalid } from './segments.js'

interface Host {
  room: Room
  identityRef?: string
  check(): void
  describe(config: MemberOptions): Member
  commit(): Promise<void>
  attach(member: Member, config: MemberOptions, stored: StoredMember): Member
  flush(): Promise<void>
}

interface Ticket {
  actor: string
  cwd: string
  expiresAt: number
  point: ForkPoint | NativeForkPoint | AgyPoint
  previous?: string
  use?: { key: string; result: Promise<Member> }
}

/** Room-local, short-lived and single-use. A cold start never replays a fork or an introduction. */
export class MemberForks {
  private readonly tickets = new Map<string, Ticket>()
  private inspecting = 0
  reserved?: string
  pending?: ForkIntent

  constructor(private readonly host: Host, private readonly gateway: ForkGateway, previous?: ForkIntent) {
    this.pending = previous
  }

  async preview(actor: string, input: ForkPreviewInput): Promise<ForkPreview> {
    this.host.check()
    if (this.reserved || this.inspecting >= 4) invalid('member-busy')
    const cwd = input.cwd ?? this.host.room.cwd
    if (!isAbsolute(cwd) || cwd.includes('\0')) invalid('fork-workspace')
    this.inspecting++
    try {
      let point: Ticket['point']
      if (input.kind === 'dsh') {
        const driver = this.gateway.native()
        if (!driver) invalid('unsupported-action')
        const checked = nativeForkPoint.safeParse(await driver.preview(input.sessionId, cwd))
        if (!checked.success || checked.data.source !== input.sessionId) invalid('fork-unavailable')
        point = checked.data
      } else if (input.kind === 'agy') {
        const result = await this.gateway.run({ action: 'agy-preview', sessionId: input.sessionId, cwd })
        if (result.type === 'failed') invalid(result.code)
        if (result.type !== 'agy-preview' || result.point.sessionId !== input.sessionId) invalid('fork-unavailable')
        point = result.point
      } else {
        const result = await this.gateway.run({ action: 'preview', threadId: input.threadId, cwd })
        if (result.type === 'failed') invalid(result.code)
        if (result.type !== 'preview' || result.point.threadId !== input.threadId) invalid('fork-unavailable')
        point = result.point
      }
      this.host.check()
      const now = Date.now()
      for (const [key, ticket] of this.tickets) if (ticket.expiresAt <= now) this.tickets.delete(key)
      if (this.tickets.size >= 64) invalid('member-busy')
      const previewId = randomUUID()
      const nowPending = this.pending?.previewId
      const expiresAt = now + 5 * 60_000
      this.tickets.set(previewId, { actor, cwd, expiresAt, point, previous: nowPending })
      // ACP lists the last update, not a completed turn or the original model.
      if ('sessionId' in point) return { previewId, provider: 'Antigravity CLI', active: false,
        completedAt: Date.parse(point.updatedAt), expiresAt, ...(nowPending && { checkPrevious: true as const }) }
      const { provider, model, reasoningEffort, completedAt, active } = point
      return { previewId, provider, model, reasoningEffort, completedAt, active, expiresAt,
        ...('preset' in point && point.preset && { preset: point.preset }),
        ...(nowPending && { checkPrevious: true as const }) }
    } finally { this.inspecting-- }
  }

  async add(actor: string, input: MemberOptions, choice: ForkChoice, validate: (config: MemberOptions) => Promise<void>): Promise<Member> {
    this.host.check()
    if (choice.confirmed !== true || !['room', 'since-join'].includes(choice.history)) invalid('invalid-request')
    const ticket = this.tickets.get(choice.previewId)
    if (!ticket || ticket.actor !== actor || ticket.expiresAt <= Date.now() ||
        ticket.cwd !== (input.cwd ?? this.host.room.cwd)) invalid('fork-expired')
    const { point } = ticket
    const native = 'source' in point
    const agy = 'sessionId' in point
    if (input.profileRef || input.preset || (native
      ? input.kind !== 'dsh' || input.transport !== undefined || input.permission !== undefined
      : agy ? input.kind !== 'agy' || input.transport !== 'acp' || input.provider !== undefined
      : input.kind !== 'codex' || input.transport !== 'app-server')) invalid('unsupported-action')
    if (!agy && input.provider && input.provider !== point.provider) invalid('fork-provider')
    const key = JSON.stringify([input, choice.history])
    if (ticket.use) {
      if (ticket.use.key !== key) invalid('request-conflict')
      return structuredClone(await ticket.use.result)
    }
    if (this.reserved) invalid('member-busy')
    if (ticket.previous !== this.pending?.previewId) invalid('fork-expired')
    const config = agy ? { ...input } : { ...input, provider: point.provider, model: input.model || point.model }
    // A room edit during the asynchronous fork must not replace the confirmed workspace.
    config.cwd ??= ticket.cwd
    if (native) {
      config.cwd = point.cwd
      config.preset = point.preset
      if (config.model === point.model) config.reasoningEffort ??= point.reasoningEffort
    }
    const member = this.host.describe(config)
    this.reserved = member.handle
    const result = Promise.resolve().then(() => validate(config)).then(() => this.create(member, config, ticket, choice))
      .finally(() => { this.reserved = undefined })
    ticket.use = { key, result }
    return structuredClone(await result)
  }

  private async persist(intent: ForkIntent) {
    this.host.check()
    this.pending = intent
    await this.host.commit()
    this.host.check()
  }

  private async create(member: Member, config: MemberOptions, { cwd, point }: Ticket, choice: ForkChoice) {
    const { host, gateway } = this
    const { previewId } = choice
    const { room } = host
    host.check()
    if ('source' in point) {
      const driver = gateway.native()
      if (!driver) invalid('unsupported-action')
      const origin = { kind: 'dsh' as const, previewId, source: point.source, turn: point.turn,
        seq: point.seq, completedAt: point.completedAt }
      await this.persist(origin)
      const id = nativeSessionId.safeParse(await driver.create(point))
      if (!id.success || id.data === point.source) invalid('fork-uncertain')
      await this.persist({ ...origin, target: id.data })
      return this.publish(member, config, choice, origin, id.data)
    }
    if ('sessionId' in point) {
      const { bindingKey } = gateway.prepare({ memberId: member.id, cwd, kind: 'agy', transport: 'acp',
        model: config.model, reasoningEffort: config.reasoningEffort, permission: config.permission,
        mode: config.mode, terminalSandbox: config.terminalSandbox })
      const origin = { kind: 'agy' as const, previewId, source: point.sessionId, updatedAt: point.updatedAt }
      await this.persist(origin)
      const result = await gateway.run({ action: 'agy-create', cwd, point })
      if (result.type === 'failed') invalid(result.code)
      if (result.type !== 'created' || result.target === point.sessionId) invalid('fork-uncertain')
      await this.persist({ ...origin, target: result.target })
      return this.publish(member, config, choice, origin, result.target, bindingKey)
    }
    const rules = forkIntroduction + '\n\n' + instructions(room.name, member)
    const { bindingKey } = gateway.prepare({
      memberId: member.id, cwd, kind: 'codex', transport: 'app-server', modelProvider: config.provider,
      model: config.model, reasoningEffort: config.reasoningEffort, permission: config.permission,
      approvalPolicy: config.approvalPolicy, interactions: config.interactions, instructions: rules,
    })
    const policy = codexPermissions.parse({ sandbox: config.permission ?? 'read-only', approvalPolicy: config.approvalPolicy ?? 'never' })
    const origin = { previewId, source: point.threadId, turn: point.turnId, completedAt: point.completedAt }
    await this.persist(origin)
    const result = await gateway.run({
      action: 'create', cwd, point, previewId, ...policy, input: !!config.interactions?.input,
      model: config.model, effort: config.reasoningEffort,
    })
    if (result.type === 'failed') invalid(result.code)
    if (result.type !== 'created' || result.target === point.threadId) invalid('fork-uncertain')
    const { target } = result
    try {
      await this.persist({ ...origin, target })
      const init = await gateway.run({ action: 'initialize', previewId, target, instructions: rules })
      if (init.type === 'failed') invalid(init.code)
      if (init.type !== 'done') invalid('fork-uncertain')
      host.check()
    } catch (error) {
      await gateway.run({ action: 'release', previewId }).catch(() => {})
      throw error
    }
    return this.publish(member, config, choice, origin, target, bindingKey)
  }

  /** Publish the member and retire the intent in the same storage commit.
   * Native and Antigravity send their one-time introduction with the first actual room followup. */
  private async publish(member: Member, config: MemberOptions, choice: ForkChoice,
    origin: ForkOrigin, target: string, bindingKey?: string) {
    const { host } = this
    const { room } = host
    const stored: StoredMember = {
      fork: origin, id: member.id, createdAt: member.createdAt, options: config, paused: false,
      instructionVersion: ROOM_INSTRUCTION_VERSION, lastSeq: choice.history === 'room' ? 0 : room.nextSeq - 1,
      binding: { memberId: member.id, roomId: room.id, kind: config.kind, cwd: config.cwd ?? room.cwd, bindingKey,
        sessionId: target, owner: bindingOwner(config, host.identityRef), firstTurnPending: config.kind !== 'codex' },
    }
    this.pending = undefined
    try {
      const added = host.attach(member, config, stored)
      await host.flush()
      return added
    } catch (error) {
      this.pending = { ...origin, target }
      throw error
    }
  }
}
