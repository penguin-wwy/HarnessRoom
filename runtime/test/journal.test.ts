import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openRuntime } from '../src/index.js'
import { databaseName } from '../src/storage/files.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const bounds = { timeout:10000 }
test('deduplicate concurrent and restarted submissions using the original recipient snapshot', bounds, async t=>{
  const {rt,room,a,b,num,start,calls,finish}=await sqlRoom(t)
  const request={room:room.id,requestId:'send-1',segments:[
    {to:[a,b],text:'first'}, {to:[b,a],text:'second'},
  ]}
  const [one,two]=await Promise.all([room.say(request),room.say(request)])
  assert.deepEqual(one,two)
  assert.deepEqual(await room.say({ ...request, singleRound: false }),one)
  await assert.rejects(room.say({ ...request, singleRound: true }),/request-conflict/)
  await until(()=>calls.length===2)
  assert.equal(num('SELECT count(*) FROM messages'),1)
  assert.equal(num('SELECT count(*) FROM deliveries'),2)
  assert.equal(num('SELECT count(DISTINCT group_id) FROM segments'),1)
  assert.equal(num('SELECT count(*) FROM executions'),2)
  await assert.rejects(room.say({...request,segments:[{to:[a],text:'different'}]}),/request-conflict/)
  finish(a,{status:'completed',text:'alpha'})
  finish(b,{status:'completed',text:'beta'})
  await room.waitForIdle()
  assert.equal(num('SELECT count(*) FROM messages'),3)
  assert.equal(num("SELECT count(*) FROM executions WHERE ack<>'none'"),0)
  await rt.dispose()
  const reopened=(await start()).rooms.open(room.id)
  assert.equal((await reopened.say(request)).message.id,one.message.id)
  assert.equal((await reopened.sendReceipt('owner',request.requestId)).known,true)
  assert.equal((await reopened.sendReceipt('other',request.requestId)).known,false)
  assert.equal(calls.length,2)
})

test('in-turn transfers have separate identities and final publication follows the durable commit', bounds,async t=>{
  const {room,a,b,c,num,calls,finish}=await sqlRoom(t)
  let atPublication:number[]=[]
  room.subscribe(room.id,e=>{
    if(e.type==='message' && e.message.text==='@c last')atPublication=[
      num("SELECT count(*) FROM messages WHERE origin='final'"),
      num('SELECT count(*) FROM deliveries'),num('SELECT remaining FROM budgets'),
    ]
  })
  await room.send('@a task')
  await until(()=>calls.length===1)
  const run=calls[0]!
  const input=[{to:[b],text:'first'}]
  const first=await room.sayAs(a,input,run,'call-1')
  assert.deepEqual(await room.sayAs(a,input,run,'call-1'),first)
  await assert.rejects(room.sayAs(a,[{to:[b],text:'other'}],run,'call-1'),/request-conflict/)
  finish(a,{status:'completed',text:'/delegate @c last'})
  await until(()=>calls.length===3)
  assert.deepEqual(atPublication,[1,3,22])
  assert.equal(num("SELECT count(*) FROM messages WHERE execution=?", run.executionId),2)
  finish(b,{status:'refused',text:'/delegate @a no'})
  finish(c,{status:'truncated',text:'/delegate @a clipped',reason:'max_tokens'})
  await room.waitForIdle()
  assert.equal(calls.length,3)
  assert.equal(num('SELECT count(*) FROM messages'),5)
  assert.equal(num("SELECT count(*) FROM messages WHERE origin='final'"),3)
  assert.equal(num('SELECT count(*) FROM commands'),1)
})

test('busy changes only admission, retry starts another execution and cancellation forbids a late handoff',bounds,async t=>{
  const {room,a,num,calls,finish}=await sqlRoom(t)
  await room.send('@a start')
  await until(()=>calls.length===1)
  finish(a,{status:'busy'})
  await until(()=>calls.length===2)
  assert.equal(calls[1]?.executionId,calls[0]?.executionId)
  assert.equal(num("SELECT count(*) FROM events WHERE kind='execution.prepared'"),2)
  finish(a,{status:'failed',code:'busy'})
  await room.waitForIdle()
  assert.equal(num('SELECT count(*) FROM executions'),1)
  const id=calls[0]!.taskId
  room.retry(id)
  await until(()=>calls.length===3)
  assert.notEqual(calls[2]?.executionId,calls[0]?.executionId)
  assert.equal(calls[2]?.input,calls[0]?.input)
  assert(await room.cancel(id))
  finish(a,{status:'completed',text:'/delegate @b late'})
  await room.waitForIdle()
  assert.equal(num("SELECT count(*) FROM executions WHERE outcome='cancelled'"),1)
  assert.equal(num('SELECT count(*) FROM messages'),1)
  assert.equal(num('SELECT count(*) FROM deliveries'),1)
})

for (const fail of [false,true]) {
  test('a real worker publishes and confirms only a committed settlement, rollback='+fail,bounds,async t=>{
    const dataDir=mkdtempSync(join(tmpdir(),'room-ack-'))
    const rt=await openRuntime({entry:new URL('./fixtures/worker.js',import.meta.url),dataDir,storage:'sqlite'})
    const db = new DatabaseSync(join(dataDir, databaseName))
    db.exec('PRAGMA busy_timeout=200')
    t.after(async()=>{
      db.close()
      try{await rt.dispose()}catch(err){if(!fail)throw err}
      finally{rmSync(dataDir,{recursive:true,force:true})}
    })
    const service=rt.rooms.create({name:'review',cwd:dataDir,members:[
      {kind:'kimi',handle:'a',model:'delegate'}, {kind:'codex',handle:'b',model:'receiver'},
    ]})
    await service.flush()
    const published:string[]=[]
    service.subscribe(service.id,e=>{if(e.type==='message')published.push(e.message.text)})
    if(fail)db.exec(`CREATE TRIGGER fail_downstream BEFORE INSERT ON deliveries WHEN
      (SELECT count(*) FROM messages)>1 BEGIN SELECT RAISE(ABORT,'simulated full disk'); END`)
    await service.send('@a one')
    await service.waitForIdle()
    const count=(query:string)=>Number(Object.values(db.prepare(query).get()!)[0])
    if(fail){
      await assert.rejects(service.getState(service.id),/storage-failed/)
      assert.deepEqual(published,['@a one'])
      assert.equal(count('SELECT count(*) FROM messages'),1)
      assert.equal(count("SELECT count(*) FROM executions WHERE phase='settled'"),0)
      assert.equal(count('SELECT remaining FROM budgets'),24)
      assert.equal(rt.servers().length,1)
      assert.equal((await rt.inspect())[0]?.worker?.awaitingAck,1)
    }else{
      await until(()=>count("SELECT count(*) FROM executions WHERE ack='confirmed'")===2)
      assert.equal(count("SELECT count(*) FROM events WHERE kind='ack.confirmed'"),2)
      assert.equal(count('SELECT count(*) FROM executions WHERE server_generation IS NOT NULL AND session_generation IS NOT NULL'),2)
      assert.equal(count('SELECT remaining FROM budgets'),23)
      assert.deepEqual(published,['@a one','@b task','received'])
    }
    assert.equal(count('SELECT count(*) FROM deliveries'),fail?1:2)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  })
}
