import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { openHistory, type RoomCaller } from '../src/index.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const owner = { kind: 'human', principalId: 'demo', permissions: ['read', 'history'] } as const
const bounds = { timeout: 15000 }

test('a complete offline timeline links transfers, replies and retry attempts without accessing the backend', bounds, async t => {
  const { room, rt, a, b, c, start, calls, dataDir, num, finish } = await sqlRoom(t)
  const id = room.id
  const req = await room.send('@a@b handle')
  await until(() => calls.length === 2)
  const one = calls.find(m => m.member === a)!
  const two = calls.find(m => m.member === b)!
  finish(b, { status: 'failed', code: 'backend_failure' })
  await until(() => num("SELECT count(*) FROM executions WHERE outcome='failed'") === 1)
  await room.flush()
  room.retry(two.taskId)
  await until(() => calls.length === 3)
  await room.sayAs(a, [{ to: [c], text: 'look at this' }], one, 'transfer-1')
  await until(() => calls.length === 4)
  finish(a, { status: 'completed', text: 'first result' })
  finish(b, { status: 'completed', text: 'second result' })
  finish(c, { status: 'completed', text: 'third result' })
  await room.waitForIdle()
  await rt.rooms.archive(id)
  assert.equal((await rt.application.listArchives(owner)).rooms[0]?.id, id)
  await rt.dispose()
  const reader = await openHistory(dataDir, owner)
  try {
    const all = await reader.getTimeline({ room: id, limit: 100 })
    assert.equal(all.through, all.items.length)
    assert.equal(all.items.at(-1)?.kind, 'room.archived')
    assert.deepEqual(all.items.map(r => r.roomEventSeq), all.items.map((_, i) => i + 1))
    const tree = await reader.getTimeline({ room: id, rootMessageId: req.message.id, limit: 100 })
    const messages = tree.items.filter(i => i.message)
    assert.deepEqual(messages.map(m => m.message!.seq), [1, 2, 3, 4, 5])
    assert.equal(messages.find(r => r.message?.text === 'third result')?.message?.replyTo, messages[1]?.messageId)
    assert.equal(messages.find(r => r.message?.text === 'third result')?.message?.replySeq, 2)
    assert.deepEqual(tree.items.filter(e => e.kind === 'task.queued').map(e => e.trigger?.text), ['handle', 'handle', 'look at this'])
    assert.deepEqual(messages.filter(m => m.executionId === one.executionId).map(m => m.kind), ['message.transfer', 'message.final'])
    const scoped = await reader.getTimeline({ room: id, taskId: two.taskId })
    assert.deepEqual(scoped.items.filter(r => r.kind === 'execution.prepared').map(r => r.executionId), [two.executionId, calls[2]!.executionId])
    assert.doesNotMatch(JSON.stringify(all), /PRIVATE|binding|native_turn|workerId|cwd|sessionId|Current request|answerText/)
    const cli = fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))
    for (const args of [['--archives'], ['--timeline', id, '--root', req.message.id, '--messages']]) {
      const out = spawnSync(process.execPath, [cli, '--data-dir', dataDir, ...args], { input: '@all must not run\n', encoding: 'utf8', timeout: 5000 })
      assert.equal(out.status, 0, out.stderr)
      assert.equal(out.stdout.trim().split('\n').length, args.length === 1 ? 1 : 5)
      assert.doesNotMatch(out.stdout, /PRIVATE|native_turn|Current request|must not run/)
    }
  } finally { await reader.close() }
  const host = await start()
  assert.deepEqual(host.rooms.list(), [])
  assert.equal((await host.application.getTimeline(owner, { room: id, view: 'messages' })).items.length, 5)
  assert.deepEqual(host.servers(), [])
  assert.throws(() => host.adapters.get(a), /Unknown member/)
  assert.equal(calls.length, 4)
})

test('a signed, high-water page is scoped to a human, room, filter and view; revocation takes effect on every request', bounds, async t => {
  const { room, rt, a, finish, calls } = await sqlRoom(t)
  const id = room.id
  const app = rt.application
  const second = await app.createRoom({ kind: 'human' }, { name: 'other', cwd: process.cwd() })
  const filter = { room: id, limit: 2 }
  const page = await app.getTimeline(owner, filter)
  assert(page.next)
  const token = page.next
  await room.send('@a work')
  await until(() => calls.length === 1)
  finish(a, { status: 'completed', text: 'ok' })
  await room.waitForIdle()
  const rest = await app.getTimeline(owner, { ...filter, page: token })
  assert.equal(rest.through, page.through)
  assert.equal(page.items.length + rest.items.length, page.through)
  assert(!rest.next)
  assert((await app.getTimeline(owner, filter)).through > rest.through)
  for (const caller of [{ kind: 'unknown' }, { kind: 'human' }, { ...owner, permissions: ['read'] },
    { ...owner, permissions: ['history'] }, { ...owner, roomIds: ['other'] }, { kind: 'external-agent' },
    { kind: 'member', memberId: a, roomId: id }] as RoomCaller[]) {
    await assert.rejects(app.getTimeline(caller, { ...filter, page: token }), /forbidden/)
  }
  await assert.rejects(app.getTimeline({ ...owner, principalId: 'other' }, { ...filter, page: token }), /stale-page/)
  for (const input of [{ page: token + 'x' }, { page: token, taskId: 'x' }, { page: token, room: second.room.id }, { page: token, view: 'messages' as const }]) {
    await assert.rejects(app.getTimeline(owner, { ...filter, ...input }), /stale-page/)
  }
  await assert.rejects(app.getTimeline(owner, { room: id, taskId: 't', rootMessageId: 'm' }), /invalid-request/)
  await assert.rejects(app.getTimeline(owner, { room: id, limit: 101 }), /invalid-request/)
  await rt.rooms.archive(id)
  await rt.rooms.archive(second.room.id)
  const restricted = { ...owner, roomIds: [id] }
  assert.deepEqual((await app.listArchives(restricted)).rooms.map(r => r.id), [id])
  const first = await app.listArchives(owner, { limit: 1 })
  assert(first.next)
  const last = await app.listArchives(owner, { page: first.next, limit: 1 })
  assert.notEqual(last.rooms[0]?.id, first.rooms[0]?.id)
  assert.equal(last.next, undefined)
  assert.equal(calls.length, 1)
})

for (const mode of ['group', 'direct', 'full'] as const) {
  test('history reads do not change ' + mode + ' context or route sibling segments', bounds, async t => {
    const inputs: string[] = []
    for (const read of [false, true]) {
      const h = await sqlRoom(t, undefined, undefined, mode)
      const room = h.room.id
      await h.room.send('@a@b shared @c separate @a follow-up')
      await until(() => h.calls.length === 3)
      h.finish(h.a, { status: 'completed', text: 'own reply' })
      await until(() => h.calls.length === 4)
      h.finish(h.a, { status: 'completed', text: 'also own' })
      await until(() => h.num("SELECT count(*) FROM messages WHERE origin='final'") === 2)
      h.finish(h.b, { status: 'completed', text: 'peer reply' })
      await until(() => h.num("SELECT count(*) FROM messages WHERE origin='final'") === 3)
      h.finish(h.c, { status: 'completed', text: 'unrelated reply' })
      await h.room.waitForIdle()
      if (read) {
        const page = await h.rt.application.getTimeline(owner, { room, taskId: h.calls[0]!.taskId })
        const trigger = page.items.find(i => i.trigger)?.trigger
        assert.equal(trigger?.text, 'shared')
        assert.doesNotMatch(JSON.stringify(page), /separate|follow-up/)
        await h.rt.application.getTimeline(owner, { room })
        assert.equal(h.calls.length, 4)
        assert.equal(h.num('SELECT count(*) FROM messages'), 5)
      }
      await h.room.send('@a next')
      await until(() => h.calls.length === 5)
      const next = h.calls[4]!.input
      inputs.push(next)
      assert.equal(next.includes('peer reply'), mode !== 'direct')
      assert.equal(next.includes('unrelated reply'), mode === 'full')
      assert.doesNotMatch(next, /own reply|also own|execution\.|task\.queued/)
      h.finish(h.a, { status: 'completed', text: 'ok' })
      await h.room.waitForIdle()
    }
    assert.equal(inputs[0], inputs[1])
  })
}
