/** Entry points for room management and message streams. A room's protocol comes from its directory entry. */
import type { PanelSources, RoomAdmin, RoomDirectory, RoomHostV1, RoomHostV2, RoomRef } from '../types.js'

/**
 * Rooms of a v1 host speak v1 unless their metadata declares protocol 2. The protocol
 * is read from the directory, never probed by sending.
 */
export function defaultSources(roomHost: RoomHostV1 | RoomAdmin, v2?: RoomHostV2): PanelSources {
  const host = roomHost as RoomHostV1
  return {
    directory: {
      async list(): Promise<RoomRef[]> {
        const state = await host.getState(null)
        return state.rooms.map(room => ({
          id: room.id,
          name: room.name,
          protocol: (room as { protocol?: unknown }).protocol === 2 ? 2 : 1,
        }))
      },
    },
    admin: roomHost as RoomAdmin,
    stream: { v1: host, ...(v2 === undefined ? {} : { v2 }) },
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
