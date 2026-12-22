import test from 'node:test'
import { uuidV4, withoutRandomUUID } from './request-id.js'
import assert from 'node:assert/strict'
import type { ContinueQueue, Member } from '../../contracts/room-ui/v2.js'
import { click, doubleClick, run } from './harness.js'
import { mount } from './mount.js'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import { delivery, message, member, scripted } from './fakes.js'

test('queue review is explicit, scoped to the displayed revision, and can release only the head',async t=>{
  withoutRandomUUID(t)
  const host=scripted()
  const saved=host.host.getState.bind(host.host)
  host.host.getState=async room=>{
    const state=await saved(room)
    state.capabilities={actions:[],continueQueue:true}
    return state
  }
  const sent:ContinueQueue[]=[]
  const {page}=await mount({
    directory:createStaticDirectory([{id:'room-1',name:'work',protocol:2,contextMode:'direct'}]),
    stream:host.host,
    async continueQueue(input){
      sent.push(input)
      return {ok:true,version:2,requestId:input.requestId,accepted:true}
    },
  })
  t.after(()=>page.unmount())
  const row=(revision:number,canContinue=true):Member=>member('m1',{handle:'kimi',control:{
    revision,queued:2,interruptedTaskId:null,inProgress:null,allowedActions:[],
    recovery:{taskIds:['d1','d2'],canContinue,workspace:'member'},
  }})
  await run(()=>{
    host.emit({type:'message',message:message('msg-1',1,{segments:[
      {id:'msg-1-s1',groupId:'msg-1-g1',to:['m1'],labels:['@kimi'],recipients:['m1'],text:'selected content' + 'x'.repeat(200) + 'end-of-input'},
      {id:'private',groupId:'other',to:['m2'],labels:['@codex'],recipients:['m2'],text:'other content'},
    ]})})
    host.emit({type:'delivery',delivery:delivery('d1')})
    host.emit({type:'delivery',delivery:delivery('d2')})
    host.emit({type:'member',member:row(1,false)})
  })
  const btn=(name:string)=>page.container.querySelector<HTMLButtonElement>('[data-action="'+name+'"]')
  assert.equal(sent.length,0)
  await click(btn('review-queue')!)
  assert(!btn('continue-all'))
  await run(()=>host.emit({type:'member',member:row(2)}))
  assert(!btn('continue-first'))
  await click(btn('review-queue')!)
  const text=page.container.querySelector('.sqr-queue-review')!.textContent!
  assert.match(text,/selected content/)
  assert.match(text,/end-of-input/)
  assert.match(text,/使用成员指定的工作目录/)
  assert.doesNotMatch(text,/other content/)
  await run(()=>host.emit({type:'delivery',delivery:delivery('d2',{messageId:'missing'})}))
  assert(!btn('continue-all'))
  assert.match(page.container.querySelector('.sqr-queue-review')!.textContent!,/未能核对完整任务/)
  await run(()=>host.emit({type:'delivery',delivery:delivery('d2')}))
  await run(()=>host.emit({type:'member',member:row(3)}))
  assert(!btn('continue-first'))
  await click(btn('review-queue')!)
  await doubleClick(btn('continue-first')!)
  assert.equal(sent.length,1)
  assert.match(sent[0]!.requestId, uuidV4)
  assert.deepEqual(sent[0]?.taskIds,['d1'])
  assert.equal(sent[0]?.expectedRevision,3)
  assert.equal(sent[0]?.streamId,'s1')
})
