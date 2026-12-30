import type { RemoteAgentSpec } from '../../contracts/agent.js'

/** Only a member's validated choices can add flags. Never mutate shared argv. */
export function agyFlags(spec: RemoteAgentSpec): string[] {
  if (spec.kind !== 'agy') return []
  const flags: string[] = []
  if (spec.terminalSandbox === 'enabled') flags.push('--sandbox')
  if (spec.permission === 'bypassPermissions') flags.push('--dangerously-skip-permissions')
  return flags
}
