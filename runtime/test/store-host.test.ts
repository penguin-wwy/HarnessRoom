import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setImmediate as tick } from 'node:timers/promises'
import { createRuntime, openRuntime, migrateStorage, type RoomEvent } from '../src/index.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)

test('SQLite activates only by explicit choice and persists across close and archive', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'sqlite-host-'))
  const rt = await openRuntime({ dataDir, storage: 'sqlite', entry })
  t.after(async () => { await rt.dispose(); rmSync(dataDir, { recursive: true, force: true }) })
  assert(!existsSync(join(dataDir, 'runtime-v2.json')))
  await assert.rejects(openRuntime({ dataDir, entry }), /writer-busy/)
  const room = rt.rooms.create({ name: 'demo', cwd: dataDir })
  room.addMember({ kind: 'kimi', handle: 'a', model: 'stress' })
  await room.send('@a before')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.equal(state.messages.length, 2)
  const id = state.members[0]!.id
  const binding = rt.adapters.get(id).sessionId
  assert.ok(binding)
  await rt.dispose()
  const resumed = await openRuntime({ dataDir, entry })
  try {
    const open = resumed.rooms.open(room.id)
    assert.equal(resumed.adapters.get(id).sessionId, binding)
    assert.deepEqual(resumed.servers(), [])
    await open.send('@a next')
    await open.waitForIdle()
    assert.equal((await open.getState(room.id)).messages.length, 4)
    assert.ok(await resumed.rooms.archive(room.id))
  } finally { await resumed.dispose() }
  const last = await openRuntime({ dataDir, entry })
  try {
    assert.deepEqual(last.rooms.list(), [])
    assert.equal(last.rooms.history(room.id).length, 4)
    assert.deepEqual(last.servers(), [])
  } finally { await last.dispose() }
})

test('a failed asynchronous write cannot reach subscribers, waiters or adapters', async t => {
  let fail!: (error: Error) => void
  const gate = new Promise<void>((_, reject) => { fail = reject })
  const rt = createRuntime({ entry, store: {
    load() { return [] }, close() {},
    save(record) { if (record.messages.length) return gate },
  } })
  t.after(() => rt.dispose())
  const room = rt.rooms.create({ name: 'demo', cwd: process.cwd(), members: [{ kind: 'kimi', handle: 'a' }] })
  const events: RoomEvent[] = []
  room.subscribe(room.id, e => events.push(e))
  const waited = room.waitFor(undefined, 0, 1000)
  const sent = room.send('@a must not run')
  const state = room.getState(room.id)
  await tick()
  assert.deepEqual(events, [])
  assert.deepEqual(rt.servers(), [])
  fail(new Error('PRIVATE'))
  await assert.rejects(sent, /storage-failed/)
  await assert.rejects(state, /storage-failed/)
  assert.deepEqual(await waited, { messages: [] })
  assert.deepEqual(events, [])
  assert.deepEqual(rt.servers(), [])
  assert.deepEqual(rt.capacity(), { running: 0, waiting: 0, uncertain: 0 })
})

test('a selected SQLite directory uses the migrated data, never the old JSON', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'sqlite-host-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const old = createRuntime({ dataDir })
  const room = old.rooms.create({ name: 'old', cwd: dataDir })
  await old.dispose()
  await assert.rejects(openRuntime({ dataDir, storage: 'sqlite' }), /migration-required/)
  await migrateStorage(dataDir)
  const next = await openRuntime({ dataDir })
  try {
    assert.equal(next.rooms.open(room.id).id, room.id)
    await next.application.createRoom({kind:'human'}, {name:'added',cwd:dataDir})
  } finally { await next.dispose() }
  const last = await openRuntime({ dataDir })
  try { assert.equal(last.rooms.list().length, 2) } finally { await last.dispose() }
})
