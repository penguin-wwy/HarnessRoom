import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { agyModes, codexSandboxes, RemoteConfigurationError, type PermissionField, type PermissionValues } from './configuration.js'
import type { AgyMode, TerminalSandbox } from './agent.js'

export const codexPermissions = z.strictObject({ sandbox: z.enum(codexSandboxes), approvalPolicy: z.enum(['never', 'on-request']) })

/** Only these public enum values may leave a failed Codex handshake. Never expose roots or raw settings. */
export const permissionMismatch = z.strictObject({
  expected: codexPermissions,
  actual: z.strictObject({
    sandbox: z.enum(['readOnly', 'workspaceWrite', 'dangerFullAccess', 'externalSandbox']).nullable(),
    approvalPolicy: z.enum(['never', 'on-request', 'untrusted', 'on-failure', 'granular']).nullable(),
  }),
})
export type PermissionMismatch = z.infer<typeof permissionMismatch>

export class PermissionMismatchError extends Error {
  readonly code = 'permission_mismatch'
  constructor(readonly mismatch: PermissionMismatch) {
    super('permission_mismatch')
  }
}

export interface MemberPermissions {
  readonly memberId: string
  readonly configRevision: number
  readonly desired: PermissionValues
  readonly effective: PermissionValues | null
  readonly effectiveRevision: number | null
  readonly applyState: 'pending' | 'applied' | 'rejected' | 'unknown'
  readonly error: string | null
  readonly mismatch?: PermissionMismatch
}

export type PermissionUpdate = {
  room: string
  memberId: string
  expectedRevision: number
} & (
  | { action: 'set'; values: PermissionValues }
  | { action: 'reset'; values?: never }
)

export interface PermissionChange {
  configRevision: number
  values: PermissionValues
}

export interface PermissionReceipt {
  memberId: string
  configRevision: number
  /** A CLI flag is staged until its process successfully completes. */
  effective: PermissionValues | null
}

const id = z.string().min(1).max(256)
const revision = z.int().nonnegative()
export const permissionValues = z.record(id, z.json())
const target = { room: id, memberId: id, expectedRevision: revision }
export const permissionUpdate = z.discriminatedUnion('action', [
  z.strictObject({ ...target, action: z.literal('set'), values: permissionValues.refine(v => Object.keys(v).length > 0) }),
  z.strictObject({ ...target, action: z.literal('reset') }),
]) satisfies z.ZodType<PermissionUpdate>

export const permissionState = z.strictObject({
  memberId: id, configRevision: revision, desired: permissionValues,
  effective: permissionValues.nullable(), effectiveRevision: revision.nullable(),
  applyState: z.enum(['pending', 'applied', 'rejected', 'unknown']),
  error: z.enum(['unsupported-permission', 'confirmation-unavailable', 'permission-mismatch']).nullable(),
  mismatch: permissionMismatch.optional(),
}).refine(s => (s.effective === null) === (s.effectiveRevision === null)
  && (s.effectiveRevision === null || s.effectiveRevision <= s.configRevision)
  && (s.applyState !== 'applied' || (s.effectiveRevision === s.configRevision && !s.error))
  && (s.applyState !== 'pending' || !s.error)
  && (s.applyState !== 'rejected' || !!s.error)) satisfies z.ZodType<MemberPermissions>

/** Preserve JSON types and case. Only advertised option values may enter a driver. */
export function acceptsValues(fields: readonly PermissionField[], values: PermissionValues): boolean {
  return Object.entries(values).every(([name, value]) => fields.some(field =>
    field.name === name && field.options.some(option => isDeepStrictEqual(option.value, value))))
}

/** The original scalar denotes only the primary field. Verify the complete mapping first. */
export function scalarPermission(fields: readonly PermissionField[], values: PermissionValues): string | undefined {
  const field = fields[0]
  if (!field?.updateAt || !acceptsValues(fields, values)) {
    throw new RemoteConfigurationError('unsupported-permission')
  }
  if (!Object.hasOwn(values, field.name)) return undefined
  const value = values[field.name]
  if (typeof value !== 'string') throw new RemoteConfigurationError('unsupported-permission')
  return value
}

export function approvalPolicy(values: PermissionValues): 'never' | 'on-request' | undefined {
  const policy = values.approvalPolicy
  if (policy !== undefined && policy !== 'never' && policy !== 'on-request') {
    throw new RemoteConfigurationError('unsupported-permission')
  }
  return policy
}

export function agyMode(values: PermissionValues): AgyMode | undefined {
  const value = values.mode
  if (value !== undefined && (typeof value !== 'string' || !agyModes.includes(value as AgyMode))) {
    throw new RemoteConfigurationError('unsupported-permission')
  }
  return value as AgyMode | undefined
}

export function terminalSandbox(values: PermissionValues): TerminalSandbox | undefined {
  const value = values.terminalSandbox
  if (value !== undefined && value !== 'default' && value !== 'enabled') {
    throw new RemoteConfigurationError('unsupported-permission')
  }
  return value
}

/** Both directions of a native flag or mode change require backend confirmation. */
export function localPermission(field: PermissionField,
  prior: { permission?: string; mode?: AgyMode; terminalSandbox?: TerminalSandbox }, desired: PermissionValues): boolean {
  return field.source === 'local-policy' &&
    (prior.terminalSandbox ?? 'default') === (desired.terminalSandbox ?? 'default') &&
    (prior.mode ?? 'default') === (desired.mode ?? 'default') &&
    !field.options.some(option => option.source === 'native' &&
      (option.value === prior.permission || option.value === desired[field.name]))
}

/** A local change keeps the process flags and mode already selected for this member. */
export function localEffective(kind: string, permission: string | undefined, sandbox?: TerminalSandbox, mode?: AgyMode) {
  return { permission: permission ?? 'reject',
    ...(kind === 'agy' && { mode: mode ?? 'default', terminalSandbox: sandbox ?? 'default' }) }
}
