/** Plugin assembly: one Runtime per instance, one route, seven tools, released newest first. */
import type { KimiProfiles, Scheduling } from '../../../vendor/agent-room-runtime/index.js'
import { RoomApplication, type ToolExec } from './application.js'
import { listPublicBackends } from './backends.js'
import { nativeCatalog } from './model-catalog.js'
import { environmentChecks } from './environment.js'
import { refusal } from './errors.js'
import { resolveDataDirectory } from './directory.js'
import { createRoomHttp } from './http.js'
import { Disposers } from './lifecycle.js'
import { createNativeAdapter } from './native-adapter.js'
import { nativeForks } from './native-fork.js'
import { createRuntime, type Runtime } from './runtime.js'
import { createRoomTools } from './tools.js'

export interface PluginLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
}

export interface PluginContext {
  logger: PluginLogger
  webServer: { register(route: unknown): () => void }
  tools: { register(tool: unknown): () => void }
  /** DSH services the native adapter uses. */
  on(event: string, listener: (...args: any[]) => void): () => void
  get(name: string): unknown
}

export interface PluginConfig {
  dataDir?: string
  storage?: 'sqlite' | 'json'
  scheduling?: Scheduling
  /** Stable, non-secret host identity used to bind saved remote sessions. */
  identityRef?: string
  /** Operator-approved Kimi launch profiles. Room input can only select them by reference. */
  kimiProfiles?: KimiProfiles
  /** Grant CLI and Web visibility only on new Kimi ACP conversations. */
  shareKimiWithWeb?: boolean
}

export interface MountOptions {
  ctx: PluginContext
  config?: PluginConfig
  /** The Runtime. Omitted in production: this plugin instance creates and owns one. */
  runtime?: Runtime
  /** Worker entry for the Runtime. Defaults to the packaged one. */
  entry?: URL
  env?: NodeJS.ProcessEnv
}

export interface MountedPlugin {
  directory: string
  runtime: Runtime
  /** Stops accepting work, then releases subscriptions, in-flight work, rooms, storage and the Runtime. */
  dispose(): Promise<void>
}

export async function mountRoomPlugin(options: MountOptions): Promise<MountedPlugin> {
  const plugin = assembleRoomPlugin(options)
  try { await plugin.runtime.ready; return plugin }
  catch (error) { await plugin.dispose().catch(() => {}); throw error }
}

/**
 * Mount synchronously: every registration happens before this returns, and a failure
 * releases what was already registered before it rethrows.
 */
export function assembleRoomPlugin(options: MountOptions): MountedPlugin {
  const { ctx } = options
  const disposers = new Disposers()
  try {
    const directory = resolveDataDirectory(options.config?.dataDir, options.env)
    const identityRef = options.config?.identityRef
    if (identityRef !== undefined && typeof identityRef !== 'string') {
      throw new Error('identityRef must be a string')
    }
    // Registration order is the reverse of release order: the Runtime goes last.
    const runtime = options.runtime ?? createRuntime({
      dataDir: directory,
      ...(options.config?.storage === undefined ? {} : { storage: options.config.storage }),
      scheduling: options.config?.scheduling,
      shareKimiWithWeb: options.config?.shareKimiWithWeb,
      ...(options.entry === undefined ? {} : { entry: options.entry }),
      ...(identityRef === undefined ? {} : { identityRef }),
      ...(options.config?.kimiProfiles === undefined ? {} : { kimiProfiles: options.config.kimiProfiles }),
    })
    disposers.add('runtime', () => runtime.dispose())
    const models = nativeCatalog(ctx)
    runtime.useNative((spec, binding) => createNativeAdapter({ ctx, logger: ctx.logger }, spec, binding), models, nativeForks(ctx))
    let accepting = true
    const ready = runtime.ready.then(() => null, error => {
      const failure = refusal(error)
      ctx.logger.warn('harness-room: storage unavailable (%s)', failure.code)
      return failure.code === 'internal' ? refusal({ code: 'storage-failed' }) : failure
    })
    const app = new RoomApplication(runtime)
    const checks = environmentChecks(ctx, runtime)
    disposers.add('environment', checks.close)
    const http = createRoomHttp({
      rooms: runtime.rooms, admin: app, logger: ctx.logger, checkEnvironment: checks.check,
      ready, accepting: () => accepting,
    })
    disposers.add('route', ctx.webServer.register(http.route))
    for (const event of ['llm/adapters-updated', 'llm/models-updated']) {
      disposers.add(event, ctx.on(event, () => {
        models.invalidate()
        if (accepting) http.invalidateModels()
      }))
    }
    for (const tool of createRoomTools({ app, backends: listPublicBackends(runtime), logger: ctx.logger })) {
      disposers.add(`tool:${tool.name}`, ctx.tools.register({
        ...tool,
        execute: async (args: unknown, exec: unknown) => {
          const failure = runtime.rooms.isReady ? null : await ready
          if (!accepting) throw new Error('harness-room is unloading')
          if (failure) throw Object.assign(new Error(failure.message), { code: failure.code })
          return tool.execute(args, exec as ToolExec | undefined)
        },
      }))
    }
    ctx.logger.info('harness-room: registered with %s storage', runtime.storage)
    return {
      directory,
      runtime,
      dispose() {
        accepting = false
        // Open streams end before the route is unregistered.
        http.close()
        return disposers.dispose()
      },
    }
  } catch (error) {
    // A failed mount leaves nothing behind; a cleanup failure must not hide the cause.
    void disposers.rollback().catch(() => {})
    throw error
  }
}
