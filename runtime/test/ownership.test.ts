import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BackendLease } from '../src/agent/server/backend.js'
import { ProcessManager, terminateGroup } from '../src/agent/transport/process-manager.js'
import { OwnedGroups } from '../src/agent/host/owned-groups.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { RemoteAdapter } from '../src/agent/host/remote-adapter.js'

const posix = { timeout: 8000, skip: process.platform === 'win32' }

for (const gone of [true, false]) {
  test('permission error on a retiring group requires verified absence: ' + gone, posix, async t => {
    const signals: Array<number | string | undefined> = []
    const id = 2_000_000_000
    t.mock.method(process, 'kill', (pid: number, signal?: number | string) => {
      assert.equal(pid, -id)
      signals.push(signal)
      if (gone && signals.length === 3) throw Object.assign(new Error('gone'), { code: 'ESRCH' })
      throw Object.assign(new Error('unconfirmed'), { code: 'EPERM' })
    })
    if (gone) await terminateGroup(id)
    else await assert.rejects(terminateGroup(id), { code: 'EPERM' })
    assert.equal(signals[0], 'SIGTERM')
    assert.ok(signals.length >= 3)
    assert.ok(signals.slice(1).every(sig => sig === 0))
  })
}

test('release and invalidation close each wire once and forbid reattachment', async () => {
  for (const ownership of ['external', 'dedicated'] as const) {
    let closed = 0
    const lease = new BackendLease(ownership, {
      send() { assert.fail('cleanup cannot send a daemon command') },
      subscribe() {},
      async close() { closed++ },
    })
    const rpc = lease.connect(false)
    await Promise.all([lease.invalidate(), lease.release(), lease.invalidate()])
    assert.equal(closed, 1)
    assert.ok(lease.closed && rpc.closed)
    assert.throws(() => lease.connect(false), /already used/)
  }
})

test('a denied claim cannot launch a backend, and unrelated process IDs are rejected', posix, async t => {
  const groups = new OwnedGroups()
  assert.equal(await groups.claim(process.pid, 'self', process.pid), false)
  assert.equal(await groups.claim(process.pid, 'parent', process.ppid), false)
  assert.equal(groups.size, 0)
  let claimed = false
  const manager = new ProcessManager('generation', notice => {
    if (notice.type === 'process.claim') {
      claimed = true
      manager.grant(notice.leaseId, false)
    }
  })
  t.after(() => manager.dispose())
  const owned = manager.launch(process.execPath, ['--version'], process.cwd())
  let output = ''
  owned.stdout.on('data', chunk => { output += String(chunk) })
  owned.stdin.on('error', () => {})
  await once(owned.child, 'close')
  await owned.close()
  assert.ok(claimed)
  assert.equal(output, '')
  assert.notEqual(owned.child.exitCode, 0)
})

test('a dropped host IPC channel retires the worker and its dedicated process', posix, async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'room-ownership-'))
  const supervisor = new Supervisor(new URL('./fixtures/protocol-worker.js', import.meta.url))
  t.after(async () => {
    try { await supervisor.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) }
  })
  const connection = await supervisor.acquire('kimi')
  const member = new RemoteAdapter({ memberId: 'a', kind: 'kimi', cwd }, supervisor)
  await member.connect()
  const pid: number = JSON.parse(readFileSync(join(cwd, 'trace'), 'utf8').split('\n')[0]!).pid
  assert.equal(connection.ownedGroups, 1)
  const exit = once(connection.child, 'exit')
  connection.child.disconnect()
  assert.deepEqual(await exit, [0, null])
  await connection.shutdown()
  assert.equal(connection.ownedGroups, 0)
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
})
