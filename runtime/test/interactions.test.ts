import { strict as assert } from 'node:assert'
import { setImmediate as tick, setTimeout as delay } from 'node:timers/promises'
import { mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createRuntime, type Interaction, type RoomCaller } from '../src/index.js'
import { acpApproval, codexApproval } from '../src/agent/protocol/prompts.js'
import { Interactions } from '../src/agent/server/interactions.js'
import { DEFERRED, RpcPeer } from '../src/agent/transport/json-rpc.js'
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

for (const kind of ['kimi', 'agy'] as const) for (const action of ['approve','disable','cancel'] as const) {
  test(kind + ' ask isolates duplicate requests and handles '+action,{timeout:12000},async t=>{
    const cwd=mkdtempSync(join(tmpdir(),'room-ask-'))
    writeFileSync(join(cwd,'guide.md'),'example')
    const rt=createRuntime({entry:new URL('./fixtures/protocol-worker.js',import.meta.url), dataDir:cwd, storage:'sqlite'})
    await rt.ready
    t.after(async()=>{try {await rt.dispose()}finally{rmSync(cwd,{recursive:true,force:true})}})
    const room=rt.rooms.create({name:'Ask',cwd,members:[{kind,transport:'acp',handle:'a',permission:'ask'}]})
    const cards=new Map<string,Interaction>()
    room.subscribe(room.id,e=>{
      if(e.type==='delivery')for(const card of e.delivery.interactions??[])cards.set(card.interactionId,card)
    })
    await room.send('@a approve-read')
    for(let i=0;i<400&&!cards.size;i++)await delay(10)
    assert.equal(cards.size,1)
    const card=[...cards.values()][0]!
    assert.equal(card.kind,'approval')
    assert.equal(card.title, kind === 'agy' ? 'Antigravity ACP' : 'Kimi ACP')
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
      await room.setPermissions({room:room.id,memberId:card.memberId,expectedRevision:0,action:'set',values:{permission:kind === 'agy' ? 'reject' : 'allow'}})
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

test('a Kimi target outside the member directory must belong to the same worktree and be named explicitly',t=>{
  const root=mkdtempSync(join(tmpdir(),'approval-scope-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const sub=join(root,'project','sub')
  mkdirSync(sub,{recursive:true})
  mkdirSync(join(root,'project','.git'))
  const target=join(root,'project','guide.md')
  const outside=join(root,'elsewhere.md')
  writeFileSync(target,'inside')
  writeFileSync(outside,'outside')
  const cards:Interaction[]=[]
  const replies:unknown[]=[]
  const port=new Interactions({taskId:'t',executionId:'e',memberId:'m'}, card=>cards.push(card))
  const native={ id:'x', send(value:unknown){replies.push(value);return true}, abandon(){} }
  const options=[{kind:'allow_once',optionId:'once'},{kind:'allow_always',optionId:'forever'}]
  const call=(path:string)=>({kind:'edit',locations:[{path}]})
  const fallback={outcome:{outcome:'cancelled'}}
  const nested=join(root,'project','nested')
  mkdirSync(join(nested,'.git'),{recursive:true})
  writeFileSync(join(nested,'hidden.md'),'nested')
  symlinkSync(target,join(sub,'link.md'))
  for(const path of [outside,join(sub,'link.md'),join(nested,'hidden.md'),sub+'/../guide.md']){
    assert.equal(acpApproval(port,native,call(path),options,sub,fallback),fallback)
  }
  assert.equal(acpApproval(port,native,call(target),options.slice(1),sub,fallback),fallback)
  assert.equal(cards.length,0)
  assert.equal(acpApproval(port,native,call(target),options,sub,fallback),DEFERRED)
  const card=cards[0]!
  assert(card.kind==='approval')
  assert.match(card.scope,/Git worktree root.*guide.md.*outside member directory/)
  assert(!card.scope.includes(root))
  assert.equal(port.respond(card.interactionId,{kind:'approval',decision:'deny'}),'submitted')
  assert.equal(port.respond(card.interactionId,{kind:'approval',decision:'allow_once'}),'expired')
  assert.deepEqual(replies,[fallback])
})

test('Codex offers only scoped one-time file changes and refuses ambiguous targets',t=>{
  const root=mkdtempSync(join(tmpdir(),'file-approval-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const cwd=join(root,'work')
  mkdirSync(cwd)
  writeFileSync(join(cwd,'guide.md'),'original')
  symlinkSync(join(root,'uncreated.md'),join(cwd,'dangling.md'))
  const cards:Interaction[]=[]
  const replies:unknown[]=[]
  const port=new Interactions({taskId:'t',executionId:'e',memberId:'m'},card=>cards.push(card))
  const native={ id:1,send(value:unknown){replies.push(value);return true},abandon(){} }
  const files=['guide.md','new.md']
  const method='item/fileChange/requestApproval'
  for(const paths of [[],['.env'],['dangling.md'],['guide.md','../target.md'],['unknown/no.md']]){
    assert.deepEqual(codexApproval(port,native,{},method,cwd,paths),{decision:'decline'})
  }
  for(const settings of [{grantRoot:cwd},{proposedNetworkPolicyAmendments:[]},{environmentId:'x'}]){
    assert.deepEqual(codexApproval(port,native,settings,method,cwd,files),{decision:'decline'})
  }
  assert.equal(cards.length,0)
  assert.equal(codexApproval(port,native,{},method,cwd,files),DEFERRED)
  const card=cards[0]!
  assert(card.kind==='approval')
  assert.equal(card.scope,'File changes · guide.md, new.md')
  assert.equal(port.respond(card.interactionId,{kind:'approval',decision:'allow_once'}),'submitted')
  assert.equal(port.respond(card.interactionId,{kind:'approval',decision:'allow_once'}),'expired')
  assert.deepEqual(replies,[{decision:'accept'}])
})

test('simultaneous native requests settle independently and release bounded capacity without replay',()=>{
  const cards:Interaction[]=[]
  const sent:Array<[number|string,unknown]>=[]
  const port=new Interactions({taskId:'t',executionId:'e',memberId:'m'},card=>cards.push(card))
  const ask=(id:number|string)=>port.offer({id,send(value){sent.push([id,value]);return id!==2},abandon(){}},
    {kind:'approval',blocking:true,title:'Kimi',scope:'Read guide.md',options:['allow_once','deny']},
    answer=>answer.kind==='approval'?answer.decision:'fallback','fallback')
  for(const id of [1,'1',2,3,4,5,6,7])assert.equal(ask(id),DEFERRED)
  assert.equal(ask(8),'fallback')
  const [first,other,lost]=cards
  const allow={kind:'approval',decision:'allow_once'} as const
  assert.equal(port.respond(lost!.interactionId,allow),'unknown')
  assert.equal(port.respond(lost!.interactionId,allow),'expired')
  assert.equal(port.respond(other!.interactionId,allow),'submitted')
  port.resolve(1)
  assert.equal(port.respond(first!.interactionId,allow),'expired')
  assert.equal(ask(1),DEFERRED)
  const replacement=cards.at(-1)!
  assert.notEqual(replacement.interactionId,first!.interactionId)
  port.expire(true)
  assert.equal(port.respond(replacement.interactionId,allow),'expired')
  assert.equal(cards.filter(c=>c.interactionId===other!.interactionId).at(-1)?.state,'submitted')
  assert.deepEqual(sent.filter(([,value])=>value==='allow_once'),[[2,'allow_once'],['1','allow_once']])
  assert.equal(sent.filter(([,value])=>value==='fallback').length,6)
  port.resolve('1')
  port.expire()
  assert.equal(ask(9),'fallback')
  assert.equal(sent.length,8)
})
