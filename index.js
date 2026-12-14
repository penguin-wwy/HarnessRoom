/**
 * Host half of dsh-harness-room: a group-chat room service and its model-facing
 * tools. The room is an independent message bus, not a single agent session:
 * members are DSH sessions, Codex, Kimi Code or MiniMax Code backends, and the
 * room router delivers each message to the members its @mentions name.
 * @module dsh-harness-room
 */
import { assembleRoomPlugin } from './dist/src/integrations/dsh/plugin.js'

/** Services the row needs before it mounts. */
export const inject = ['webServer', 'tools']

/** Plugin name for logs. */
export const name = 'harness-room'

/**
 * Mount the harness-room service, its HTTP route and its tools.
 *
 * The published package ships the compiled integration under `dist/`. From a source
 * checkout, run `npm run build:host` once before loading the plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the Host context.
 * @param {{
 *   dataDir?: string,
 *   identityRef?: string,
 *   kimiProfiles?: Record<string, { identityRef: string, home?: string, command?: string, env?: Record<string, string> }>,
 * }} [config] - the row configuration.
 * @returns {() => Promise<void>} the disposer for this plugin instance.
 */
export function apply(ctx, config = {}) {
  const plugin = assembleRoomPlugin({ ctx, config })
  return () => plugin.dispose()
}
