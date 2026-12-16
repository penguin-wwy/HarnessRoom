import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as tick, setTimeout as wait } from 'node:timers/promises'
import { createRuntime, type DispatchResult, type ExecutionRequest, type Scheduling } from '../src/index.js'
import { Scheduler, type Grant } from '../src/room/scheduler.js'
import { workspaceKey } from '../src/workspace.js'

const bounds={ timeout: 8000 }
const cwd=process.cwd()
function setup(t: TestContext, scheduling?: Scheduling) {
  const active=new Map<string,(result:DispatchResult)=>void>()
  const calls:Array<ExecutionRequest & {memberId:string}>=[]
  let recovered=false
  const rt=createRuntime({scheduling,nativeFactory(spec){
    const memberId=spec.memberId
    const finish=(result:DispatchResult)=>{
      const done=active.get(memberId)
      active.delete(memberId)
      done?.(result)
    }
    return {memberId,sessionId:'saved-'+memberId,status:'ready',usesSessionInstructions:true,
      async connect(){},async disconnect(){},async reconnect(){},async reset(){},
      async recover(){return recovered},async snapshot(){return null},async ack(){},subscribe(){return ()=>{}},
      async execute(request){
        assert.ok(!active.has(memberId),'no member may own two simultaneous executions')
        calls.push({...request,memberId})
        return new Promise<DispatchResult>(resolve=>active.set(memberId,resolve))
      },
      async cancel(){return true},async dispose(){finish({status:'interrupted'})},
    }
  }})
  t.after(()=>rt.dispose())
  const make=(name:string,handles:string[])=>rt.rooms.create({name,cwd,
    members:handles.map(handle=>({kind:'dsh',handle})),queueLimit:50})
  const finish=async (id:string,outcome:DispatchResult={status:'completed',text:'ok'})=>{
    const done=active.get(id)
    assert.ok(done,'missing active member '+id)
    active.delete(id)
    done(outcome)
    await tick()
  }
  return {rt,make,calls,finish,active,verify(){recovered=true}}
}

test('global and per-room admission rotate by room and then by ready member without reordering FIFO',bounds,async t=>{
  const h=setup(t,{maxRunning:1,maxRunningPerRoom:1})
  const a=h.make('A',['a','b']), b=h.make('B',['c','d'])
  const ids=[...a.getSessions(),...b.getSessions()].map(m=>m.memberId)
  for(let i=0;i<4;i++){
    await a.send('@all round-'+i)
    await b.send('@all round-'+i)
  }
  await tick()
  assert.deepEqual(h.rt.capacity(),{running:1,waiting:3,uncertain:0})
  const pending=(await b.getState(b.id)).deliveries[0]!
  assert.equal(pending.control?.waitReason,'global-limit')
  for(let i=0;i<16;i++){
    const sequence=[0,2,1,3]
    const current=h.calls[i]!
    assert.equal(current.memberId,ids[sequence[i%4]!])
    assert.equal(current.input.split('\n').at(-1),'round-'+Math.floor(i/4))
    assert.equal(h.active.size,1)
    await h.finish(current.memberId)
  }
  await Promise.all([a.waitForIdle(),b.waitForIdle()])
  assert.deepEqual(h.rt.capacity(),{running:0,waiting:0,uncertain:0})
})

test('room limit, cancellation and workspace notices are independent, including private cross-room overlap',bounds,async t=>{
  const h=setup(t,{maxRunning:4,maxRunningPerRoom:1})
  const a=h.make('A',['a','b']), b=h.make('B',['c'])
  await a.send('@all first')
  await b.send('@all other')
  await tick()
  assert.equal(h.active.size,2)
  const [running,queued]=(await a.getState(a.id)).deliveries
  assert.equal(queued?.control?.waitReason,'room-limit')
  assert.deepEqual(running?.workload,{shared:true})
  assert.equal(await a.cancel(queued!.id),true)
  assert.equal(h.rt.capacity().waiting,0)
  await h.finish(h.calls[1]!.memberId)
  assert.equal((await a.getState(a.id)).deliveries[0]?.workload,undefined)
  await h.finish(h.calls[0]!.memberId)
  assert.equal(h.calls.length,2)
})

test('unknown external work holds capacity until verified, without replay or destructive removal',bounds,async t=>{
  const h=setup(t,{maxRunning:1})
  const a=h.make('A',['a']), b=h.make('B',['b'])
  await a.send('@a uncertain')
  await b.send('@b wait')
  const id=h.calls[0]!.memberId
  await h.finish(id,{status:'interrupted'})
  assert.deepEqual(h.rt.capacity(),{running:1,waiting:1,uncertain:1})
  assert.equal((await b.getState(b.id)).deliveries[0]?.control?.waitReason,'unresolved-limit')
  await assert.rejects(a.removeMember(id),/recovery-required/)
  await assert.rejects(h.rt.rooms.archive(a.id),/recovery-required/)
  await assert.rejects(a.control(id,'recover'),/recovery-unconfirmed/)
  assert.equal(h.calls.length,1)
  h.verify()
  await a.control(id,'recover')
  assert.equal(h.calls.length,2)
  assert.equal(h.calls[1]!.memberId,b.getSessions()[0]?.memberId)
  await h.finish(h.calls[1]!.memberId)
  assert.equal(h.rt.capacity().running,0)
})

test('busy keeps the execution ID, gives other rooms priority and cancellation waits for a terminal result',bounds,async t=>{
  const h=setup(t,{maxRunning:1})
  const a=h.make('A',['a']), b=h.make('B',['b'])
  await a.send('@a work')
  await b.send('@b other')
  const first=h.calls[0]!
  await h.finish(first.memberId,{status:'busy'})
  assert.equal(h.calls[1]!.memberId,b.getSessions()[0]?.memberId)
  assert.equal((await a.getState(a.id)).deliveries[0]?.control?.waitReason,'server-busy')
  await wait(100)
  await b.cancel(h.calls[1]!.taskId)
  assert.equal(h.calls.length,2)
  await h.finish(h.calls[1]!.memberId,{status:'cancelled'})
  const retry=h.calls[2]!
  assert.equal(retry.executionId,first.executionId)
  assert.equal(retry.input,first.input)
  await h.finish(first.memberId,{status:'failed',code:'busy'})
  await a.waitForIdle()
  assert.equal(h.calls.length,3)
  assert.equal((await a.getState(a.id)).deliveries[0]?.state,'failed')
})

test('a stale grant with a reused execution ID cannot free another attempt',()=>{
  const scheduler=new Scheduler({maxRunning:1})
  const seen:Grant[]=[]
  const ready={room:'A',memberId:'m',taskId:'t',executionId:'e',cwd,
    eligible:()=>true,dispatch:(grant:Grant)=>{seen.push(grant)},unavailable:()=>assert.fail(),overlap:()=>{},waiting:()=>{}}
  scheduler.offer(ready)
  assert.ok(scheduler.release(seen[0]!))
  scheduler.offer(ready)
  assert.notEqual(seen[0]!.grantId,seen[1]!.grantId)
  assert.equal(scheduler.release(seen[0]!),false)
  assert.equal(scheduler.stats().running,1)
  assert.ok(scheduler.release(seen[1]!))
})

test('shared worktrees merge canonical paths, separate linked roots and refuse unavailable directories',bounds,async t=>{
  const h=setup(t)
  const root=mkdtempSync(join(tmpdir(),'workspace-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'.git'))
  mkdirSync(join(root,'src'))
  mkdirSync(join(root,'worktree'))
  writeFileSync(join(root,'worktree/.git'),'gitdir: ..')
  assert.equal(workspaceKey(root),workspaceKey(join(root,'src')))
  assert.notEqual(workspaceKey(root),workspaceKey(join(root,'worktree')))
  if(process.platform!=='win32'){
    symlinkSync(join(root,'src'),join(root,'alias'))
    assert.equal(workspaceKey(root),workspaceKey(join(root,'alias')))
  }
  const room=h.rt.rooms.create({name:'Roots',cwd:root,members:[
    {kind:'dsh',handle:'a'}, {kind:'dsh',handle:'b',cwd:join(root,'src')},
    {kind:'dsh',handle:'c',cwd:join(root,'worktree')}, {kind:'dsh',handle:'d',cwd:join(root,'missing')},
  ]})
  await room.send('@all run')
  await tick()
  const rows=(await room.getState(room.id)).deliveries
  assert.deepEqual(rows[0]?.workload,{shared:true,otherVisible:1})
  assert.deepEqual(rows[1]?.workload,rows[0]?.workload)
  assert.equal(rows[2]?.workload,undefined)
  assert.equal(rows[3]?.error,'workspace_unavailable')
  assert.equal(h.calls.length,3)
  await h.rt.dispose()
  assert.deepEqual(h.rt.capacity(),{running:0,waiting:0,uncertain:0})
})

test('scheduling options reject zero, negative, fractional and unknown limits',()=>{
  for(const config of [{maxRunning:0},{maxRunningPerRoom:-1},{maxRunning:1.1},{other:3}]) {
    assert.throws(()=>createRuntime({scheduling:config as Scheduling}),/invalid-scheduling/)
  }
})

test('a full runtime still accepts an answer and cancels queued work without starting another backend', {
  timeout:12000, skip:process.platform==='win32',
},async t=>{
  const folder=mkdtempSync(join(tmpdir(),'capacity-ask-'))
  writeFileSync(join(folder,'guide.md'),'example')
  const rt=createRuntime({entry:new URL('./fixtures/protocol-worker.js',import.meta.url),scheduling:{maxRunning:1}})
  t.after(async()=>{try{await rt.dispose()} finally{rmSync(folder,{recursive:true,force:true})}})
  const first=rt.rooms.create({name:'Ask',cwd:folder,members:[{kind:'kimi',handle:'a',permission:'ask'}]})
  const other=rt.rooms.create({name:'Wait',cwd:folder,members:[{kind:'mcode',transport:'acp',handle:'b'}]})
  await first.send('@a approve-read')
  await other.send('@b end_turn')
  await other.send('@b end_turn')
  for(let i=0;i<350;i++){
    if ((await first.getState(first.id)).deliveries[0]?.interactions?.length) break
    await wait(10)
  }
  const s=await first.getState(first.id)
  const card=s.deliveries[0]!.interactions![0]!
  assert.equal(rt.servers().length,1)
  assert.equal(rt.capacity().running,1)
  assert.ok(await other.cancel(other.getTasks()[1]!.taskId))
  await rt.application.respond({kind:'human',permissions:['read','respond']},{
    room:first.id,memberId:card.memberId,taskId:card.taskId,executionId:card.executionId,
    expectedRevision:card.revision,interactionId:card.interactionId,streamId:s.streamId,requestId:'respond',
    kind:'approval',decision:'deny',
  })
  await Promise.all([first.waitForIdle(),other.waitForIdle()])
  assert.deepEqual(other.getTasks().map(job=>job.state),['completed','cancelled'])
  assert.equal(rt.capacity().running,0)
})

test('retiring a member withdraws its queued head and releases an active grant after cleanup',bounds,async t=>{
  const h=setup(t,{maxRunning:1})
  const a=h.make('A',['a','b']), b=h.make('B',['c'])
  await a.send('@all task')
  await b.send('@c task')
  const [active,queued]=a.getSessions()
  await a.removeMember(queued!.memberId)
  assert.equal(h.rt.capacity().waiting,1)
  const retiring = a.removeMember(active!.memberId)
  await a.send('@a during removal')
  const refused=(await a.getState(a.id)).deliveries.at(-1)!
  assert.equal(refused.error,'member_removing')
  assert.equal(refused.executionId,null)
  assert.equal(a.getSessions()[0]?.queued,0)
  assert.equal(h.rt.capacity().running,1)
  assert.equal(h.calls.length,1)
  await h.finish(active!.memberId,{status:'cancelled'})
  await retiring
  assert.deepEqual(h.calls.map(row=>row.memberId),[active!.memberId,b.getSessions()[0]!.memberId])
  await h.finish(h.calls[1]!.memberId)
  assert.deepEqual(h.rt.capacity(),{running:0,waiting:0,uncertain:0})
})

for (const operation of ['remove','archive'] as const) {
  test('an interruption racing '+operation+' leaves a verifiable lane and a held grant', bounds,async t=>{
    const h=setup(t,{maxRunning:1})
    const room=h.make('Room',['a'])
    await room.send('@a task')
    const id=h.calls[0]!.memberId
    const attempt=operation==='remove'?room.removeMember(id):h.rt.rooms.archive(room.id)
    const refused=assert.rejects(attempt,/recovery-required/)
    await h.finish(id,{status:'interrupted'})
    await refused
    assert.equal(h.rt.capacity().uncertain,1)
    const snapshot=await room.getState(room.id)
    assert.equal(snapshot.deliveries[0]?.control?.phase,'interrupted')
    assert.ok(snapshot.members[0]?.control?.allowedActions.includes('reset'))
    await room.control(id,'reset')
    assert.equal(h.rt.capacity().running,0)
    assert.equal(h.calls.length,1)
    assert.ok(await h.rt.rooms.archive(room.id))
  })
}

test('a global limit of four and per-room limit of two bound sustained multi-room traffic',bounds,async t=>{
  const h=setup(t,{maxRunning:4,maxRunningPerRoom:2})
  const rooms=['A','B','C'].map(name=>h.make(name,['a','b','c','d']))
  const members=rooms.map(room=>room.getSessions().map(row=>row.memberId))
  for(let round=0;round<5;round++){
    for(const room of rooms) await room.send('@all round-'+round)
  }
  await tick()
  assert.equal(h.active.size,4)
  const turns=new Map<string,number>()
  for(let i=0;i<60;i++){
    const entry=h.calls[i]!
    const n=turns.get(entry.memberId)??0
    assert.equal(entry.input.split('\n').at(-1),'round-'+n)
    turns.set(entry.memberId,n+1)
    assert.ok(h.active.size<=4)
    assert.equal(h.rt.capacity().running,h.active.size)
    for(const room of members) assert.ok(room.filter(id=>h.active.has(id)).length<=2)
    if(i===15)assert.equal(turns.size,12,'every continuously ready member got a turn')
    await h.finish(entry.memberId)
  }
  assert.equal(h.calls.length,60)
  assert.ok([...turns.values()].every(n=>n===5))
  assert.deepEqual(h.rt.capacity(),{running:0,waiting:0,uncertain:0})
})
