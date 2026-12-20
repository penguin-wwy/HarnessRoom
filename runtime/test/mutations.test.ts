import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createRuntime, type DispatchResult, type ExecutionRequest, type RoomEvent, type TaskMutation } from '../src/index.js'

const human = { kind: 'human', principalId: 'owner', permissions: ['read', 'control'] } as const
const bounds = { timeout: 5000 }
function setup(t: TestContext) {
  const calls: ExecutionRequest[] = []
  const pending: Array<(value: DispatchResult) => void> = []
  let stops = 0
  let recovered = false
  const rt = createRuntime({
    nativeFactory(spec) {
      let id = 'first'
      return {
        memberId: spec.memberId, status: 'ready', get sessionId() { return id }, usesSessionInstructions: true,
        async connect() {}, async disconnect() {}, async reconnect() {}, async reset() { id = 'new' },
        async recover() { return recovered }, async snapshot() { return null }, async ack() {},
        subscribe() { return () => {} },
        async dispose() { pending.shift()?.({ status: 'interrupted' }) },
        async cancel() { stops++; return true },
        async execute(request) {
          calls.push(request)
          return new Promise<DispatchResult>(resolve => pending.push(resolve))
        },
      }
    },
  })
  t.after(() => rt.dispose())
  const service = rt.rooms.create({ name: 'mutations', cwd: process.cwd(), members: [{ kind: 'dsh', handle: 'a' }] })
  const room = service.id
  const events: RoomEvent[] = []
  service.subscribe(room, event => events.push(event))
  const state = () => service.getState(room)
  let n = 0
  const target = async (i = 0): Promise<TaskMutation> => {
    const snapshot = await state()
    const d = snapshot.deliveries[i]!
    return { room, streamId: snapshot.streamId, requestId: 'click-' + ++n, taskId: d.id,
      executionId: d.executionId, expectedRevision: d.control!.revision }
  }
  const member = async () => {
    const s = await state()
    const a = s.members[0]!
    return { room, streamId: s.streamId, requestId: 'member-' + ++n, memberId: a.id,
      expectedRevision: a.control!.revision, interruptedTaskId: a.control!.interruptedTaskId }
  }
  const finish = async (result: DispatchResult) => {
    assert.ok(pending[0])
    pending.shift()!(result)
    await service.waitForIdle()
  }
  return { calls, events, stops: () => stops, state, service, target, member, finish, app:rt.application, rt,
    verify: () => { recovered = true } }
}

test('the second queued incarnation with a null execution ID rejects both stale windows and command replays', bounds, async t => {
  const s = setup(t)
  await s.service.send('@a first')
  await s.service.send('@a second')
  const before = await s.target(1)
  const [a,b] = await Promise.all([s.app.cancel(human,before),s.app.cancel(human,before)])
  assert.deepEqual(a,b)
  await s.app.retry(human,await s.target(1))
  await assert.rejects(s.app.cancel(human,{...before,requestId:'late'}), /stale-control/)
  await assert.rejects(s.app.retry(human,before), /request-conflict/)
  await s.app.cancel(human,before)
  assert.equal((await s.target(1)).executionId,null)
  assert.equal((await s.state()).deliveries[1]?.state,'accepted')
  await s.app.cancel(human,await s.target(1))
  await s.finish({status:'completed',text:'first answer'})
  assert.equal(s.calls.length,1)
  assert.equal(s.stops(),0)
  assert.equal((await s.state()).messages.length,3)
})

test('retry reuses input but not execution identity and an old window cannot start a third turn', bounds, async t => {
  const s = setup(t)
  await s.service.send('@a run')
  await s.finish({status:'failed',code:'backend_failure'})
  const first = await s.target()
  const stale = await s.target()
  await s.app.retry(human,first)
  await s.finish({status:'failed',code:'backend_failure'})
  await s.app.retry(human,first)
  await assert.rejects(s.app.retry(human,stale),/stale-execution/)
  await assert.rejects(s.app.cancel(human,{...stale,requestId:'other'}),/stale-execution/)
  assert.equal(s.calls.length,2)
  assert.equal(s.calls[0]?.input,s.calls[1]?.input)
  assert.equal(s.calls[0]?.taskId,s.calls[1]?.taskId)
  assert.notEqual(s.calls[0]?.executionId,s.calls[1]?.executionId)
})

test('acknowledging cancellation freezes output until the actual outcome, and a completed turn wins if first', bounds, async t => {
  const s=setup(t)
  await s.service.send('@a run')
  const cancel=await s.target()
  await s.app.cancel(human,cancel)
  await s.app.cancel(human,cancel)
  assert.equal(s.stops(),1)
  const active=(await s.state()).deliveries[0]!
  assert.equal(active.state,'running')
  assert.equal(active.control?.phase,'cancelling')
  assert.deepEqual(active.control?.allowedActions,[])
  assert.ok(s.events.some(e=>e.type==='delivery'&&e.delivery.control?.phase==='cancelling'))
  await s.finish({status:'completed',text:'/delegate @a never'})
  assert.equal((await s.state()).messages.length,1)
  assert.equal((await s.state()).deliveries[0]?.state,'cancelled')
  await s.app.retry(human,await s.target())
  const old=await s.target()
  await s.finish({status:'completed',text:'ok'})
  await assert.rejects(s.app.cancel(human,old),/stale-control/)
  assert.equal((await s.state()).messages.length,2)
})

test('failed verification retains the fence, successful recovery permits explicit retry with a warning', bounds, async t => {
  const s=setup(t)
  await s.service.send('@a first')
  await s.finish({status:'interrupted'})
  assert.deepEqual((await s.state()).members[0]?.control?.allowedActions,['recover','reset'])
  await assert.rejects(s.app.control(human,'recover',await s.member()),/recovery-unconfirmed/)
  await assert.rejects(s.app.retry(human,await s.target()),/not-retryable/)
  const target=await s.member()
  s.verify()
  await s.app.control(human,'recover',target)
  assert.equal(s.calls.length,1)
  assert.equal((await s.state()).deliveries[0]?.control?.retryWarning,'check-side-effects')
  await assert.rejects(s.app.control(human,'reset',{...target,requestId:'new'}),/stale-control/)
  const retry=await s.target()
  await s.app.control(human,'reset',await s.member())
  await assert.rejects(s.app.retry(human,retry),/stale-control/)
  await assert.rejects(s.app.retry(human,await s.target()),/not-retryable/)
})

test('a changed stream and an unauthorized caller cannot reuse a prior command', bounds, async t => {
  const s=setup(t)
  await s.service.send('@a run')
  const target=await s.target()
  await s.app.cancel(human,target)
  const reader={kind:'human',permissions:['read']} as const
  await assert.rejects(s.app.cancel(reader,target),/forbidden/)
  const snap=await s.app.getState(reader,target.room)
  assert.deepEqual(snap.capabilities.actions,['inspect'])
  assert.equal(snap.members[0]?.control,undefined)
  assert.equal(snap.deliveries[0]?.control,undefined)
  await s.finish({status:'cancelled'})
  await s.rt.rooms.close(target.room)
  await assert.rejects(s.app.cancel(human,target),/stale-stream/)
})
