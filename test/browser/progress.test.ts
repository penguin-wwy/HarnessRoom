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

test('Native receipts distinguish ownership from model errors and show earlier failure stages after retry', async t => {
  const { scripted, message } = await import('./fakes.js')
  const { click, run } = await import('./harness.js')
  const { mount } = await import('./mount.js')
  const { createStaticDirectory } = await import('../../browser/src/host/sources.js')
  const script = scripted()
  const state = script.host.getState.bind(script.host)
  script.host.getState = async room => ({
    ...await state(room), capabilities: { actions: ['inspect'] },
  })
  const conflict = { stage: 'session-write-owner', reason: 'writer-active' } as const
  const { page } = await mount({
    directory: createStaticDirectory([{ id: 'room-1', name: 'Test', contextMode: 'group', protocol: 2 }]),
    stream: script.host,
    inspect: async input => ({ version: 2, ok: true, detail: {
      ...input, revision: 1, attemptsOmitted: 0, attempts: [
        { executionId: 'first', startedAt: 1, completedAt: 147, outcome: 'failed', error: 'session_busy', nativeFailure: conflict },
        { executionId: 'second', startedAt: 153, completedAt: 192, outcome: 'completed', error: null },
      ],
    } }),
  })
  t.after(() => page.unmount())
  const root = page.container
  const receipt = () => root.querySelector('.sqr-receipt')!.textContent!
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'failed', executionId: 'first',
      error: 'session_busy', nativeFailure: conflict }) })
  })
  assert.match(receipt(), /本轮未发送.*session-write-owner.*释放.*重试/)
  assert.doesNotMatch(receipt(), /模型|Provider|backend_failure/)
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'failed', error: 'resume_failed',
    nativeFailure: { stage: 'session-open', reason: 'session-missing' } }) }))
  assert.match(receipt(), /session-open.*找不到原会话.*重置成员/)
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'failed', error: 'unsupported',
    nativeFailure: { stage: 'model-select', reason: 'selection-mismatch' } }) }))
  assert.match(receipt(), /model-select.*模型设置.*推理强度/)
  assert.doesNotMatch(receipt(), /大小写|写入端/)
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'replied', executionId: 'second' }) }))
  assert.equal(root.querySelector('.sqr-native-failure'), null)
  await click(root.querySelector('[data-action=inspect]')!)
  assert.match(root.querySelector('.sqr-inspection')!.textContent!, /first.*146 ms.*session-write-owner.*second.*39 ms/)
})
