/**
 * Host half of dsh-harness-room: a group-chat room service and its model-facing
 * tools. The room is an independent message bus, not a single agent session:
 * members are DSH sessions, Codex, Kimi Code or MiniMax Code backends, and the
 * room router delivers each message to the members its @mentions name.
 * @module dsh-harness-room
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createStore } from './src/store.js'
import { createAdapters } from './src/adapters.js'
import { createHub } from './src/hub.js'
import { createRoomRoute } from './src/routes.js'
import { createRoomTools } from './src/tools.js'

/** Services the row needs before it mounts. */
export const inject = ['webServer', 'tools']

/** Plugin name for logs. */
export const name = 'harness-room'

/**
 * Resolve the plugin-owned data directory: `$DSH_HOME/dsh-harness-room`.
 * @param {string | undefined} configured - an explicit directory from the row config.
 * @returns {string} the absolute directory.
 */
function dataDirectory(configured) {
  if (typeof configured === 'string' && configured.trim() !== '') return configured.trim()
  const home = process.env.DSH_HOME
  const base = home !== undefined && home.trim() !== '' ? home.trim() : join(homedir(), '.dsh')
  return join(base, 'dsh-harness-room')
}

/**
 * Mount the harness-room service, its HTTP route and its tools.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the Host context.
 * @param {{ dataDir?: string }} [config] - the row configuration.
 */
export function apply(ctx, config = {}) {
  const dir = dataDirectory(config.dataDir)
  const store = createStore(dir, ctx.logger)
  const adapters = createAdapters({ ctx, logger: ctx.logger })
  const hub = createHub({ ctx, store, adapters, logger: ctx.logger })

  ctx.effect(() => {
    const disposers = [ctx.webServer.register(createRoomRoute(hub, store))]
    for (const tool of createRoomTools(hub, store)) disposers.push(ctx.tools.register(tool))
    return () => {
      for (const dispose of disposers.splice(0)) {
        try {
          dispose()
        } catch {
          // A row already unloaded; unregistering twice is not a failure.
        }
      }
      hub.dispose()
      adapters.dispose()
    }
  })

  ctx.logger.info('harness-room: %d room(s) in %s', store.listRooms().length, dir)
}
