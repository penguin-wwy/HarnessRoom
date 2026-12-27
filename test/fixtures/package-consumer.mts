// Compiled and executed from a clean installation, without the source tree's tsconfig.
import { apply, inject, name, type PluginConfig, type PluginContext } from 'dsh-harness-room'
import type { ContextMode, RoomHost, Snapshot } from 'dsh-harness-room/room-ui/v2'

const pluginName: 'harness-room' = name
if (pluginName !== 'harness-room' || inject.join(',') !== 'webServer,tools' || typeof apply !== 'function') {
  throw new Error('Unexpected installed plugin exports')
}

export function mount(ctx: PluginContext): () => Promise<void> {
  const config: PluginConfig = {
    storage: 'sqlite',
    scheduling: { maxRunning: 3, maxRunningPerRoom: 2 },
    kimiProfiles: { sample: { identityRef: 'example' } },
  }
  // @ts-expect-error The plugin accepts only supported storage formats.
  apply(ctx, { storage: 'invalid' })
  return apply(ctx, config)
}

export async function mode(host: RoomHost, room: string): Promise<ContextMode> {
  const snapshot: Snapshot = await host.getState(room)
  // @ts-expect-error Room IDs must be strings.
  await host.getState(123)
  return snapshot.room.contextMode
}
