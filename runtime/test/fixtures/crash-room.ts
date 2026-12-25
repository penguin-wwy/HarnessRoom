/** Kill only this child, in a scratch directory selected by the test parent. */
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { openRuntime, type AgentEvent, type Interaction, type RoomRecord } from '../../src/index.js'
import type { JournalBatch } from '../../src/contracts/journal.js'
import { SqliteRoomStore } from '../../src/storage/sqlite.js'

const [dir, checkpoint, nonce] = process.argv.slice(2)
assert(dir && dirname(dir) === resolve(tmpdir()) && /^m6-crash-[\w-]+$/.test(basename(dir)) && checkpoint && nonce)
assert.equal(readFileSync(join(dir, 'nonce'), 'utf8'), nonce)
const effect = (name: string) => appendFileSync(join(dir, 'observed'), name + '\n')
function exitAt(point: string) {
  if (point !== checkpoint) return
  effect('stop:' + point)
  process.kill(process.pid, 'SIGKILL')
}

class InstrumentedStore extends SqliteRoomStore {
  override async save(record: RoomRecord, changes?: JournalBatch) {
    const events = changes?.events.map(e => e.kind) ?? []
    if (events.includes('message.user')) exitAt('before-receive')
    if (events.includes('message.final')) exitAt('before-settle')
    if (events.includes('message.coordinator')) exitAt('plan-before-decision')
    if (events.includes('message.final')) exitAt('plan-before-reply')
    await super.save(record, changes)
    if (events.includes('message.coordinator')) exitAt('plan-decision')
    if (events.includes('message.final')) exitAt('plan-reply')
    for (const name of events) exitAt(name)
    if (changes?.acks.some(a => a.status === 'confirmed')) exitAt('ack-confirmed')
  }
}

let publish: (event: AgentEvent) => void = () => { }
const host = await openRuntime({
  store: new InstrumentedStore(dir),
  nativeFactory(spec) {
    let current: { taskId: string; executionId: string } | undefined
    let notify: Parameters<NonNullable<import('../../src/index.js').AgentAdapter['subscribeEvidence']>>[0] | undefined
    return {
      memberId: spec.memberId, sessionId: 'TEST-' + spec.memberId, status: 'ready', usesSessionInstructions: true,
      async connect() { }, async disconnect() { }, async reset() { }, async reconnect() { }, async dispose() { },
      async recover() { return false }, async cancel() { return true }, async snapshot() { return null },
      subscribe(fn) { if (!current) publish = fn; return () => { } },
      subscribeEvidence(fn) { notify = fn; return () => { } },
      requiresAck() { return true },
      async ack() {
        if (checkpoint.startsWith('plan-') && !spec.coordinator) exitAt('plan-ack')
        effect('ack')
        exitAt('ack-sent')
        if (current) notify?.({ kind: 'ack', status: 'confirmed', ...current })
      },
      async respond() {
        effect('answer')
        exitAt('answer-sent')
        return 'submitted' as const
      },
      async execute(input) {
        if (checkpoint.startsWith('plan-')) {
          effect(spec.coordinator ? 'coordinate' : 'execute')
          if (spec.coordinator) {
            exitAt('plan-deciding')
            const plan = { sequence: [{ agent: 'a', prompt: 'fix' }, { agent: 'b', prompt: 'review' }] }
            return { status: 'completed', text: 'Ordered.\n```decision\n' + JSON.stringify({ action: 'create_plan', plan }) + '\n```' }
          }
          exitAt('plan-sent')
          return { status: 'completed', text: 'done' }
        }
        effect('execute')
        current = { taskId: input.taskId, executionId: input.executionId }
        exitAt('sent')
        if (checkpoint === 'execution.busy') return { status: 'busy' }
        if (checkpoint.startsWith('interaction.') || checkpoint === 'answer-sent') {
          const d = { ...current, memberId: spec.memberId }
          const card: Interaction = { kind: 'input', blocking: true, title: 'PRIVATE_PROMPT', interactionId: 'card',
            revision: 0, openedAt: Date.now(), allowedActions: ['respond'], state: 'pending', ...d,
            questions: [{ format: 'text', prompt: 'PRIVATE_QUESTION', questionId: 'q', maxLength: 100 }] }
          publish({ ...d, sequence: 1, name: 'interaction.changed', interaction: card })
          await wait(6000)
        } else if (checkpoint === 'execution.cancelling') await wait(6000)
        return { status: 'completed', text: '/delegate @a follow up' }
      },
    }
  },
})
// The last registered adapter receives the task and delegates to the first.
const cwd = join(dir, 'workspace')
mkdirSync(cwd)
const room = host.rooms.create({ id: 'sample', name: 'Example', cwd, members: [{ kind: 'dsh', handle: 'a' }, { kind: 'dsh', handle: 'b' }] })
const member = room.getSessions()[1]!.memberId
room.subscribe(room.id, e => {
  if (e.type !== 'delivery' || e.delivery.memberId !== member) return
  const card = e.delivery.interactions?.find(i => i.state === 'pending')
  if (card && checkpoint !== 'interaction.input') {
    void room.respond('test', { room: room.id, streamId: e.streamId, memberId: member, taskId: card.taskId,
      executionId: card.executionId, interactionId: card.interactionId, expectedRevision: card.revision, requestId: 'answer-1',
      kind: 'input', answers: [{ questionId: 'q', text: 'PRIVATE_ANSWER' }] })
  }
})
await room.flush()
if (checkpoint.startsWith('plan-')) {
  const state = await room.getState(room.id)
  await room.orchestrate('owner', {
    room: room.id, action: 'configure', config: { kind: 'dsh' }, streamId: state.streamId,
    expectedRevision: 0, requestId: 'config'
  })
  await room.send('@a @b fix then review', { requestId: 'plan-send' })
  await wait(6000)
  throw new Error('Missing plan crash point')
}
await room.control(room.getSessions()[0]!.memberId, 'disconnect')
await room.say({ room: room.id, requestId: 'request-1', segments: [{ to: [member], text: 'start' }] })
if (checkpoint === 'execution.cancelling') {
  await wait(80)
  await room.cancel(room.getTasks()[0]!.taskId)
}
await wait(7000)
throw new Error('Missing crash point')
