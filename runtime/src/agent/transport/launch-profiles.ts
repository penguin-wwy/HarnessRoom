import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { RemoteConfigurationError, type KimiProfiles } from '../../contracts/configuration.js'
import { profileRef } from '../../contracts/ipc.js'

// Set only by the trusted fork owner. Never carry this descriptor into a
// model process, the general IPC schema or a public diagnostic.
const bootstrap = 'AGENT_ROOM_PRIVATE_KIMI_PROFILES'
const path = z.string().min(1).max(4096).refine(value => isAbsolute(value) && !value.includes('\0'))
const variable = z.string().regex(/^[A-Za-z_][A-Za-z_0-9]*$/).refine(name =>
  !/^(?:AGENT_ROOM_|NODE_|LD_|DYLD_|BASH_ENV$|ENV$|PATH$|IFS$|KIMI_CODE_HOME$)/i.test(name))
const profile = z.strictObject({
  identityRef: z.string().trim().min(1).max(256),
  home: path.optional(),
  command: path.optional(),
  env: z.record(variable, z.string().refine(value => !value.includes('\0'))).optional(),
})
const profiles = z.record(profileRef, profile)

export function validateProfiles(input: unknown): KimiProfiles {
  const checked = profiles.safeParse(input)
  if (!checked.success) throw new RemoteConfigurationError('invalid-configuration')
  return checked.data
}

/** Supply private settings only to the Kimi worker, separately from its user-facing commands. */
export function workerEnvironment(approved?: KimiProfiles): NodeJS.ProcessEnv {
  const env = { ...process.env }
  delete env[bootstrap]
  if (approved && Object.keys(approved).length) env[bootstrap] = JSON.stringify(approved)
  return env
}

export function launchProfile(ref?: string): { command?: string; env: NodeJS.ProcessEnv } {
  const env = workerEnvironment()
  if (ref === undefined) return { env }
  const data = process.env[bootstrap]
  const profiles = data && validateProfiles(JSON.parse(data))
  if (!profiles || !Object.hasOwn(profiles, ref)) throw new RemoteConfigurationError('unmatched-profile')
  const selected = profiles[ref]!
  const child = { ...env, ...selected.env }
  if (selected.home) child.KIMI_CODE_HOME = selected.home
  return { command: selected.command, env: child }
}
