/**
 * Host half of dsh-harness-room: a group-chat room service and its model-facing
 * tools. The room is an independent message bus, not a single agent session:
 * members are DSH sessions, Codex, Kimi Code or MiniMax backends, and the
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
 * On a Host context that provides Cordis effects, the cleanup is owned by the
 * row's fiber; other hosts receive the disposer directly.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the Host context.
 * @param {{
 *   dataDir?: string,
 *   storage?: 'sqlite' | 'json',
 *   scheduling?: { maxRunning?: number, maxRunningPerRoom?: number },
 *   identityRef?: string,
 *   shareKimiWithWeb?: boolean,
 *   kimiProfiles?: Record<string, { identityRef: string, home?: string, command?: string, env?: Record<string, string> }>,
 * }} [config] - the row configuration.
 * @returns {() => Promise<void>} the disposer for this plugin instance.
 */
export function apply(ctx, config = {}) {
  const plugin = assembleRoomPlugin({ ctx, config })
  const dispose = () => plugin.dispose()
  // A live row unload disposes the fiber, so the cleanup must be an effect
  // owned by that fiber rather than only a return value of apply.
  if (typeof ctx.effect === 'function') return ctx.effect(() => dispose)
  return dispose
}
