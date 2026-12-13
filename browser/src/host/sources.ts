/** Entry points for room management and message streams. A room's protocol comes from its directory entry. */
import type { PanelSources, RoomDirectory, RoomHostV1, RoomRef } from '../types.js'

/** Every room of a v1 host speaks v1. */
export function defaultSources(roomHost: RoomHostV1): PanelSources {
  return {
    directory: {
      async list(): Promise<RoomRef[]> {
        const state = await roomHost.getState(null)
        return state.rooms.map(room => ({ id: room.id, name: room.name, protocol: 1 }))
      },
    },
    admin: roomHost,
    stream: { v1: roomHost },
  }
}

/** Stand-in directory with explicit versions. Real hosts declare the protocol in room metadata. */
export function createStaticDirectory(rooms: readonly RoomRef[]): RoomDirectory {
  return {
    async list(): Promise<RoomRef[]> {
      return rooms.map(room => ({ ...room }))
    },
  }
}
