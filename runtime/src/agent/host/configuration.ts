import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { effortId, modelId } from '../../contracts/models.js'
import type { AdapterBinding, RemoteAgentSpec, RemoteKind } from '../../contracts/agent.js'
import {
  agyModes, remoteCapabilities, RemoteConfigurationError, terminalSandboxes, type KimiProfile, type KimiProfiles,
  type RemoteMemberInput, type PreparedRemoteMember,
} from '../../contracts/configuration.js'
import { kind, spec } from '../../contracts/ipc.js'
import { validateProfiles } from '../transport/launch-profiles.js'

const hostSettings = z.strictObject({
  memberId: z.string().min(1).max(256), cwd: z.string().refine(value => isAbsolute(value) && !value.includes('\0')), kind,
  modelProvider: modelId.optional(), reasoningEffort: effortId.optional(), shareKimiWithWeb: z.literal(true).optional(),
  model: z.string().optional(), instructions: z.string().optional(), transport: z.string().optional(),
  approvalPolicy: z.enum(['never','on-request']).optional(), interactions: z.strictObject({ input: z.boolean() }).optional(),
  permission: z.string().optional(), mode: z.enum(agyModes).optional(), terminalSandbox: z.enum(terminalSandboxes).optional(), profileRef: z.string().optional(),
  home: z.string().optional(), command: z.string().optional(), args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
})

function environment(kind: RemoteKind): string {
  return JSON.stringify([process.getuid?.(), homedir(),
    kind === 'mcode' ? [process.env.MINIMAX_DATA_DIR, process.env.MINIMAX_PROFILE] :
    kind === 'kimi' ? process.env.KIMI_CODE_HOME : kind === 'codex' ? process.env.CODEX_HOME : undefined])
}

function matches(profile: KimiProfile, input: RemoteMemberInput): boolean {
  return profile.home === input.home && (profile.command ?? 'kimi') === (input.command ?? 'kimi') &&
    isDeepStrictEqual(profile.env ?? {}, input.env ?? {})
}

function profileRequired(input: RemoteMemberInput): boolean {
  return input.home !== undefined || Object.keys(input.env ?? {}).length > 0 ||
    (input.command !== undefined && input.command !== 'kimi')
}

/** Immutable per-runtime launch catalog. Untrusted records can only match an approved profile. */
export class RemoteConfiguration {
  readonly #profiles: KimiProfiles
  readonly #identity: string
  readonly #initial = { kimi: environment('kimi'), codex: environment('codex'), mcode: environment('mcode'), agy: environment('agy') }

  constructor(profiles: KimiProfiles = {}, identityRef = '') {
    this.#profiles = validateProfiles(profiles)
    this.#identity = identityRef
  }

  /** A trusted supervisor receives a private copy at construction. */
  launchProfiles(): KimiProfiles { return structuredClone(this.#profiles) }

  current(kind: RemoteKind): boolean {
    return this.#initial[kind] === environment(kind)
  }

  prepare(input: RemoteMemberInput, prior?: AdapterBinding): PreparedRemoteMember {
    const checked = hostSettings.safeParse(input)
    if (!checked.success) throw new RemoteConfigurationError('invalid-configuration')
    const { kind, transport, home, env, command, args, permission, profileRef, ...common } = checked.data
    const caps = remoteCapabilities(kind, transport)
    if (common.approvalPolicy === undefined) delete common.approvalPolicy
    if (common.mode === undefined) delete common.mode
    if (common.terminalSandbox === undefined) delete common.terminalSandbox
    if (common.interactions === undefined) delete common.interactions
    if (permission !== undefined && !caps.permissions.includes(permission)) {
      throw new RemoteConfigurationError('unsupported-permission')
    }
    if (!this.current(kind)) throw new RemoteConfigurationError('binding-mismatch')
    const custom = home !== undefined || command !== undefined || !!Object.keys(env ?? {}).length || args !== undefined
    if ((caps.transport === 'cli' || kind === 'mcode' || kind === 'agy') && (custom || profileRef !== undefined)) throw new RemoteConfigurationError('unmatched-profile')
    if (kind === 'codex' && (custom || profileRef !== undefined)) throw new RemoteConfigurationError('external-override')
    let ref = profileRef
    if (caps.supportsProfiles) {
      if (args !== undefined && !isDeepStrictEqual(args, ['acp'])) throw new RemoteConfigurationError('unmatched-profile')
      if (ref === undefined && profileRequired(checked.data)) {
        const candidates = Object.entries(this.#profiles).filter(([, profile]) => matches(profile, checked.data))
        if (candidates.length !== 1) throw new RemoteConfigurationError('unmatched-profile')
        ref = candidates[0]![0]
      }
      if (ref !== undefined && (!Object.hasOwn(this.#profiles, ref) ||
          (custom && !matches(this.#profiles[ref]!, checked.data)))) {
        throw new RemoteConfigurationError('unmatched-profile')
      }
    }
    const prepared = spec.safeParse({ ...common, kind, transport: caps.transport, ...(permission !== undefined && { permission }),
      ...(ref !== undefined && { profileRef: ref }) })
    if (!prepared.success) throw new RemoteConfigurationError('invalid-configuration')

    const selected = ref === undefined ? undefined : this.#profiles[ref]
    const bindingKey = createHash('sha256').update(JSON.stringify([
      this.#identity, this.#initial[kind], common.memberId, kind, caps.transport, common.cwd,
      ref, selected?.identityRef, selected?.home, selected?.command, Object.entries(selected?.env ?? {}).sort(),
      // Older AGY CLI bindings had no permission field. Inheriting local
      // settings must keep their key, including after a reset.
      kind === 'agy' && caps.transport === 'cli' && (!permission || permission === 'default')
        ? undefined : permission ?? caps.defaultPermission,
      ...(common.terminalSandbox === 'enabled' ? ['terminalSandbox'] : []),
      ...(common.mode && common.mode !== 'default' ? ['mode', common.mode] : []),
      ...(common.approvalPolicy || common.interactions ? [common.approvalPolicy, common.interactions?.input] : []),
    ])).digest('hex')
    if (prior) {
      if (prior.memberId !== common.memberId || prior.kind !== kind || prior.cwd !== common.cwd ||
          (prior.bindingKey !== undefined && prior.bindingKey !== bindingKey) ||
          typeof prior.firstTurnPending !== 'boolean' ||
          [prior.sessionId, prior.interruptedExecutionId].some(id => id !== undefined &&
            (typeof id !== 'string' || !id.trim() || id.length > 256))) {
        throw new RemoteConfigurationError('binding-mismatch')
      }
      if (prior.sessionId && !prior.bindingKey && (kind === 'mcode' || kind === 'agy' || caps.transport === 'cli' || ref || this.#identity || common.approvalPolicy || common.interactions || (permission && permission !== caps.defaultPermission))) {
        throw new RemoteConfigurationError('binding-key-required')
      }
    }
    return { spec: Object.freeze(prepared.data), bindingKey }
  }

  /** The plain registry does not accept host settings, even for an approved profile. */
  register(input: RemoteAgentSpec, prior?: AdapterBinding): PreparedRemoteMember {
    const parsed = spec.safeParse(input)
    if (!parsed.success) throw new RemoteConfigurationError('invalid-configuration')
    return this.prepare(parsed.data, prior)
  }
}
