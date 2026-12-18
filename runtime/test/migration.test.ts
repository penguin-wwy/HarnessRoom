import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRuntime, openRuntime, JsonRoomStore, migrateStorage, preflightStorage } from '../src/index.js'
import { activeName, databaseName } from '../src/storage/files.js'
import { StorageConnection } from '../src/storage/transport.js'

function scratch(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'room-import-'))
  const conn = new StorageConnection()
  t.after(async () => {
    try { await conn.close() } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  return { dir, file: join(dir, 'runtime-v2.json'), conn }
}

test('offline migration preserves active bindings, permissions, pending fences, removed senders and archives', async t => {
  const { dir, file, conn } = scratch(t)
  let release: () => void = () => { }
  const rt = createRuntime({ dataDir: dir, storage: 'json', nativeFactory: spec => ({
    memberId: spec.memberId, status: 'ready', sessionId: 'PRIVATE_SESSION_' + spec.memberId,
    async connect() { }, async disconnect() { }, async reconnect() { }, async reset() { }, async recover() { return false },
    async cancel() { return false }, async ack() { }, subscribe() { return () => { } }, async snapshot() { return null },
    async dispose() { release() },
    async execute(req) {
      if (req.input.endsWith('hold')) return new Promise(resolve => { release = () => resolve({ status: 'interrupted' }) })
      return { status: 'completed', text: 'PRIVATE_TEXT' }
    },
  }) })
  t.after(() => rt.dispose())
  const archive = rt.rooms.create({ name: 'archive', cwd: dir, members: [{ handle: 'a', kind: 'dsh' }] })
  await archive.send('@a first')
  await archive.waitForIdle()
  await archive.removeMember(archive.getSessions()[0]!.memberId)
  await rt.rooms.archive(archive.id)
  const live = rt.rooms.create({ name: 'live', cwd: dir, members: [
    { kind: 'dsh', handle: 'a' }, { kind: 'codex', handle: 'b', transport: 'app-server',
      permission: 'read-only', approvalPolicy: 'on-request', interactions: { input: true } },
  ] })
  await live.send('@a hold')
  await live.send('@a waiting')
  const task = live.getTasks()[0]!
  await assert.rejects(migrateStorage(dir), /writer-busy/)
  await rt.dispose()
  const old = new JsonRoomStore(dir)
  const expected = old.load()
  old.close()
  const bytes = readFileSync(file)
  const check = preflightStorage(dir)
  assert(check.ok)
  assert.equal(check.interrupted, 1)
  const first = await migrateStorage(dir)
  assert.deepEqual(first, { ...check, status: 'imported' })
  assert.doesNotMatch(JSON.stringify(first), /PRIVATE|live|room-import-/)
  assert.deepEqual(await migrateStorage(dir), { ...check, status: 'unchanged' })
  assert.deepEqual(readFileSync(file), bytes)
  const backups = readdirSync(dir).filter(f => f.endsWith('.bak'))
  assert.equal(backups.length, 1)
  assert.deepEqual(readFileSync(join(dir, backups[0]!)), bytes)
  assert.throws(() => new JsonRoomStore(dir), /migration-conflict/)
  const rows = await conn.request('open', { directory: dir })
  assert.deepEqual(rows.map(r => r.record), expected)
  assert.equal(rows.find(r => r.record.room.id === live.id)?.record.members[0]?.pending?.executionId, task.executionId)
  await conn.close()
  writeFileSync(file, Buffer.concat([bytes, Buffer.from('\n')]))
  await assert.rejects(migrateStorage(dir), /source-changed/)
})

test('invalid, ambiguous and missing stores are never selected as empty rooms', async t => {
  const { dir, file, conn } = scratch(t)
  const marker = join(dir, activeName)
  writeFileSync(file, 'malformed')
  await assert.rejects(migrateStorage(dir), /invalid-record/)
  assert.equal(existsSync(marker), false)
  assert.equal(existsSync(join(dir, databaseName)), false)
  assert.equal(readFileSync(file, 'utf8'), 'malformed')
  writeFileSync(file, '{"version":2,"rooms":[]}')
  assert.equal((await migrateStorage(dir)).status, 'imported')
  const stamp = readFileSync(marker)
  writeFileSync(marker, '{}')
  await assert.rejects(conn.request('open', { directory: dir }), /unknown-database/)
  writeFileSync(marker, stamp)
  rmSync(join(dir, databaseName))
  await assert.rejects(conn.request('open', { directory: dir }), /missing-database/)
  await assert.rejects(migrateStorage(dir), /missing-database/)
  assert.equal(existsSync(join(dir, databaseName)), false)
})

test('an in-use database cannot be re-imported and deleting its marker cannot authorize rollback', async t => {
  const { dir, file, conn } = scratch(t)
  writeFileSync(file, '{"version":2,"rooms":[]}')
  await migrateStorage(dir)
  await conn.request('open', { directory: dir })
  await assert.rejects(migrateStorage(dir), /writer-busy/)
  await conn.close()
  rmSync(join(dir, activeName))
  await assert.rejects(migrateStorage(dir), /migration-conflict/)
  assert.throws(() => new JsonRoomStore(dir), /migration-conflict/)
})

for (const phase of ['backup', 'database', 'marker']) {
  test('offline import survives a SIGKILL after publishing the ' + phase,
    { skip: process.platform === 'win32', timeout: 15_000 }, async t => {
      const { dir, file } = scratch(t)
      const old = createRuntime({ dataDir: dir, storage: 'json' })
      old.rooms.create({ id: 'original', name: 'test', cwd: dir })
      await old.dispose()
      const bytes = readFileSync(file)
      const nonce = randomUUID()
      writeFileSync(join(dir, 'nonce'), nonce)
      const child = fileURLToPath(new URL('./fixtures/crash-import.js', import.meta.url))
      const result = spawnSync(process.execPath, [child, dir, phase, nonce], { encoding: 'utf8', timeout: 8_000 })
      assert.equal(result.error, undefined)
      assert.equal(result.signal, 'SIGKILL', result.stderr)
      assert.equal(existsSync(join(dir, databaseName)), phase !== 'backup')
      assert.equal(existsSync(join(dir, activeName)), phase === 'marker')
      if (phase === 'database') {
        await assert.rejects(openRuntime({ dataDir: dir }), /source-changed|migration-required/)
        assert.throws(() => new JsonRoomStore(dir), /migration-conflict/)
      }
      if (phase !== 'marker') assert.equal((await migrateStorage(dir)).status, 'imported')
      const current = await openRuntime({ dataDir: dir })
      try {
        assert.deepEqual(current.rooms.list().map(r => r.id), ['original'])
        assert.deepEqual(current.servers(), [])
        await current.rooms.create({ id: 'new', name: 'added', cwd: dir }).flush()
      } finally { await current.dispose() }
      const stamp = readFileSync(join(dir, activeName))
      rmSync(join(dir, activeName))
      await assert.rejects(migrateStorage(dir), /migration-conflict/)
      assert.throws(() => new JsonRoomStore(dir), /migration-conflict/)
      writeFileSync(join(dir, activeName), stamp, { mode: 0o600 })
      assert.equal((await migrateStorage(dir)).status, 'unchanged')
      const reopened = await openRuntime({ dataDir: dir })
      try { assert.equal(reopened.rooms.list().length, 2) } finally { await reopened.dispose() }
      assert.deepEqual(readFileSync(file), bytes)
      const backups = readdirSync(dir).filter(f => f.endsWith('.bak'))
      assert.equal(backups.length, 1)
      assert.deepEqual(readFileSync(join(dir, backups[0]!)), bytes)
    })
}
