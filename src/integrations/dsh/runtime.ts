/** The packaged Runtime: compiled from runtime/ into vendor/ and shipped under dist/vendor/. */
import { createRuntime, type RoomCaller } from '../../../vendor/agent-room-runtime/index.js'
import type { V2Rooms } from './http.js'

export { createRuntime }
export type Runtime = ReturnType<typeof createRuntime>

/** The trusted host panel: the only caller that may manage rooms and read the unfiltered feed. */
export const HOST_CALLER: RoomCaller = { kind: 'human', permissions: ['manage', 'read', 'say', 'control'] }

/** The Runtime's own room directory behind the narrow port the HTTP layer uses. */
export function runtimeRooms(runtime: Runtime): V2Rooms {
  return {
    protocolOf: id => runtime.rooms.protocolOf(id),
    get: id => runtime.rooms.get(id),
  }
}
