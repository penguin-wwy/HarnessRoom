/** DSH host projection of the Runtime's read-only backend catalog. */
import type { Backend, PermissionField, PermissionOption } from '../../../contracts/room-ui/v2.js'
import type {
  PermissionField as RuntimePermissionField, RemoteBackend,
} from '../../../vendor/agent-room-runtime/index.js'

/** DSH Native is injected by this host; the Runtime only knows external workers. */
export const NATIVE_BACKEND: Backend = {
  kind: 'dsh', mode: 'native', streaming: true, permissionFields: [],
}

function optionView(option: RuntimePermissionField['options'][number]): PermissionOption {
  return {
    value: structuredClone(option.value),
    ...(option.label === undefined ? {} : { label: option.label }),
  }
}

function fieldView(field: RuntimePermissionField): PermissionField {
  return {
    name: field.name,
    source: field.source,
    options: field.options.map(optionView),
    ...(field.defaultValue === undefined ? {} : { defaultValue: structuredClone(field.defaultValue) }),
    onCreate: field.onCreate,
    // This host exposes creation only. Advertise editing once the authorized
    // update endpoint and the member-state projection are installed together.
    updateAt: null,
  }
}

/**
 * Copy only RoomHost fields. Ownership, worker keys and launch configuration
 * remain on the trusted side even if a future Runtime result carries them.
 */
export function projectRemoteBackend(raw: RemoteBackend): Backend {
  return {
    kind: raw.kind, mode: raw.mode, transport: raw.transport, streaming: raw.streaming,
    permissionFields: raw.permissionFields.map(fieldView),
  } as Backend
}

export interface BackendCatalog {
  listRemoteBackends(): readonly RemoteBackend[]
}

/**
 * The M4.1 frontend formally supports the two long connections that predate
 * this stage. The Runtime already installs MiniMax ACP and CLI drivers; those
 * remain futureOnly until the M4.2/M4.3 frontend stages widen this gate.
 */
const M41_REMOTE_ROUTES: ReadonlySet<string> = new Set(['kimi:acp', 'codex:app-server'])

export function isM41RemoteRoute(kind: string, transport: string | undefined): boolean {
  return transport !== undefined && M41_REMOTE_ROUTES.has(`${kind}:${transport}`)
}

export function listPublicBackends(runtime: BackendCatalog): Backend[] {
  return [NATIVE_BACKEND, ...runtime.listRemoteBackends()
    .filter(backend => isM41RemoteRoute(backend.kind, backend.transport))
    .map(projectRemoteBackend)]
}

/** M4.1 create input: at most one onCreate field and only its declared values. */
export function allowedCreatePermission(fields: readonly PermissionField[], permission: unknown): boolean {
  if (permission === undefined) return true
  const create = fields.filter(field => field.onCreate)
  return create.length === 1 && create[0]!.options.some(option => option.value === permission)
}
