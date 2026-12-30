import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assembleRoomPlugin, mountRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import type { Member, Room, Snapshot } from '../../contracts/room-ui/v2.js'
import { fakeContext, workerEntry } from './fakes.js'
import { clientFor, mountHost } from './mount.js'

test('SQLite plugin startup, busy load, unload, and reopen preserve an offline room', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dsh-sqlite-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const first = fakeContext()
  const plugin = await mountRoomPlugin({ctx:first.ctx, config:{dataDir,storage:'sqlite'},entry:workerEntry})
  const request = clientFor(first)
  let saved: Snapshot
  try {
    const busy = fakeContext()
    await assert.rejects(mountRoomPlugin({ctx:busy.ctx,config:{dataDir}}),/writer-busy/)
    assert.equal(busy.routes.length + busy.tools.length,0)
    const created = await request('POST','/v2/room',{ name:'one' })
    const room = (created.payload.room as Room).id
    const added = await request('POST','/v2/member',{room,name:'review',kind:'kimi',model:'stress'})
    const member = added.payload.member as Member
    const input={room,segments:[{to:[member.id],text:'check'}],requestId:'initial-send'}
    const sent=await request('POST','/v2/say',input)
    assert.equal(sent.status,200)
    assert.equal(sent.payload.requestId,input.requestId)
    assert.deepEqual((await request('POST','/v2/say',input)).payload,sent.payload)
    assert.equal((await request('POST','/v2/say',{...input,segments:[{to:[member.id],text:'other'}]})).status,409)
    const path='/v2/send-receipt?room='+room+'&requestId=initial-send'
    assert.equal((await request('GET',path,undefined,undefined,null)).status,401)
    assert.equal((await request('GET',path+'&requestId=forged')).status,400)
    await plugin.runtime.rooms.open(room).waitForIdle()
    saved = (await request('GET','/v2/state?room='+room)).payload as unknown as Snapshot
    assert.equal(saved.room.cwd, process.cwd())
    assert.equal(saved.messages.length,2)
    assert.equal(saved.capabilities?.sendReceipts,true)
    assert(!existsSync(join(dataDir,'runtime-v2.json')))
  } finally { await plugin.dispose() }
  const next = fakeContext()
  const restored = assembleRoomPlugin({ctx:next.ctx,config:{dataDir},entry:workerEntry})
  try {
    const read = clientFor(next)
    const result = await read('GET','/v2/state?room='+saved.room.id)
    assert.equal(result.status,200)
    assert.deepEqual(result.payload.messages,saved.messages)
    assert.equal((result.payload.room as Room).cwd, saved.room.cwd)
    assert.equal(restored.runtime.rooms.modelScope(saved.room.id, saved.members[0]!.id).cwd, saved.room.cwd)
    const checked=await read('GET','/v2/send-receipt?room='+saved.room.id+'&requestId=initial-send')
    assert.deepEqual(checked.payload,{ok:true,version:2,requestId:'initial-send',known:true,
      messageId:saved.messages[0]?.id,seq:1})
    assert.notEqual(result.payload.streamId,saved.streamId)
    assert.deepEqual(restored.runtime.servers(),[])
  } finally { await restored.dispose() }
  assert.equal(first.routes.length+next.routes.length,0)
  assert.equal(first.tools.length+next.tools.length,0)
})

test('reopening a room preserves inherited and overridden directories and both native sessions', async t => {
  const { dir, plugin, request, fake } = await mountHost(t)
  const { rooms, adapters } = plugin.runtime
  const project = join(dir, 'project A')
  const docs = join(dir, 'docs')
  mkdirSync(project)
  mkdirSync(docs)
  const created = await request('POST', '/v2/room', { name: 'Project', cwd: project })
  const { id: room } = created.payload.room as Room
  const add = async (name: string, cwd?: string) => {
    const result = await request('POST', '/v2/member', { room, name, kind: 'dsh', cwd })
    assert.equal(result.status, 200)
    return (result.payload.member as Member).id
  }
  const dev = await add('dev')
  const writer = await add('writer', docs)
  const sessions = () => [adapters.get(dev).sessionId, adapters.get(writer).sessionId]
  const first = rooms.open(room)
  await first.send('@dev @writer first')
  await first.waitForIdle()
  const original = sessions()
  assert.ok(original.every(Boolean))
  await rooms.close(room)

  const reopened = rooms.open(room)
  assert.equal((await reopened.getState(room)).room.cwd, project)
  assert.equal(rooms.modelScope(room, dev).cwd, project)
  assert.equal(rooms.modelScope(room, writer).cwd, docs)
  assert.equal(rooms.modelScope(room, await add('review')).cwd, project)
  await reopened.send('@dev @writer continue')
  await reopened.waitForIdle()
  assert.deepEqual(sessions(), original)
  assert.equal(fake.dsh.creates, 2)
  assert.equal(fake.dsh.resumes, 2)
  assert.equal(fake.dsh.followups, 4)
})

test('unloading during SQLite startup does not leak the writer',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'dsh-startup-'))
  t.after(()=>rmSync(dataDir,{recursive:true,force:true}))
  const config={dataDir,storage:'sqlite' as const}
  await assembleRoomPlugin({ctx:fakeContext().ctx,config}).dispose()
  const next=await mountRoomPlugin({ctx:fakeContext().ctx,config})
  await next.dispose()
})

test('only a verified owner can release the restored prefix and the same command remains idempotent',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'dsh-queue-'))
  t.after(()=>rmSync(dataDir,{recursive:true,force:true}))
  const first=await mountRoomPlugin({ctx:fakeContext().ctx,config:{dataDir,storage:'sqlite'},entry:workerEntry})
  const room=first.runtime.rooms.create({name:'Review',cwd:dataDir,members:[{kind:'kimi',handle:'a',model:'stress'}]})
  const memberId=room.getSessions()[0]!.memberId
  await room.control(memberId,'disconnect')
  await room.send('@a one')
  await room.send('@a two')
  await first.dispose()
  const fake=fakeContext()
  const host=await mountRoomPlugin({ctx:fake.ctx,config:{dataDir},entry:workerEntry})
  const call=clientFor(fake)
  try {
    const get=async()=>(await call('GET','/v2/state?room='+room.id)).payload as unknown as Snapshot
    const state=await get()
    const control=state.members[0]!.control!
    assert(state.capabilities?.continueQueue)
    assert(control.recovery?.canContinue)
    assert.equal(state.deliveries[0]?.control?.waitReason,'review-queue')
    assert.equal(host.runtime.servers().length,0)
    const input={memberId,room:room.id,streamId:state.streamId,requestId:'continue',expectedRevision:control.revision,
      taskIds:control.recovery.taskIds.slice(0,1)}
    const path='/v2/member/continue'
    assert.equal((await call('POST',path,input,undefined,null)).status,401)
    assert.equal((await call('POST',path,{...input,streamId:'old'})).status,409)
    assert.equal((await call('POST',path,input)).status,200)
    assert.equal((await call('POST',path,input)).status,200)
    await host.runtime.rooms.open(room.id).waitForIdle()
    const final=await get()
    assert.deepEqual(final.deliveries.map(d=>d.state),['replied','accepted'])
    assert.equal(final.messages.length,3)
  }finally{await host.dispose()}
})

test('archive HTTP checks identity before reading, accepts only public filters and never opens a room',async t=>{
  const dataDir=mkdtempSync(join(tmpdir(),'dsh-archives-'))
  t.after(()=>rmSync(dataDir,{recursive:true,force:true}))
  const first=await mountRoomPlugin({ctx:fakeContext().ctx,config:{dataDir,storage:'sqlite'},entry:workerEntry})
  const room=first.runtime.rooms.create({name:'Example',cwd:dataDir,members:[{kind:'kimi',handle:'a',model:'stress'}]})
  const id=room.getSessions()[0]!.memberId
  await room.send('@a hello')
  await room.waitForIdle()
  await first.runtime.rooms.archive(room.id)
  await first.dispose()
  const fake=fakeContext()
  const next=await mountRoomPlugin({ctx:fake.ctx,config:{dataDir},entry:workerEntry})
  t.after(()=>next.dispose())
  const read=clientFor(fake)
  const path='/v2/timeline?room='+room.id
  assert.equal((await read('GET',path,undefined,undefined,null)).status,401)
  assert.equal((await read('GET','/v2/archives',undefined,undefined,{principal:{kind:'agent'},signal:new AbortController().signal})).status,403)
  assert.equal((await read('GET',path+'&sessionId=forged')).status,400)
  assert.equal((await read('GET',path+'&room='+room.id)).status,400)
  assert.equal((await read('GET',path+'&rootMessageId=x&taskId=t')).status,400)
  assert.equal((await read('GET',path+'&page=x')).status,409)
  const archives=await read('GET','/v2/archives')
  assert.equal((archives.payload.rooms as {id:string}[])[0]?.id,room.id)
  const data=(await read('GET',path+'&view=messages')).payload
  assert.equal((data.items as unknown[]).length,2)
  assert.doesNotMatch(JSON.stringify([archives.payload,data]),/cwd|sessionId|private_ref|bindingKey|serverGeneration|PRIVATE/)
  assert.equal((await read('GET','/v2/state?room='+room.id)).status,404)
  assert.throws(()=>next.runtime.adapters.get(id),/Unknown member/)
  assert.deepEqual(next.runtime.servers(),[])
  assert.equal(fake.dsh.creates,0)
})

test('a POST sent during default startup is read once and authorizes only after initialization', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dsh-first-post-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir } })
  const call = clientFor(fake)
  try {
    const controller = new AbortController()
    const revoked = call('POST', '/v2/room', { name: 'denied' }, undefined, {
      principal: { kind: 'owner' }, signal: controller.signal,
    })
    const created = call('POST', '/v2/room', { name: 'first' })
    controller.abort()
    assert.equal((await revoked).status, 401)
    assert.equal((await created).status, 200)
    assert.equal(plugin.runtime.storage, 'sqlite')
    assert.deepEqual(plugin.runtime.rooms.list().map(r => r.name), ['first'])
    assert.deepEqual(plugin.runtime.servers(), [])
    assert.equal(fake.dsh.creates, 0)
  } finally { await plugin.dispose() }
})

test('a second host reports a safe actionable error without leaking the directory', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'PRIVATE-writer-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const primary = await mountRoomPlugin({ ctx: fakeContext().ctx, config: { dataDir } })
  const fake = fakeContext()
  const other = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir } })
  try {
    const request = clientFor(fake)
    const result = await request('GET', '/v2/rooms')
    assert.equal(result.status, 503)
    assert.equal(result.payload.code, 'writer-busy')
    assert.doesNotMatch(JSON.stringify(result.payload), /PRIVATE|sqlite|\/tmp/)
    assert.equal((await request('GET', '/v2/rooms', undefined, undefined, null)).status, 401)
    assert.deepEqual(primary.runtime.rooms.list(), [])
    assert.deepEqual(other.runtime.servers(), [])
  } finally {
    await other.dispose()
    await primary.dispose()
  }
})
