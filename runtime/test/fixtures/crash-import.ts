/** Simulate abrupt death at a real filesystem publication boundary, in this child only. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { activeName, databaseName } from '../../src/storage/files.js'
import { claim } from '../../src/storage/sql.js'
import { activate } from '../../src/storage/migration.js'

const [dir, phase, nonce] = process.argv.slice(2)
assert(dir && dirname(dir) === resolve(tmpdir()) && /^room-import-[\w-]+$/.test(basename(dir)) && nonce)
assert.equal(fs.readFileSync(join(dir, 'nonce'), 'utf8'), nonce)
const publish = fs.renameSync
fs.renameSync = (from, to) => {
  publish(from, to)
  const point = to === join(dir, databaseName) ? 'database' :
    to === join(dir, activeName) ? 'marker' : String(to).endsWith('.bak') ? 'backup' : undefined
  if (point && phase === point) process.kill(process.pid, 'SIGKILL')
}
syncBuiltinESMExports()
const lease = claim(dir)
try { activate(dir, true) } finally { lease.close() }
throw new Error('Missing migration crash point')
