import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { createRuntime, type ContextMode, type DispatchResult, type RoomCaller } from '../src/index.js'

const cwd = process.cwd()
const human = { kind: 'human' } as const
const bounds = { timeout: 8000 }

function setup(t: TestContext, mode: ContextMode = 'group') {
  const pending = new Map<string, (outcome: DispatchResult) => void>()
  const calls: Array<{ id: string; input: string }> = []
  const host = createRuntime({
    nativeFactory(spec) {
      const id = spec.memberId
      const finish = (outcome: DispatchResult) => {
        const done = pending.get(id)
        pending.delete(id)
        done?.(outcome)
      }
      return {
        memberId: id, sessionId: 'private-' + id, status: 'ready', usesSessionInstructions: true,
        async connect() {}, async disconnect() {}, async reconnect() {}, async reset() {},
        async dispose() { finish({ status: 'interrupted' }) }, async recover() { return false },
        async ack() {}, async snapshot() { return null }, subscribe: () => () => {},
        async cancel() { finish({ status: 'cancelled' }); return true },
        async execute(request) {
          calls.push({ id, input: request.input })
          return new Promise<DispatchResult>(resolve => pending.set(id, resolve))
        },
      }
    },
  })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'tool room', cwd, mode, queueLimit: 50,
    members: ['a', 'b', 'c'].map(handle => ({ kind: 'dsh', handle, name: 'same', model: 'SECRET_MODEL',
      provider: 'SECRET_ROUTE', brief: 'SECRET_INSTRUCTIONS' })) })
  const [a, b, c] = room.getSessions().map(m => m.memberId) as [string, string, string]
  const caller = (member: string) => host.application.callerFor('private-' + member)
  const finish = async (member: string, text: string) => {
    const done = pending.get(member)
    assert.ok(done, 'no pending execution')
    pending.delete(member)
    done({ status: 'completed', text, modelInfo: { model: 'PRIVATE_SELECTION', source: 'reported', reasoningEffort: 'off' } })
    await tick()
  }
  return { host, app: host.application, room, id: room.id, a, b, c, caller, pending, finish, calls }
}

test('room-bound feed supports typed commands and refuses mixed payloads and forged metadata atomically', bounds, async t => {
  const { host, app, id, a, b, finish, calls } = setup(t)
  const feed = host.rooms.get(id)!
  assert.equal(feed.id, id)
  assert.equal(host.rooms.protocolOf(id), 2)
  assert.equal(host.rooms.get('unknown'), undefined)
  const events: number[] = []
  const unsubscribe = feed.subscribe(event => events.push(event.cursor))
  const segment = { to: [a], text: 'literal @b stays here' }
  await assert.rejects(feed.say([{ ...segment, ...{ groupId: 'spoof' } }]), /invalid-segment/)
  await assert.rejects(app.say(human, { room: id, segments: [segment], ...{ from: { kind: 'member' } } }), /invalid-message/)
  await assert.rejects(feed.say([segment, { to: ['stale'], text: 'bad' }]), /unknown-recipient/)
  assert.deepEqual(events, [])
  const sent = await feed.say([segment])
  await finish(a, 'first')
  assert.equal(calls.length, 1)
  assert.deepEqual(host.rooms.parse(id, '@a@b both'), [{ to: [a, b], text: 'both' }])
  const state = await feed.getState()
  assert.equal(state.messages[0]!.id, sent.message.id)
  assert.equal((await feed.getHistory(1)).messages.length, 1)
  assert.deepEqual(events, Array.from({ length: state.cursor }, (_, index) => index + 1))
  unsubscribe()
  assert.equal((await feed.rosterFor(a)).members.length, 3)
  assert.equal((await feed.historyFor(b)).messages.length, 0)
})

test('application limits admin, whole-room reads and task control to granted human scopes', bounds, async t => {
  const { app, id, a, b, caller, room, host } = setup(t)
  const member = caller(a)
  assert.deepEqual(app.callerFor(), { kind: 'unknown' })
  const forbidden: RoomCaller[] = [member, app.callerFor('foreign'), app.callerFor(), { kind: 'system' },
    { kind: 'human', roomIds: ['another'] }, { kind: 'human', permissions: ['read'] }]
  for (const user of forbidden) {
    await assert.rejects(app.addMember(user, { room: id, handle: 'd', kind: 'dsh' }), /forbidden/)
    await assert.rejects(app.removeMember(user, { room: id, member: a }), /forbidden/)
    await assert.rejects(app.archive(user, id), /forbidden/)
    await assert.rejects(app.cancel(user, { room: id, streamId: 's', requestId: 'c', expectedRevision: 0, taskId: 't', executionId: null }), /forbidden/)
  }
  assert.throws(() => app.getState(member, id), /forbidden/)
  assert.throws(() => app.subscribe(member, id, () => {}), /forbidden/)
  await assert.rejects(app.createRoom(member, { name: 'bad', cwd }), /forbidden/)
  await assert.rejects(app.removeMember(human, { room: id, member: 'same' }), /ambiguous-member/)
  const second = await app.createRoom(human, { name: 'two', contextMode: 'direct', cwd })
  assert.equal(second.room.contextMode, 'direct')
  const { member: first } = await app.addMember(human, { room: second.room.id, handle: 'peer', kind: 'dsh' })
  await assert.rejects(app.history(member, { room: second.room.id }), /forbidden/)
  await assert.rejects(app.roster(member, second.room.id), /forbidden/)
  await assert.rejects(app.say(member, { room: second.room.id, text: '@peer forged' }), /forbidden/)
  assert.deepEqual(await app.removeMember(human, { room: second.room.id, member: first.id }), { removed: true })
  await app.archive(human, second.room.id)
  assert.equal(host.rooms.protocolOf(second.room.id), undefined)
  assert.equal(room.getSessions().length, 3)
  assert.doesNotMatch(JSON.stringify(await app.roster(caller(b), id)), /SECRET|private-|modelInfo/)
})

for (const mode of ['full', 'group', 'direct'] as const) {
  test(mode + ' tool reads apply the active group, omit private metadata and filter before limits', bounds, async t => {
    const { app, id, room, a, b, c, caller, finish, calls } = setup(t, mode)
    await app.say(human, { room: id, text: 'drop @a@b first @a@c second' })
    assert.deepEqual((await app.history(caller(a), { room: id })).messages.map(m => m.text), ['first'])
    await finish(a, 'A1')
    assert.deepEqual((await app.history(caller(a), { room: id })).messages.map(m => m.text), ['second'])
    assert.doesNotMatch(calls.filter(c => c.id === a)[1]!.input, /first/)
    await finish(a, 'A2')
    await finish(b, 'B1')
    await finish(c, 'C1')
    await room.waitForIdle()
    const read = await app.history(caller(b), { room: id })
    assert.doesNotMatch(JSON.stringify(read), /PRIVATE|SECRET|segments|AudienceIds|groupId|modelInfo|drop/)
    if (mode !== 'full') assert.doesNotMatch(JSON.stringify(read), /second|A2|C1/)
    assert.equal(read.messages.some(m => m.text === 'A1'), mode !== 'direct')
    assert.equal(read.messages.some(m => m.text === 'A2'), mode === 'full')
    const limited = await app.history(caller(b), { room: id, limit: 1 })
    assert.equal(limited.messages[0]!.text, mode === 'full' ? 'C1' : mode === 'group' ? 'A1' : 'first')
    const external: RoomCaller = { kind: 'external-agent', grant: { roomId: id, viewerId: b, actions: ['history'] } }
    assert.deepEqual(await app.history(external, { room: id }), read)
    await assert.rejects(app.roster(external, id), /forbidden/)
    await assert.rejects(app.say(external, { room: id, text: '@b spoof' }), /forbidden/)
    assert.equal((await app.history(caller(b), { room: id, sinceSeq: 5 })).messages.length, 0)
  })
}

test('single-round sends forbid both free text and structured tool transfers while retaining read access', bounds, async t => {
  const { host, app, room, id, a, b, caller, calls, finish } = setup(t)
  await assert.rejects(app.say(human, { room: id, text: '@a invalid', singleRound: 'false' as never }), /invalid-message/)
  assert.equal(calls.length, 0)
  await app.say(human, { room: id, text: '@a introduce yourself', singleRound: true })
  const actor = caller(a)
  const active = host.ledger.active(a)!
  assert.equal(active.remaining, 0)
  assert.equal((await app.history(actor, { room: id })).messages.length, 1)
  assert.equal((await app.roster(actor, id)).members.length, 3)
  const segments = [{ to: [b], text: 'forbidden' }]
  await assert.rejects(app.say(actor, { room: id, text: '/delegate @b forbidden' }), /delegation-disabled/)
  await assert.rejects(app.say(actor, { room: id, segments }), /delegation-disabled/)
  await assert.rejects(app.say(actor, { room: id, segments, singleRound: false }), /invalid-message/)
  await assert.rejects(host.rooms.get(id)!.sayAs(a, segments, active), /delegation-disabled/)
  await finish(a, '/delegate @b forbidden')
  assert.equal(calls.length, 1)
  const snapshot = await room.getState(id)
  assert.equal(snapshot.messages.length, 2)
  assert.deepEqual(snapshot.messages[1]!.segments, [])
  assert.equal(snapshot.deliveries.length, 1)
})

test('tool delegation inherits the active execution, hop and original audience', bounds, async t => {
  const { host, app, id, room, a, b, c, caller, finish, calls } = setup(t)
  const root = await app.say(human, { room: id, text: '@a@b original-secret' })
  const actor = caller(a)
  const current = host.ledger.active(a)!
  assert.equal(current.remaining, 24)
  assert.equal(current.rootMessageId, root.message.id)
  const feed = host.rooms.get(id)!
  await assert.rejects(feed.sayAs(a, [{ to: [c], text: 'bad' }], { ...current, executionId: 'old' }), /stale-execution/)
  await assert.rejects(app.say(actor, { room: id, text: '@c mention' }), /missing-delegation/)
  await assert.rejects(app.say(actor, { room: id, text: 'example /delegate @c mention' }), /missing-delegation/)
  await assert.rejects(app.say(actor, { room: id, text: '/delegate @a self' }), /missing-recipient/)
  const message = await app.say(actor, { room: id, text: 'unaddressed\n/delegate @c verify' })
  assert.equal(host.ledger.active(c)?.rootMessageId, root.message.id)
  assert.equal(host.ledger.active(c)?.hop, 1)
  assert.equal(host.ledger.active(a)?.remaining, 23)
  const sent = (await room.getState(id)).messages.find(m => m.id === message.message.id)!
  assert.equal(sent.from.kind, 'member')
  assert.equal(sent.source?.taskId, current.taskId)
  assert.equal(sent.source?.executionId, current.executionId)
  assert.deepEqual(new Set(sent.source?.returnAudienceIds), new Set([a, b]))
  assert.equal(calls.filter(x => x.id === c).length, 1)
  assert.doesNotMatch(calls.find(x => x.id === c)!.input, /original-secret|unaddressed/)
  assert.deepEqual((await app.history(caller(c), { room: id })).messages.map(m => m.text), ['verify'])
  await finish(c, 'verified')
  assert.ok((await app.history(caller(b), { room: id })).messages.some(m => m.text === 'verified'))
  assert.equal(calls.length, 3)
  await finish(a, 'done')
  await assert.rejects(app.say(actor, { room: id, text: '@c late' }), /stale-execution/)
  await finish(b, 'done')
  assert.equal(host.ledger.active(a), undefined)
})

test('tool sends and the final response consume one shared bounded reply budget', bounds, async t => {
  const { app, host, room, id, a, b, caller, finish, calls } = setup(t)
  await room.send('@a root')
  const actor = caller(a)
  for (let i = 0; i < 23; i++) await app.say(actor, { room: id, text: '/delegate @b step-' + i })
  assert.equal(host.ledger.active(a)?.remaining, 1)
  await assert.rejects(app.say(actor, { room: id, text: '/delegate @all oversized' }), /budget-exhausted/)
  assert.equal(host.ledger.active(a)?.remaining, 1)
  await app.say(actor, { room: id, text: '/delegate @b last' })
  await assert.rejects(app.say(actor, { room: id, text: '/delegate @b extra' }), /budget-exhausted/)
  await finish(a, '/delegate @b cannot-start')
  for (let i = 0; i < 24; i++) await finish(b, 'ok')
  await room.waitForIdle()
  assert.equal(calls.length, 25)
  assert.equal(room.getTasks().length, 25)
})

test('wait ignores invisible messages, cancels on abort, stale execution, removal and shutdown', bounds, async t => {
  const { app, id, room, host, a, b, c, caller, finish } = setup(t, 'direct')
  let woke = false
  const wait = app.wait(caller(b), { room: id }).then(result => { woke = true; return result })
  await room.send('@a secret')
  await tick()
  assert.equal(woke, false)
  await room.send('@b visible @c hidden')
  assert.deepEqual((await wait).messages.map(m => m.text), ['visible'])
  const query = { room: id, sinceSeq: 2 }
  const abort = new AbortController()
  const scoped = app.wait(caller(a), query, abort.signal)
  abort.abort()
  assert.deepEqual(await scoped, { messages: [] })
  assert.deepEqual(await app.wait(caller(a), { ...query, timeoutMs: 5 }), { messages: [] })
  assert.equal(room.getTasks()[0]!.state, 'running')
  const stale = app.wait(caller(b), query)
  await finish(b, 'done')
  assert.deepEqual(await stale, { messages: [] })
  const removed = app.wait(caller(c), { room: id, sinceSeq: 3 })
  await room.removeMember(c)
  assert.deepEqual(await removed, { messages: [] })
  const stopping = app.wait(human, { room: id, sinceSeq: 3 })
  await host.dispose()
  assert.deepEqual(await stopping, { messages: [] })
})

test('a stale control cannot target a replacement execution of the same task', bounds, async t => {
  const { app, host, room, id, a, caller, finish } = setup(t)
  await room.send('@a one')
  const old = host.ledger.active(a)!
  const before = caller(a)
  const state = await room.getState(id)
  const target = { room: id, streamId: state.streamId, requestId: 'first', taskId: old.taskId, executionId: old.executionId,
    expectedRevision: state.deliveries[0]!.control!.revision }
  assert.ok((await app.cancel(human, target)).accepted)
  await room.waitForIdle()
  await app.retry(human, { ...target, requestId: 'retry',
    expectedRevision: (await room.getState(id)).deliveries[0]!.control!.revision })
  const current = host.ledger.active(a)!
  assert.equal(old.taskId, current.taskId)
  assert.notEqual(old.executionId, current.executionId)
  await assert.rejects(app.cancel(human, { ...target, requestId: 'late' }), /stale-execution/)
  await assert.rejects(app.history(before, { room: id }), /stale-execution/)
  await assert.rejects(app.say(before, { room: id, text: '@b wrong' }), /stale-execution/)
  await finish(a, 'ok')
  assert.equal(room.getTasks()[0]?.state, 'completed')
})

test('reentrant sends preserve FIFO and every observer receives increasing independent cursors', bounds, async t => {
  const { room, calls, finish, a } = setup(t)
  const cursors: number[] = []
  const deliveries: string[] = []
  let nested: Promise<unknown> | undefined
  room.subscribe(room.id, event => {
    if (event.type === 'message' && event.message.seq === 1) {
      event.message.text = 'changed by first observer'
      nested = room.send('@a second')
    }
  })
  room.subscribe(room.id, event => {
    cursors.push(event.cursor)
    if (event.type === 'delivery') deliveries.push(event.delivery.state)
  })
  await room.send('@a first')
  await nested
  assert.match(calls[0]!.input, /first$/)
  assert.deepEqual(deliveries, ['accepted', 'running', 'accepted'])
  await finish(a, 'done')
  assert.match(calls[1]!.input, /second$/)
  await finish(a, 'done')
  const state = await room.getState(room.id)
  assert.deepEqual(cursors, Array.from({ length: state.cursor }, (_, i) => i + 1))
  assert.equal(state.messages[0]?.text, '@a first')
})
