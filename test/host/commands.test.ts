import test from 'node:test'
import assert from 'node:assert/strict'
import type { Snapshot, TaskMutation } from '../../contracts/room-ui/v2.js'
import { mountHost } from './mount.js'
import { owner } from './fakes.js'

test('DSH requires an authenticated owner and stops event streams on revocation', async t => {
  const { dir, plugin, request, fake } = await mountHost(t)
  const room = plugin.runtime.rooms.create({ name: 'Access', cwd:dir })
  await room.flush()
  assert.equal((fake.routes[0] as unknown as { auth: string }).auth, 'required')
  const path = '/v2/state?room=' + room.id
  assert.equal((await request('GET', path, undefined, undefined, null)).status,401)
  const controller = new AbortController()
  const peer = { principal:{kind:'owner'},signal:controller.signal }
  const outside = { ...peer, principal: {kind:'member'} }
  assert.equal((await request('GET', path, undefined, undefined, outside)).status,403)
  assert.equal((await request('POST','/v2/member/reset',{role:'owner'},undefined,outside)).status,403)
  const lan = '192.168.31.20'
  assert.equal((await request('GET', path, undefined, lan, null)).status, 401)
  assert.equal((await request('GET', path, undefined, lan, outside)).status, 403)
  assert.equal((await request('GET', path, undefined, lan, peer)).status, 200)
  const stream = await request('GET','/v2/events?room='+room.id,undefined,lan,peer)
  assert.equal(stream.status,200)
  controller.abort()
  assert.equal((await request('GET',path,undefined,undefined,peer)).status,401)
  await request('POST','/v2/member',{room:room.id,name:'Dev',kind:'dsh'},undefined,owner())
  assert.deepEqual(stream.events,[])
})

test('HTTP controls cancel only the selected queue entry and reject stale or forged commands', async t => {
  const {dir,plugin,request} = await mountHost(t)
  const service = plugin.runtime.rooms.create({name:'Queue',cwd:dir,members:[{kind:'kimi',handle:'a',model:'hold-room'}]})
  await service.flush()
  const room = service.id
  const state = async () => (await request('GET','/v2/state?room='+room)).payload as unknown as Snapshot
  const stream = await request('GET','/v2/events?room='+room)
  t.after(()=>{stream.close()})
  await service.send('@a pause')
  await service.send('@a second')
  const before = await state()
  assert.ok(before.capabilities?.actions.includes('cancel'))
  const entry=before.deliveries[1]!
  assert.equal(entry.control?.phase,'queued')
  const input:TaskMutation={ room,streamId:before.streamId!,taskId:entry.id,executionId:null,
    expectedRevision:entry.control!.revision,requestId:'c' }
  const path='/v2/task/cancel'
  assert.equal((await request('POST',path,{...input,caller:{kind:'human'}})).status,400)
  assert.equal((await request('POST',path,{...input,streamId:'old'})).payload.code,'stale-stream')
  assert.equal((await request('POST',path,{...input,executionId:'other',requestId:'other'})).payload.code,'stale-execution')
  const cancel=await request('POST',path,input)
  assert.deepEqual(cancel.payload,{ok:true,version:2,requestId:'c',accepted:true})
  assert.deepEqual(await request('POST',path,input).then(r=>r.payload),cancel.payload)
  const cancelled=(await state()).deliveries[1]!
  assert.equal(cancelled.control?.phase,'cancelled')
  assert.deepEqual(cancelled.control?.allowedActions,['retry'])
  const retry={...input,requestId:'r',expectedRevision:cancelled.control!.revision}
  assert.equal((await request('POST','/v2/task/retry',retry)).status,200)
  const stale=await request('POST',path,{...input,requestId:'late'})
  assert.equal(stale.status,409)
  assert.equal(stale.payload.code,'stale-control')
  assert.equal((await state()).deliveries[0]?.executionId,before.deliveries[0]?.executionId)
  const live=before.deliveries[0]!
  const current=(await state()).deliveries[0]!
  assert.equal((await request('POST',path,{...input,requestId:'stop',taskId:live.id,
    executionId:live.executionId,expectedRevision:current.control!.revision})).status,200)
  await service.waitForIdle()
  const final=await state()
  assert.deepEqual(final.deliveries.map(d=>d.state),['cancelled','replied'])
  assert.equal(final.messages.length,3)
  assert.ok(stream.events.every(e=>e.streamId===final.streamId))
  const m=final.members[0]!
  const reset={room,streamId:final.streamId,memberId:m.id,interruptedTaskId:null,expectedRevision:m.control!.revision,requestId:'new'}
  assert.equal((await request('POST','/v2/member/reset',reset)).status,200)
  assert.equal((await request('POST','/v2/member/reset',{...reset,requestId:'later'})).status,409)
  assert.equal((await state()).deliveries[0]?.control?.allowedActions.length,0)
})

test('task detail is owner-only, validates the exact execution and never includes prompt or private state', async t => {
  const {dir,plugin,request} = await mountHost(t)
  const service = plugin.runtime.rooms.create({ name:'Monitor',cwd:dir,members:[{kind:'kimi',handle:'worker',model:'receiver'}] })
  await service.flush()
  const room = service.id
  await service.send('@worker PRIVATE_REQUEST')
  await service.waitForIdle()
  const state=(await request('GET','/v2/state?room='+room)).payload as unknown as Snapshot
  const row=state.deliveries[0]!
  assert.ok(state.capabilities?.actions.includes('inspect'))
  const query='/v2/task?room='+room+'&streamId='+state.streamId+'&taskId='+row.id
  assert.equal((await request('GET',query)).payload.code,'stale-execution')
  const path=query+'&executionId='+row.executionId
  assert.equal((await request('GET',path+'&extra=1')).status,400)
  assert.equal((await request('GET',path,undefined,undefined,null)).status,401)
  const detail=await request('GET',path)
  assert.equal(detail.status,200)
  assert.doesNotMatch(JSON.stringify(detail.payload),/PRIVATE|sessionId|bindingKey|preview|serverGeneration/)
  const record=detail.payload.detail as { attempts: Array<{outcome:string}>,revision:number }
  assert.equal(record.attempts[0]?.outcome,'completed')
  assert.equal(record.revision,row.control?.revision)
})
