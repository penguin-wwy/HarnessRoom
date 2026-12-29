/** Public facts only. Probes never return command output, account identifiers or directories. */
export type LoginStatus = 'authenticated' | 'not-logged-in' | 'not-required' | 'unknown'
export interface CommandCheck {
  status: 'available' | 'missing' | 'failed' | 'timeout'
  version?: string
  login: LoginStatus
}
export interface EnvironmentReport {
  node: string
  sqlite: { supported: boolean; version?: string }
  commands: Record<'codex' | 'kimi' | 'mcode' | 'agy', CommandCheck>
  daemon: { status: 'available' | 'missing' | 'unavailable' | 'timeout'; login: LoginStatus }
}
