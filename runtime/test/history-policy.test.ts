import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openRuntime, type RoomRecord } from '../src/index.js'
import { controlCommand } from '../src/standalone/controls.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const owner = { kind: 'human' } as const

test('history policy changes are authorized, scoped, versioned and visible after a durable write', async t => {
  const { rt, room, start, calls } = await sqlRoom(t, undefined, undefined, 'full')
  const { application } = rt
  const initial = await room.getState(room.id)
  assert.deepEqual(initial.room.historyPolicy, {})
  assert.equal(initial.room.historyRevision, 0)
  const edit = { room: room.id, expectedRevision: 0, historyPolicy: { maxMessages: 30, maxCharacters: 50_000 } }
  await assert.rejects(application.setHistoryPolicy({ kind: 'human', permissions: ['read'] }, edit), /forbidden/)
  await assert.rejects(application.setHistoryPolicy({ kind: 'human', roomIds: [] }, edit), /forbidden/)
  await assert.rejects(application.setHistoryPolicy({ kind: 'external-agent' }, edit), /forbidden/)
  for (const bad of [null, 0, { messages: 3 }, { maxMessages: '1' }, { maxCharacters: 1.5 },
    { maxMessages: Number.MAX_SAFE_INTEGER + 1 }, { maxCharacters: 0 }, { maxMessages: -1 }]) {
    await assert.rejects(application.setHistoryPolicy(owner, { ...edit, historyPolicy: bad }), /invalid-history-policy/)
  }
  const changes: number[] = []
  room.subscribe(room.id, event => { if (event.type === 'invalidate') changes.push(event.cursor) })
  const first = application.setHistoryPolicy(owner, edit)
  const stale = application.setHistoryPolicy(owner, { ...edit, historyPolicy: {} })
  await assert.rejects(stale, /stale-configuration/)
  assert.deepEqual(await first, { historyPolicy: edit.historyPolicy, historyRevision: 1 })
  await application.setHistoryPolicy(owner, { ...edit, expectedRevision: 1 })
  assert.equal(changes.length, 1)
  assert.equal(calls.length, 0)
  await rt.dispose()
  const next = await start()
  const restored = next.rooms.open(room.id)
  const state = await restored.getState(room.id)
  assert.deepEqual(state.room.historyPolicy, edit.historyPolicy)
  assert.equal(state.room.historyRevision, 1)
  assert.equal(state.messages.length, 0)
  assert.equal(state.cursor, changes[0])
  await assert.rejects(next.application.setHistoryPolicy(owner, edit), /stale-configuration/)
  const cleared = await next.application.setHistoryPolicy(owner, { ...edit, expectedRevision: 1, historyPolicy: {} })
  assert.deepEqual(cleared, { historyRevision: 2, historyPolicy: {} })
})

test('only full rooms accept limits, including at creation and from the terminal', async t => {
  const rt = await openRuntime()
  t.after(() => rt.dispose())
  const options = { name: 'live', cwd: process.cwd(), historyPolicy: { maxCharacters: 5 } }
  for (const mode of ['group', 'direct'] as const) {
    assert.throws(() => rt.rooms.create({ ...options, mode }), /invalid-history-policy/)
    const room = rt.rooms.create({ ...options, mode, historyPolicy: undefined })
    const update = { room: room.id, expectedRevision: 0, historyPolicy: { maxCharacters: 9 } }
    await assert.rejects(rt.application.setHistoryPolicy(owner, update), /invalid-history-policy/)
    await assert.rejects(controlCommand(room, rt, '/history-limit', 'messages 10'), /Only full rooms/)
    assert.deepEqual(JSON.parse(await controlCommand(room, rt, '/history-limit', '')), { historyPolicy: {} })
  }
  assert.equal(rt.rooms.list().length, 2)
  const { room: info } = await rt.application.createRoom(owner, { ...options, contextMode: 'full' })
  const full = rt.rooms.open(info.id)
  const command = (arg: string) => controlCommand(full, rt, '/history-limit', arg).then(text => JSON.parse(text))
  assert.deepEqual((await command('')).historyPolicy, options.historyPolicy)
  assert.deepEqual((await command('both 16 20000')).historyPolicy, { maxMessages: 16, maxCharacters: 20_000 })
  assert.deepEqual((await command('messages 2')).historyPolicy, { maxMessages: 2 })
  assert.deepEqual((await command('characters 450')).historyPolicy, { maxCharacters: 450 })
  for (const bad of ['both 1', 'characters -1', 'messages 0', 'messages 2.5', 'unlimited 4']) {
    await assert.rejects(command(bad), /positive integers/)
  }
  assert.deepEqual(await command('unlimited'), { historyPolicy: {}, historyRevision: 4 })
  assert.equal(rt.servers().length, 0)
})

test('legacy JSON full rooms keep editable numeric budgets, and an explicit unlimited policy survives reopen', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'room-history-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const path = join(dataDir, 'runtime-v2.json')
  const options = { dataDir, storage: 'json' } as const
  const rt = await openRuntime(options)
  const id = rt.rooms.create({ cwd: dataDir, name: 'full', mode: 'full' }).id
  await rt.dispose()
  const json = JSON.parse(readFileSync(path, 'utf8')) as { rooms: RoomRecord[] }
  delete json.rooms[0]!.room.historyPolicy
  delete json.rooms[0]!.room.historyRevision
  writeFileSync(path, JSON.stringify(json))
  const upgraded = await openRuntime(options)
  try {
    const full = upgraded.rooms.open(id)
    assert.deepEqual((await full.getState(id)).room.historyPolicy, { maxMessages: 15, maxCharacters: 14_000 })
    await full.setHistoryPolicy({ room: id, historyPolicy: {}, expectedRevision: 0 })
  } finally { await upgraded.dispose() }
  const reopened = await openRuntime(options)
  try {
    const room = (await reopened.rooms.open(id).getState(id)).room
    assert.deepEqual(room.historyPolicy, {})
    assert.equal(room.historyRevision, 1)
  } finally { await reopened.dispose() }
})

test('editing history limits while a turn is running affects later work and records the actual omission', async t => {
  const { room, rt, calls, start, pending, a, b, finish } = await sqlRoom(t, undefined, undefined, 'full')
  await room.send('@b initial')
  await until(() => pending.has(b))
  finish(b, { status: 'completed', text: 'older' })
  await room.waitForIdle()
  await room.send('@a in-flight')
  await until(() => pending.has(a))
  const original = calls.at(-1)!.input
  assert.match(original, /older/)
  await room.send('@b update')
  await until(() => pending.has(b))
  // Only messages committed before the queued trigger belong to its history.
  const published = new Promise<void>(resolve => {
    const off = room.subscribe(room.id, event => {
      if (event.type === 'message' && event.message.text === 'fresh answer') { off(); resolve() }
    })
  })
  finish(b, { status: 'completed', text: 'fresh answer' })
  await published
  await room.send('@a queued')
  await room.setHistoryPolicy({ room: room.id, expectedRevision: 0, historyPolicy: { maxCharacters: 6 } })
  assert.equal(calls[1]?.input, original)
  finish(a, { status: 'completed', text: 'my answer' })
  await until(() => pending.has(a))
  assert.match(calls.at(-1)!.input, /"text":"answer","truncated":true/)
  assert.doesNotMatch(calls.at(-1)!.input, /older|fresh|my answer/)
  finish(a, { status: 'completed', text: 'ok' })
  await room.waitForIdle()
  await rt.dispose()
  const restored = await start()
  const state = await restored.rooms.open(room.id).getState(room.id)
  assert.equal(state.deliveries[1]?.historyTruncated, undefined)
  assert.equal(state.deliveries.at(-1)?.historyTruncated, true)
  assert.equal(state.messages.some(m => m.text === 'fresh answer'), true)
})

test('SQLite rebuilds a busy input under the original policy after restart and a subsequent policy edit', { timeout: 12000 }, async t => {
  const { room, rt, a, b, start, calls, finish, pending } = await sqlRoom(t, undefined, undefined, 'full')
  await room.send('@b context')
  await until(() => pending.has(b))
  finish(b, { status: 'completed', text: 'original report' })
  await room.waitForIdle()
  await room.setHistoryPolicy({ room: room.id, expectedRevision: 0, historyPolicy: { maxCharacters: 6 } })
  await room.send('@a queued')
  await until(() => pending.has(a))
  const original = calls[1]!
  assert.match(original.input, /"text":"report","truncated":true/)
  const busy = new Promise<void>(resolve => {
    const off = room.subscribe(room.id, event => {
      if (event.type === 'delivery' && event.delivery.executionId === original.executionId &&
          event.delivery.state === 'accepted') { off(); resolve() }
    })
  })
  finish(a, { status: 'busy' })
  await busy
  await rt.dispose()
  const restored = (await start()).rooms.open(room.id)
  const review = async () => {
    const { streamId, members } = await restored.getState(room.id)
    const control = members.find(row => row.id === a)!.control!
    return { room: room.id, streamId, memberId: a, expectedRevision: control.revision, taskIds: control.recovery!.taskIds }
  }
  const old = await review()
  await restored.setHistoryPolicy({ room: room.id, expectedRevision: 1, historyPolicy: {} })
  await assert.rejects(restored.continueQueue('owner', { ...old, requestId: 'old' }), /stale-control/)
  await restored.continueQueue('owner', { ...await review(), requestId: 'new' })
  await until(() => pending.has(a))
  assert.equal(calls[2]?.executionId, original.executionId)
  assert.equal(calls[2]?.input, original.input)
  finish(a, { status: 'completed', text: 'done' })
  await restored.waitForIdle()
})
