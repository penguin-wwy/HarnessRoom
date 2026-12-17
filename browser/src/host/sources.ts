import type { PanelHost, PanelSources, RoomDirectory, RoomRef } from '../types.js'

export function defaultSources(host: PanelHost): PanelSources {
  return {
    directory: { list: async () => (await host.listRooms()).rooms }, admin: host, stream: host, inspect: host.inspect?.bind(host),
    respond: host.respond?.bind(host), continueQueue:host.continueQueue?.bind(host),
    controls: {
      allowed: ['cancel', 'retry', 'recover', 'reset'],
      cancel: host.cancel?.bind(host), retry: host.retry?.bind(host),
      recover: host.recover?.bind(host), reset: host.reset?.bind(host),
    },
  }
}

/** Stand-alone panels can use a local directory without management commands. */
export function createStaticDirectory(rooms: readonly RoomRef[]): RoomDirectory {
  return { async list() { return rooms.map(room => ({ ...room })) } }
}
