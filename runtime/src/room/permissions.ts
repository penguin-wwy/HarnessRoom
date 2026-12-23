import type { AgentAdapter, ExecutionResult } from '../contracts/agent.js'
import { resolveRemoteBackend, type PermissionField, type PermissionValues } from '../contracts/configuration.js'
import { acceptsValues, approvalPolicy, PermissionMismatchError, scalarPermission,
  type MemberPermissions, type PermissionMismatch, type PermissionUpdate } from '../contracts/permissions.js'
import type { Member, MemberOptions } from '../contracts/room.js'
import { invalid } from './segments.js'

/** One member's desired settings and last confirmed private binding move together. */
export class MemberPolicy {
  private readonly field?: PermissionField
  private readonly fields: readonly PermissionField[] = []
  private readonly cli: boolean
  private prepared?: number
  private key?: string
  private readonly member: Member
  private readonly options: MemberOptions
  private readonly adapter: AgentAdapter

  constructor(member: Member, options: MemberOptions, adapter: AgentAdapter, saved?: MemberPermissions) {
    this.member = member
    this.options = options
    this.adapter = adapter
    this.cli = options.transport === 'cli'
    this.key = adapter.bindingKey
    if (options.kind === 'dsh' || !adapter.applyPermissions) return
    this.fields = resolveRemoteBackend({ kind: options.kind, transport: options.transport }).permissionFields
    const field = this.fields[0]
    if (!field?.updateAt) return
    this.field = field
    if (saved) {
      member.permissions = structuredClone(saved)
      return
    }
    const desired = { ...(options.permission !== undefined && { [field.name]: options.permission }),
      ...(options.approvalPolicy && { approvalPolicy: options.approvalPolicy }) }
    const local = field.source === 'local-policy'
    member.permissions = {
      memberId: member.id, configRevision: 0, desired, error: null,
      effective: local ? { [field.name]: options.permission ?? field.defaultValue! } : null,
      effectiveRevision: local ? 0 : null, applyState: local ? 'applied' : 'unknown',
    }
  }

  get bindingKey(): string | undefined { return this.field ? this.key : this.adapter.bindingKey }
  get blocked(): boolean { return !!this.member.permissions?.error }
  get pending(): boolean {
    const state = this.member.permissions
    return state?.applyState === 'pending' && state.configRevision !== this.prepared
  }
  get immediate(): boolean { return this.field?.updateAt === 'immediate' }

  request(update: PermissionUpdate): MemberPermissions {
    const state = this.member.permissions
    if (!state || !this.field || !this.adapter.applyPermissions) invalid('unsupported-permission')
    if (state.configRevision !== update.expectedRevision || !Number.isSafeInteger(state.configRevision + 1)) {
      invalid('stale-configuration')
    }
    const desired = update.action === 'reset' ? {} : structuredClone(update.values)
    scalarPermission(this.fields, desired)
    this.prepared = undefined
    const { mismatch: _previous, ...prior } = state
    return this.member.permissions = { ...prior, desired, configRevision: state.configRevision + 1,
      applyState: 'pending', error: null }
  }

  /** Keep a failed resume separate from the last confirmed pair and any newer edit. */
  observe(mismatch?: PermissionMismatch): boolean {
    const state = this.member.permissions
    if (!state || this.cli || !this.field || state.error || state.applyState === 'pending') return false
    if (mismatch && this.options.kind === 'codex') {
      this.member.permissions = { ...state, applyState: 'unknown', mismatch }
      return true
    }
    const value = this.adapter.confirmedPermission
    if (value === undefined || (state.configRevision !== 0 && this.options.kind !== 'codex')) return false
    const policy = this.adapter.confirmedApprovalPolicy
    if (this.options.kind === 'codex' && (value !== (this.options.permission ?? 'read-only') ||
        policy !== (this.options.approvalPolicy ?? 'never'))) return false
    const effective = { [this.field.name]: value, ...(policy && { approvalPolicy: policy }) }
    if (!acceptsValues(this.fields, effective) ||
        (!state.mismatch && state.effective?.[this.field.name] === value && state.effective.approvalPolicy === policy)) return false
    const { mismatch: _previous, ...prior } = state
    this.member.permissions = { ...prior, effective, effectiveRevision: state.configRevision, applyState: 'applied', error: null }
    return true
  }

  async apply(): Promise<void> {
    const state = this.member.permissions!
    const field = this.field!
    const { configRevision, desired } = state
    try {
      const reply = await this.adapter.applyPermissions!({ configRevision, values: structuredClone(desired) })
      if (state !== this.member.permissions) return
      if (reply.configRevision !== configRevision || reply.memberId !== this.member.id) {
        throw new Error('confirmation-unavailable')
      }
      if (reply.effective === null && this.cli) {
        this.prepared = configRevision
        return
      }
      if (!reply.effective || !acceptsValues(this.fields, reply.effective) ||
          !Object.hasOwn(reply.effective, field.name)) throw new Error('confirmation-unavailable')
      const requested = desired[field.name] ?? field.defaultValue
      if (requested !== undefined && reply.effective[field.name] !== requested) throw new Error('confirmation-unavailable')
      if (this.options.kind === 'codex' && !this.cli &&
          reply.effective.approvalPolicy !== (desired.approvalPolicy ?? 'never')) throw new Error('confirmation-unavailable')
      this.confirm(reply.effective)
    } catch (cause) {
      if (state !== this.member.permissions) return
      if (cause instanceof PermissionMismatchError) {
        this.member.permissions = { ...state, applyState: 'rejected', error: 'permission-mismatch', mismatch: cause.mismatch }
        return
      }
      const refused = (cause as { code?: string } | null)?.code === 'unsupported-permission'
      this.member.permissions = { ...state, applyState: refused ? 'rejected' : 'unknown',
        error: refused ? 'unsupported-permission' : 'confirmation-unavailable' }
    }
  }

  /** A failed resume can be retried after detachment. CLI flags are confirmed only by a successful command. */
  onResult(result: ExecutionResult): void {
    const state = this.member.permissions
    if (result.status === 'failed' && result.permissionMismatch) this.observe(result.permissionMismatch)
    if (!this.cli || !state || (this.prepared !== state.configRevision && state.configRevision !== 0)) return
    if (result.status === 'completed') this.confirm(state.desired)
    else if (this.prepared !== undefined) {
      this.member.permissions = { ...state, applyState: 'unknown', error: 'confirmation-unavailable' }
    }
    this.prepared = undefined
  }

  private confirm(effective: PermissionValues): void {
    const state = this.member.permissions!
    const permission = scalarPermission(this.fields, state.desired)
    const policy = approvalPolicy(state.desired)
    if (policy) this.options.approvalPolicy = policy
    else delete this.options.approvalPolicy
    if (permission === undefined) {
      delete this.options.permission
      delete this.member.adapter.permission
    } else {
      this.options.permission = permission
      this.member.adapter.permission = permission
    }
    this.key = this.adapter.bindingKey
    this.member.permissions = { ...state, effective: structuredClone(effective), effectiveRevision: state.configRevision,
      applyState: 'applied', error: null }
  }
}
