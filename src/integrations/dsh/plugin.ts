/** Plugin assembly: one Runtime per instance, one route, seven tools, released newest first. */
import { createAdapters } from '../../adapters.js'
import { createHub } from '../../hub.js'
import { createRoomRoute } from '../../routes.js'
import { createStore } from '../../store.js'
import { resolveDataDirectory } from './directory.js'
import { createRoomHttp, type V2Rooms } from './http.js'
import { createRoomTools, storeIdentity } from './tools.js'
import { Disposers } from './lifecycle.js'
import { createNativeAdapter, type BindingStore, type NativeMember } from './native-adapter.js'
import { RoomApplication, type ExecutionLedger, type LegacyRooms, type ToolExec } from './application.js'
import { createRoutingAdapters, type LegacyAdapters } from './routing.js'
import { unavailableRuntime, type RuntimePort } from './runtime-port.js'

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
}

export interface MountOptions {
  ctx: PluginContext
  config?: PluginConfig
  /** 待联调: the packaged Runtime. Without it every migrated member reports a clear refusal. */
  runtime?: RuntimePort
  /** 待联调: v2 rooms exposed over `/v2/*`. Without them only the v1 routes answer. */
  rooms?: V2Rooms
  /** 待联调: active executions that bind a member's speech to its reply tree. */
  ledger?: ExecutionLedger
  env?: NodeJS.ProcessEnv
}

export interface MountedPlugin {
  directory: string
  /** Stops accepting work, then releases subscriptions, in-flight work, rooms, storage and the Runtime. */
  dispose(): Promise<void>
}

/** The legacy modules are plain JavaScript; these are the members this assembly uses. */
interface LegacyStore {
  close(): void
  findMember(roomId: string, reference: string): { adapter: { sessionId?: string } } | undefined
  touch(): void
}

interface LegacyHub {
  dispose(): void
  post(input: { roomId: string; from: Record<string, unknown>; text: string }): { id: string; seq: number }
  removeMember(roomId: string, reference: string): boolean
  subscribe(roomId: string, listener: (event: unknown) => void): () => void
}

interface LegacyRoute {
  handler(req: unknown, res: unknown): unknown
}

function refuse(res: { writeHead(status: number, headers: Record<string, string>): void; end(body: string): void }): void {
  res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ version: 1, ok: false, code: 'unloading', error: 'harness-room is unloading' }))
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
    // Registration order is the reverse of release order: the Runtime goes last.
    const runtime = options.runtime ?? unavailableRuntime()
    disposers.add('runtime', () => runtime.dispose())
    const store = createStore(directory, ctx.logger) as unknown as LegacyStore
    disposers.add('store', () => store.close())
    // The Runtime asks for a native adapter by member id; the room store keeps the resume reference.
    const nativeConfigs = new Map<string, NativeMember>()
    const bindings: BindingStore = {
      get(memberId) {
        const config = nativeConfigs.get(memberId)
        return config === undefined ? undefined : store.findMember(config.roomId, memberId)?.adapter.sessionId
      },
      set(memberId, sessionId) {
        const config = nativeConfigs.get(memberId)
        const stored = config === undefined ? undefined : store.findMember(config.roomId, memberId)
        if (stored !== undefined) {
          stored.adapter.sessionId = sessionId
          store.touch()
        }
      },
      clear(memberId) {
        const config = nativeConfigs.get(memberId)
        const stored = config === undefined ? undefined : store.findMember(config.roomId, memberId)
        if (stored !== undefined) {
          delete stored.adapter.sessionId
          store.touch()
        }
      },
    }
    runtime.useNative?.(spec => createNativeAdapter({ ctx, logger: ctx.logger, bindings }, nativeConfigs.get(spec.memberId) ?? {
      memberId: spec.memberId, roomId: '', cwd: spec.cwd, ...(spec.model === undefined ? {} : { model: spec.model }),
    }))
    const legacy = createAdapters({ ctx, logger: ctx.logger }) as unknown as LegacyAdapters
    const adapters = createRoutingAdapters({
      legacy,
      runtime,
      native: member => {
        nativeConfigs.set(member.id, {
          memberId: member.id, roomId: member.roomId ?? '', cwd: member.adapter.cwd ?? process.cwd(),
          ...(member.adapter.preset === undefined ? {} : { preset: member.adapter.preset }),
          ...(member.adapter.provider === undefined ? {} : { provider: member.adapter.provider }),
          ...(member.adapter.model === undefined ? {} : { model: member.adapter.model }),
        })
      },
    })
    disposers.add('adapters', () => adapters.dispose())
    const hub = createHub({ ctx, store, adapters, logger: ctx.logger }) as unknown as LegacyHub
    disposers.add('hub', () => hub.dispose())

    let accepting = true
    const v1Route = createRoomRoute(hub, store) as unknown as LegacyRoute
    const http = createRoomHttp({
      v1: { handler: (req, res) => v1Route.handler(req, res) },
      rooms: options.rooms ?? { protocolOf: () => undefined, get: () => undefined },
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
    // 待联调: activity records bind a member's speech to its execution; none exist yet.
    const ledger: ExecutionLedger = options.ledger ?? { active: () => undefined }
    const legacyRooms = { ...(store as object), ...(hub as object) } as unknown as LegacyRooms
    const app = new RoomApplication({ legacy: legacyRooms, rooms: options.rooms ?? { protocolOf: () => undefined, get: () => undefined }, ledger })
    disposers.add('waiters', () => app.close())
    for (const tool of createRoomTools({ app, identity: storeIdentity(legacyRooms, ledger), logger: ctx.logger })) {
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
