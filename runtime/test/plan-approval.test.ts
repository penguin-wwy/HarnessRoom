import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { CoordinatorConfig, CoordinatorDecision, RoomService } from '../src/index.js'
import { controlCommand } from '../src/standalone/controls.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const bounds = { timeout: 12_000 }
const a = { agent: 'a', prompt: 'first assignment' }
const b = { agent: 'b', prompt: 'second assignment' }
const c = { agent: 'c', prompt: 'new assignment' }
const ok = (text: string) => ({ status: 'completed' as const, text })
const decide = (decision: CoordinatorDecision) => ok('Explanation.\n```decision\n' + JSON.stringify(decision) + '\n```')
const view = async (room: RoomService) => (await room.getState(room.id)).orchestration!

async function base(room: RoomService) {
  const state = await room.getState(room.id)
  return { room: room.id, streamId: state.streamId, expectedRevision: state.orchestration!.revision, requestId: crypto.randomUUID() }
}

async function setup(t: TestContext, planApproval?: CoordinatorConfig['planApproval']) {
  const f = await sqlRoom(t, undefined, undefined, 'full')
  const room = f.room
  await room.orchestrate('owner', {
    ...await base(room), action: 'configure', config: { kind: 'dsh', name: 'Planner', planApproval }
  })
  const respond = async (decision: CoordinatorDecision) => {
    const current = () => [...f.pending.keys()].find(id => f.specs.get(id)?.coordinator)
    await until(() => !!current())
    const id = current()!
    f.finish(id, decide(decision))
    return id
  }
  return { ...f, respond }
}

test('default review survives reopening and approves exactly the displayed subset once', bounds, async t => {
  const f = await setup(t)
  assert.equal((await view(f.room)).config?.planApproval, 'review')
  await f.room.send('@a @b fix and review', { singleRound: true })
  await f.respond({ action: 'create_plan', plan: a })
  await f.room.waitForIdle()
  const request = (await view(f.room)).requests[0]!
  assert.equal(request.state, 'awaiting_approval')
  assert.deepEqual(request.review?.issues, [{ code: 'incomplete-plan', agents: ['b'] }])
  assert.deepEqual(request.review?.steps.map(s => [s.agent, s.prompt]), [['a', a.prompt]])
  assert.equal(f.room.read(undefined).length, 1)
  assert.deepEqual(f.room.read(f.b), [])
  assert.equal(f.room.getTasks().length, 0)
  assert.doesNotMatch(JSON.stringify(request), /bindingId|sessionId|PRIVATE-|decision|executionId/)
  await f.rt.dispose()
  const next = await f.start()
  const room = next.rooms.open(f.room.id)
  assert.equal(f.calls.length, 1)
  assert.deepEqual((await view(room)).requests[0], request)
  const cmd = { ...await base(room), action: 'approve' as const, coordinationId: request.id }
  await assert.rejects(next.application.orchestrate({ kind: 'external-agent' }, cmd), /forbidden/)
  await assert.rejects(next.application.orchestrate({ kind: 'human', permissions: ['say'] }, cmd), /forbidden/)
  await assert.rejects(next.application.orchestrate({ kind: 'human' }, { ...cmd, plan: b }), /invalid-request/)
  await assert.rejects(room.orchestrate('owner', { ...cmd, requestId: 'not-a-retry', action: 'retry' }), /stale-control/)
  const waiting = room.waitFor(f.b, 0, 2000)
  const receipts = await Promise.all([room.orchestrate('owner', cmd), room.orchestrate('owner', cmd)])
  assert.deepEqual(receipts[0], receipts[1])
  await until(() => f.pending.has(f.a))
  assert.deepEqual((await waiting).messages.map(m => m.id), [request.messageId])
  assert.equal(f.calls.length, 2)
  assert.match(f.calls[1]!.input, /first assignment/)
  assert.match(f.calls[1]!.input, /Single round/)
  f.finish(f.a, ok('done'))
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.deepEqual(state.deliveries.map(d => d.memberId), [f.a])
  assert.equal(state.messages[1]?.from.name, 'Planner')
  assert.equal(state.messages[1]?.text, 'Explanation.')
  assert.equal(state.orchestration!.requests[0]!.state, 'applied')
  assert.equal(state.orchestration!.requests[0]!.review, undefined)
  await assert.rejects(room.orchestrate('owner', { ...await base(room), action: 'reject', coordinationId: request.id }), /stale-control/)
})

test('rejecting a clarification hides the entire chain and proposal from members and later coordination', bounds, async t => {
  const f = await setup(t, 'review')
  await f.room.send('@a @b hidden original')
  const coord = await f.respond({ action: 'ask_user' })
  await f.room.waitForIdle()
  const question = (await view(f.room)).requests[0]!
  await f.room.askCoordinator({ room: f.room.id, text: 'hidden answer', questionId: question.id, requestId: 'answer' })
  await f.respond({ action: 'create_plan', plan: { parallel: [a, c] } })
  await f.room.waitForIdle()
  const pending = (await view(f.room)).requests[1]!
  assert.deepEqual(pending.review?.relatedMessageIds, [question.messageId])
  assert.deepEqual(pending.review?.issues, [
    { code: 'incomplete-plan', agents: ['b'] }, { code: 'unrequested-recipient', agents: ['c'] },
  ])
  assert.deepEqual(pending.review?.steps.map(s => s.kind), ['parallel', 'call', 'call'])
  await controlCommand(f.room, f.rt, '/coord-reject', pending.id)
  const rejected = (await view(f.room)).requests[1]!
  assert.equal(rejected.state, 'rejected')
  assert.equal(rejected.review, undefined)
  assert.deepEqual(f.room.read(f.c), [])
  assert.equal(f.room.read(undefined).length, 3)
  await f.room.send('@a @b new topic')
  const other = await f.respond({ action: 'reply' })
  assert.notEqual(other, coord)
  assert.doesNotMatch(f.calls.at(-1)!.input, /hidden original|hidden answer|first assignment|new assignment/)
  await f.room.waitForIdle()
  await f.room.send('@c check')
  await until(() => f.pending.has(f.c))
  assert.doesNotMatch(f.calls.at(-1)!.input, /hidden original|hidden answer|first assignment|new assignment/)
  assert.match(f.calls.at(-1)!.input, /new topic/)
  f.finish(f.c, ok('done'))
  await f.room.waitForIdle()
})

test('auto admits policy exceptions while retaining the single-round and identity fences', bounds, async t => {
  const f = await setup(t, 'auto')
  await f.room.send('@a @b partial')
  await f.respond({ action: 'create_plan', plan: a })
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('done'))
  await f.room.waitForIdle()
  await f.room.send('@a @b once', { singleRound: true })
  await f.respond({ action: 'create_plan', plan: { sequence: [a, a] } })
  await f.room.waitForIdle()
  await f.room.send('@a @b unknown member')
  await f.respond({ action: 'create_plan', plan: { ...a, agent: 'missing' } })
  await f.room.waitForIdle()
  const state = await view(f.room)
  assert.deepEqual(state.requests.map(r => r.state), ['applied', 'failed', 'failed'])
  assert.deepEqual(state.requests.map(r => r.error), [undefined, 'delegation-disabled', 'unknown-recipient'])
  assert.equal(state.plans.length, 1)
  assert.equal(f.room.getTasks().length, 1)
  assert.doesNotMatch(JSON.stringify(f.room.read(f.c)), /once|unknown member/)
})

for (const choice of ['auto', 'strict', 'approve', 'reject'] as const) {
  test('execution-triggered edit with a missing recipient and a tool transfer • ' + choice, bounds, async t => {
    const manual = choice === 'approve' || choice === 'reject'
    const applied = choice === 'approve' || choice === 'auto'
    const f = await setup(t, manual ? 'review' : choice)
    const id = await f.room.submitPlan('@a @b original plan', { sequence: [a, b] })
    await until(() => f.pending.has(f.a))
    const invocation = f.calls[0]!
    const waiting = f.room.waitFor(f.b, 1, 5000)
    const transfer = await f.room.sayAs(f.a, '/delegate @c private tool transfer', invocation)
    assert.deepEqual(f.room.read(f.b, 1), [])
    f.finish(f.a, ok('private result\n/delegate @b request rework'))
    const coordinator = await f.respond({ action: 'update_plan', replace: 'tail_1', plan: c })
    assert.match(f.calls[1]!.input, /private tool transfer/)
    if (manual) {
      await f.room.waitForIdle()
      const state = await view(f.room)
      const request = state.requests[0]!
      assert.equal(request.state, 'awaiting_approval')
      assert.equal(request.review?.edit?.planId, id)
      assert.deepEqual(request.review?.relatedMessageIds, [transfer.message.id])
      assert.equal(request.review?.edit?.revision, 1)
      assert.deepEqual(request.review?.edit?.removed, ['@b second assignment'])
      assert.deepEqual(request.review?.issues, [
        { code: 'incomplete-plan', agents: ['b'] }, { code: 'replaced-assignment', agents: ['b'] },
      ])
      assert.deepEqual(state.plans[0]!.holds, [request.id])
      assert.equal(state.plans[0]!.revision, 1)
      assert.equal(f.room.getTasks().length, 1)
      assert.deepEqual(f.room.read(f.b, 1), [])
      assert.equal(f.num('SELECT remaining FROM budgets'), 24)
      await f.room.orchestrate('owner', { ...await base(f.room), action: choice, coordinationId: request.id })
    }
    const member = applied ? f.c : f.b
    await until(() => f.pending.has(member))
    const current = f.calls.at(-1)!
    assert.equal(f.calls.length, 3)
    if (applied) {
      assert.match(current.input, /new assignment/)
      assert.match(current.input, /private tool transfer/)
      assert.match(current.input, /private result/)
      assert.match((await waiting).messages[0]!.text, /private tool transfer/)
    } else {
      assert.match(current.input, /second assignment/)
      assert.doesNotMatch(current.input, /new assignment|private tool transfer|private result|request rework/)
    }
    f.finish(member, ok('finished'))
    await f.room.waitForIdle()
    const state = await view(f.room)
    assert.equal(state.requests[0]!.state, applied ? 'applied' : 'rejected')
    assert.equal(state.requests[0]!.review, undefined)
    assert.deepEqual(state.plans[0]!.holds, [])
    assert.equal(state.plans[0]!.revision, applied ? 2 : 1)
    assert.equal(state.plans[0]!.state, 'completed')
    assert.equal(f.num('SELECT remaining FROM budgets'), applied ? 23 : 24)
    if (!applied) {
      assert.doesNotMatch(JSON.stringify(f.room.read(f.c)), /private|request rework/)
      assert.match(JSON.stringify(f.room.read(undefined)), /private tool transfer/)
      await f.room.send('@a @b next')
      const next = await f.respond({ action: 'reply' })
      assert.notEqual(coordinator, next)
      assert.doesNotMatch(f.calls.at(-1)!.input, /private|request rework|new assignment/)
      await f.room.waitForIdle()
      assert.match((await waiting).messages[0]!.text, /next/)
    }
  })
}

test('an approved edit cannot target a later revision or clear an independent pause', bounds, async t => {
  const f = await setup(t)
  const id = await f.room.submitPlan('@a @b initial', { sequence: [a, b] })
  await until(() => f.pending.has(f.a))
  await f.room.send('replace the review')
  await f.respond({ action: 'update_plan', replace: 'tail_1', plan: c })
  f.finish(f.a, ok('work completed'))
  await f.room.waitForIdle()
  const request = (await view(f.room)).requests[0]!
  assert.equal(request.state, 'awaiting_approval')
  await f.room.orchestrate('owner', { ...await base(f.room), action: 'pause', planId: id })
  await f.room.send('add another step')
  await f.respond({ action: 'update_plan', replace: 'gap_1', plan: a })
  await f.room.waitForIdle()
  assert.equal((await view(f.room)).plans[0]!.revision, 2)
  await assert.rejects(f.room.orchestrate('owner', {
    ...await base(f.room), action: 'approve', coordinationId: request.id
  }), /invalid-target/)
  await f.room.orchestrate('owner', { ...await base(f.room), action: 'reject', coordinationId: request.id })
  const plan = (await view(f.room)).plans[0]!
  assert.deepEqual(plan.holds, [])
  assert.equal(plan.paused, true)
  assert.equal(plan.revision, 2)
  assert.equal(f.room.getTasks().length, 1)
})

test('approval cannot rebind a handle to a replacement member or release work after disable', bounds, async t => {
  const f = await setup(t)
  await f.room.send('@a @b subset')
  await f.respond({ action: 'create_plan', plan: a })
  await f.room.waitForIdle()
  const id = (await view(f.room)).requests[0]!.id
  await f.room.orchestrate('owner', { ...await base(f.room), action: 'disable' })
  const approve = async () => f.room.orchestrate('owner', { ...await base(f.room), action: 'approve', coordinationId: id })
  await assert.rejects(approve(), /unsupported-action/)
  await f.room.removeMember(f.a)
  f.room.addMember({ kind: 'dsh', handle: 'a' })
  await controlCommand(f.room, f.rt, '/coordinator', '{"kind":"dsh","planApproval":"auto"}')
  await assert.rejects(approve(), /unknown-recipient/)
  await controlCommand(f.room, f.rt, '/coord-reject', id)
  assert.equal(f.room.getTasks().length, 0)
  assert.deepEqual(f.room.read(f.b), [])
})

test('a pending edit releases unrelated plans and cancelling its target retires the card', bounds, async t => {
  const f = await setup(t)
  const first = await f.room.submitPlan('@a @b first', { sequence: [a, b] })
  await f.room.submitPlan('@c second', { sequence: [c, { ...c, prompt: 'unrelated work' }] })
  await until(() => f.pending.has(f.a) && f.pending.has(f.c))
  await f.room.send('drop the first review')
  await f.respond({ action: 'update_plan', remove: 'tail_1' })
  f.finish(f.a, ok('first done'))
  f.finish(f.c, ok('other done'))
  await until(() => f.pending.has(f.c))
  assert.match(f.calls.at(-1)!.input, /unrelated work/)
  assert.doesNotMatch(f.calls.at(-1)!.input, /drop the first review/)
  f.finish(f.c, ok('other finished'))
  await f.room.waitForIdle()
  const state = await view(f.room)
  const request = state.requests[0]!
  assert.equal(request.state, 'awaiting_approval')
  assert.deepEqual(state.plans.map(p => p.holds), [[request.id], []])
  assert.equal(state.plans[1]?.state, 'completed')
  await f.room.orchestrate('owner', { ...await base(f.room), action: 'cancel', planId: first })
  const after = await view(f.room)
  assert.equal(after.requests[0]?.state, 'abandoned')
  assert.equal(after.requests[0]?.review, undefined)
  assert.equal(after.plans[0]?.state, 'cancelled')
  await assert.rejects(f.room.orchestrate('owner', {
    ...await base(f.room), action: 'approve', coordinationId: request.id
  }), /stale-control/)
  assert.doesNotMatch(JSON.stringify(f.room.read(f.c)), /drop the first review/)
})

test('an earlier task does not count as a new assignment for a later explicit recipient', bounds, async t => {
  const f = await setup(t)
  await f.room.submitPlan('@a @b initial', { sequence: [a, b] })
  await until(() => f.pending.has(f.a))
  await f.room.send('@a @b please also check')
  await f.respond({ action: 'update_plan', replace: 'tail_1', plan: { ...b, prompt: 'also check' } })
  f.finish(f.a, ok('initial result'))
  await f.room.waitForIdle()
  const request = (await view(f.room)).requests[0]!
  assert.deepEqual(request.review?.issues, [{ code: 'incomplete-plan', agents: ['a'] }])
  assert.equal(request.review?.edit?.scope?.node, 3)
  assert.equal(f.room.getTasks().length, 1)
  await f.rt.dispose()
  const runtime = await f.start()
  const restored = runtime.rooms.open(f.room.id)
  assert.deepEqual((await view(restored)).requests[0]?.review, request.review)
  await controlCommand(restored, runtime, '/coord-approve', request.id)
  await until(() => f.pending.has(f.b))
  assert.match(f.calls.at(-1)!.input, /also check/)
  f.finish(f.b, ok('done'))
  await restored.waitForIdle()
  assert.equal((await view(restored)).plans[0]?.revision, 2)
})

test('a tool-only handoff can request review and a declined loop never enters history', bounds, async t => {
  const f = await setup(t)
  await f.room.send('@a start')
  await until(() => f.pending.has(f.a))
  const transfer = await f.room.sayAs(f.a, '/delegate @b sensitive transfer', f.calls[0]!)
  f.finish(f.a, ok(''))
  await f.respond({ action: 'create_plan', plan: { repeat: [b], until: b, maxIterations: 2 } })
  await f.room.waitForIdle()
  const request = (await view(f.room)).requests[0]!
  assert.equal(request.messageId, transfer.message.id)
  assert.equal(request.state, 'awaiting_approval')
  assert.equal(request.review?.relatedMessageIds, undefined)
  assert.deepEqual(request.review?.issues.map(i => i.code), ['repeated-assignment', 'additional-round'])
  assert.deepEqual(request.review?.steps.map(s => [s.kind, s.slot, s.maxIterations]), [
    ['repeat', undefined, 2], ['call', 'repeat', undefined], ['call', 'until', undefined],
  ])
  assert.equal(f.calls[1]!.input.match(/sensitive transfer/g)?.length, 1)
  await f.rt.dispose()
  const room = (await f.start()).rooms.open(f.room.id)
  await room.orchestrate('owner', { ...await base(room), action: 'reject', coordinationId: request.id })
  assert.doesNotMatch(JSON.stringify(room.read(f.b)), /sensitive transfer/)
  await room.send('@a @b next')
  await f.respond({ action: 'reply' })
  assert.doesNotMatch(f.calls.at(-1)!.input, /sensitive transfer|second assignment/)
  await room.waitForIdle()
  assert.equal(room.getTasks().length, 1)
})
