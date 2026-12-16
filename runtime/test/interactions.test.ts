import { strict as assert } from 'node:assert'
import { setImmediate as tick, setTimeout as delay } from 'node:timers/promises'
import { mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createRuntime, type Interaction, type RoomCaller } from '../src/index.js'
import { RpcPeer } from '../src/agent/transport/json-rpc.js'
import { controlCommand } from '../src/standalone/controls.js'

test('asynchronous inbound RPC does not block outbound replies, duplicate IDs or the next connection',async()=>{
  const written: Array<{id:number|string;result?:unknown}>=[]
  let receive!:(raw:string)=>void
  const peer = new RpcPeer({
    subscribe(message){ receive=message },
    send(raw){written.push(JSON.parse(raw))},
    async close(){},
  })
  let pending!:(value:unknown)=>void
  let requests=0
  peer.onRequest=()=>{requests++;return new Promise(resolve=>{pending=resolve})}
  const incoming=JSON.stringify({id:1,method:'prompt',params:{}})
  receive(incoming)
  receive(incoming)
  const work=peer.request('health',{})
  receive(JSON.stringify({id:1,result:{ok:true}}))
  assert.deepEqual(await work,{ok:true})
  assert.equal(requests,1)
  assert.equal(written.length,1)
  pending({confirmed:true})
  await tick()
  assert.deepEqual(written[1]?.result,{confirmed:true})
  receive(incoming)
  await peer.close()
  pending({confirmed:true})
  await tick()
  assert.equal(written.length,2)
})

for (const action of ['approve','disable','cancel'] as const) {
  test('Kimi ask isolates duplicate requests and handles '+action,{timeout:12000},async t=>{
    const cwd=mkdtempSync(join(tmpdir(),'room-ask-'))
    writeFileSync(join(cwd,'guide.md'),'example')
    const rt=createRuntime({entry:new URL('./fixtures/protocol-worker.js',import.meta.url)})
    t.after(async()=>{try {await rt.dispose()}finally{rmSync(cwd,{recursive:true,force:true})}})
    const room=rt.rooms.create({name:'Ask',cwd,members:[{kind:'kimi',handle:'a',permission:'ask'}]})
    const cards=new Map<string,Interaction>()
    room.subscribe(room.id,e=>{
      if(e.type==='delivery')for(const card of e.delivery.interactions??[])cards.set(card.interactionId,card)
    })
    await room.send('@a approve-read')
    for(let i=0;i<400&&!cards.size;i++)await delay(10)
    assert.equal(cards.size,1)
    const card=[...cards.values()][0]!
    assert.equal(card.kind,'approval')
    assert.match(card.scope,/guide.md/)
    const state=await room.getState(room.id)
    assert.equal(state.deliveries[0]?.progress?.activity,'waiting_approval')
    assert.doesNotMatch(JSON.stringify(state),/PRIVATE_TITLE|permanent/)
    const input={room:room.id,streamId:state.streamId,memberId:card.memberId,taskId:card.taskId,
      executionId:card.executionId,interactionId:card.interactionId,expectedRevision:0,requestId:'approve',
      kind:'approval',decision:'allow_once'}
    const trusted={kind:'human',permissions:['read','respond']} as const
    for(const caller of [{kind:'unknown'},{kind:'human'},{kind:'human',permissions:['read','manage','control']},
      {kind:'human',permissions:['read','respond'],roomIds:['elsewhere']}] as RoomCaller[]){
      await assert.rejects(rt.application.respond(caller,input),/forbidden/)
    }
    assert.equal((await rt.application.getState({kind:'human',permissions:['read']},room.id)).deliveries[0]?.interactions,undefined)
    await assert.rejects(rt.application.respond(trusted,{...input,decision:'allow_always'}),/invalid-request/)
    await assert.rejects(rt.application.respond(trusted,{...input,requestId:'bad',executionId:'wrong'}),/stale-execution/)
    assert.ok((await controlCommand(room,rt,'/requests','')).includes('guide.md'))
    if(action==='approve'){
      const results=await Promise.all([rt.application.respond(trusted,input),rt.application.respond(trusted,input)])
      assert.deepEqual(results[0],results[1])
    }else if(action==='disable'){
      await room.setPermissions({room:room.id,memberId:card.memberId,expectedRevision:0,action:'set',values:{permission:'allow'}})
    }else{
      assert.ok(await room.cancel(card.taskId))
    }
    await room.waitForIdle()
    const final=await room.getState(room.id)
    assert.equal(final.deliveries[0]?.interactions,undefined)
    assert.equal(final.messages.length,action==='cancel'?1:2)
    if(action!=='cancel')assert.equal(final.messages.at(-1)?.text,action==='approve'?'one grant':'declined')
    await assert.rejects(rt.application.respond(trusted,input),/stale-execution/)
    const grants=readFileSync(join(cwd,'trace'),'utf8').split('\n').filter(line=>line.includes('"optionId":"once"'))
    assert.equal(grants.length,action==='approve'?1:0)
  })
}
