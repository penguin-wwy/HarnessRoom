import type { DirectoryCapabilities, PanelHost, PanelSources, RoomDirectory, RoomRef } from '../types.js'

export function defaultSources(host: PanelHost): PanelSources {
  let capabilities: DirectoryCapabilities | undefined
  return {
    directory: {
      async list() {
        const result = await host.listRooms()
        capabilities = result.capabilities
        return result.rooms
      },
      capabilities: () => capabilities,
    },
    ...(host.listArchives && host.getTimeline && { history: {
      listArchives: host.listArchives.bind(host), getTimeline: host.getTimeline.bind(host),
    } }),
    checkEnvironment: host.checkEnvironment?.bind(host),
    admin: host, stream: host, inspect: host.inspect?.bind(host),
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
