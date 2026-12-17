import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { databaseName } from '../src/storage/files.js'
import { sqlRoom, until } from './fixtures/sql-room.js'
import type { ContinueQueue, RoomService } from '../src/index.js'

const user = { kind:'human', permissions:['read','control'] } as const
const bounds = { timeout: 12000 }
async function confirmation(room: RoomService, memberId: string, requestId: string, size?: number): Promise<ContinueQueue> {
  const s = await room.getState(room.id)
  const control = s.members.find(m => m.id===memberId)!.control!
  return { room:room.id, streamId:s.streamId, requestId, memberId, expectedRevision:control.revision,
    taskIds:control.recovery!.taskIds.slice(0,size) }
}

test('cold start reserves an uncertain slot before viewing the room, keeps only originally queued work and requires consent',bounds,async t=>{
  const {rt,room,a,num,start,calls,finish}=await sqlRoom(t,{maxRunning:1})
  await room.send('@a uncertain')
  await room.send('@a queued')
  await room.send('@a last')
  await until(()=>calls.length===1)
  const original=room.getTasks()
  await rt.dispose()
  const host=await start()
  assert.deepEqual(host.capacity(),{running:1,waiting:0,uncertain:1})
  assert.throws(() => host.adapters.get(a), /Unknown member/)
  await assert.rejects(host.rooms.archive(room.id),/recovery-required/)
  const other=host.rooms.create({name:'other',cwd:process.cwd(),members:[{kind:'dsh',handle:'x'}]})
  await other.send('@x wait')
  assert.equal(host.capacity().waiting,1)
  assert.equal(calls.length,1)
  const restored=host.rooms.open(room.id)
  assert.equal(restored.getTasks()[0]!.state,'interrupted')
  assert.equal(restored.getSessions()[0]!.queued,2)
  await assert.rejects(host.application.continueQueue(user,await confirmation(restored,a,'blocked')),/stale-control/)
  await assert.rejects(restored.control(a,'recover'),/recovery-unconfirmed/)
  await restored.control(a,'reset')
  await until(()=>calls.length===2)
  assert.equal(calls[1]?.member,other.getSessions()[0]!.memberId)
  finish(calls[1]!.member,{status:'completed',text:'done'})
  await other.waitForIdle()
  assert.equal(host.capacity().running,0)
  assert.throws(()=>restored.retry(original[0]!.taskId),/not-retryable/)
  const stale=await confirmation(restored,a,'stale')
  await restored.send('@a after restart')
  await assert.rejects(host.application.continueQueue(user,stale),/stale-control/)
  const head=await confirmation(restored,a,'first',1)
  await assert.rejects(host.application.continueQueue({kind:'human',permissions:['read']},head),/forbidden/)
  await assert.rejects(host.application.continueQueue(user,{...head,taskIds:[original[2]!.taskId],requestId:'skip'}),/stale-control/)
  await Promise.all([host.application.continueQueue(user,head),host.application.continueQueue(user,head)])
  await until(()=>calls.length===3)
  assert.equal(calls[2]?.taskId,original[1]!.taskId)
  assert.doesNotMatch(calls[2]!.input,/uncertain|after restart/)
  finish(a,{status:'completed',text:'first done'})
  await restored.waitForIdle()
  assert.equal(calls.length,3)
  assert.ok(await restored.cancel(original[2]!.taskId))
  await host.application.continueQueue(user,await confirmation(restored,a,'remaining'))
  await until(()=>calls.length===4)
  assert.match(calls[3]!.input,/after restart/)
  finish(a,{status:'completed',text:'last done'})
  await restored.waitForIdle()
  assert.equal(num("SELECT count(*) FROM executions WHERE phase='released'"),1)
  assert.equal(num("SELECT count(*) FROM events WHERE kind='task.continued'"),2)
  assert.equal(num("SELECT count(*) FROM events WHERE kind='member.reset'"),1)
  await host.dispose()
  const next=await start()
  assert.equal(next.capacity().running,0)
  assert.equal(next.rooms.open(room.id).getSessions()[0]!.queued,0)
  assert.equal(calls.length,4)
})

test('closing and reopening a room fences the prior execution and rejects an old stream',bounds,async t=>{
  const {rt,room,a,calls,finish}=await sqlRoom(t,{maxRunning:1})
  await room.send('@a current')
  await room.send('@a pending')
  await until(()=>calls.length===1)
  const old=await room.getState(room.id)
  await rt.rooms.close(room.id)
  assert.equal(rt.capacity().uncertain,1)
  const restored=rt.rooms.open(room.id)
  const s=await restored.getState(room.id)
  assert.notEqual(old.streamId,s.streamId)
  assert.equal(s.deliveries[0]!.outcome,'interrupted')
  await restored.control(a,'reset')
  const command=await confirmation(restored,a,'continue')
  await assert.rejects(rt.application.continueQueue(user,{...command,streamId:old.streamId}),/stale-stream/)
  await rt.application.continueQueue(user,command)
  await until(()=>calls.length===2)
  finish(a,{status:'completed',text:'done'})
  await restored.waitForIdle()
  assert.equal(rt.capacity().running,0)
})

test('archiving an unopened room retires its unstarted deliveries without activating any adapter',bounds,async t=>{
  const {rt,room,a,num,start,calls}=await sqlRoom(t)
  await room.control(a,'disconnect')
  await room.send('@a do not start')
  await rt.dispose()
  const next=await start()
  assert.equal(calls.length,0)
  await next.rooms.archive(room.id)
  assert.equal(num("SELECT count(*) FROM deliveries WHERE state='cancelled'"),1)
  assert.equal(num('SELECT count(*) FROM executions'),0)
  assert.equal(next.rooms.history(room.id).length,1)
  assert.equal(calls.length,0)
})

test('a mismatched stored task cannot be routed to a replacement member',bounds,async t=>{
  const {rt,room,a,dataDir,start,calls}=await sqlRoom(t)
  await room.control(a,'disconnect')
  await room.send('@a never')
  await rt.dispose()
  const db=new DatabaseSync(join(dataDir,databaseName))
  try {
    db.exec("UPDATE deliveries SET payload=json_set(payload,'$.delivery.memberId','wrong-member')")
  }finally{db.close()}
  await assert.rejects(start(),/invalid-record/)
  assert.deepEqual(calls,[])
})
