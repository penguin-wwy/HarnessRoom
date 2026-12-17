/** The packaged Runtime: compiled from runtime/ into vendor/ and shipped under dist/vendor/. */
import { createRuntime, type RoomCaller } from '../../../vendor/agent-room-runtime/index.js'

export { createRuntime }
export type Runtime = ReturnType<typeof createRuntime>

/** The trusted host panel: the only caller that may manage rooms and read the unfiltered feed. */
export const HOST_CALLER: RoomCaller = { kind: 'human', principalId: 'dsh-owner', permissions: ['manage', 'read', 'say', 'control', 'respond', 'history'] }
