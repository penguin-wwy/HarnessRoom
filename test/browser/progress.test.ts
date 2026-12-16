import test from 'node:test'
import assert from 'node:assert/strict'
import { progressText } from '../../browser/src/components/TaskProgress.js'
import { delivery } from './fakes.js'

test('the panel counts down only structured waits and a silent running task remains running',()=>{
  const live=delivery('t',{state:'running',executionId:'e',startedAt:1000,progress:{
    connection:'connected',freshness:'live',observedAt:1000,lastActivityAt:1000,
    activity:'retrying',retry:{observedAt:1000,attempt:3,nextRetryAt:31000},
  }})
  assert.match(progressText(live,13000),/18s/)
  assert.match(progressText(live,32000),/等待后端更新/)
  live.progress!.retry={observedAt:1000}
  assert.doesNotMatch(progressText(live,32000),/\d+s/)
  live.progress!.activity='generating'
  assert.match(progressText(live,6*3600*1000),/暂无新进展/)
  assert.equal(live.state,'running')
})

test('the client binds details to the selected execution and disposes the single presentation timer',async t=>{
  const { scripted, message }=await import('./fakes.js')
  const { click, run }=await import('./harness.js')
  const { mount }=await import('./mount.js')
  const { createStaticDirectory }=await import('../../browser/src/host/sources.js')
  const script=scripted()
  const state=script.host.getState.bind(script.host)
  script.host.getState=async room=>{
    const snapshot=await state(room)
    snapshot.capabilities={actions:['inspect']}
    snapshot.serverTime=1000
    return snapshot
  }
  const {page}=await mount({
    directory:createStaticDirectory([{id:'room-1',name:'Test',contextMode:'group',protocol:2}]),
    stream:script.host,inspect:async q=>{
      assert.equal(q.executionId,'e1')
      return {version:2,ok:true,detail:{...q,revision:1,attempts:[],attemptsOmitted:0,
        files:[{relativePath:'src/review.ts',change:'modify'}],
        progress:{freshness:'last_known',connection:'unknown',activity:'unknown',observedAt:1000,lastActivityAt:1000,
          tools:[{toolCallId:'tool-1',category:'read',state:'running'},{toolCallId:'tool-2',category:'write',state:'completed'}]}}}
    },
  })
  t.after(()=>page.unmount())
  await run(()=>{
    script.emit({type:'message',message:message('msg-1',1)})
    script.emit({type:'delivery',delivery:delivery('d1',{state:'running',executionId:'e1',startedAt:1000,progress:{
      connection:'connected',freshness:'live',activity:'retrying',observedAt:1000,lastActivityAt:1000,
      retry:{observedAt:1000,nextRetryAt:31000},
    }})})
  })
  assert.ok(page.container.textContent?.includes('后端正在重试'))
  assert.equal(page.intervals(),1)
  await click(page.container.querySelector('[data-action=inspect]')!)
  assert.match(page.container.textContent??'',/src\/review.ts/)
  await run(()=>script.emit({type:'delivery',delivery:delivery('d1',{state:'cancelled',executionId:'e1'})}))
  assert.equal(page.intervals(),0)
  const history=page.container.querySelector('.sqr-inspection')?.textContent??''
  assert.match(history,/读取 · 未收到结束状态/)
  assert.match(history,/已完成 · tool-2/)
  assert.doesNotMatch(history,/进行中|连接状态未知/)
})
