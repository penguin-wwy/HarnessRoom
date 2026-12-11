/**
 * Process environment for one CLI or ACP member: the Host environment plus the
 * member's optional isolated home and explicit overrides.
 * @module dsh-harness-room/member-env
 */

/**
 * Build the environment for one member's backend process.
 * @param {object} member - the room member.
 * @returns {NodeJS.ProcessEnv} the process environment.
 */
export function memberEnvironment(member) {
  const env = { ...process.env, ...(member.adapter.env ?? {}) }
  const home = member.adapter.home
  if (home === undefined) return env
  if (member.adapter.kind === 'kimi') env.KIMI_CODE_HOME = home
  else if (member.adapter.kind === 'mcode') env.MINIMAX_DATA_DIR = home
  else if (member.adapter.kind === 'codex') env.CODEX_HOME = home
  return env
}
