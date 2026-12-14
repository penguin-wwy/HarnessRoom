/** Entry points for room management and message streams. A room's protocol comes from its directory entry. */
import type { AdminCapabilities, PanelSources, RoomAdmin, RoomDirectory, RoomHostV1, RoomHostV2, RoomRef } from '../types.js'

/**
 * Rooms of a v1 host speak v1 unless their metadata declares protocol 2. The protocol
 * is read from the directory, never probed by sending.
 */
export function defaultSources(roomHost: RoomHostV1 | RoomAdmin, v2?: RoomHostV2): PanelSources {
  const host = roomHost as RoomHostV1
  // The host declares its management capabilities with the directory; they follow the latest state.
  let declared: AdminCapabilities | undefined
  return {
    directory: {
      async list(): Promise<RoomRef[]> {
        const state = await host.getState(null)
        declared = (state as { capabilities?: AdminCapabilities }).capabilities
        return state.rooms.map(room => {
          const extra = room as { protocol?: unknown; removal?: unknown }
          return {
            id: room.id,
            name: room.name,
            protocol: extra.protocol === 2 ? 2 : 1,
            ...(extra.removal === 'archive' ? { removal: 'archive' as const } : {}),
          }
        })
      },
    },
    admin: { ...(roomHost as RoomAdmin), get capabilities() { return declared } },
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
