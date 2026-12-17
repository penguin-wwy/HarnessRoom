import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { StorageConnection } from '../src/storage/transport.js'
import { activeName, databaseName } from '../src/storage/files.js'
import { Sql } from '../src/storage/sql.js'
import { writeRoom } from '../src/storage/commit.js'
import type { RoomRecord } from '../src/index.js'

function scratch(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'room-sqlite-'))
  const workers: StorageConnection[] = []
  t.after(async () => {
    try { await Promise.all(workers.map(w => w.close())) }
    finally { rmSync(directory, { recursive: true, force: true }) }
  })
  const worker = () => {
    const connection = new StorageConnection()
    workers.push(connection)
    return connection
  }
  const record: RoomRecord = {
    room: { id: 'room', name: 'Test', contextMode: 'group', cwd: directory, nextSeq: 1, createdAt: 'now' },
    queueLimit: 20, cursor: 0, messages: [], members: [],
  }
  return { directory, worker, record, path: join(directory, databaseName) }
}

test('the SQLite writer holds one lease across transactions and rejects stale revisions', async t => {
  const { directory, worker, record, path } = scratch(t)
  const first = worker()
  assert.deepEqual(await first.request('open', { directory }), [])
  const update = { record, revision: 0, previousSeq: 1 }
  assert.equal(await first.request('commit', update), 1)
  await assert.rejects(first.request('commit', update), /revision-conflict/)
  const blocked = worker()
  await assert.rejects(blocked.request('open', { directory }), /writer-busy/)
  await Promise.all([first.close(), first.close()])
  await assert.rejects(first.request('commit', update), /storage-closed|storage-failed/)
  const again = await blocked.request('open', { directory })
  assert.deepEqual(again, [{ record, revision: 1 }])
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600)
})

test('a rejected SQL batch leaves no partial header or appended message', async t => {
  const { directory, worker, record } = scratch(t)
  const first = worker()
  await first.request('open', { directory })
  record.room.nextSeq = 2
  const message = { id: 'm', seq: 1, createdAt: 'now', kind: 'chat' as const,
    from: { kind: 'human' as const, name: 'User' }, text: 'one', segments: [], hop: 0, source: null }
  record.messages.push(message, message)
  await assert.rejects(first.request('commit', { record, revision: 0, previousSeq: 1 }), /storage-failed/)
  await first.close()
  assert.deepEqual(await worker().request('open', { directory }), [])
})

test('SQLite never opens foreign files, aliases or silently replaces JSON', async t => {
  const { worker, directory, path } = scratch(t)
  const json = join(directory, 'runtime-v2.json')
  writeFileSync(json, 'private-must-not-change', { mode: 0o600 })
  const conn = worker()
  await assert.rejects(conn.request('open', { directory }), /migration-required/)
  if (process.platform !== 'win32') {
    symlinkSync(json, path)
    await assert.rejects(conn.request('open', { directory }), /unsafe-path/)
    rmSync(path)
  }
  writeFileSync(path, 'not-a-room-database', { mode: 0o600 })
  await assert.rejects(conn.request('open', { directory }), /storage-failed|unknown-database/)
  assert.equal(readFileSync(path, 'utf8'), 'not-a-room-database')
  assert.equal(readFileSync(json, 'utf8'), 'private-must-not-change')
})

test('an actual SQLITE_FULL error rolls back an append and leaves the previous room readable', async t => {
  const { directory, worker, record, path } = scratch(t)
  const first = worker()
  await first.request('open', { directory })
  await first.request('commit', { record, revision: 0, previousSeq: 1 })
  await first.close()
  const db = new Sql(path, 'open')
  try {
    // Constrain this connection only. Never consume disk space outside the database to force an error.
    const pages = db.number('PRAGMA page_count')
    assert.equal(db.number('PRAGMA max_page_count=' + pages), pages)
    const next = structuredClone(record)
    next.room.nextSeq = 2
    next.messages.push({ id: 'm', seq: 1, createdAt: 'now', kind: 'chat',
      from: { kind: 'human', name: 'User' }, text: 'x'.repeat(256 * 1024), segments: [], hop: 0, source: null })
    assert.throws(() => db.transaction(() => writeRoom(db, { record: next, revision: 1, previousSeq: 1 })),
      { errcode: 13 })
    db.integrity()
  } finally { db.close() }
  const after = await worker().request('open', { directory })
  assert.deepEqual(after, [{ record, revision: 1 }])
})

test('an unrecognized database version is left in place for a compatible host', async t => {
  const { directory, worker, record, path } = scratch(t)
  const first = worker()
  await first.request('open', { directory })
  await first.request('commit', { record, revision: 0, previousSeq: 1 })
  await first.close()
  const db = new Sql(path, 'open')
  try { db.run('PRAGMA user_version=9876') } finally { db.close() }
  const bytes = readFileSync(path)
  await assert.rejects(worker().request('open', { directory }), /unknown-database/)
  assert.deepEqual(readFileSync(path), bytes)
  assert.equal(existsSync(join(directory, 'runtime-v2.json')), false)
})

test('a read-only directory cannot be silently switched to a new empty store', async t => {
  const { directory, worker, path } = scratch(t)
  if (process.platform === 'win32' || process.getuid?.() === 0) return
  chmodSync(directory, 0o500)
  try {
    await assert.rejects(worker().request('open', { directory }), /storage-failed|unsafe-path/)
    assert.equal(existsSync(path), false)
    assert.equal(existsSync(join(directory, activeName)), false)
  } finally { chmodSync(directory, 0o700) }
})
