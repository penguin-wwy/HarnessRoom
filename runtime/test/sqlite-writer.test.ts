import assert from 'node:assert/strict'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RoomRecord } from '../src/index.js'
import { StorageConnection } from '../src/storage/transport.js'

for (const phase of ['during', 'after']) {
  test('writer exits ' + phase + ' the transaction without delivering a commit response', { timeout: 10000 }, async t => {
    const directory = mkdtempSync(join(tmpdir(), 'm6-writer-'))
    const nonce = randomUUID()
    writeFileSync(join(directory, 'nonce'), nonce)
    const worker = new Worker(new URL('./fixtures/crash-writer.js', import.meta.url), {
      execArgv: [], workerData: { directory, phase, nonce },
    })
    const reader = new StorageConnection()
    t.after(async () => {
      try { await worker.terminate(); await reader.close() }
      finally { rmSync(directory, { recursive: true, force: true }) }
    })
    const exit = once(worker, 'exit')
    const ready = once(worker, 'message')
    worker.postMessage({ id: 1, method: 'open', input: { directory } })
    assert.deepEqual((await ready)[0], { id: 1, ok: true, value: [] })
    const record: RoomRecord = {
      room: { id: 'room', createdAt: 'now', cwd: directory, contextMode: 'group', name: 'writer crash', nextSeq: 2 },
      cursor: 1, queueLimit: 20, members: [], messages: [{ id: 'm', seq: 1, createdAt: 'now', from: { kind: 'human', name: 'User' },
        text: 'offline', kind: 'chat', segments: [], hop: 0, source: null }],
    }
    let responses = 0
    worker.on('message', () => responses++)
    worker.postMessage({ id: 2, method: 'commit', input: { record, revision: 0, previousSeq: 1 } })
    assert.deepEqual(await exit, [phase === 'during' ? 83 : 84])
    assert.equal(responses, 0)
    const rows = await reader.request('open', { directory })
    assert.equal(rows.length, phase === 'during' ? 0 : 1)
    if (phase === 'after') {
      assert.deepEqual(rows[0]!.record, record)
      await assert.rejects(reader.request('commit', { record, revision: 0, previousSeq: 1 }), /revision-conflict/)
    }
    await reader.close()
  })
}
