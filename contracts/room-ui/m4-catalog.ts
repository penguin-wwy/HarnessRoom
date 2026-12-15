/** Offline capability catalog and data samples. Never used as a production capability source. */
import type {
  AddNow, Backend, ListBackends, MemberPermissions, PermissionField, Update,
} from './v2.js'

const kimiPermission: PermissionField = {
  name: 'permission', source: 'local-policy', onCreate: true, updateAt: null, defaultValue: 'reject',
  options: [{ value: 'reject' }, { value: 'read-only' }, { value: 'allow' }],
}

const codexPermission: PermissionField = {
  name: 'sandbox', source: 'native', onCreate: true, updateAt: null, defaultValue: 'read-only',
  options: [{ value: 'read-only' }, { value: 'workspace-write' }],
}

const mcodeModePermission: PermissionField = {
  name: 'permissionMode', source: 'native', onCreate: true, updateAt: null,
  options: [{ value: 'default' }, { value: 'auto' }, { value: 'bypassPermissions' }],
}

const codexCliPermission: PermissionField = {
  name: 'sandbox', source: 'native', onCreate: true, updateAt: null,
  options: [{ value: 'read-only' }, { value: 'workspace-write' }, { value: 'danger-full-access' }],
}

const mcodeCliPermission: PermissionField = {
  name: 'permission', source: 'native', onCreate: true, updateAt: null, defaultValue: 'smart',
  options: [{ value: 'smart' }, { value: 'full' }, { value: 'off' }],
}

export const dshBackend: Backend = {
  kind: 'dsh', mode: 'native', streaming: true, permissionFields: [],
}

export const kimiBackend: Backend = {
  kind: 'kimi', mode: 'persistent', transport: 'acp', streaming: true, permissionFields: [kimiPermission],
}

export const codexBackend: Backend = {
  kind: 'codex', mode: 'persistent', transport: 'app-server', streaming: true, permissionFields: [codexPermission],
}

/** The catalog that a host with the current Runtime drivers exposes. */
export const todayBackends: readonly Backend[] = [
  dshBackend, kimiBackend, codexBackend,
  { kind: 'mcode', mode: 'persistent', transport: 'acp', streaming: true, permissionFields: [mcodeModePermission] },
]
export const todayCatalog: ListBackends = { version: 2, ok: true, backends: todayBackends }

/** Preview of single-turn transports and permission updates. */
export const futureBackends: readonly Backend[] = [
  dshBackend,
  kimiBackend,
  {
    kind: 'codex', mode: 'persistent', transport: 'app-server', streaming: true,
    permissionFields: [{ ...codexPermission, updateAt: 'next-session' }],
  },
  { kind: 'mcode', mode: 'persistent', transport: 'acp', streaming: true, permissionFields: [mcodeModePermission] },
  { kind: 'codex', mode: 'oneshot', transport: 'cli', streaming: false, permissionFields: [codexCliPermission] },
  { kind: 'kimi', mode: 'oneshot', transport: 'cli', streaming: false, permissionFields: [] },
  { kind: 'mcode', mode: 'oneshot', transport: 'cli', streaming: false, permissionFields: [mcodeCliPermission] },
]
export const futureCatalog: ListBackends = { version: 2, ok: true, backends: futureBackends }

export const sampleAdds: readonly AddNow[] = [
  { room: 'demo', name: 'Native', kind: 'dsh' },
  { room: 'demo', name: 'Kimi', kind: 'kimi', transport: 'acp', permission: 'read-only' },
  { room: 'demo', name: 'Codex', kind: 'codex', transport: 'app-server', permission: 'read-only' },
  { room: 'demo', name: 'MiniMax', kind: 'mcode', transport: 'acp', permission: 'auto' },
]

export interface RejectedSelection {
  readonly kind: string
  readonly transport?: string
  readonly permission?: string
  readonly code: 'unsupported-backend' | 'unsupported-transport' | 'unsupported-permission'
}

export const sampleRejects: readonly RejectedSelection[] = [
  { kind: 'dsh', permission: 'read-only', code: 'unsupported-permission' },
  { kind: 'missing', transport: 'acp', code: 'unsupported-backend' },
  { kind: 'mcode', code: 'unsupported-transport' },
  { kind: 'mcode', transport: 'app-server', code: 'unsupported-transport' },
  { kind: 'mcode', transport: 'acp', permission: 'smart', code: 'unsupported-permission' },
  { kind: 'mcode', transport: 'cli', code: 'unsupported-transport' },
  { kind: 'codex', transport: 'cli', code: 'unsupported-transport' },
  { kind: 'kimi', transport: 'cli', code: 'unsupported-transport' },
  { kind: 'kimi', transport: 'app-server', code: 'unsupported-transport' },
  { kind: 'codex', transport: 'acp', code: 'unsupported-transport' },
  { kind: 'dsh', transport: 'cli', code: 'unsupported-transport' },
  { kind: 'codex', transport: 'app-server', permission: 'allow', code: 'unsupported-permission' },
  { kind: 'kimi', transport: 'acp', permission: 'workspace-write', code: 'unsupported-permission' },
]

/** M4.4 sample data only: native values keep their JSON type and field name. */
export const permissionUpdates: readonly Update[] = [
  { room: 'demo', memberId: 'demo-member', expectedRevision: 3, action: 'set', values: { sandbox: 'read-only' } },
  { room: 'demo', memberId: 'demo-member', expectedRevision: 4, action: 'reset' },
]

const confirmed: Pick<MemberPermissions, 'effective' | 'effectiveRevision'> = {
  effective: { sandbox: 'workspace-write' }, effectiveRevision: 3,
}
const pending: MemberPermissions = {
  ...confirmed, memberId: 'demo-member', configRevision: 4, desired: { sandbox: 'read-only' },
  applyState: 'pending', error: null,
}

export const permissionStates: Readonly<Record<'initial' | 'pending' | 'applied' | 'rejected' | 'unknown' | 'resetPending',
  MemberPermissions>> = {
  initial: {
    memberId: 'demo-member', configRevision: 3, desired: { sandbox: 'workspace-write' },
    effective: { sandbox: 'workspace-write' }, effectiveRevision: 3, applyState: 'applied', error: null,
  },
  pending,
  applied: { ...pending, effectiveRevision: 4, effective: { sandbox: 'read-only' }, applyState: 'applied' },
  rejected: { ...pending, applyState: 'rejected', error: 'unsupported-permission' },
  unknown: { ...pending, applyState: 'unknown', error: 'confirmation-unavailable' },
  resetPending: {
    ...pending, configRevision: 5, desired: {}, effectiveRevision: 4, effective: { sandbox: 'read-only' }, applyState: 'pending',
  },
}

function coded(code: RejectedSelection['code'] | 'invalid-configuration'): Error {
  return Object.assign(new Error(code), { code })
}

/** Legacy V2 requests without transport keep the two original defaults. */
export function selectBackend(backends: readonly Backend[], kind: string, transport?: string): Backend {
  if (backends.every(item => item.kind !== kind)) throw coded('unsupported-backend')
  const target = transport ?? (kind === 'codex' ? 'app-server' : kind === 'kimi' ? 'acp' : undefined)
  const matches = backends.filter(item => item.kind === kind && (item.transport ?? undefined) === target)
  if (!matches.length) throw coded('unsupported-transport')
  if (matches.length !== 1) throw coded('invalid-configuration')
  return matches[0]!
}

/** Match the M4.1 create rule: at most one onCreate field and only its declared values. */
export function validateBackend(backends: readonly Backend[], input: {
  kind: string
  transport?: string
  permission?: string
}): Backend {
  const route = selectBackend(backends, input.kind, input.transport)
  if (input.permission !== undefined) {
    const fields = route.permissionFields.filter(field => field.onCreate)
    if (fields.length !== 1 || !fields[0]!.options.some(option => option.value === input.permission)) {
      throw coded('unsupported-permission')
    }
  }
  return route
}
