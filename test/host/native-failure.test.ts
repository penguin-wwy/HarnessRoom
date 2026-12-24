import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import type { Snapshot, TaskDetail } from '../../contracts/room-ui/v2.js'
import { deliveryView } from '../../src/integrations/dsh/http.js'
import { mountHost } from './mount.js'

test('a saved Native session preserves distinct failed attempts and sends the retried input only once', async t => {
  const { dir, fake, request, plugin } = await mountHost(t)
  const warn: string[] = []
  fake.ctx.logger.warn = (...args) => { warn.push(args.join(' ')) }
  const { rooms, adapters } = plugin.runtime
  const first = rooms.create({ name: 'Native', cwd: dir, members: [{ kind: 'dsh', handle: 'dev' }] })
  const room = first.id
  await first.send('@dev initial')
  await first.waitForIdle()
  const memberId = first.getSessions()[0]!.memberId
  const original = adapters.get(memberId).sessionId!
  assert.ok(original)
  await rooms.close(room)

  const agents = fake.ctx.get('agents') as { resume(input: { resumeSessionId: string }): Promise<unknown> }
  const resume = agents.resume.bind(agents)
  let count = 0
  agents.resume = async input => {
    assert.equal(input.resumeSessionId, original)
    if (++count === 1) throw Object.assign(new Error('PRIVATE_CREDENTIAL'), { name: 'SessionAlreadyOwnedError' })
    if (count === 2) throw new Error(`agent "${original}" is already registered`)
    return resume(input)
  }
  const service = rooms.open(room)
  const stream = await request('GET', '/v2/events?room=' + room)
  t.after(() => stream.close())
  const state = async () => (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  const last = async () => (await state()).deliveries.at(-1)!
  const retry = async (requestId: string) => {
    const entry = await last()
    const input = { room, requestId, streamId: (await state()).streamId, taskId: entry.id,
      executionId: entry.executionId, expectedRevision: entry.control!.revision }
    const result = await request('POST', '/v2/task/retry', input)
    assert.equal(result.status, 200)
    assert.deepEqual((await request('POST', '/v2/task/retry', input)).payload, result.payload)
    await service.waitForIdle()
  }
  await service.send('@dev PRIVATE_PROMPT')
  await service.waitForIdle()
  const write = await last()
  assert.equal(write.error, 'session_busy')
  assert.deepEqual(write.nativeFailure, { stage: 'session-write-owner', reason: 'writer-active' })
  assert.deepEqual(write.control?.allowedActions, ['retry'])
  await retry('one')
  const duplicate = await last()
  assert.equal(duplicate.id, write.id)
  assert.notEqual(duplicate.executionId, write.executionId)
  assert.deepEqual(duplicate.nativeFailure, { stage: 'agent-register', reason: 'agent-already-registered' })
  assert.deepEqual(stream.events.flatMap(e => e.type === 'delivery' && e.delivery.nativeFailure ? [e.delivery.nativeFailure] : []),
    [write.nativeFailure, duplicate.nativeFailure])
  assert.equal(fake.dsh.followups, 1, 'only the initial turn ran')
  assert.equal(warn.length, 2)
  for (const [i, row] of [write, duplicate].entries()) {
    assert.ok(warn[i]!.includes(memberId) && warn[i]!.includes(row.executionId!))
    assert.ok(warn[i]!.includes(row.nativeFailure!.stage))
  }
  assert.doesNotMatch(warn.join(' '), /PRIVATE|harness-[a-f0-9]{8}-/)
  assert.doesNotMatch(JSON.stringify([write, duplicate]), /PRIVATE|SessionAlreadyOwnedError|stack|exceptions/)

  await retry('two')
  const success = await last()
  assert.equal(success.id, write.id)
  assert.equal(success.state, 'replied')
  assert.equal(success.nativeFailure, undefined)
  assert.equal(adapters.get(memberId).sessionId, original)
  assert.equal(fake.dsh.inputs.filter(s => s.includes('PRIVATE_PROMPT')).length, 1)
  assert.equal((await state()).messages.filter(m => m.text.includes('PRIVATE_PROMPT')).length, 1)
  assert.equal(fake.dsh.creates, 1)
  await rooms.close(room)
  const db = new DatabaseSync(join(dir, 'runtime-v3.sqlite'), { readOnly: true })
  try {
    const rows = db.prepare('SELECT outcome,native_turn FROM executions WHERE task=? ORDER BY attempt').all(write.id)
    assert.deepEqual(rows.map(row => row.outcome), ['failed', 'failed', 'completed'])
    assert.deepEqual(rows.slice(0, 2).map(row => row.native_turn), [null, null])
    assert.ok(rows[2]?.native_turn)
    const record = db.prepare('SELECT payload FROM deliveries WHERE task=?').get(write.id)
    assert.doesNotMatch(String(record!.payload), /PRIVATE|SessionAlreadyOwnedError|stack|exceptions/)
  } finally { db.close() }
  const restored = await state()
  const query = new URLSearchParams({ room, streamId: restored.streamId!, taskId: success.id, executionId: success.executionId! })
  const response = await request('GET', '/v2/task?' + query)
  assert.equal(response.status, 200)
  const { attempts } = response.payload.detail as TaskDetail
  assert.deepEqual(attempts.map(a => a.nativeFailure), [write.nativeFailure, duplicate.nativeFailure, undefined])
  assert.deepEqual(attempts.map(a => a.executionId), [write.executionId, duplicate.executionId, success.executionId])
})

test('a failed delivery cannot publish extra fields or mismatched native diagnostic categories', () => {
  const row = { state: 'failed', error: 'resume_failed' }
  const detail = { stage: 'session-open', reason: 'session-missing' }
  assert.deepEqual(deliveryView({ ...row, nativeFailure: detail }).nativeFailure, detail)
  for (const nativeFailure of [{ ...detail, message: 'PRIVATE' }, { ...detail, reason: 'PRIVATE' },
    { ...detail, stage: 'model-select' }, { ...detail, stage: 'PRIVATE' }]) {
    assert.equal(deliveryView({ ...row, nativeFailure }).nativeFailure, undefined)
  }
  assert.equal(deliveryView({ state: 'replied', nativeFailure: detail }).nativeFailure, undefined)
})
