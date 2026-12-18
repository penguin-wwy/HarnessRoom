import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readdirSync, statSync, symlinkSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { createRuntime, preflightStorage } from '../src/index.js'

const cli = fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))
function directory(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'room-preflight-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('missing or invalid sources cannot initialize another store', t => {
  const dir = directory(t)
  assert.deepEqual(preflightStorage(''), { ok: false, code: 'directory-required' })
  assert.deepEqual(preflightStorage(join(dir, 'none')), { ok: false, code: 'missing-directory' })
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'empty-directory' })
  writeFileSync(join(dir, 'state.json'), 'MUST_NOT_READ')
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'missing-file' })
  const file = join(dir, 'runtime-v2.json')
  if (process.platform !== 'win32') {
    symlinkSync(join(dir, 'state.json'), file)
    assert.deepEqual(preflightStorage(dir), { ok: false, code: 'unsafe-path' })
    rmSync(file)
  }
  writeFileSync(file, 'bad')
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'invalid-json' })
  writeFileSync(file, '{"version":3,"rooms":[]}')
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'unsupported-version' })
  assert.deepEqual(readdirSync(dir).sort(), ['runtime-v2.json', 'state.json'])
})

test('CLI preflight reads only the specified file and never reveals private room data', async t => {
  const dir = directory(t)
  const rt = createRuntime({ dataDir: dir, storage: 'json' })
  const room = rt.rooms.create({ name: 'PRIVATE', cwd: dir, members: [{ kind: 'kimi', handle: 'reviewer' }] })
  await room.control(room.getSessions()[0]!.memberId, 'disconnect')
  await room.send('@reviewer PRIVATE')
  await rt.dispose()
  const file = join(dir, 'runtime-v2.json')
  const original = readFileSync(file, 'utf8')
  const timestamp = statSync(file).mtimeMs
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, '--preflight', ...args],
    { cwd: dir, env: { HOME: dir, DSH_HOME: dir }, encoding: 'utf8', timeout: 8000 })
  assert.equal(run().status, 1)
  assert.equal(run('--data-dir', dir, '--list').status, 1)
  const checked = run('--data-dir', dir)
  assert.equal(checked.status, 0, checked.stderr)
  assert.doesNotMatch(checked.stdout + checked.stderr, /PRIVATE|reviewer|\.json|preflight-|SQLite/)
  assert.deepEqual(JSON.parse(checked.stdout), { ok: true, version: 2, rooms: 1, archived: 0, members: 1,
    messages: 1, bindings: 0, interrupted: 0, missingParents: 0, legacySourcedMessages: 0,
    queueHistory: 'unavailable', interactionHistory: 'unavailable' })
  assert.deepEqual(readdirSync(dir), ['runtime-v2.json'])
  assert.equal(readFileSync(file, 'utf8'), original)
  assert.equal(statSync(file).mtimeMs, timestamp)
  const raw = JSON.parse(original)
  const r = raw.rooms[0]
  writeFileSync(file, JSON.stringify({version: 2, rooms: [r, r]}))
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'duplicate-id' })
  r.messages[0].extra = 'discarded'
  writeFileSync(file, JSON.stringify(raw))
  assert.deepEqual(preflightStorage(dir), { ok: false, code: 'lossy-import' })
})
