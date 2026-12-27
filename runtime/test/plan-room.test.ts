import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { databaseName } from '../src/storage/files.js'
import { createRuntime } from '../src/index.js'
import type { OrchestrationView } from '../src/contracts/orchestration.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const a = { agent: 'a', prompt: 'implement the API' }
const b = { agent: 'b', prompt: 'supply the document' }
const c = { agent: 'c', prompt: 'audit the result' }
const ok = (text: string) => ({ status: 'completed' as const, text })

test('plan events bind each serial successor and report the completed tree without a reload', async t => {
  const f = await sqlRoom(t)
  const updates: OrchestrationView[] = []
  const off = f.room.subscribe(f.room.id, event => {
    if (event.type === 'orchestration') updates.push(event.orchestration)
  })
  t.after(off)
  const id = await f.room.submitPlan('@a @b work', { sequence: [a, b, a] })
  const current = () => updates.at(-1)?.plans.find(plan => plan.id === id)
  for (const [i, member] of [f.a, f.b, f.a].entries()) {
    await until(() => f.pending.has(member))
    const plan = current()
    assert.ok(plan)
    assert.equal(plan.nodes[0]!.state, 'running')
    assert.deepEqual(plan.nodes.slice(1).map(n => n.state),
      [0, 1, 2].map(n => n < i ? 'completed' : n === i ? 'running' : 'pending'))
    assert.equal(plan.nodes[i + 1]!.task?.taskId, f.calls[i]!.taskId)
    assert.equal(plan.nodes[i + 1]!.task?.executionId, f.calls[i]!.executionId)
    assert.ok(updates.some(view => {
      const steps = view.plans[0]!.nodes.slice(1)
      return steps[i]!.state === 'queued' && steps[i]!.task?.taskId === f.calls[i]!.taskId &&
        steps.slice(0, i).every(step => step.state === 'completed')
    }), 'the queued successor and completed predecessors arrive together')
    f.finish(member, ok('done'))
  }
  await f.room.waitForIdle()
  assert.equal(current()?.state, 'completed')
  assert.deepEqual(updates.at(-1), (await f.room.getState(f.room.id)).orchestration)
  assert.equal(new Set(updates.map(view => view.revision)).size, 1, 'progress does not edit the plan')
  assert.equal(f.calls.length, 3)
})

test('temporary room remount preserves completed plan facts without a backend call', async t => {
  let calls = 0
  const runtime = createRuntime({
    nativeFactory: spec => ({
      memberId: spec.memberId, status: 'ready', usesSessionInstructions: true,
      async connect() { }, async disconnect() { }, async reconnect() { }, async reset() { },
      async recover() { return false }, async ack() { }, async snapshot() { return null },
      subscribe() { return () => { } }, async cancel() { return false }, async dispose() { },
      async execute() { calls++; return ok('done') },
    })
  })
  t.after(() => runtime.dispose())
  const room = runtime.rooms.create({ name: 'test', cwd: process.cwd(), members: [{ kind: 'dsh', handle: 'a' }] })
  await room.submitPlan('@a work', { sequence: [a, a] })
  await room.waitForIdle()
  const before = await room.getState(room.id)
  await runtime.rooms.close(room.id)
  const restored = runtime.rooms.open(room.id)
  assert.deepEqual((await restored.getState(room.id)).orchestration, before.orchestration)
  assert.equal(restored.getTasks().length, 2)
  assert.equal(calls, 2)
})

test('S05. the same member can return on one message, with no early review or replay on reopen', async t => {
  const f = await sqlRoom(t)
  const planId = await f.room.submitPlan('@a @b cooperation', { sequence: [a, b, { ...a, prompt: 'continue implementing' }] })
  await until(() => f.pending.has(f.a))
  assert.equal(f.room.getTasks().length, 1)
  assert.equal(f.num('SELECT count(*) FROM deliveries'), 1)
  f.finish(f.a, ok('work started'))
  await until(() => f.pending.has(f.b))
  assert.match(f.calls[1]!.input, /work started/)
  f.finish(f.b, ok('document reference'))
  await until(() => f.pending.has(f.a))
  assert.match(f.calls[2]!.input, /document reference/)
  assert.doesNotMatch(f.calls[2]!.input, /work started/)
  assert.match(f.calls[2]!.input, /continue implementing/)
  f.finish(f.a, ok('completed'))
  await f.room.waitForIdle()
  assert.equal(f.num('SELECT count(*) FROM deliveries'), 3)
  assert.equal(f.num('SELECT count(DISTINCT group_id) FROM deliveries'), 1)
  assert.equal(f.num('SELECT count(*) FROM executions'), 3)
  const state = await f.room.getState(f.room.id)
  assert.equal(state.orchestration!.plans[0]!.state, 'completed')
  assert.equal(state.orchestration!.plans[0]!.id, planId)
  await f.rt.dispose()
  const restored = (await f.start()).rooms.open(f.room.id)
  assert.deepEqual((await restored.getState(restored.id)).orchestration, state.orchestration)
  assert.equal(f.calls.length, 3)
})

test('S06. group history follows committed order, protects peers and survives reverse completion', async t => {
  const f = await sqlRoom(t)
  await f.room.submitPlan('@a @b @c check', { sequence: [{ parallel: [a, b] }, c] })
  await until(() => f.pending.has(f.a) && f.pending.has(f.b))
  f.finish(f.b, ok('B first'))
  await until(() => f.room.getTasks()[1]?.state === 'completed')
  assert.equal(f.calls.length, 2)
  f.finish(f.a, ok('A second'))
  await until(() => f.pending.has(f.c))
  assert.match(f.calls[2]!.input, /B first[\s\S]*A second/)
  assert.equal(f.calls[2]!.input.match(/B first/g)?.length, 1)
  f.finish(f.c, ok('joined'))
  await f.room.waitForIdle()
  await assert.rejects(f.room.submitPlan('@a only', b), /unknown-recipient/)
  assert.equal(f.calls.length, 3)
})

test('repeat uses the original task for a manual retry and new tasks for the next round', async t => {
  const f = await sqlRoom(t)
  await f.room.submitPlan('@a @b fix and review', { repeat: [a], until: b, maxIterations: 2 })
  await until(() => f.pending.has(f.a))
  f.finish(f.a, { status: 'failed', code: 'backend_failure' })
  await f.room.waitForIdle()
  assert.equal((await f.room.getState(f.room.id)).orchestration!.plans[0]!.state, 'blocked')
  f.room.retry(f.calls[0]!.taskId)
  await until(() => f.pending.has(f.a))
  assert.equal(f.calls[0]?.taskId, f.calls[1]?.taskId)
  assert.notEqual(f.calls[0]?.executionId, f.calls[1]?.executionId)
  for (const pass of [false, true]) {
    await until(() => f.pending.has(f.a))
    f.finish(f.a, ok('revision'))
    await until(() => f.pending.has(f.b))
    assert.match(f.calls.at(-1)!.input, /decision/)
    f.finish(f.b, ok('review evidence\n' + JSON.stringify({ decision: pass })))
  }
  await f.room.waitForIdle()
  const state = await f.room.getState(f.room.id)
  assert.equal(state.orchestration!.plans[0]!.state, 'completed')
  assert.equal(f.num('SELECT count(*) FROM executions'), 5)
  assert.equal(f.num('SELECT count(*) FROM deliveries'), 4)
  assert.ok(state.messages.every(m => !m.text.includes('decision')))
  assert.match(f.calls[3]!.input, /review evidence/)
  assert.doesNotMatch(f.calls[3]!.input, /decision/)
  const timeline = await f.rt.application.getTimeline({ kind: 'human', principalId: 'test', permissions: ['read', 'history'] },
    { room: f.room.id, view: 'messages' })
  const finals = timeline.items.filter(entry => entry.kind === 'message.final')
  assert.deepEqual(finals.map(row => row.plan?.rounds), [[1], [1], [2], [2]])
  assert.equal(finals[0]!.plan!.nodeId, finals[2]!.plan!.nodeId)
  assert.notEqual(finals[0]!.taskId, finals[2]!.taskId)
  assert.deepEqual(Object.keys(finals[0]!.plan!).sort(), ['nodeId', 'planId', 'revision', 'rounds'])
})

test('missing branch decisions block both successors while false selects else', async t => {
  const f = await sqlRoom(t)
  const choice = { if: b, then: [a], else: [c] }
  await f.room.submitPlan('@all check', choice)
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('maybe'))
  await f.room.waitForIdle()
  assert.equal(f.calls.length, 1)
  assert.equal((await f.room.getState(f.room.id)).orchestration!.plans[0]?.nodes[1]?.reason, 'judgment-missing')
  await f.room.submitPlan('@all check again', choice)
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('{"decision":false}'))
  await until(() => f.pending.has(f.c))
  assert.equal(f.calls.length, 3)
  f.finish(f.c, ok('fallback'))
  await f.room.waitForIdle()
})

test('recovery fences an interrupted assignment and reviews pending parallel work', async t => {
  const f = await sqlRoom(t, { maxRunning: 1 })
  await f.room.submitPlan('@all test', { sequence: [{ parallel: [a, b] }, c] })
  await until(() => f.pending.has(f.a))
  await f.rt.dispose()
  const restored = (await f.start()).rooms.open(f.room.id)
  const s = await restored.getState(restored.id)
  assert.equal(s.orchestration!.plans[0]!.state, 'blocked')
  assert.equal(s.deliveries.length, 2)
  assert.equal(s.deliveries[0]!.outcome, 'interrupted')
  assert.equal(s.members[1]!.control!.recovery!.taskIds.length, 1)
  assert.equal(f.calls.length, 1)
})

test('an existing rules-only database upgrades on first plan and leaves a sealed pre-upgrade copy', async t => {
  const f = await sqlRoom(t)
  await f.room.send('@a older request')
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('earlier result'))
  await f.room.waitForIdle()
  await f.rt.dispose()
  const db = new DatabaseSync(join(f.dataDir, databaseName))
  try {
    db.exec(`
      DROP INDEX direct_delivery;
      DROP INDEX planned_call;
      CREATE UNIQUE INDEX v3_delivery ON deliveries(room,msg,group_id,member);
      PRAGMA user_version=3;
    `)
  } finally { db.close() }
  const room = (await f.start()).rooms.open(f.room.id)
  assert.equal(f.num('PRAGMA user_version'), 3)
  await room.submitPlan('@a repeated', { sequence: [a, a] })
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('first'))
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('second'))
  await room.waitForIdle()
  assert.equal(f.num('PRAGMA user_version'), 4)
  assert.equal(f.num('SELECT COUNT(*) FROM deliveries'), 3)
  const backups = readdirSync(f.dataDir).filter(name => name.startsWith('before-plans-'))
  assert.equal(backups.length, 1)
  const backup = new DatabaseSync(join(f.dataDir, backups[0]!), { readOnly: true })
  try {
    assert.equal(backup.prepare('SELECT count(*) AS n FROM deliveries').get()!.n, 1)
    assert.equal(backup.prepare('PRAGMA user_version').get()!.user_version, 3)
  } finally { backup.close() }
})
