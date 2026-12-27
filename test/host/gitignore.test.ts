import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { devNull, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { activeName, databaseName, jsonName, leaseName, manifestName, snapshotName } from '../../vendor/agent-room-runtime/storage/files.js'

test('Git ignores private stores and snapshots at arbitrary paths but keeps fixtures visible', t => {
  // Also works when testing an exported source tree without a .git directory.
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const cwd = mkdtempSync(join(tmpdir(), 'room-ignore-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull }
  execFileSync('git', ['init', '--quiet', '--template='], { cwd, env })
  mkdirSync(join(cwd, 'runtime'))
  for (const file of ['.gitignore', 'runtime/.gitignore']) copyFileSync(join(root, file), join(cwd, file))

  const id = randomUUID()
  const databases = [databaseName, leaseName, snapshotName, `before-plans-${id}.sqlite`, `.${id}.sqlite`]
  const store = [
    ...databases.flatMap(name => ['', '-shm', '-wal', '-journal'].map(suffix => name + suffix)),
    activeName, jsonName, manifestName, `${jsonName}.${id}.tmp`, `runtime-v2.${'a'.repeat(64)}.bak`,
    `.${id}.tmp`, `.room-json-123-${id}`, `.room-switch-123-${id}`, '.room-snapshot-ABCxyz/pending',
  ]
  const hidden = [
    '.local/review.md', '.env.local', '.npmrc', '.dsh/profiles/web/config.yml',
    'home/dsh-harness-room/private', 'runtime/.agent-room/private',
    'dsh-harness-room-0.1.0.tgz', 'runtime/agent-room-runtime-0.1.0.tgz',
    ...['', 'custom/store/', 'runtime/my backup/'].flatMap(dir => store.map(name => dir + name)),
  ]
  const visible = [
    'LICENSE', 'runtime/LICENSE', 'SECURITY.md', 'client.js', 'package-lock.json', 'runtime/package-lock.json',
    'contracts/room-ui/m4/inputs.json', 'runtime/test/fixtures/worker.ts', 'test/example.sqlite', 'data/example.json',
  ]
  const matches = execFileSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
    cwd, env, encoding: 'utf8', input: [...hidden, ...visible].join('\0') + '\0',
  })
  assert.deepEqual(matches.split('\0').filter(Boolean), hidden)
})
