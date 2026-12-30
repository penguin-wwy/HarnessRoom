import test from 'node:test'
import assert from 'node:assert/strict'
import { sqlRoom, until } from './fixtures/sql-room.js'
import { createRuntime, type RoomService, type Plan } from '../src/index.js'
import type { AgentEvent } from '../src/contracts/agent.js'

const a = { agent: 'a', prompt: 'repair S3' }
const b = { agent: 'b', prompt: 'review S3' }
const ok = (text: string) => ({ status: 'completed' as const, text })
const decision = (value: unknown, text = 'I propose this plan.') => ok(text + '\n\n```decision\n' + JSON.stringify(value) + '\n```')
const create = (plan: Plan) => decision({ action: 'create_plan', plan })
const owner = { kind: 'human' } as const
async function command(room: RoomService) {
  const state = await room.getState(room.id)
  return {
    room: room.id, streamId: state.streamId, expectedRevision: state.orchestration?.revision ?? 0,
    requestId: crypto.randomUUID()
  }
}
async function enable(room: RoomService) {
  await room.orchestrate('owner', { ...await command(room), action: 'configure', config: { kind: 'dsh' } })
}
const bounds = { timeout: 12_000 }

test('S07. lazy independent conversation, single addressee bypass, ordered S3 followups and persisted decisions', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  assert.equal(f.calls.length, 0)
  await f.room.send('@a identify')
  await until(() => f.pending.has(f.a))
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0]!.input.match(/identify/g)?.length, 1)
  f.finish(f.a, ok('I am A'))
  await f.room.waitForIdle()
  await f.room.send('@a @b fix then review')
  await until(() => f.calls.length === 2)
  const coordinator = f.calls[1]!.member
  assert.ok(![f.a, f.b, f.c].includes(coordinator))
  assert.equal(f.specs.get(coordinator)?.coordinator, true)
  assert.equal(f.calls[1]?.selection, undefined)
  const prompt = JSON.parse(f.calls[1]!.input)
  assert.deepEqual(prompt.request.targets, ['a', 'b'])
  assert.deepEqual(prompt.history.map((h: { seq: number }) => h.seq), [1, 2])
  assert.equal(f.room.getTasks().length, 1)
  f.finish(coordinator, create({ sequence: [a, b] }))
  await until(() => f.pending.has(f.a))
  assert.equal(f.pending.has(f.b), false)
  assert.equal(f.room.getTasks().length, 2)
  f.finish(f.a, ok('S3 fixed'))
  await until(() => f.pending.has(f.b))
  assert.match(f.calls.at(-1)!.input, /S3 fixed/)
  f.finish(f.b, ok('reviewed'))
  await f.room.waitForIdle()
  assert.deepEqual(f.calls.map(c => c.member), [f.a, coordinator, f.a, f.b])
  const s = await f.room.getState(f.room.id)
  assert.equal(s.members.length, 3)
  assert.equal(s.messages.filter(m => m.coordinator).length, 1)
  assert.equal(s.orchestration!.plans[1]!.state, 'completed')
  assert.equal(s.orchestration!.requests[0]!.action, 'create_plan')
  assert.doesNotMatch(JSON.stringify(s), /PRIVATE-|```decision/)
  const query = { room: f.room.id, text: 'status?', requestId: 'ask-1' }
  const answer = await f.rt.application.askCoordinator(owner, query)
  assert.deepEqual(await f.rt.application.askCoordinator(owner, query), answer)
  await until(() => f.pending.has(coordinator))
  assert.deepEqual(JSON.parse(f.calls.at(-1)!.input).history.map((m: { seq: number }) => m.seq), [5, 6])
  f.finish(coordinator, decision({ action: 'reply' }, 'All done.'))
  await f.room.waitForIdle()
  await f.rt.dispose()
  const rt = await f.start()
  const restored = rt.rooms.open(f.room.id)
  assert.equal((await restored.getState(f.room.id)).orchestration!.requests.length, 2)
  assert.equal(f.calls.length, 5)
  await rt.application.askCoordinator(owner, { ...query, requestId: 'ask-2' })
  await until(() => f.pending.has(coordinator))
  assert.deepEqual(JSON.parse(f.calls.at(-1)!.input).history, [])
  f.finish(coordinator, decision({ action: 'reply' }))
  await restored.waitForIdle()
})

test('a rejected human request stays in the transcript, outside member and coordinator history after reopening', bounds, async t => {
  const f = await sqlRoom(t, undefined, undefined, 'full')
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'configure', config: { kind: 'dsh', planApproval: 'strict' } })
  await f.room.setHistoryPolicy({ room: f.room.id, expectedRevision: 0, historyPolicy: { maxMessages: 2 } })
  await f.room.send('@c previous topic')
  await until(() => f.pending.has(f.c))
  f.finish(f.c, ok('useful result'))
  await f.room.waitForIdle()
  await f.room.send('@a summarize rejected-text\n@b previous feedback')
  await until(() => f.calls.length === 2)
  const coord = f.calls[1]!.member
  f.finish(coord, create(a))
  await f.room.waitForIdle()
  const state = await f.room.getState(f.room.id)
  const rejected = state.orchestration!.requests[0]!
  assert.equal(rejected.state, 'rejected')
  assert.equal(rejected.error, 'incomplete-plan')
  assert.equal(rejected.review, undefined)
  assert.match(state.messages.at(-1)!.text, /rejected-text/)
  assert.deepEqual(f.room.read(f.b, 0, 1).map(m => m.text), ['useful result'])
  await f.rt.dispose()

  const room = (await f.start()).rooms.open(f.room.id)
  await room.send('@a next request')
  await until(() => f.pending.has(f.a))
  const input = f.calls.at(-1)!.input
  assert.match(input, /previous topic/)
  assert.match(input, /useful result/)
  assert.doesNotMatch(input, /rejected-text|previous feedback|omits part/)
  f.finish(f.a, ok('done'))
  await room.waitForIdle()
  await assert.rejects(room.orchestrate('owner', { ...await command(room), action: 'approve', coordinationId: rejected.id }), /stale-control/)
  assert.equal(room.read(undefined).some(m => m.id === rejected.messageId), true)
  assert.equal(room.read(f.c).some(m => m.id === rejected.messageId), false)
  await room.send('@a @b unrelated')
  await until(() => f.calls.length === 4)
  const next = f.calls.at(-1)!
  assert.notEqual(next.member, coord)
  assert.match(next.input, /useful result/)
  assert.doesNotMatch(next.input, /rejected-text|previous feedback/)
  f.finish(next.member, decision({ action: 'reply' }))
  await room.waitForIdle()
})

test('pending coordination is invisible to member tools and concurrent tasks until a successful retry', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  let notified = false
  const waiting = f.room.waitFor(f.b, 0, 5000).then(result => { notified = true; return result })
  await f.room.send('@a @b delayed task')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  assert.deepEqual((await f.room.historyFor(f.b)).messages, [])
  assert.match(f.room.read(undefined)[0]!.text, /delayed task/)
  await f.room.send('@a run meanwhile')
  await until(() => f.pending.has(f.a))
  assert.doesNotMatch(f.calls.at(-1)!.input, /delayed task/)
  f.finish(f.a, ok('done'))
  f.finish(coord, create({ ...a, agent: 'unknown' }))
  await f.room.waitForIdle()
  const request = (await f.room.getState(f.room.id)).orchestration!.requests[0]!
  assert.equal(request.error, 'unknown-recipient')
  assert.deepEqual(f.room.read(f.b), [])
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'retry', coordinationId: request.id })
  await until(() => f.calls.length === 3)
  const retry = f.calls.at(-1)!
  assert.notEqual(retry.member, coord)
  assert.match(JSON.parse(retry.input).request.text, /delayed task/)
  assert.equal(retry.input.match(/delayed task/g)?.length, 1)
  assert.deepEqual(f.room.read(f.b), [])
  assert.equal(notified, false)
  f.finish(retry.member, create({ parallel: [a, b] }))
  await until(() => f.pending.has(f.b) && f.pending.has(f.a))
  assert.deepEqual((await waiting).messages.map(m => m.id), [request.messageId])
  assert.deepEqual(f.room.read(f.b).map(m => m.id), [request.messageId])
  assert.match(f.calls.find(c => c.member === f.b)!.input, /delayed task/)
  f.finish(f.a, ok('completed'))
  f.finish(f.b, ok('reviewed'))
  await f.room.waitForIdle()
})

test('a queued request gets a clean conversation with prior accepted history while approval is pending', bounds, async t => {
  const f = await sqlRoom(t, { maxRunning: 1 }, undefined, 'full')
  await enable(f.room)
  await f.room.send('@a @b accepted topic')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  f.finish(coord, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  await f.room.send('@a @b exclude this')
  await until(() => f.pending.has(coord))
  await f.room.send('@a @b queued topic')
  f.finish(coord, create(a))
  await until(() => f.calls.length === 3)
  const next = f.calls[2]!
  assert.notEqual(next.member, coord)
  const frame = JSON.parse(next.input)
  assert.match(frame.request.text, /queued topic/)
  assert.deepEqual(frame.history.map((m: { seq: number }) => m.seq), [1])
  assert.doesNotMatch(next.input, /exclude this/)
  f.finish(next.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'disable' })
  await f.room.send('@c follow up')
  await until(() => f.pending.has(f.c))
  const input = f.calls.at(-1)!.input
  assert.match(input, /accepted topic/)
  assert.match(input, /queued topic/)
  assert.doesNotMatch(input, /exclude this/)
  f.finish(f.c, ok('done'))
  await f.room.waitForIdle()
})

test('a failed clarification keeps the original request private until the answer is accepted', bounds, async t => {
  const f = await sqlRoom(t, undefined, undefined, 'full')
  await enable(f.room)
  await f.room.send('@a @b original topic')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  f.finish(coord, decision({ action: 'ask_user' }, 'Which order?'))
  await f.room.waitForIdle()
  const question = (await f.room.getState(f.room.id)).orchestration!.requests[0]!
  assert.deepEqual(f.room.read(f.c), [])
  await f.room.askCoordinator({ room: f.room.id, requestId: 'answer', questionId: question.id, text: 'a first' })
  await until(() => f.pending.has(coord))
  assert.deepEqual(f.room.read(f.c), [])
  f.finish(coord, create({ ...a, agent: 'unknown' }))
  await f.room.waitForIdle()
  const answer = (await f.room.getState(f.room.id)).orchestration!.requests[1]!
  assert.equal(answer.error, 'unknown-recipient')
  assert.deepEqual(f.room.read(f.c), [])
  await f.room.send('unrelated status check')
  await until(() => f.calls.length === 3)
  const other = f.calls.at(-1)!
  assert.doesNotMatch(other.input, /original topic|a first/)
  f.finish(other.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  const waiting = f.room.waitFor(f.c, 0, 5000)
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'retry', coordinationId: answer.id })
  await until(() => f.calls.length === 4)
  const retry = f.calls.at(-1)!
  assert.match(retry.input, /original topic/)
  assert.equal(JSON.parse(retry.input).request.text, 'a first')
  f.finish(retry.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  assert.deepEqual((await waiting).messages.map(m => m.id), [question.messageId])
  assert.deepEqual(f.room.read(f.c).map(m => m.id), [question.messageId])
})

test('dismissing a clarification retires its conversation without interrupting another decision', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b dismissed topic')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  f.finish(coord, decision({ action: 'ask_user' }, 'Which order?'))
  await f.room.waitForIdle()
  const question = (await f.room.getState(f.room.id)).orchestration!.requests[0]!
  await f.room.send('independent question')
  await until(() => f.calls.length === 2)
  const independent = f.calls.at(-1)!
  assert.notEqual(independent.member, coord)
  assert.doesNotMatch(independent.input, /dismissed topic/)
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'abandon', coordinationId: question.id })
  f.finish(independent.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  assert.deepEqual(f.room.read(f.a), [])
  await f.room.send('next question')
  await until(() => f.calls.length === 3)
  const next = f.calls.at(-1)!
  assert.notEqual(next.member, coord)
  assert.doesNotMatch(next.input, /dismissed topic/)
  assert.equal(next.member, independent.member)
  f.finish(next.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
})

test('S08. a malformed response stays pending for an explicit retry, reusing the request but not its execution', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b handle')
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  f.finish(coord, ok('already sent'))
  await f.room.waitForIdle()
  const s = await f.room.getState(f.room.id)
  const turn = s.orchestration!.requests[0]!
  assert.equal(turn.error, 'invalid-decision')
  assert.equal(s.deliveries.length, 0)
  assert.equal(s.messages.length, 1)
  const next = { ...await command(f.room), action: 'retry' as const, coordinationId: turn.id }
  await Promise.all([f.room.orchestrate('owner', next), f.room.orchestrate('owner', next)])
  await until(() => f.calls.length >= 2)
  assert.equal(f.calls.length, 2)
  assert.notEqual(f.calls[1]!.member, coord)
  assert.equal(f.calls[0]?.taskId, f.calls[1]?.taskId)
  assert.notEqual(f.calls[0]?.executionId, f.calls[1]?.executionId)
  f.finish(f.calls[1]!.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 0)
})

test('S09. changing the model does not reroute an active turn, stale commands cannot disable it', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.askCoordinator({ room: f.room.id, text: 'hello', requestId: 'ask' })
  await until(() => f.calls.length === 1)
  const command1 = await command(f.room)
  await f.room.orchestrate('owner', { ...command1, action: 'configure', config: { kind: 'dsh', model: 'new', provider: 'example' } })
  await assert.rejects(f.room.orchestrate('owner', { ...command1, requestId: 'stale', action: 'disable' }), /stale-control/)
  assert.equal(f.calls[0]?.selection?.model, undefined)
  f.finish(f.calls[0]!.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  await f.room.askCoordinator({ room: f.room.id, text: 'again', requestId: 'ask2' })
  await until(() => f.calls.length === 2)
  assert.notEqual(f.calls[0]!.member, f.calls[1]!.member)
  assert.equal(f.specs.get(f.calls[1]!.member)?.model, 'new')
  f.finish(f.calls[1]!.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
})

test('coordinator replies keep their own name and model across renames, model edits and reopening', bounds, async t => {
  const f = await sqlRoom(t)
  const config = { kind: 'dsh' as const, provider: 'example', model: 'configured', reasoningEffort: 'high' }
  const configure = async (name?: string, model = config.model) => f.room.orchestrate('owner', {
    ...await command(f.room), action: 'configure', config: { ...config, name, model }
  })
  const ask = async (requestId: string) => {
    await f.room.askCoordinator({ room: f.room.id, text: 'hello', requestId })
    await until(() => f.pending.size === 1)
    return f.calls.at(-1)!
  }
  for (const name of ['  ', 'line\nbreak', 'a'.repeat(257)]) await assert.rejects(configure(name), /invalid-request/)
  await configure('  排期员  ')
  const first = await ask('one')
  await configure('小组长')
  const running = (await f.room.getState(f.room.id)).orchestration!
  assert.equal(running.config?.name, '小组长')
  assert.equal(running.activeConfig?.name, '排期员')
  f.finish(first.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  const second = await ask('two')
  assert.equal(second.member, first.member)
  assert.equal(second.selection, undefined, 'a rename alone never stages a model change')
  assert.doesNotMatch(second.input, /小组长|排期员/)
  await configure(undefined, 'next-model')
  const reported = { model: 'actual', reasoningEffort: 'off', source: 'reported' as const, privateKey: 'PRIVATE' }
  f.finish(second.member, { ...decision({ action: 'reply' }), modelInfo: reported })
  await f.room.waitForIdle()
  const third = await ask('three')
  assert.equal(third.member, first.member)
  assert.equal(third.selection?.model, 'next-model')
  f.finish(third.member, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  await configure('调度', 'next-model')
  const state = await f.room.getState(f.room.id)
  const senders = state.messages.filter(m => m.coordinator).map(m => m.from)
  assert.deepEqual(senders, [
    { kind: 'system', name: '排期员', modelInfo: { model: 'configured', reasoningEffort: 'high', source: 'configured' } },
    { kind: 'system', name: '小组长', modelInfo: { model: 'actual', reasoningEffort: 'off', source: 'reported' } },
    { kind: 'system', name: 'Coordinator', modelInfo: { model: 'next-model', reasoningEffort: 'high', source: 'configured' } }
  ])
  assert.equal(state.members.length, 3)
  await f.rt.dispose()
  const rt = await f.start()
  const restored = await rt.rooms.open(f.room.id).getState(f.room.id)
  assert.deepEqual(restored.messages, state.messages)
  assert.equal(restored.orchestration?.config?.name, '调度')
  assert.equal(restored.orchestration?.activeConfig?.name, '调度')
  const history = await rt.application.getTimeline({ ...owner, principalId: 'test', permissions: ['read', 'history'] },
    { room: f.room.id, view: 'messages' })
  assert.deepEqual(history.items.filter(row => row.kind === 'message.coordinator')
    .map(({ message: m }) => [m?.sender, m?.model, m?.reasoningEffort]), [
    ['排期员', 'configured', 'high'], ['小组长', 'actual', 'off'], ['Coordinator', 'next-model', 'high']
  ])
  assert.equal(f.calls.length, 3)
})

test('coordinator model reports are scoped to the current execution and do not change the next turn', async t => {
  const session = { model: 'session', reasoningEffort: 'low', source: 'reported' as const }
  let emit: (event: AgentEvent) => void
  let previous: AgentEvent | undefined
  const rt = createRuntime({
    nativeFactory: spec => ({
      memberId: spec.memberId, status: 'ready', usesSessionInstructions: true, modelInfo: session,
      async connect() {}, async disconnect() {}, async reconnect() {}, async reset() {}, async ack() {},
      async recover() { return false }, async snapshot() { return null }, async cancel() { return false }, async dispose() {},
      subscribe(listener) { emit = listener; return () => {} },
      async execute({ taskId, executionId }) {
        if (previous) emit({ ...previous, sequence: 2 })
        else {
          previous = { memberId: spec.memberId, taskId, executionId, sequence: 1,
            name: 'model.reported', scope: 'turn', model: 'routed', reasoningEffort: 'medium' }
          emit(previous)
        }
        return decision({ action: 'reply' })
      },
    })
  })
  t.after(() => rt.dispose())
  const room = rt.rooms.create({ name: 'demo', cwd: process.cwd() })
  await enable(room)
  for (const requestId of ['one', 'two']) {
    await room.askCoordinator({ room: room.id, requestId, text: 'status?' })
    await room.waitForIdle()
  }
  const { messages } = await room.getState(room.id)
  assert.deepEqual(messages.flatMap(m => m.coordinator && m.from.kind === 'system' ? [m.from.modelInfo] : []),
    [{ model: 'routed', reasoningEffort: 'medium', source: 'reported' }, session])
})

test('S11. explicit requests through both the tool and reply coordinate once and send B then A', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a need documents')
  await until(() => f.pending.has(f.a))
  const invocation = f.calls[0]!
  const ask = '/delegate @b supply the document'
  await f.room.sayAs(f.a, ask, invocation, 'tool')
  await f.room.sayAs(f.a, ask, invocation, 'tool')
  assert.equal(f.calls.length, 1)
  f.finish(f.a, ok('continue after docs\n' + ask))
  await until(() => f.calls.length === 2)
  const coord = f.calls[1]!.member
  assert.notEqual(coord, f.b)
  assert.deepEqual(JSON.parse(f.calls[1]!.input).request.targets, ['b'])
  f.finish(coord, create({ sequence: [b, a] }))
  await until(() => f.pending.has(f.b))
  assert.match(f.calls[2]!.input, /supply the document/)
  f.finish(f.b, ok('Here are documents'))
  await until(() => f.pending.has(f.a))
  assert.match(f.calls.at(-1)!.input, /Here are documents/)
  f.finish(f.a, ok('finished'))
  await f.room.waitForIdle()
  const s = await f.room.getState(f.room.id)
  assert.deepEqual(f.calls.map(c => c.member), [f.a, coord, f.b, f.a])
  assert.equal(s.orchestration!.requests.length, 1)
})

test('direct rooms, member callers and unsupported settings do not gain coordination', bounds, async t => {
  const f = await sqlRoom(t)
  const cfg = { ...await command(f.room), action: 'configure', config: { kind: 'dsh' } }
  await assert.rejects(f.rt.application.orchestrate({ kind: 'external-agent' }, cfg), /forbidden/)
  await assert.rejects(f.rt.application.orchestrate({ kind: 'human', permissions: ['say'] }, cfg), /forbidden/)
  await assert.rejects(f.rt.application.orchestrate(owner, { ...cfg, config: { kind: 'codex', permission: 'danger-full-access' } }), /invalid-request/)
  const direct = f.rt.rooms.create({ cwd: f.dataDir, name: 'direct', mode: 'direct' })
  assert.equal((await direct.getState(direct.id)).capabilities.orchestration, undefined)
  await assert.rejects(enable(direct), /unsupported-action/)
  assert.equal(f.calls.length, 0)
})

test('cold recovery of a live judgment requires a human and a fresh binding', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.askCoordinator({ room: f.room.id, text: 'status', requestId: 'first' })
  await until(() => f.calls.length === 1)
  const actor = f.calls[0]!.member
  f.finish(actor, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  await f.room.send('@a @b two steps')
  await until(() => f.pending.has(actor))
  await f.rt.dispose()
  const next = (await f.start()).rooms.open(f.room.id)
  const state = await next.getState(next.id)
  assert.equal(state.orchestration!.requests[1]?.state, 'interrupted')
  assert.equal(f.calls.length, 2)
  assert.equal(next.getTasks().length, 0)
  await next.orchestrate('owner', { ...await command(next), action: 'retry', coordinationId: state.orchestration!.requests[1]!.id })
  await until(() => f.calls.length === 3)
  assert.notEqual(f.calls[2]!.member, actor)
  f.finish(f.calls[2]!.member, create({ sequence: [a, b] }))
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('change'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('checked'))
  await next.waitForIdle()
  assert.equal(next.getTasks().length, 2)
})

test('interrupting an old coordinator fences even a late successful decision', bounds, async t => {
  const f = await sqlRoom(t, { maxRunning: 1 })
  await enable(f.room)
  await f.room.send('@a @b original')
  await until(() => f.calls.length === 1)
  const old = f.calls[0]!.member
  const stale = f.pending.get(old)!
  f.pending.delete(old)
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'configure', interrupt: true, config: { kind: 'dsh' } })
  const q = (await f.room.getState(f.room.id)).orchestration!.requests[0]!
  assert.equal(q.state, 'interrupted')
  await f.room.orchestrate('owner', { ...await command(f.room), action: 'retry', coordinationId: q.id })
  await until(() => f.calls.length === 2)
  const current = f.calls[1]!.member
  assert.notEqual(current, old)
  stale(create({ parallel: [a, b] }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.room.getTasks().length, 0)
  f.finish(current, decision({ action: 'reply' }))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 0)
  assert.equal(f.rt.capacity().running, 0)
})

test('removed and re-added recipients cannot inherit an in-flight plan', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b two steps')
  await until(() => f.calls.length === 1)
  await f.room.removeMember(f.b)
  const other = f.room.addMember({ handle: 'b', kind: 'dsh' })
  assert.notEqual(other.id, f.b)
  f.finish(f.calls[0]!.member, create({ sequence: [a, b] }))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length, 0)
  assert.equal((await f.room.getState(f.room.id)).orchestration!.requests[0]?.error, 'unknown-recipient')
})

test('the first request can be reconsidered after a crash with no task or send receipt yet', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b plan')
  await until(() => f.calls.length === 1)
  await f.rt.dispose()
  const next = (await f.start()).rooms.open(f.room.id)
  const state = await next.getState(next.id)
  const request = state.orchestration!.requests[0]!
  assert.equal(request.state, 'interrupted')
  await next.orchestrate('owner', { ...await command(next), action: 'retry', coordinationId: request.id })
  await until(() => f.calls.length === 2)
  f.finish(f.calls[1]!.member, create({ sequence: [a, b] }))
  await until(() => f.pending.has(f.a))
  f.finish(f.a, ok('done'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('reviewed'))
  await next.waitForIdle()
  assert.equal(next.getTasks().length, 2)
})

test('a clarification cannot grant a second round to a single-round request', bounds, async t => {
  const f = await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b give me an update', { singleRound: true })
  await until(() => f.calls.length === 1)
  const coord = f.calls[0]!.member
  f.finish(coord, decision({ action: 'ask_user' }, 'Which order?'))
  await f.room.waitForIdle()
  const q = (await f.room.getState(f.room.id)).orchestration!.requests[0]!
  const answer = await f.room.askCoordinator({ room: f.room.id, requestId: 'answer', text: 'a first', questionId: q.id })
  assert.equal(answer.message.singleRound, true)
  await until(() => f.pending.has(coord))
  f.finish(coord, create({ sequence: [a, b, a] }))
  await f.room.waitForIdle()
  const state = await f.room.getState(f.room.id)
  assert.equal(state.deliveries.length, 0)
  assert.equal(state.orchestration!.requests.at(-1)?.error, 'delegation-disabled')
})

test('bare text routes only for AI rooms and say-only callers cannot pause or edit plans', bounds, async t => {
  const f = await sqlRoom(t)
  assert.throws(() => f.room.send('plain question'), /missing-address/)
  await enable(f.room)
  assert.throws(() => f.room.send('@missing hello'), /unknown-recipient/)
  await f.room.submitPlan('@a @b S3', { sequence: [a, b] })
  await until(() => f.pending.has(f.a))
  await f.rt.application.say({ kind: 'human', principalId: 'visitor', permissions: ['say'] },
    { room: f.room.id, text: 'status?' })
  await until(() => f.calls.length === 2)
  const input = JSON.parse(f.calls[1]!.input)
  assert.deepEqual(input.allowedActions, ['reply', 'ask_user'])
  assert.deepEqual(input.edits, [])
  f.finish(f.calls[1]!.member, decision({ action: 'pause_plan', target: 'plan_1' }))
  await until(() => !f.pending.has(f.calls[1]!.member))
  f.finish(f.a, ok('done'))
  await until(() => f.pending.has(f.b))
  f.finish(f.b, ok('approved'))
  await f.room.waitForIdle()
  const view = (await f.room.getState(f.room.id)).orchestration!
  assert.equal(view.plans[0]?.paused, false)
  assert.equal(view.requests[0]?.error, 'invalid-target')
})
