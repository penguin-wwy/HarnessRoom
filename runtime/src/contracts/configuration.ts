import type { AdapterBinding, RemoteAgentSpec, RemoteKind } from './agent.js'

/** Operator-approved Kimi launch settings. Never accept this object in a room command. */
export interface KimiProfile {
  readonly identityRef: string
  readonly home?: string
  readonly command?: string
  readonly env?: Readonly<Record<string, string>>
}

export type KimiProfiles = Readonly<Record<string, KimiProfile>>

/** Trusted host configuration supplied for comparison only. */
export interface RemoteMemberInput extends RemoteAgentSpec {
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

export type RemoteConfigurationCode = 'invalid-configuration' | 'unsupported-transport' | 'unsupported-permission'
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

export function remoteCapabilities(kind: RemoteKind) {
  if (kind === 'kimi') return {
    kind, ownership: 'dedicated' as const, transport: 'acp' as const,
    permissions: ['reject', 'read-only', 'allow'] as readonly string[],
    defaultPermission: 'reject', supportsProfiles: true,
  }
  if (kind === 'codex') return {
    kind, ownership: 'external' as const, transport: 'app-server' as const,
    permissions: ['read-only', 'workspace-write'] as readonly string[],
    defaultPermission: 'read-only', supportsProfiles: false,
  }
  throw new RemoteConfigurationError('invalid-configuration')
}

export function supportedSelection(spec: Pick<RemoteAgentSpec, 'kind' | 'permission' | 'profileRef'>): boolean {
  const capabilities = remoteCapabilities(spec.kind)
  return (spec.permission === undefined || capabilities.permissions.includes(spec.permission)) &&
    (spec.profileRef === undefined || capabilities.supportsProfiles)
}
