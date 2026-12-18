import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { backupStorage, createRuntime, migrateStorage, openHistory, openRuntime, restoreStorage, verifyBackup } from '../src/index.js'
import { activeName, databaseName, jsonName, manifestName, snapshotName } from '../src/storage/files.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const owner = { kind: 'human', principalId: 'test-owner', permissions: ['read', 'history'] } as const
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'room-backup-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, live: join(root, 'source'), backup: join(root, 'snapshot'), restored: join(root, 'restored') }
}

test('an offline SQLite snapshot preserves private bindings, interruptions, queues and archive history', async t => {
  const { backup, restored } = fixture(t)
  const { room, dataDir, a, b, rt, calls, finish } = await sqlRoom(t, { maxRunning: 1 })
  const archive = rt.rooms.create({ name: 'PRIVATE_ARCHIVE', cwd: dataDir, members: [{ kind: 'dsh', handle: 'old' }] })
  await archive.send('@old keep this history')
  await until(() => calls.length === 1)
  finish(calls[0]!.member, { status: 'completed', text: 'archive reply' })
  await archive.waitForIdle()
  await rt.rooms.archive(archive.id)
  await room.control(b, 'disconnect')
  const request = { room: room.id, requestId: 'PRIVATE_REQUEST', segments: [{ to: [a, b], text: 'PRIVATE_TEXT' }] }
  const original = await room.say(request)
  await until(() => calls.length === 2)
  await assert.rejects(backupStorage(dataDir, backup), /writer-busy/)
  assert(!existsSync(backup))
  await rt.dispose()
  const report = await backupStorage(dataDir, backup)
  assert.deepEqual(report, { ok: true, format: 'sqlite', status: 'created', rooms: 2, archived: 1, members: 4,
    messages: 3, interrupted: 1, queued: 1 })
  assert.deepEqual(readdirSync(backup).sort(), [manifestName, snapshotName].sort())
  assert.doesNotMatch(JSON.stringify(report) + readFileSync(join(backup, manifestName), 'utf8'), /PRIVATE|room-journal/)
  if (process.platform !== 'win32') {
    assert.equal(statSync(backup).mode & 0o777, 0o700)
    for (const name of [manifestName, snapshotName]) assert.equal(statSync(join(backup, name)).mode & 0o777, 0o600)
  }
  const hash = digest(join(backup, snapshotName))
  assert.deepEqual(await verifyBackup(backup), { ...report, status: 'verified' })
  await assert.rejects(openRuntime({ dataDir: backup }), /backup-directory/)
  await assert.rejects(openRuntime({ dataDir: backup, storage: 'json' }), /backup-directory/)
  await assert.rejects(migrateStorage(backup), /backup-directory/)
  assert.deepEqual(await restoreStorage(backup, restored), { ...report, status: 'restored' })
  const history = await openHistory(restored, owner)
  try {
    assert.equal((await history.listArchives({})).rooms[0]!.id, archive.id)
    const log = await history.getTimeline({ room: archive.id, view: 'messages' })
    assert.equal(log.items[1]?.message?.text, 'archive reply')
  } finally { await history.close() }
  const next = await openRuntime({ dataDir: restored, scheduling: { maxRunning: 1 } })
  try {
    assert.equal(next.storage, 'sqlite')
    assert.equal(next.capacity().uncertain, 1)
    const resumed = next.rooms.open(room.id)
    const state = await resumed.getState(room.id)
    assert.equal(state.members.find(m => m.id === b)?.control?.recovery?.taskIds.length, 1)
    assert.equal(state.deliveries.find(d => d.memberId === a)?.outcome, 'interrupted')
    assert.equal((await resumed.say(request)).message.id, original.message.id)
    assert.deepEqual(next.servers(), [])
    assert.equal(calls.length, 2)
  } finally { await next.dispose() }
  assert.equal(digest(join(backup, snapshotName)), hash)
  assert.deepEqual(readdirSync(backup).sort(), [manifestName, snapshotName].sort())
})

test('legacy JSON remains byte-identical through backup, restore and explicit cutover', async t => {
  const { live, backup, restored } = fixture(t)
  const old = createRuntime({ dataDir: live, storage: 'json' })
  const room = old.rooms.create({ name: 'saved', cwd: live, members: [{ kind: 'kimi', handle: 'a' }] })
  await room.control(room.getSessions()[0]!.memberId, 'disconnect')
  await room.send('@a originally paused')
  await assert.rejects(backupStorage(live, backup), /writer-busy/)
  await old.dispose()
  const file = join(live, jsonName)
  const bytes = readFileSync(file)
  const same = await openRuntime({ dataDir: live })
  assert.equal(same.storage, 'json')
  await same.dispose()
  assert(!existsSync(join(live, databaseName)))
  assert(!existsSync(join(live, activeName)))
  assert.equal((await backupStorage(live, backup)).queued, null)
  assert.equal((await verifyBackup(backup)).messages, 1)
  assert.equal((await restoreStorage(backup, restored)).format, 'json')
  assert.deepEqual(readFileSync(join(restored, jsonName)), bytes)
  await assert.rejects(openRuntime({ dataDir: restored, storage: 'sqlite' }), /migration-required/)
  assert.equal((await migrateStorage(restored)).status, 'imported')
  const migrated = await openRuntime({ dataDir: restored })
  try {
    assert.equal(migrated.storage, 'sqlite')
    assert.equal(migrated.rooms.history(room.id)[0]?.text, '@a originally paused')
    assert.equal(migrated.rooms.open(room.id).getTasks().length, 0)
    assert.deepEqual(migrated.servers(), [])
  } finally { await migrated.dispose() }
  assert.deepEqual(readFileSync(file), bytes)
})

test('refuse occupied targets, links, corrupt manifests and out-of-band journals', async t => {
  const { root, live, backup, restored } = fixture(t)
  const host = await openRuntime({ dataDir: live })
  await host.dispose()
  await backupStorage(live, backup)
  await assert.rejects(backupStorage(live, backup), /destination-exists/)
  await assert.rejects(backupStorage(live, join(live, 'extra')), /unsafe-path/)
  await assert.rejects(restoreStorage(backup, live), /destination-exists/)
  const occupied = join(root, 'occupied')
  mkdirSync(occupied)
  await assert.rejects(restoreStorage(backup, occupied), /destination-exists/)
  assert.deepEqual(readdirSync(occupied), [])
  if (process.platform !== 'win32') {
    symlinkSync(occupied, restored)
    await assert.rejects(restoreStorage(backup, restored), /destination-exists/)
    rmSync(restored)
  }
  const manifest = join(backup, manifestName)
  const bytes = readFileSync(manifest)
  const payload = join(backup, snapshotName)
  const check = async () => {
    await assert.rejects(verifyBackup(backup), /invalid-backup|unsafe-path/)
    await assert.rejects(restoreStorage(backup, restored), /invalid-backup|unsafe-path/)
    assert(!existsSync(restored))
    assert(!readdirSync(root).some(name => name.startsWith('.room-snapshot-')))
  }
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(bytes.toString()), path: '../extra' }))
  await check()
  writeFileSync(manifest, bytes)
  writeFileSync(payload + '-wal', 'external WAL')
  await check()
  rmSync(payload + '-wal')
  writeFileSync(payload, 'PRIVATE_TAMPERED')
  await check()
  if (process.platform !== 'win32') {
    rmSync(payload)
    symlinkSync(join(live, databaseName), payload)
    await check()
  }
})

test('a snapshot after a process crash includes committed WAL rows without reconciling the source',
  { skip: process.platform === 'win32', timeout: 18_000 }, async t => {
    const { backup, restored } = fixture(t)
    const dataDir = mkdtempSync(join(tmpdir(), 'm6-crash-'))
    t.after(() => rmSync(dataDir, { recursive: true, force: true }))
    const child = fileURLToPath(new URL('./fixtures/crash-room.js', import.meta.url))
    const nonce = randomUUID()
    writeFileSync(join(dataDir, 'nonce'), nonce)
    const killed = spawnSync(process.execPath, [child, dataDir, 'message.final', nonce], {
      encoding: 'utf8', timeout: 10_000,
    })
    assert.equal(killed.signal, 'SIGKILL', killed.stderr)
    const file = join(dataDir, databaseName)
    const proof = (path: string) => {
      const db = new DatabaseSync(path, { readOnly: true })
      try {
        if (db.prepare('PRAGMA journal_mode').get()?.journal_mode === 'wal' && path === file) {
          assert(statSync(file + '-wal').size > 0)
        }
        return ['messages', 'deliveries', 'events', 'commands', 'executions', 'budgets', 'bindings']
          .map(table => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
      } finally { db.close() }
    }
    const before = proof(file)
    assert.equal(before[0]?.length, 2)
    assert.equal(before[4]?.[0]?.ack, 'pending')
    const result = await backupStorage(dataDir, backup)
    assert.equal(result.messages, 2)
    assert.equal(result.queued, 1)
    await restoreStorage(backup, restored)
    assert.deepEqual(proof(file), before)
    assert.deepEqual(proof(join(restored, databaseName)), before)
    const rt = await openRuntime({ dataDir: restored })
    try {
      const log = await rt.application.getTimeline(owner, { room: 'sample' })
      assert.equal(log.items.filter(item => item.kind === 'message.final').length, 1)
      assert.equal(log.items.filter(item => item.kind === 'ack.detached').length, 1)
      assert.deepEqual(rt.servers(), [])
    } finally { await rt.dispose() }
  })
