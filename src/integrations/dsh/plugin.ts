/** Plugin assembly: one Runtime per instance, one route, seven tools, released newest first. */
import type { KimiProfiles } from '../../../vendor/agent-room-runtime/index.js'
import { createAdapters } from '../../adapters.js'
import { createHub } from '../../hub.js'
import { createRoomRoute } from '../../routes.js'
import { createStore } from '../../store.js'
import { RoomApplication, type LegacyRooms, type ToolExec } from './application.js'
import { resolveDataDirectory } from './directory.js'
import { createRoomHttp, type V2Admin } from './http.js'
import { Disposers } from './lifecycle.js'
import { createNativeAdapter, type BindingStore } from './native-adapter.js'
import { createRoutingAdapters, type LegacyAdapters } from './routing.js'
import { createRuntime, HOST_CALLER, runtimeRooms, type Runtime } from './runtime.js'
import { createRoomTools } from './tools.js'

export interface PluginLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
}

export interface PluginContext {
  logger: PluginLogger
  webServer: { register(route: unknown): () => void }
  tools: { register(tool: unknown): () => void }
  /** DSH services the native adapter and the legacy adapters read. */
  on(event: string, listener: (...args: any[]) => void): () => void
  get(name: string): unknown
}

export interface PluginConfig {
  dataDir?: string
  /** Stable, non-secret host identity used to bind saved remote sessions. */
  identityRef?: string
  /** Operator-approved Kimi launch profiles. Room input can only select them by reference. */
  kimiProfiles?: KimiProfiles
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

/** The legacy modules are plain JavaScript; these are the members this assembly uses. */
interface LegacyStore {
  close(): void
  findMember(roomId: string, reference: string): { adapter: { sessionId?: string } } | undefined
  touch(): void
}

interface LegacyRoute {
  handler(req: unknown, res: unknown): unknown
}

interface LegacyHub {
  dispose(): void
  post(input: { roomId: string; from: Record<string, unknown>; text: string }): { id: string; seq: number }
  removeMember(roomId: string, reference: string): boolean
  subscribe(roomId: string, listener: (event: unknown) => void): () => void
}

function refuse(res: { writeHead(status: number, headers: Record<string, string>): void; end(body: string): void }): void {
  res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ version: 1, ok: false, code: 'unloading', error: 'harness-room is unloading' }))
}

/** Management of v2 rooms for the trusted panel, through the Runtime's application. */
function v2Admin(runtime: Runtime): V2Admin {
  const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
  return {
    list: () => runtime.rooms.list(),
    async createRoom(input) {
      const { room } = await runtime.application.createRoom(HOST_CALLER, {
        name: input.name, cwd: input.cwd ?? process.cwd(),
        contextMode: input.contextMode === 'full' || input.contextMode === 'direct' ? input.contextMode : 'group',
        protocol: 2,
      })
      return { id: room.id, name: room.name }
    },
    archive: async room => (await runtime.application.archive(HOST_CALLER, room)).removed,
    async addMember(room, input) {
      const name = text(input.name)
      if (name === undefined) throw Object.assign(new Error('invalid-member'), { code: 'invalid-member' })
      const kind = text(input.kind) ?? 'dsh'
      if (kind !== 'dsh' && kind !== 'kimi' && kind !== 'codex') {
        throw Object.assign(new Error('unsupported-backend'), { code: 'unsupported-backend' })
      }
      // Only public member fields travel; command, home, env and timeouts are not panel settings.
      return await runtime.application.addMember(HOST_CALLER, {
        room, kind, name, handle: text(input.handle) ?? name,
        ...(text(input.role) === undefined ? {} : { role: text(input.role) }),
        ...(text(input.brief) === undefined ? {} : { brief: text(input.brief) }),
        ...(text(input.cwd) === undefined ? {} : { cwd: text(input.cwd) }),
        ...(text(input.model) === undefined ? {} : { model: text(input.model) }),
        ...(text(input.provider) === undefined ? {} : { provider: text(input.provider) }),
        ...(text(input.preset) === undefined ? {} : { preset: text(input.preset) }),
        ...(text(input.permission) === undefined ? {} : { permission: text(input.permission) }),
      })
    },
    removeMember: async (room, member) => (await runtime.application.removeMember(HOST_CALLER, { room, member })).removed,
  }
}

export async function mountRoomPlugin(options: MountOptions): Promise<MountedPlugin> {
  return assembleRoomPlugin(options)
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
      ...(options.entry === undefined ? {} : { entry: options.entry }),
      ...(identityRef === undefined ? {} : { identityRef }),
      ...(options.config?.kimiProfiles === undefined ? {} : { kimiProfiles: options.config.kimiProfiles }),
    })
    disposers.add('runtime', () => runtime.dispose())
    const store = createStore(directory, ctx.logger) as unknown as LegacyStore
    disposers.add('store', () => store.close())
    // v1 rooms keep a native member's resume reference in the plugin store; v2 rooms
    // receive theirs from the Runtime as a binding.
    const bindings: BindingStore = {
      get(memberId) {
        for (const room of (store as unknown as { listRooms(): Array<{ id: string }> }).listRooms()) {
          const stored = store.findMember(room.id, memberId)
          if (stored !== undefined) return stored.adapter.sessionId
        }
        return undefined
      },
      set(memberId, sessionId) {
        for (const room of (store as unknown as { listRooms(): Array<{ id: string }> }).listRooms()) {
          const stored = store.findMember(room.id, memberId)
          if (stored !== undefined) {
            stored.adapter.sessionId = sessionId
            store.touch()
            return
          }
        }
      },
      clear(memberId) {
        for (const room of (store as unknown as { listRooms(): Array<{ id: string }> }).listRooms()) {
          const stored = store.findMember(room.id, memberId)
          if (stored !== undefined) {
            delete stored.adapter.sessionId
            store.touch()
            return
          }
        }
      },
    }
    runtime.useNative((spec, binding) => createNativeAdapter({ ctx, logger: ctx.logger, bindings }, spec, binding))
    const legacy = createAdapters({ ctx, logger: ctx.logger }) as unknown as LegacyAdapters
    const adapters = createRoutingAdapters({ legacy, runtime, persistBinding: () => store.touch() })
    disposers.add('adapters', () => adapters.dispose())
    const hub = createHub({ ctx, store, adapters, logger: ctx.logger }) as unknown as LegacyHub
    disposers.add('hub', () => hub.dispose())

    let accepting = true
    const v1Route = createRoomRoute(hub, store) as unknown as LegacyRoute
    const http = createRoomHttp({
      v1: { handler: (req, res) => v1Route.handler(req, res) },
      rooms: runtimeRooms(runtime),
      admin: v2Admin(runtime),
      logger: ctx.logger,
    })
    disposers.add('route', ctx.webServer.register({
      ...http.route,
      handler: (req: unknown, res: Parameters<typeof refuse>[0]) => {
        if (!accepting) {
          refuse(res)
          return undefined
        }
        return http.route.handler(req, res)
      },
    }))
    const legacyRooms = { ...(store as object), ...(hub as object) } as unknown as LegacyRooms
    const app = new RoomApplication({ legacy: legacyRooms, runtime })
    disposers.add('waiters', () => app.close())
    for (const tool of createRoomTools({ app, logger: ctx.logger })) {
      disposers.add(`tool:${tool.name}`, ctx.tools.register({
        ...tool,
        execute: async (args: unknown, exec: unknown) => {
          if (!accepting) throw new Error('harness-room is unloading')
          return tool.execute(args, exec as ToolExec | undefined)
        },
      }))
    }
    ctx.logger.info('harness-room: mounted in %s', directory)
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
