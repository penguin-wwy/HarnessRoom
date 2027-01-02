import type { AdapterBinding, Mode, RemoteAgentSpec, RemoteKind } from './agent.js'

/** Operator-approved Kimi launch settings. Never accept this object in a room command. */
export interface KimiProfile {
  readonly identityRef: string
  readonly home?: string
  readonly command?: string
  readonly env?: Readonly<Record<string, string>>
}

export type KimiProfiles = Readonly<Record<string, KimiProfile>>

/** Trusted host configuration supplied for comparison only. */
export interface RemoteMemberInput extends Omit<RemoteAgentSpec, 'transport'> {
  readonly transport?: string
  readonly home?: string
  readonly env?: Readonly<Record<string, unknown>>
  readonly command?: string
  readonly args?: readonly string[]
}

export interface PreparedRemoteMember {
  readonly spec: RemoteAgentSpec
  readonly bindingKey: string
}

export type PrepareRemoteMember = (input: RemoteMemberInput, prior?: AdapterBinding) => PreparedRemoteMember

export type RemoteConfigurationCode = 'invalid-configuration' | 'unsupported-backend' | 'unsupported-transport' | 'unsupported-permission'
  | 'external-override' | 'unmatched-profile' | 'binding-mismatch' | 'binding-key-required'

/** Only categorical messages are safe across this boundary. */
export class RemoteConfigurationError extends Error {
  readonly code: RemoteConfigurationCode
  constructor(code: RemoteConfigurationCode) {
    super(code)
    this.name = 'RemoteConfigurationError'
    this.code = code
  }
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type PermissionValues = Readonly<Record<string, Json>>
export type ApplyAt = 'immediate' | 'next-turn' | 'next-session'
export interface PermissionField {
  readonly name: string
  readonly source: 'native' | 'local-policy'
  readonly options: readonly { value: Json; label?: string; source?: 'native' | 'local-policy'; updateAt?: ApplyAt }[]
  readonly defaultValue?: Json
  readonly onCreate: boolean
  readonly updateAt: ApplyAt | null
}

export type RemoteRoute =
  | { kind: 'codex'; transport: 'app-server'; mode: 'persistent' }
  | { kind: 'kimi' | 'mcode' | 'agy'; transport: 'acp'; mode: 'persistent' }
  | { kind: RemoteKind; transport: 'cli'; mode: 'oneshot' }

export type RemoteBackend = RemoteRoute & {
  readonly ownership: 'external' | 'dedicated'
  readonly streaming: boolean
  readonly interactions?: { approval: boolean; input: boolean }
  readonly permissionFields: readonly PermissionField[]
}

export interface BackendSelection {
  readonly kind: string
  readonly transport?: string
}

function choice(name: string, source: PermissionField['source'], updateAt: ApplyAt, defaultValue: string, ...others: string[]): PermissionField {
  return { name, source, onCreate: true, updateAt, defaultValue,
    options: [defaultValue, ...others].map(value => ({ value })) }
}

export const codexSandboxes = ['read-only', 'workspace-write', 'danger-full-access'] as const
export const agyModes = ['default', 'accept-edits', 'auto', 'plan'] as const
export const terminalSandboxes = ['default', 'enabled'] as const

const agyApproval: PermissionField = {
  name: 'permission', source: 'local-policy', onCreate: true, updateAt: 'immediate', defaultValue: 'reject',
  options: [{ value: 'reject' }, { value: 'ask' },
    { value: 'bypassPermissions', source: 'native', updateAt: 'next-session' }],
}

// One entry per installed driver. Listing or resolving a route never contacts a backend.
const drivers: readonly RemoteBackend[] = [
  { kind: 'kimi', mode: 'persistent', transport: 'acp', ownership: 'dedicated', streaming: true,
    interactions: { approval: true, input: false },
    permissionFields: [choice('permission', 'local-policy', 'immediate', 'reject', 'read-only', 'allow', 'ask')] },
  { kind: 'codex', mode: 'persistent', transport: 'app-server', ownership: 'external', streaming: true,
    interactions: { approval: true, input: true },
    permissionFields: [choice('sandbox', 'native', 'next-session', ...codexSandboxes),
      choice('approvalPolicy', 'native', 'next-session', 'never', 'on-request')] },
  { kind: 'mcode', mode: 'persistent', transport: 'acp', ownership: 'dedicated', streaming: true,
    permissionFields: [{ name: 'permissionMode', source: 'native', onCreate: true, updateAt: 'next-turn',
      options: [{ value: 'default' }, { value: 'auto' }, { value: 'bypassPermissions' }] }] },
  { kind: 'agy', mode: 'persistent', transport: 'acp', ownership: 'dedicated', streaming: true,
    interactions: { approval: true, input: false },
    permissionFields: [agyApproval, choice('mode', 'native', 'next-turn', ...agyModes),
      choice('terminalSandbox', 'native', 'next-session', ...terminalSandboxes)] },
  { kind: 'codex', mode: 'oneshot', transport: 'cli', ownership: 'dedicated', streaming: false,
    permissionFields: [{ name: 'sandbox', source: 'native', onCreate: true, updateAt: 'next-turn',
      options: codexSandboxes.map(value => ({ value })) }] },
  { kind: 'kimi', mode: 'oneshot', transport: 'cli', ownership: 'dedicated', streaming: false,
    permissionFields: [] },
  { kind: 'mcode', mode: 'oneshot', transport: 'cli', ownership: 'dedicated', streaming: false,
    permissionFields: [choice('permission', 'native', 'next-turn', 'smart', 'full', 'off')] },
  { kind: 'agy', mode: 'oneshot', transport: 'cli', ownership: 'dedicated', streaming: false,
    permissionFields: [choice('permission', 'native', 'next-turn', 'default', 'bypassPermissions'),
      choice('mode', 'native', 'next-turn', ...agyModes),
      choice('terminalSandbox', 'native', 'next-turn', ...terminalSandboxes)] },
]

export function listRemoteBackends(): readonly RemoteBackend[] {
  return structuredClone(drivers)
}

function lookup(kind: string, transport?: string): RemoteBackend | undefined {
  // The two original V2 routes have stable defaults even if more drivers are installed.
  const selected = transport === undefined
    ? kind === 'kimi' ? 'acp' : kind === 'codex' ? 'app-server' : undefined
    : transport
  return drivers.find(driver => driver.kind === kind && driver.transport === selected)
}

export function resolveRemoteBackend(input: BackendSelection): RemoteBackend {
  if (!input || typeof input !== 'object' || Object.keys(input).some(key => key !== 'kind' && key !== 'transport')) {
    throw new RemoteConfigurationError('invalid-configuration')
  }
  const route = lookup(input.kind, input.transport)
  if (route) return structuredClone(route)
  throw new RemoteConfigurationError(drivers.some(driver => driver.kind === input.kind)
    ? 'unsupported-transport' : 'unsupported-backend')
}

export function workerRoute(kind: RemoteKind, mode: Mode): RemoteBackend {
  const route = drivers.find(driver => driver.kind === kind && driver.mode === mode)
  if (!route) throw new RemoteConfigurationError('unsupported-transport')
  return structuredClone(route)
}

/** Scalar view for hosts using the original V2 registration API. */
export function remoteCapabilities(kind: RemoteKind, transport?: string) {
  const route = resolveRemoteBackend({ kind, transport })
  const field = route.permissionFields[0]
  return { kind, ownership: route.ownership, transport: route.transport,
    permissions: field?.options.flatMap(o => typeof o.value === 'string' ? [o.value] : []) ?? [],
    defaultPermission: typeof field?.defaultValue === 'string' ? field.defaultValue : undefined,
    supportsProfiles: route.kind === 'kimi' && route.transport === 'acp' }
}

export function supportedSelection(spec: Pick<RemoteAgentSpec, 'kind' | 'transport' | 'permission' | 'profileRef' | 'approvalPolicy' | 'mode' | 'terminalSandbox' | 'interactions' | 'modelProvider' | 'reasoningEffort' | 'shareKimiWithWeb'>): boolean {
  const route = lookup(spec.kind, spec.transport)
  return !!route && (!spec.modelProvider || route.kind === 'codex') &&
    (spec.mode === undefined || (route.kind === 'agy' && agyModes.includes(spec.mode))) &&
    (spec.terminalSandbox === undefined || (route.kind === 'agy' && terminalSandboxes.includes(spec.terminalSandbox))) &&
    (!spec.reasoningEffort || !(route.kind === 'kimi' && route.transport === 'cli')) &&
    ((spec.approvalPolicy === undefined && spec.interactions === undefined) ||
    (route.kind === 'codex' && route.transport === 'app-server')) && (spec.permission === undefined ||
    !!route.permissionFields[0]?.options.some(option => option.value === spec.permission)) &&
    ((spec.profileRef === undefined && spec.shareKimiWithWeb === undefined) ||
      (route.kind === 'kimi' && route.transport === 'acp'))
}
