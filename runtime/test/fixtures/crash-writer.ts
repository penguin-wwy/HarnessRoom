/** Test-only worker. Exit between production SQLite statements or immediately after COMMIT. */
import { isMainThread, workerData } from 'node:worker_threads'
import { basename, dirname, resolve, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { Sql } from '../../src/storage/sql.js'

const { directory, phase, nonce } = workerData
assert(!isMainThread && directory && dirname(directory) === resolve(tmpdir()))
assert.match(basename(directory), /^m6-writer-[\w-]+$/)
assert.equal(readFileSync(join(directory, 'nonce'), 'utf8'), nonce)
const original = Sql.prototype.run
let started = false
Sql.prototype.run = function(sql, ...params) {
  const result = original.call(this, sql, ...params)
  if (sql.startsWith('INSERT INTO messages')) {
    started = true
    if (phase === 'during') process.exit(83)
  }
  return result
}
const transaction = Sql.prototype.transaction
Sql.prototype.transaction = function <T>(write: () => T): T {
  const value = transaction.call(this, write) as T
  if (started && phase === 'after') process.exit(84)
  return value
}
await import('../../src/storage/worker.js')
