/** Capture portable v1 snapshots and event sequences without a live Host. */
import { createMockRoomHost } from './mock.js'

export async function scenarios() {
  const empty = await createMockRoomHost({ empty: true }).getState()
  /** @type {Record<string, {initial: typeof empty, events: import('./v1.js').RoomEvent[], final: typeof empty}>} */
  const examples = {}
  for (const [name, text] of Object.entries({
    streaming: '@kimi Review the change',
    multiple: '@kimi @codex Check the release',
    failed: '@kimi /fail',
    cancelled: '@kimi /cancel',
  })) {
    const host = createMockRoomHost()
    const initial = await host.getState()
    if (!initial.room) throw new Error('Missing mock room')
    const room = initial.room.id
    /** @type {import('./v1.js').RoomEvent[]} */
    const events = []
    const stop = host.subscribe(room, event => events.push(event), () => {})
    await host.say({ room, text })
    while (host.advance()) { /* advance the scripted response to completion */ }
    stop()
    examples[name] = { initial, events, final: await host.getState(room) }
  }
  return { empty, ...examples }
}
