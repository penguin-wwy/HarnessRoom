import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { observe, progressOf } from '../src/agent/observation.js'
import { backendRetry, fileInfo, tokenUsage, toolInfo } from '../src/agent/protocol/telemetry.js'
import { createRuntime, type AgentEvent, type DispatchResult, type ExecutionSnapshot } from '../src/index.js'

test('activity, retry timing and bounded cumulative observations are independent of heartbeat', () => {
  const s: ExecutionSnapshot = { taskId:'t', executionId:'e', memberId:'m', sequence:1, status:'running',
    activity:'initializing', startedAt:1, lastActivityAt:1, preview:'' }
  assert.deepEqual(backendRetry({ message:'try again in 30s' }, 5), { observedAt:5 })
  const retry=backendRetry({ attempt:3, retryAfterMs:30000, reason:'rate_limited', private:'PRIVATE' },100)
  observe(s,{name:'activity.changed',activity:'retrying',retry},100)
  assert.equal(progressOf(s,'connected',true).retry?.nextRetryAt,30100)
  assert.equal(progressOf(s,'unresponsive',true).lastActivityAt,100)
  assert.equal(progressOf(s,'unresponsive',true).freshness,'last_known')
  observe(s,{name:'activity.changed',activity:'generating'},110)
  assert.equal(s.retry,undefined)
  for (const [id,state] of [['a','running'],['b','running'],['b','completed'],['a','failed']] as const) {
    observe(s,{name:'tool.changed',tool:toolInfo(id,'commandExecution',state)!},140)
  }
  assert.deepEqual(s.tools?.map(row=>row.state),['failed','completed'])
  for (let i=0;i<20;i++) observe(s,{name:'tool.changed',tool:toolInfo('secret'+i,'edit','completed')!},150)
  assert.equal(s.tools?.length,16)
  assert.equal(s.toolsOmitted,6)
  for (let i=0;i<3;i++) observe(s,{name:'usage.updated',usage:tokenUsage({inputTokens:10,outputTokens:0},'session')!},160)
  assert.equal(s.usage?.input,10)
  assert.equal(s.usage?.output,0)
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE|secret/)
})

test('file summaries omit unknown paths, patches, environment files and links outside the workspace', t => {
  const root=mkdtempSync(join(tmpdir(),'file-observation-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  writeFileSync(join(root,'sample.txt'),'hi')
  writeFileSync(join(root,'.env'),'hidden')
  const item={kind:{type:'update'},path:'sample.txt',diff:'PRIVATE',added:1}
  const safe=fileInfo(root,item)
  assert.equal(safe?.relativePath,'sample.txt')
  assert.doesNotMatch(JSON.stringify(safe),/PRIVATE/)
  for(const name of ['.env','../sample.txt','missing'])assert.equal(fileInfo(root,{...item,path:name}),undefined)
  if(process.platform!=='win32'){
    symlinkSync(process.execPath,join(root,'external'))
    assert.equal(fileInfo(root,{...item,path:'external'}),undefined)
  }
})

test('authorized inspection never starts a queued task or publishes a prompt and stale reads fail', async t => {
  let publish: (e:AgentEvent)=>void = () => {}
  let finish: (d:DispatchResult)=>void = () => {}
  let release: ()=>void = () => {}
  let reads=0
  const rt=createRuntime({ nativeFactory:spec=>({
    memberId:spec.memberId,status:'running', usesSessionInstructions:true,
    async connect(){}, async disconnect(){}, async reconnect(){}, async reset(){},
    async recover(){return false},async cancel(){return true},async ack(){},async dispose(){finish({status:'cancelled'})},
    subscribe(fn){publish=fn;return ()=>{}},
    async snapshot(){ reads++;await new Promise<void>(r=>{release=r});return null },
    async execute(request){
      publish({name:'activity.changed',activity:'retrying',memberId:spec.memberId,sequence:1,taskId:request.taskId,
        executionId:request.executionId,retry:{observedAt:123,nextRetryAt:30123}})
      return new Promise<DispatchResult>(r=>{finish=r})
    },
  })})
  t.after(()=>rt.dispose())
  const service=rt.rooms.create({name:'Inspect',cwd:process.cwd(),members:[{kind:'dsh',handle:'a'}]})
  const user={kind:'human',permissions:['read']} as const
  await service.send('@a PRIVATE')
  await service.send('@a second')
  const s=await service.getState(service.id)
  const [active,queued]=s.deliveries
  const target={room:service.id,streamId:s.streamId,taskId:queued!.id,executionId:null}
  assert.equal(active?.progress?.retry?.nextRetryAt,30123)
  assert.equal((await rt.application.inspectTask(user,target)).attempts.length,0)
  assert.equal(reads,0)
  await assert.rejects(rt.application.inspectTask({kind:'unknown'},target),/forbidden/)
  await service.cancel(queued!.id)
  const current={...target,taskId:active!.id,executionId:active!.executionId}
  const held=rt.application.inspectTask(user,current)
  finish({status:'failed',code:'backend_failure'})
  await service.waitForIdle()
  release()
  await assert.rejects(held,/stale-execution/)
  const detail=await rt.application.inspectTask(user,current)
  assert.equal(detail.attempts.length,1)
  assert.doesNotMatch(JSON.stringify(detail),/PRIVATE|preview|sessionId/)
})
