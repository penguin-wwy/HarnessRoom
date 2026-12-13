/** Plugin data directory: explicit setting, then DSH_HOME, then the user's default. */
import { homedir } from 'node:os'
import { join } from 'node:path'

export function resolveDataDirectory(configured?: string, env: NodeJS.ProcessEnv = process.env): string {
  const explicit = configured?.trim()
  if (explicit !== undefined && explicit !== '') return explicit
  const home = env.DSH_HOME?.trim()
  return join(home !== undefined && home !== '' ? home : join(homedir(), '.dsh'), 'dsh-harness-room')
}
