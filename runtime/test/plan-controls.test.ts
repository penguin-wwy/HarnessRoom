import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { OrchestrationCommand, RoomService, CoordinatorDecision, Plan } from '../src/index.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const a = { agent: 'a', prompt: 'repair' }
const b = { agent: 'b', prompt: 'review' }
const c = { agent: 'c', prompt: 'test' }
const bounds = { timeout: 12000 }
const ok = (text: string) => ({ status: 'completed' as const, text })
const decide = (value: CoordinatorDecision) => ok('Proposed.\n```decision\n' + JSON.stringify(value) + '\n```')
async function change(room: RoomService, cmd: Omit<OrchestrationCommand, 'room' | 'requestId' | 'streamId' | 'expectedRevision'> & Record<string, unknown>) {
  const state = await room.getState(room.id)
  return room.orchestrate('owner', {
    ...cmd, room: room.id, requestId: crypto.randomUUID(),
    streamId: state.streamId, expectedRevision: state.orchestration!.revision
  } as OrchestrationCommand)
}

async function setup(t: TestContext, plan: Plan = { sequence: [a, b] }) {
  const f = await sqlRoom(t)
  const { room } = f
  await change(room, { action: 'configure', config: { kind: 'dsh' } })
  const id = await room.submitPlan('@all fixed', plan)
  await until(() => f.calls.length >= 1)
  const ask = (text: string, questionId?: string) => room.askCoordinator({ room: room.id, requestId: crypto.randomUUID(), text, questionId })
  const state = async () => (await room.getState(room.id)).orchestration!
  const coord = async () => {
    const target = () => [...f.pending.keys()].find(id => ![f.a, f.b, f.c].includes(id))
    await until(() => !!target())
    return target()!
  }
  return { ...f, id, ask, state, coord }
}

test('S12. inserting a test while repair finishes never replays the previous review ticket', bounds, async t => {
  const f = await setup(t)
  const before = (await f.state()).plans[0]!.nodes
  await f.ask('test before review')
  const coord = await f.coord()
  const input = JSON.parse(f.calls.at(-1)!.input)
  assert.ok(input.edits.some((e: { replace: string }) => e.replace === 'gap_1'))
  f.finish(f.a, ok('repair completed'))
  await until(() => f.room.getTasks()[0]?.state === 'completed')
  assert.equal(f.pending.has(f.b), false)
  f.finish(coord, decide({ action: 'update_plan', replace: 'gap_1', plan: c }))
  await until(() => f.pending.has(f.c))
  assert.match(f.calls.at(-1)!.input, /repair completed/)
  f.finish(f.c, ok('tested'))
  await until(() => f.pending.has(f.b))
  assert.match(f.calls.at(-1)!.input, /tested/)
  f.finish(f.b, ok('reviewed'))
  await f.room.waitForIdle()
  const p = (await f.state()).plans[0]!
  assert.equal(p.revision, 2)
  assert.equal(p.nodes[1]!.id, before[1]!.id)
  assert.notEqual(p.nodes.at(-1)!.id, before.at(-1)!.id)
  assert.deepEqual(f.calls.map(x => x.member), [f.a, coord, f.c, f.b])
  assert.equal(p.state, 'completed')
  await f.rt.dispose()
  const restored = (await f.start()).rooms.open(f.room.id)
  assert.deepEqual((await restored.getState(restored.id)).orchestration!.plans[0], p)
})

test('S13. an independent pause remains effective after two overlapping requests resolve', bounds, async t => {
  const f = await setup(t)
  await f.ask('status')
  const coord = await f.coord()
  await f.ask('change')
  await change(f.room, { action: 'pause', planId: f.id })
  f.finish(f.a, ok('ok'))
  f.finish(coord, decide({ action: 'reply' }))
  await until(() => f.pending.has(coord))
  assert.equal(f.pending.has(f.b), false)
  f.finish(coord, ok('invalid'))
  await f.room.waitForIdle()
  const current = await f.state()
  assert.equal(current.plans[0]?.holds.length, 1)
  await change(f.room, { action: 'abandon', coordinationId: current.requests[1]!.id })
  await f.room.waitForIdle()
  assert.equal(f.pending.has(f.b), false)
  await change(f.room, { action: 'resume', planId: f.id })
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('done'))
  await f.room.waitForIdle()
})

test('S12. cancellation wins over an in-flight update and cannot be undone by stale decisions', bounds, async t => {
  const f = await setup(t)
  await f.ask('insert')
  const coord = await f.coord()
  // The old model may still deliver after its binding has been removed.
  const late = f.pending.get(coord)!
  f.pending.delete(coord)
  await change(f.room, { action: 'cancel', planId: f.id })
  f.finish(f.a, ok('late reply'))
  late(decide({ action: 'update_plan', replace: 'gap_1', plan: c }))
  await new Promise(resolve => setImmediate(resolve))
  await f.room.waitForIdle()
  assert.equal((await f.state()).plans[0]!.state, 'cancelled')
  assert.equal(f.room.getTasks().length, 1)
  assert.throws(() => f.room.retry(f.calls[0]!.taskId), /not-retryable/)
})

test('S10. the same review stays single and unauthorized rework waits for the user', bounds, async t => {
  const f = await setup(t)
  f.finish(f.a, ok('done\n/delegate @b review'))
  const coord = await f.coord()
  assert.equal(f.pending.has(f.b), false)
  f.finish(coord, decide({ action: 'reply' }))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('new issues\n/delegate @a repair'))
  await until(() => f.pending.has(coord))
  f.finish(coord, decide({ action: 'create_plan', plan: { sequence: [a, b] } }))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 2)
  const question = (await f.state()).requests.at(-1)!
  assert.equal(question.state, 'awaiting_approval')
  assert.deepEqual(question.review?.issues, [{ code: 'repeated-assignment', agents: ['a'] }])
  await assert.rejects(f.ask('yes, one more round', question.id), /stale-control/)
  await change(f.room, { action: 'approve', coordinationId: question.id })
  await assert.rejects(change(f.room, { action: 'approve', coordinationId: question.id }), /stale-control/)
  await until(() => f.pending.has(f.a))
  assert.equal(f.room.getTasks().length, 3)
  f.finish(f.a, ok('fixed again'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('accepted'))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 4)
  assert.equal(f.num('SELECT remaining FROM budgets'), 22)
})

test('S14. single-round is enforced for initial plans and tool or text transfers', bounds, async t => {
  const f = await sqlRoom(t)
  await change(f.room, { action: 'configure', config: { kind: 'dsh' } })
  await f.room.send('@a @b intro', { singleRound: true })
  await until(() => f.calls.length === 1)
  f.finish(f.calls[0]!.member, decide({ action: 'create_plan', plan: { parallel: [a, b] } }))
  await until(() => f.pending.has(f.b) && f.pending.has(f.a))
  await assert.rejects(f.room.sayAs(f.a, '/delegate @b repeat', f.calls[1]!), /delegation-disabled/)
  f.finish(f.a, ok('/delegate @b again'))
  f.finish(f.b, ok('hello'))
  await f.room.waitForIdle()
  assert.equal(f.calls.length, 3)
  assert.equal(f.room.getTasks().length, 2)
})

test('S13. an edit affects one parallel branch, its sibling finishes and waits for the same join', bounds, async t => {
  const f = await setup(t, { parallel: [{ sequence: [a, b] }, c] })
  await until(() => f.pending.has(f.c))
  await f.ask('Insert another check by a before b')
  const coord = await f.coord()
  const edits = JSON.parse(f.calls.at(-1)!.input).edits as { replace: string; range: string }[]
  const beforeB = edits.find(e => e.range.endsWith('sequence of #2 before #4'))
  assert.ok(beforeB)
  f.finish(f.c, ok('separate'))
  f.finish(f.a, ok('first'))
  await until(() => f.room.getTasks().every(x => x.state === 'completed'))
  f.finish(coord, decide({ action: 'update_plan', replace: beforeB.replace, plan: { ...a, prompt: 'extra tests' } }))
  await until(() => f.pending.has(f.a))
  assert.match(f.calls.at(-1)!.input, /extra tests/)
  f.finish(f.a, ok('more'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('done'))
  await f.room.waitForIdle()
  assert.equal((await f.state()).plans[0]!.state, 'completed')
  assert.equal(f.calls.filter(item => item.member === f.c).length, 1)
})

test('S13. a changed loop body is confined to later rounds and cannot reopen a satisfied loop', bounds, async t => {
  const f = await setup(t, { repeat: [a], until: b, maxIterations: 2 })
  await f.ask('run c in the next iteration')
  const coord = await f.coord()
  f.finish(coord, decide({ action: 'update_plan', replace: 'template_1', plan: c }))
  await until(() => f.room.getTasks().length === 1)
  f.finish(f.a, ok('fix'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('more\n{"decision":false}'))
  await until(() => f.pending.has(f.c))
  assert.equal(f.calls.filter(x => x.member === f.a).length, 1)
  f.finish(f.c, ok('tests complete'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('done\n{"decision":true}'))
  await f.room.waitForIdle()
  const snapshot = await f.state()
  assert.equal(snapshot.plans[0]?.state, 'completed')
  await f.rt.dispose()
  const room = (await f.start()).rooms.open(f.room.id)
  assert.deepEqual((await room.getState(room.id)).orchestration?.plans, snapshot.plans)
})

test('S13. false invalidates an edit to the true branch and holds the selected branch', bounds, async t => {
  const f = await setup(t, { if: a, then: [b], else: [c] })
  await f.ask('change then')
  const coord = await f.coord()
  f.finish(f.a, ok('no\n{"decision":false}'))
  await until(() => f.room.getTasks()[0]?.state === 'completed')
  f.finish(coord, decide({ action: 'update_plan', replace: 'tail_1', plan: b }))
  await f.room.waitForIdle()
  const state = await f.state()
  assert.equal(state.requests[0]!.error, 'invalid-target')
  assert.equal(f.room.getTasks().length, 1)
  await change(f.room, { action: 'abandon', coordinationId: state.requests[0]!.id })
  await until(() => f.pending.has(f.c))
  f.finish(f.c, ok('fallback'))
  await f.room.waitForIdle()
})

test('an explicit removal does not start the old queued task when the current one settles', bounds, async t => {
  const f = await setup(t)
  await f.ask('remove review')
  f.finish(await f.coord(), decide({ action: 'update_plan', remove: 'tail_1' }))
  f.finish(f.a, ok('finished'))
  await f.room.waitForIdle()
  const [request] = (await f.state()).requests
  assert.deepEqual(request?.review?.issues, [{ code: 'incomplete-plan', agents: ['b'] }])
  assert.deepEqual(request?.review?.edit?.removed, ['@b review'])
  assert.deepEqual(request?.review?.steps, [])
  await change(f.room, { action: 'approve', coordinationId: request!.id })
  await f.room.waitForIdle()
  const view = await f.state()
  assert.equal(view.plans[0]?.revision, 2)
  assert.equal(view.plans[0]?.state, 'completed')
  assert.equal(f.room.getTasks().length, 1)
})

test('pause arriving before creation protects the first dispatch', bounds, async t => {
  const f = await sqlRoom(t)
  await change(f.room, { action: 'configure', config: { kind: 'dsh' } })
  await f.room.send('@a @b original')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  await f.room.askCoordinator({ room: f.room.id, requestId: 'pause', text: 'stop' })
  f.finish(coord, decide({ action: 'create_plan', plan: { sequence: [a, b] } }))
  await until(() => f.calls.length === 2)
  assert.equal(f.calls[1]?.member, coord)
  f.finish(coord, decide({ action: 'pause_plan', target: 'plan_1' }))
  await f.room.waitForIdle()
  const state = await f.room.getState(f.room.id)
  assert.equal(state.deliveries.length, 0)
  assert.equal(state.orchestration!.plans[0]!.paused, true)
})

test('an exactly covered member request cannot duplicate a future call even if the model proposes one', bounds, async t => {
  const f = await setup(t)
  f.finish(f.a, ok('fixed\n/delegate @b review'))
  const coord = await f.coord()
  f.finish(coord, decide({ action: 'create_plan', plan: b }))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('ok'))
  await f.room.waitForIdle()
  assert.equal((await f.state()).plans.length, 1)
  assert.equal(f.room.getTasks().length, 2)
  assert.equal(f.num('SELECT remaining FROM budgets'), 24)
})

test('a changed queued call cannot be dispatched or retried using its old ticket', bounds, async t => {
  const f = await setup(t, { sequence: [a, { ...a, prompt: 'later' }] })
  // Another direct task on this member is already scheduled.
  await f.room.send('@a unrelated')
  f.finish(f.a, ok('first'))
  await until(() => f.calls.length === 2)
  const stale = f.room.getTasks().at(-1)!
  assert.equal(stale.state, 'queued')
  await f.ask('replace the next step')
  f.finish(await f.coord(), decide({ action: 'update_plan', replace: 'tail_1', plan: b }))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('replacement'))
  f.finish(f.a, ok('unrelated'))
  await f.room.waitForIdle()
  assert.throws(() => f.room.retry(stale.taskId), /not-retryable/)
  assert.equal(f.calls.some(item => item.taskId === stale.taskId), false)
  await f.rt.dispose()
  const room = (await f.start()).rooms.open(f.room.id)
  assert.equal((await room.getState(room.id)).orchestration!.plans[0]!.state, 'completed')
})

test('terminal exposes manual routing, plan controls and opt-in model setup', bounds, async t => {
  const { controlCommand } = await import('../src/standalone/controls.js')
  const f = await sqlRoom(t)
  const run = (verb: string, arg = '') => controlCommand(f.room, f.rt, verb, arg)
  await run('/coordinator', 'dsh')
  await run('/plan', JSON.stringify({ sequence: [a, b] }))
  await until(() => f.pending.has(f.a))
  const plan = JSON.parse(await run('/plans')).plans[0]
  await run('/plan-pause', plan.id)
  f.finish(f.a, ok('done'))
  await f.room.waitForIdle()
  assert.equal(JSON.parse(await run('/plans')).plans[0].paused, true)
  await run('/plan-resume', plan.id)
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('end'))
  await f.room.waitForIdle()
  await run('/coordinator', 'off')
  assert.equal(JSON.parse(await run('/plans')).enabled, false)
})

test('a coordinator cannot invent collaborators or get a new budget by retrying', bounds, async t => {
  const f = await sqlRoom(t)
  await change(f.room, { action: 'configure', config: { kind: 'dsh' } })
  await f.room.send('@a request documents')
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('/delegate @b supply docs'))
  await until(() => f.calls.length === 2)
  const coord = f.calls[1]!.member
  f.finish(coord, decide({ action: 'create_plan', plan: { parallel: [b, { ...c, agent: 'unknown' }] } }))
  await f.room.waitForIdle()
  const state = await f.room.getState(f.room.id)
  const request = state.orchestration!.requests[0]!
  assert.equal(request.error, 'unknown-recipient')
  assert.equal(state.deliveries.length, 1)
  assert.equal(f.num('SELECT remaining FROM budgets'), 24)
  await change(f.room, { action: 'retry', coordinationId: request.id })
  await until(() => f.calls.length === 3)
  const retry = f.calls.at(-1)!.member
  assert.notEqual(retry, coord)
  f.finish(retry, decide({ action: 'create_plan', plan: { sequence: [b, a] } }))
  await until(() => f.pending.has(f.b))
  assert.equal(f.room.active(f.b)!.remaining, 22)
  f.finish(f.b, { status: 'failed', code: 'backend_failure' })
  await f.room.waitForIdle()
  f.room.retry(f.calls.at(-1)!.taskId)
  await until(() => f.pending.has(f.b))
  assert.equal(f.room.active(f.b)!.remaining, 22)
  f.finish(f.b, ok('done'))
  await until(() => f.pending.has(f.a))
  assert.equal(f.room.active(f.a)!.remaining, 22)
  f.finish(f.a, ok('done again'))
  await f.room.waitForIdle()
  assert.equal(f.num('SELECT remaining FROM budgets'), 22)
})

test('S14. one root and six levels across independent coordinator plans', bounds, async t => {
  const f = await sqlRoom(t)
  await change(f.room, { action: 'configure', config: { kind: 'dsh' } })
  const chain = [f.a, f.b, f.c]
  for (const handle of ['d', 'e', 'f', 'g', 'h']) chain.push(f.room.addMember({ kind: 'dsh', handle }).id)
  await f.room.send('@a start')
  for (let i = 0; i <= 6; i++) {
    const member = chain[i]!
    await until(() => f.pending.has(member))
    const live = f.room.active(member)!
    assert.equal(live.hop, i)
    if (i === 6) {
      assert.equal(live.remaining, 0)
      await assert.rejects(f.room.sayAs(member, '/delegate @h do it', live), /budget-exhausted/)
    }
    const next = String.fromCharCode(98 + i)
    f.finish(member, ok('/delegate @' + next + ' next'))
    if (i === 6) break
    await until(() => f.calls.length === 2 * i + 2)
    f.finish(f.calls.at(-1)!.member, decide({ action: 'create_plan', plan: { agent: next, prompt: 'next' } }))
  }
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 7)
  assert.equal(f.num('SELECT remaining FROM budgets'), 18)
  assert.equal((await f.room.getState(f.room.id)).orchestration!.requests.length, 6)
})
