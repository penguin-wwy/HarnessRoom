/** The installed plugin's public surface. Keep its types independent of the vendored Runtime. */
import { assembleRoomPlugin } from './plugin.js'

export const inject = ['webServer', 'tools']
export const name = 'harness-room'

export interface PluginLogger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
}

export interface PluginContext {
  logger: PluginLogger
  webServer: { register(route: unknown): () => void }
  tools: { register(tool: unknown): () => void }
  on(event: string, listener: (...args: unknown[]) => void): () => void
  get(name: string): unknown
  effect?(setup: () => () => Promise<void>): () => Promise<void>
}

export interface PluginConfig {
  dataDir?: string
  storage?: 'sqlite' | 'json'
  scheduling?: { maxRunning?: number; maxRunningPerRoom?: number }
  /** Stable, non-secret host identity used to bind saved remote sessions. */
  identityRef?: string
  /** Operator-approved profiles. Room input can only select them by reference. */
  kimiProfiles?: Readonly<Record<string, {
    readonly identityRef: string
    readonly home?: string
    readonly command?: string
    readonly env?: Readonly<Record<string, string>>
  }>>
  /** Grant CLI and Web visibility only on new Kimi ACP conversations. */
  shareKimiWithWeb?: boolean
}

/** Mount one room service and its tools. Cordis owns cleanup on live row unload. */
export function apply(ctx: PluginContext, config: PluginConfig = {}): () => Promise<void> {
  const plugin = assembleRoomPlugin({ ctx, config })
  const dispose = () => plugin.dispose()
  return typeof ctx.effect === 'function' ? ctx.effect(() => dispose) : dispose
}
