import test from 'node:test'
import assert from 'node:assert/strict'
import { sqlRoom, until } from './fixtures/sql-room.js'
import type { RoomService, Plan } from '../src/index.js'

const a = {agent:'a',prompt:'repair S3'}
const b = {agent:'b',prompt:'review S3'}
const ok = (text:string)=>({status:'completed' as const,text})
const decision = (value:unknown, text='I propose this plan.') => ok(text+'\n\n```decision\n'+JSON.stringify(value)+'\n```')
const create = (plan:Plan)=>decision({action:'create_plan',plan})
const owner = {kind:'human'} as const
async function command(room:RoomService) {
  const state=await room.getState(room.id)
  return {room:room.id,streamId:state.streamId,expectedRevision:state.orchestration?.revision ?? 0,
    requestId:crypto.randomUUID()}
}
async function enable(room:RoomService) {
  await room.orchestrate('owner',{...await command(room),action:'configure',config:{kind:'dsh'}})
}
const bounds={timeout:12_000}

test('S07. lazy independent conversation, single addressee bypass, ordered S3 followups and persisted decisions',bounds,async t=>{
  const f=await sqlRoom(t)
  await enable(f.room)
  assert.equal(f.calls.length,0)
  await f.room.send('@a identify')
  await until(()=>f.pending.has(f.a))
  assert.equal(f.calls.length,1)
  assert.equal(f.calls[0]!.input.match(/identify/g)?.length,1)
  f.finish(f.a,ok('I am A'))
  await f.room.waitForIdle()
  await f.room.send('@a @b fix then review')
  await until(()=>f.calls.length===2)
  const coordinator=f.calls[1]!.member
  assert.ok(![f.a,f.b,f.c].includes(coordinator))
  assert.equal(f.specs.get(coordinator)?.coordinator,true)
  assert.equal(f.calls[1]?.selection,undefined)
  const prompt=JSON.parse(f.calls[1]!.input)
  assert.deepEqual(prompt.request.targets,['a','b'])
  assert.deepEqual(prompt.history.map((h:{seq:number})=>h.seq),[1,2])
  assert.equal(f.room.getTasks().length,1)
  f.finish(coordinator,create({sequence:[a,b]}))
  await until(()=>f.pending.has(f.a))
  assert.equal(f.pending.has(f.b),false)
  assert.equal(f.room.getTasks().length,2)
  f.finish(f.a,ok('S3 fixed'))
  await until(()=>f.pending.has(f.b))
  assert.match(f.calls.at(-1)!.input,/S3 fixed/)
  f.finish(f.b,ok('reviewed'))
  await f.room.waitForIdle()
  assert.deepEqual(f.calls.map(c=>c.member),[f.a,coordinator,f.a,f.b])
  const s=await f.room.getState(f.room.id)
  assert.equal(s.members.length,3)
  assert.equal(s.messages.filter(m=>m.coordinator).length,1)
  assert.equal(s.orchestration!.plans[1]!.state,'completed')
  assert.equal(s.orchestration!.requests[0]!.action,'create_plan')
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE-|```decision/)
  const query={room:f.room.id,text:'status?',requestId:'ask-1'}
  const answer=await f.rt.application.askCoordinator(owner,query)
  assert.deepEqual(await f.rt.application.askCoordinator(owner,query),answer)
  await until(()=>f.pending.has(coordinator))
  assert.deepEqual(JSON.parse(f.calls.at(-1)!.input).history.map((m:{seq:number})=>m.seq),[5,6])
  f.finish(coordinator,decision({action:'reply'},'All done.'))
  await f.room.waitForIdle()
  await f.rt.dispose()
  const rt=await f.start()
  const restored=rt.rooms.open(f.room.id)
  assert.equal((await restored.getState(f.room.id)).orchestration!.requests.length,2)
  assert.equal(f.calls.length,5)
  await rt.application.askCoordinator(owner,{...query,requestId:'ask-2'})
  await until(()=>f.pending.has(coordinator))
  assert.deepEqual(JSON.parse(f.calls.at(-1)!.input).history,[])
  f.finish(coordinator,decision({action:'reply'}))
  await restored.waitForIdle()
})

test('S08. a malformed response stays pending for an explicit retry, reusing the request but not its execution',bounds,async t=>{
  const f=await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a @b handle')
  await until(()=>f.calls.length===1)
  const coord=f.calls[0]!.member
  f.finish(coord,ok('already sent'))
  await f.room.waitForIdle()
  const s=await f.room.getState(f.room.id)
  const turn=s.orchestration!.requests[0]!
  assert.equal(turn.error,'invalid-decision')
  assert.equal(s.deliveries.length,0)
  assert.equal(s.messages.length,1)
  const next={...await command(f.room), action:'retry' as const,coordinationId:turn.id}
  await Promise.all([f.room.orchestrate('owner',next),f.room.orchestrate('owner',next)])
  await until(()=>f.pending.has(coord))
  assert.equal(f.calls.length,2)
  assert.equal(f.calls[0]?.taskId,f.calls[1]?.taskId)
  assert.notEqual(f.calls[0]?.executionId,f.calls[1]?.executionId)
  f.finish(coord,decision({action:'reply'}))
  await f.room.waitForIdle()
  assert.equal(f.room.getTasks().length,0)
})

test('S09. changing the model does not reroute an active turn, stale commands cannot disable it',bounds,async t=>{
  const f=await sqlRoom(t)
  await enable(f.room)
  await f.room.askCoordinator({room:f.room.id,text:'hello',requestId:'ask'})
  await until(()=>f.calls.length===1)
  const command1=await command(f.room)
  await f.room.orchestrate('owner',{...command1,action:'configure',config:{kind:'dsh',model:'new',provider:'example'}})
  await assert.rejects(f.room.orchestrate('owner',{...command1,requestId:'stale',action:'disable'}),/stale-control/)
  assert.equal(f.calls[0]?.selection?.model,undefined)
  f.finish(f.calls[0]!.member,decision({action:'reply'}))
  await f.room.waitForIdle()
  await f.room.askCoordinator({room:f.room.id,text:'again',requestId:'ask2'})
  await until(()=>f.calls.length===2)
  assert.notEqual(f.calls[0]!.member,f.calls[1]!.member)
  assert.equal(f.specs.get(f.calls[1]!.member)?.model,'new')
  f.finish(f.calls[1]!.member,decision({action:'reply'}))
  await f.room.waitForIdle()
})

test('S11. explicit requests through both the tool and reply coordinate once and send B then A',bounds,async t=>{
  const f=await sqlRoom(t)
  await enable(f.room)
  await f.room.send('@a need documents')
  await until(()=>f.pending.has(f.a))
  const invocation=f.calls[0]!
  const ask='/delegate @b supply the document'
  await f.room.sayAs(f.a,ask,invocation,'tool')
  await f.room.sayAs(f.a,ask,invocation,'tool')
  assert.equal(f.calls.length,1)
  f.finish(f.a,ok('continue after docs\n'+ask))
  await until(()=>f.calls.length===2)
  const coord=f.calls[1]!.member
  assert.notEqual(coord,f.b)
  assert.deepEqual(JSON.parse(f.calls[1]!.input).request.targets,['b'])
  f.finish(coord,create({sequence:[b,a]}))
  await until(()=>f.pending.has(f.b))
  assert.match(f.calls[2]!.input,/supply the document/)
  f.finish(f.b,ok('Here are documents'))
  await until(()=>f.pending.has(f.a))
  assert.match(f.calls.at(-1)!.input,/Here are documents/)
  f.finish(f.a,ok('finished'))
  await f.room.waitForIdle()
  const s=await f.room.getState(f.room.id)
  assert.deepEqual(f.calls.map(c=>c.member),[f.a,coord,f.b,f.a])
  assert.equal(s.orchestration!.requests.length,1)
})

test('direct rooms, member callers and unsupported settings do not gain coordination',bounds,async t=>{
  const f=await sqlRoom(t)
  const cfg={...await command(f.room),action:'configure',config:{kind:'dsh'}}
  await assert.rejects(f.rt.application.orchestrate({kind:'external-agent'},cfg),/forbidden/)
  await assert.rejects(f.rt.application.orchestrate({kind:'human',permissions:['say']},cfg),/forbidden/)
  await assert.rejects(f.rt.application.orchestrate(owner,{...cfg,config:{kind:'codex',permission:'danger-full-access'}}),/invalid-request/)
  const direct=f.rt.rooms.create({cwd:f.dataDir,name:'direct',mode:'direct'})
  assert.equal((await direct.getState(direct.id)).capabilities.orchestration,undefined)
  await assert.rejects(enable(direct),/unsupported-action/)
  assert.equal(f.calls.length,0)
})
