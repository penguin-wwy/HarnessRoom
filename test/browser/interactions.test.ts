import { click, doubleClick, run, setValue } from './harness.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { uuidV4, withoutRandomUUID } from './request-id.js'
import { mount } from './mount.js'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import type { Interaction, ResponseInput } from '../../contracts/room-ui/v2.js'
import { delivery, message, scripted } from './fakes.js'

test('the mounted client responds once to the right card, leaves chat alone and clears a superseded answer',async t=>{
  withoutRandomUUID(t)
  const script=scripted()
  const state=script.host.getState.bind(script.host)
  script.host.getState=async room=>{
    const snapshot=await state(room)
    snapshot.capabilities={actions:['respond']}
    return snapshot
  }
  const log:ResponseInput[]=[]
  const {page}=await mount({
    directory:createStaticDirectory([{id:'room-1',name:'Test',contextMode:'group',protocol:2}]),
    stream:script.host,
    async respond(input){
      log.push(structuredClone(input))
      return {version:2,ok:true,requestId:input.requestId,accepted:true}
    },
  })
  t.after(()=>page.unmount())
  const ref={taskId:'task',executionId:'e1',memberId:'m1',state:'pending',revision:0,openedAt:1,
    title:'test',blocking:true,allowedActions:['respond'] as 'respond'[]} as const
  const approval:Interaction={...ref,kind:'approval',interactionId:'approve',scope:'Read via directory link · docs/guide.md → ~/notes/guide.md',options:['allow_once','deny']}
  const question:Interaction={...ref,kind:'input',interactionId:'ask',questions:[
    {format:'choice',questionId:'q1',prompt:'Test priority',options:[{label:'First',id:'one'},{label:'Second',id:'two'}]},
    {format:'text',questionId:'q2',prompt:'Note',maxLength:30},
  ]}
  const send=(cards:Interaction[])=>script.emit({type:'delivery',delivery:delivery('task',{state:'running',
    memberId:'m1',executionId:'e1',interactions:cards})})
  await run(()=>{
    script.emit({type:'message',message:message('msg-1',1)})
    send([approval,question,{...approval,interactionId:'old',executionId:'e0'}])
  })
  const root=page.container
  assert.equal(root.querySelectorAll('.sqr-interaction').length,2)
  assert.ok(root.querySelector('[data-interaction="approve"]')?.textContent?.includes('通过目录链接读取文件 · docs/guide.md → ~/notes/guide.md'))
  await doubleClick(root.querySelector('[data-action="allow_once"]')!)
  assert.equal(log.length,1)
  assert.match(log[0]!.requestId, uuidV4)
  assert.equal(log[0]?.interactionId,'approve')
  assert.equal(log[0]?.executionId,'e1')
  assert.equal(root.querySelector('[data-action=deny]'),null)
  await run(()=>send([{...approval,state:'resolved',revision:3,allowedActions:[]},question]))
  const q=root.querySelector('[data-interaction="ask"]')!
  const submit=q.querySelector<HTMLButtonElement>('[data-action=answer]')!
  assert.ok(submit.disabled)
  await setValue(q.querySelector('select')!,'two')
  await setValue(q.querySelector('textarea')!,'@all literal')
  assert.equal(submit.disabled,false)
  await click(submit)
  const answer=log[1]!
  assert.ok(answer.kind==='input')
  assert.deepEqual(answer.answers,[{questionId:'q1',optionId:'two'},{questionId:'q2',text:'@all literal'}])
  assert.equal(script.sent.length,0)
  const command = 'scp docs/notes.md demo:/tmp/notes.md && ssh demo "sha256sum /tmp/notes.md"\n' +
    'echo "<script>not html</script>" # ' + 'x'.repeat(600)
  await run(()=>send([{...approval,interactionId:'command',scope:'Run command · /tmp/my work\n'+command}]))
  const review=root.querySelector('[data-interaction="command"]')!
  assert.match(review.textContent!,/工作目录 · \/tmp\/my work/)
  assert.equal(review.querySelector('.sqr-command-text')?.textContent,command)
  assert.equal(review.querySelector('script'),null)
  await doubleClick(review.querySelector('[data-action=deny]')!)
  assert.equal(log.length,3)
  assert.equal(log.at(-1)?.interactionId,'command')
  assert.ok(log[2]?.kind==='approval' && log[2].decision==='deny')
  assert.doesNotMatch(JSON.stringify(log),/demo:|my work/)
  assert.equal(script.sent.length,0)
  await run(()=>script.emit({type:'delivery',delivery:delivery('task',{state:'cancelled',executionId:'e1'})}))
  assert.equal(root.querySelector('.sqr-interaction'),null)
  assert.doesNotMatch(root.textContent??'',/@all literal/)
})

test('offline panel mock keeps a prompt blocked until answered and never appends the decision to chat',async()=>{
  const {createMockPanelHost}=await import('../../contracts/room-ui/mock-panel.js')
  const host=createMockPanelHost({empty:true})
  const room=(await host.createRoom({name:'Demo'})).room.id
  const {member}=await host.addMember({room,name:'a',kind:'kimi',permission:'ask'})
  await host.say({room,segments:[{to:[member.id],text:'check'}]})
  assert.ok(host.advance())
  const snapshot=await host.getState(room)
  const card=snapshot.deliveries[0]!.interactions![0]!
  assert.equal(host.advance(),false)
  await host.respond!({room,requestId:'yes',streamId:snapshot.streamId!,memberId:member.id,
    interactionId:card.interactionId,taskId:card.taskId,executionId:card.executionId,kind:'approval',
    decision:'allow_once',expectedRevision:card.revision})
  while(host.advance()) { /* finish */ }
  const after=await host.getState(room)
  assert.equal(after.messages.length,2)
  assert.equal(after.deliveries[0]?.interactions,undefined)
})
