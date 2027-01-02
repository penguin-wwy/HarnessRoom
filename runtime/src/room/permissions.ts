import type { AgentAdapter, ExecutionResult } from '../contracts/agent.js'
import { resolveRemoteBackend, type PermissionField, type PermissionValues } from '../contracts/configuration.js'
import { acceptsValues, agyMode, approvalPolicy, localEffective, localPermission, PermissionMismatchError, scalarPermission, terminalSandbox,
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
      // Pre-sandbox and pre-mode ACP rooms launched with native defaults.
      if (options.kind === 'agy' && saved.effective) {
        const patch: Record<string, string> = {}
        if (saved.effective.terminalSandbox === undefined && options.terminalSandbox === undefined) {
          patch.terminalSandbox = 'default'
        }
        if (saved.effective.mode === undefined && options.mode === undefined) {
          patch.mode = 'default'
        }
        if (Object.keys(patch).length) {
          member.permissions = { ...member.permissions, effective: { ...saved.effective, ...patch } }
        }
      }
      return
    }
    const desired = { ...(options.permission !== undefined && { [field.name]: options.permission }),
      ...(options.mode && { mode: options.mode }),
      ...(options.terminalSandbox && { terminalSandbox: options.terminalSandbox }),
      ...(options.approvalPolicy && { approvalPolicy: options.approvalPolicy }) }
    const local = localPermission(field, {}, desired)
    member.permissions = {
      memberId: member.id, configRevision: 0, desired, error: null,
      effective: local ? localEffective(options.kind, options.permission, options.terminalSandbox, options.mode) : null,
      effectiveRevision: local ? 0 : null, applyState: local ? 'applied' : 'unknown',
    }
  }

  get bindingKey(): string | undefined { return this.field ? this.key : this.adapter.bindingKey }
  get blocked(): boolean { return !!this.member.permissions?.error }
  get pending(): boolean {
    const state = this.member.permissions
    return state?.applyState === 'pending' && state.configRevision !== this.prepared
  }
  get immediate(): boolean {
    const state = this.member.permissions
    if (!this.field || !state || !localPermission(this.field, this.options, state.desired)) return false
    // A member created with native flags or mode may not have launched successfully yet.
    return (this.options.terminalSandbox !== 'enabled' || this.adapter.confirmedTerminalSandbox === 'enabled') &&
      (!this.options.mode || this.options.mode === 'default' || this.adapter.confirmedMode === this.options.mode)
  }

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
    const mode = this.adapter.confirmedMode
    const sandbox = this.adapter.confirmedTerminalSandbox
    if (this.options.kind === 'codex' && (value !== (this.options.permission ?? 'read-only') ||
        policy !== (this.options.approvalPolicy ?? 'never'))) return false
    if (this.options.kind === 'agy' && (value !== (this.options.permission ?? 'reject') ||
        mode !== (this.options.mode ?? 'default') ||
        sandbox !== (this.options.terminalSandbox ?? 'default'))) return false
    const effective = { [this.field.name]: value, ...(policy && { approvalPolicy: policy }),
      ...(mode && { mode }), ...(sandbox && { terminalSandbox: sandbox }) }
    if (!acceptsValues(this.fields, effective) ||
        (!state.mismatch && state.effective?.[this.field.name] === value && state.effective.approvalPolicy === policy &&
          state.effective.mode === mode && state.effective.terminalSandbox === sandbox)) return false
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
      if (this.options.kind === 'agy' &&
          (reply.effective.terminalSandbox !== (desired.terminalSandbox ?? 'default') ||
            reply.effective.mode !== (desired.mode ?? 'default'))) throw new Error('confirmation-unavailable')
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
    if (result.status === 'completed') this.confirm(this.options.kind === 'agy'
      ? { permission: 'default', mode: 'default', terminalSandbox: 'default', ...state.desired } : state.desired)
    else if (this.prepared !== undefined) {
      this.member.permissions = { ...state, applyState: 'unknown', error: 'confirmation-unavailable' }
    }
    this.prepared = undefined
  }

  private confirm(effective: PermissionValues): void {
    const state = this.member.permissions!
    const permission = scalarPermission(this.fields, state.desired)
    const policy = approvalPolicy(state.desired)
    const mode = agyMode(state.desired)
    const sandbox = terminalSandbox(state.desired)
    if (mode) this.options.mode = mode
    else delete this.options.mode
    if (sandbox) this.options.terminalSandbox = sandbox
    else delete this.options.terminalSandbox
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
