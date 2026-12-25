import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { openRuntime } from '../src/index.js'
import { databaseName } from '../src/storage/files.js'

const child = fileURLToPath(new URL('./fixtures/crash-room.js', import.meta.url))
const cases = [
  'before-receive', 'message.user', 'execution.prepared', 'execution.intent', 'sent', 'execution.busy',
  'execution.cancelling', 'interaction.input', 'interaction.answered', 'answer-sent', 'interaction.submitted',
  'before-settle', 'message.final', 'ack-sent', 'ack-confirmed',
]
for (const point of cases) {
  test('real host SIGKILL at ' + point + ' preserves a single durable outcome', { timeout: 20000, skip: process.platform === 'win32' }, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'm6-crash-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const nonce = randomUUID()
    writeFileSync(join(dir, 'nonce'), nonce)
    const result = spawnSync(process.execPath, [child, dir, point, nonce], { encoding: 'utf8', timeout: 12000 })
    assert.equal(result.error, undefined)
    assert.equal(result.signal, 'SIGKILL', result.stderr)
    const evidence = () => readFileSync(join(dir, 'observed'), 'utf8').trim().split('\n')
    const before = evidence()
    assert.equal(before.at(-1), 'stop:' + point)
    const empty = point === 'before-receive'
    const pending = ['message.user', 'execution.prepared', 'execution.busy'].includes(point)
    const done = ['message.final', 'ack-sent', 'ack-confirmed'].includes(point)
    const uncertain = !empty && !pending && !done
    const first = empty ? 0 : done ? 2 : 1
    const executed = empty || ['message.user', 'execution.prepared', 'execution.intent'].includes(point) ? 0 : 1
    assert.equal(before.filter(e => e === 'execute').length, executed)
    assert.equal(before.filter(e => e === 'answer').length, ['answer-sent', 'interaction.submitted'].includes(point) ? 1 : 0)
    assert.equal(before.filter(e => e === 'ack').length, point.startsWith('ack-') ? 1 : 0)
    const rt = await openRuntime({ dataDir: dir, scheduling: { maxRunning: 1 } })
    const db = new DatabaseSync(join(dir, databaseName), { readOnly: true })
    let cursor = 0
    try {
      const count = (sql: string) => Number(Object.values(db.prepare(sql).get()!)[0])
      assert.equal(count('SELECT count(*) FROM messages'), first)
      assert.equal(count('SELECT count(*) FROM deliveries'), first)
      assert.equal(count("SELECT count(*) FROM messages WHERE origin='final'"), done ? 1 : 0)
      assert.equal(count("SELECT count(*) FROM executions WHERE phase='interrupted'"), uncertain ? 1 : 0)
      assert.equal(count("SELECT count(*) FROM executions WHERE ack='pending'"), 0)
      assert.equal(count("SELECT count(*) FROM executions WHERE ack='confirmed'"), point === 'ack-confirmed' ? 1 : 0)
      assert.equal(count("SELECT count(*) FROM executions WHERE ack='detached'"), done && point !== 'ack-confirmed' ? 1 : 0)
      if (!empty) assert.equal(count('SELECT remaining FROM budgets'), done ? 23 : 24)
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
      assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
      if (point.startsWith('interaction.') || point === 'answer-sent') {
        assert.equal(db.prepare('SELECT state FROM interactions').get()?.state,
          point === 'interaction.input' ? 'expired' : 'unknown')
        for (const table of ['interactions', 'events', 'deliveries', 'members', 'messages', 'commands']) {
          assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM ' + table).all()), /PRIVATE_(PROMPT|ANSWER|QUESTION)/)
        }
      }
      assert.equal(rt.capacity().uncertain, uncertain ? 1 : 0)
      const room = rt.rooms.open('sample')
      const state = await room.getState(room.id)
      assert.equal(state.messages.length, first)
      assert.equal(state.deliveries.length, first)
      assert.equal(state.deliveries.filter(d => d.state === 'accepted').length, pending || done ? 1 : 0)
      assert.equal(state.members.filter(m => m.control?.recovery).length, pending || done ? 1 : 0)
      assert(!state.deliveries.some(d => d.interactions?.length))
      assert.deepEqual(rt.servers(), [])
      if (uncertain) {
        assert.throws(() => room.retry(state.deliveries[0]!.id), /not-retryable/)
        await assert.rejects(rt.rooms.archive('sample'), /recovery-required/)
      }
      assert.equal((await room.sendReceipt('owner', 'request-1')).known, !empty)
      cursor = count('SELECT count(*) FROM events')
    } finally { db.close(); await rt.dispose() }
    const again = await openRuntime({ dataDir: dir })
    try {
      const page = await again.application.getTimeline({ kind: 'human', principalId: 'reviewer', permissions: ['read', 'history'] },
        { room: 'sample' })
      assert.equal(page.through, cursor)
      assert.equal(page.items.filter(r => r.message).length, first)
      assert.deepEqual(again.servers(), [])
      assert.deepEqual(evidence(), before)
    } finally { await again.dispose() }
  })
}

for (const point of ['execution.prepared', 'execution.busy']) {
  for (const removeWorkspace of [false, true]) {
    test('continuing ' + point + ' with ' + (removeWorkspace ? 'missing' : 'intact') + ' workspace after SIGKILL',
      { timeout: 20_000, skip: process.platform === 'win32' }, async t => {
        const dir = mkdtempSync(join(tmpdir(), 'm6-crash-'))
        t.after(() => rmSync(dir, { recursive: true, force: true }))
        const nonce = randomUUID()
        writeFileSync(join(dir, 'nonce'), nonce)
        const killed = spawnSync(process.execPath, [child, dir, point, nonce], { encoding: 'utf8', timeout: 12_000 })
        assert.equal(killed.signal, 'SIGKILL', killed.stderr)
        if (removeWorkspace) rmSync(join(dir, 'workspace'), { recursive: true })
        const calls: string[] = []
        const rt = await openRuntime({ dataDir: dir, nativeFactory: (spec, binding) => ({
          memberId: spec.memberId, status: 'ready', sessionId: binding?.sessionId,
          async connect() { }, async disconnect() { }, async reset() { }, async reconnect() { }, async dispose() { },
          async recover() { return false }, async cancel() { return true }, async snapshot() { return null },
          async ack() { }, subscribe() { return () => { } },
          async execute(input) {
            calls.push(input.executionId)
            return { status: 'completed', text: 'done' }
          },
        }) })
        const db = new DatabaseSync(join(dir, databaseName), { readOnly: true })
        const before = db.prepare('SELECT * FROM executions').get()!
        try {
          const room = rt.rooms.open('sample')
          const state = await room.getState(room.id)
          const member = state.members.find(m => m.control?.recovery)!
          assert.deepEqual(calls, [])
          await rt.application.continueQueue({ kind: 'human' }, {
            room: room.id, memberId: member.id, streamId: state.streamId, requestId: 'continue-1',
            expectedRevision: member.control!.revision, taskIds: member.control!.recovery!.taskIds,
          })
          await room.waitForIdle()
          const done = await room.getState(room.id)
          assert.equal(done.deliveries[0]?.executionId, before.execution)
          assert.equal(done.deliveries[0]?.error, removeWorkspace ? 'workspace_unavailable' : null)
          assert.equal(done.messages.length, removeWorkspace ? 1 : 2)
          assert.deepEqual(calls, removeWorkspace ? [] : [before.execution])
          const after = db.prepare('SELECT * FROM executions').all()
          assert.equal(after.length, 1)
          assert.equal(after[0]?.phase, 'settled')
          if (!removeWorkspace) {
            assert.notEqual(after[0]?.admission, before.admission)
            assert.notEqual(after[0]?.owner, before.owner)
          }
          assert.equal(rt.capacity().running, 0)
        } finally { db.close(); await rt.dispose() }
      })
  }
}

for (const point of ['plan-deciding', 'plan-before-decision', 'plan-decision', 'plan-sent', 'plan-before-reply', 'plan-reply', 'plan-ack']) {
  test('orchestration is restart safe after SIGKILL at ' + point, { timeout: 20000, skip: process.platform === 'win32' }, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'm6-crash-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const nonce = randomUUID()
    writeFileSync(join(dir, 'nonce'), nonce)
    const result = spawnSync(process.execPath, [child, dir, point, nonce], { encoding: 'utf8', timeout: 12000 })
    assert.equal(result.error, undefined)
    assert.equal(result.signal, 'SIGKILL', result.stderr)
    const evidence = readFileSync(join(dir, 'observed'), 'utf8').trim().split('\n')
    const decided = !['plan-deciding', 'plan-before-decision'].includes(point)
    const replied = point === 'plan-reply' || point === 'plan-ack'
    assert.equal(evidence.filter(row => row === 'coordinate').length, 1)
    assert.equal(evidence.filter(row => row === 'execute').length, decided && point !== 'plan-decision' ? 1 : 0)
    for (let i = 0; i < 2; i++) {
      const rt = await openRuntime({ dataDir: dir })
      try {
        const room = rt.rooms.open('sample')
        const s = await room.getState(room.id)
        assert.equal((await room.sendReceipt('owner', 'plan-send')).known, true)
        assert.equal(s.orchestration!.requests[0]?.state, decided ? 'applied' : 'interrupted')
        assert.equal(s.orchestration!.plans.length, decided ? 1 : 0)
        assert.equal(s.messages.length, replied ? 3 : decided ? 2 : 1)
        assert.deepEqual(s.deliveries.map(d => d.handle), replied ? ['a', 'b'] : decided ? ['a'] : [])
        if (replied || point === 'plan-decision') {
          assert.equal(s.deliveries.at(-1)?.control?.waitReason, 'review-queue')
        } else if (decided) {
          assert.equal(s.deliveries[0]?.outcome, 'interrupted')
          assert.equal(s.orchestration!.plans[0]?.state, 'blocked')
        }
        assert.equal(rt.servers().length, 0)
        assert.doesNotMatch(JSON.stringify(s), /TEST-|`{3}decision/)
      } finally { await rt.dispose() }
    }
  })
}
