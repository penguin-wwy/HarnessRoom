/** Explicit opt-in only. Three short model turns in an empty temporary workspace. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRuntime, RoomService } from '../src/index.js'

const host = createRuntime()
const cwd = await mkdtemp(join(tmpdir(), 'room-handoff-'))
const room = new RoomService({ name: 'Smoke', mode: 'group', cwd, members: [
  { kind: 'codex', handle: 'codex', role: 'Developer' },
  { kind: 'kimi', handle: 'kimi', role: 'Reviewer' },
] }, host.adapters)
const markers = new Set<string>()
let starts = 0
const stop = room.subscribe(room.id, event => {
  if (event.type === 'delta') markers.add(event.deliveryId)
  if (event.type !== 'delivery') return
  const d = event.delivery
  if (d.state === 'accepted' && ++starts > 3) void room.cancel(d.id)
  if (d.completedAt) console.log(d.handle, d.outcome, d.error ?? '')
})
// Keep the verification harness bounded without introducing a business task timeout.
const guard = setTimeout(() => { void room.dispose() }, 120_000)
try {
  const state = await room.getState(room.id)
  const codex = state.members.find(m => m.handle === 'codex')!
  // Literal input: only the completed model output may wake Kimi.
  await room.say({ room: room.id, segments: [{ to: [codex.id], text:
    'Do not use tools. Delegate this task by replying exactly with the next line, with no quotes or formatting:\n' +
    '/delegate @kimi No tools or mentions. Choose a random six-digit number. Reply only with that number.' }] })
  await room.waitForIdle()
  const handoff = await room.getState(room.id)
  assert.deepEqual(handoff.deliveries.map(d => [d.handle, d.outcome]), [['codex', 'completed'], ['kimi', 'completed']])
  assert.equal(host.servers().length, 2)
  const review = handoff.messages.at(-1)!
  const number = review.text.match(/\d{6}/)?.[0]
  assert.ok(number, 'Reviewer did not supply a verification marker')
  await room.send('@codex Do not use tools or mentions. Repeat only the six-digit number the reviewer just sent in the room history.')
  await room.waitForIdle()
  const final = await room.getState(room.id)
  assert.equal(final.deliveries.length, 3)
  assert.equal(final.deliveries.at(-1)?.outcome, 'completed')
  assert.ok(final.messages.at(-1)?.text.includes(number), 'Member missed the return message')
  assert.equal(markers.size, 3)
  console.log('Verified two workers, one handoff, three streams and the group return audience')
} finally {
  stop()
  clearTimeout(guard)
  await room.dispose()
  await host.dispose()
  await rm(cwd, { recursive: true, force: true })
}
