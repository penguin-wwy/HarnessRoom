/** Entry points for room management and message streams. A room's protocol comes from its directory entry. */
import type { PanelSources, RoomAdmin, RoomDirectory, RoomHostV1, RoomRef } from '../types.js'

/** Every room of a v1 host speaks v1. */
export function defaultSources(roomHost: RoomHostV1 | RoomAdmin): PanelSources {
  const host = roomHost as RoomHostV1
  return {
    directory: {
      async list(): Promise<RoomRef[]> {
        const state = await host.getState(null)
        return state.rooms.map(room => ({ id: room.id, name: room.name, protocol: 1 }))
      },
    },
    admin: roomHost as RoomAdmin,
    stream: { v1: host },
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
