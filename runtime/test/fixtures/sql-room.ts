import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { openRuntime, type ContextMode, type DispatchResult, type ExecutionRequest, type NativeFactory, type Scheduling } from '../../src/index.js'
import { databaseName } from '../../src/storage/files.js'

export async function until(check: () => boolean) {
  for (let i = 0; i < 800; i++) {
    if (check()) return
    await delay(5)
  }
  assert.fail('Timed out waiting for test room')
}

export async function sqlRoom(t: TestContext, scheduling?: Scheduling, queueLimit?: number, mode?: ContextMode) {
  const dataDir = mkdtempSync(join(tmpdir(), 'room-journal-'))
  const pending = new Map<string, (result: DispatchResult) => void>()
  const calls: Array<ExecutionRequest & { member: string }> = []
  const specs = new Map<string, Parameters<NativeFactory>[0]>()
  const nativeFactory: NativeFactory = (spec, binding) => {
    const member = spec.memberId
    specs.set(member, spec)
    return {
      memberId: member, status: 'ready', sessionId: binding?.sessionId ?? 'PRIVATE-' + member,
      usesSessionInstructions: true,
      async connect() { }, async disconnect() { }, async reconnect() { }, async reset() { },
      async recover() { return false }, async snapshot() { return null }, async ack() { },
      subscribe() { return () => { } },
      async execute(request) {
        calls.push({ ...request, member })
        return new Promise<DispatchResult>(resolve => pending.set(member, resolve))
      },
      async cancel() { return true },
      async dispose() { pending.get(member)?.({ status: 'interrupted' }); pending.delete(member) },
    }
  }
  const hosts: Awaited<ReturnType<typeof openRuntime>>[] = []
  const start = async () => {
    const rt = await openRuntime({ dataDir, storage: 'sqlite', nativeFactory, scheduling })
    hosts.push(rt)
    return rt
  }
  const rt = await start()
  const db = new DatabaseSync(join(dataDir, databaseName), { readOnly: true })
  // Match the production reader while older SQLite releases briefly lock their rollback journal.
  db.exec('PRAGMA busy_timeout=200')
  t.after(async () => {
    db.close()
    try { await Promise.all(hosts.map(h => h.dispose())) }
    finally { rmSync(dataDir, { recursive: true, force: true }) }
  })
  const room = rt.rooms.create({ name: 'demo', mode, cwd: dataDir, members: ['a', 'b', 'c'].map(handle => ({ kind: 'dsh', handle })), queueLimit })
  await room.flush()
  const [a, b, c] = room.getSessions().map(m => m.memberId) as [string, string, string]
  const num = (sql: string, ...args: SQLInputValue[]) => Number(Object.values(db.prepare(sql).get(...args)!)[0])
  function finish(id: string, result: DispatchResult) {
    const done = pending.get(id)
    assert.ok(done, 'No matching active execution')
    pending.delete(id)
    done(result)
  }
  return { rt, room, a, b, c, dataDir, db, num, start, calls, pending, finish, specs }
}
