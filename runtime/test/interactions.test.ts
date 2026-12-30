import { strict as assert } from 'node:assert'
import { setImmediate as tick, setTimeout as delay } from 'node:timers/promises'
import { mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createRuntime, type Interaction, type RoomCaller } from '../src/index.js'
import { acpApproval, acpRejection, codexApproval } from '../src/agent/protocol/prompts.js'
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

test('Antigravity verifies and names both sides of a workspace directory link before a single read', {
  skip: process.platform === 'win32',
}, t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-approval-'))
  const home = join(root, 'home')
  const cwd = join(home, 'workspace')
  mkdirSync(cwd, { recursive: true })
  const previous = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    rmSync(root, { recursive: true, force: true })
  })
  const docs = join(cwd, 'docs')
  const notes = join(home, 'notes')
  mkdirSync(notes)
  symlinkSync(notes, docs)
  const path = join(docs, 'guide.md')
  const other = join(root, 'elsewhere.md')
  const link = join(docs, 'link.md')
  const hidden = join(docs, '.env')
  const key = join(docs, 'signing.pem')
  const sensitive = join(docs, 'secrets.md')
  for (const file of [path, other, hidden, key, sensitive]) writeFileSync(file, 'example')
  symlinkSync(path, link)
  symlinkSync(root, join(cwd, 'outside'))
  symlinkSync(notes, join(cwd, '.hidden'))
  const options = [{ kind: 'allow_once', optionId: 'yes' }, { kind: 'reject_once', optionId: 'no' }]
  const fallback = acpRejection(options)
  assert.deepEqual(fallback, { outcome: { outcome: 'selected', optionId: 'no' } })
  const cards: Interaction[] = []
  const replies: unknown[] = []
  const port = new Interactions({ taskId: 't', executionId: 'e', memberId: 'm' }, card => cards.push(card))
  const native = { id: 1, send(value: unknown) { replies.push(value); return true }, abandon() {} }
  const read = (path: string) => ({ kind: 'read', name: 'read_file', title: 'PRIVATE_TITLE',
    rawInput: { Path: path }, args: { Path: path }, locations: [{ path }] })
  const offer = (call: Record<string, unknown>) => acpApproval(port, native, call, options, cwd, fallback, 'agy')
  const valid = { ...read(path), locations: [{ path: realpathSync(path) }] }
  for (const target of [docs, join(docs, 'missing.md'), docs + '/../guide.md']) assert.equal(offer(read(target)), fallback)
  for (const override of [{ kind: 'edit' }, { name: 'run_command' }, { rawInput: { Path: other } },
    { args: { Path: other } }, { rawInput: { Path: path, CommandLine: 'unsafe' } },
    { locations: [{ path }, { path: other }] }, { locations: [{ path: 'guide.md' }] }]) {
    assert.equal(offer({ ...valid, ...override }), fallback)
  }
  assert.equal(acpApproval(port, native, valid, options, cwd, fallback, 'kimi'), fallback)
  assert.equal(cards.length, 0)
  // AGY asks before accessing targets outside the member directory too.
  // Only paths, never file contents, are shown to the reviewer.
  for (const target of [other, link, hidden, key, sensitive, join(notes, 'guide.md'),
    join(cwd, 'outside', 'elsewhere.md'), join(cwd, '.hidden', 'guide.md')]) {
    assert.equal(offer(read(target)), DEFERRED)
    const card = cards.at(-1)!
    assert.ok(card.kind === 'approval')
    assert.ok(card.scope.includes(target.split('/').at(-1)!))
    assert.doesNotMatch(card.scope, /example|PRIVATE_TITLE/)
    assert.equal(port.respond(card.interactionId, { kind: 'approval', decision: 'deny' }), 'submitted')
    assert.deepEqual(replies.pop(), fallback)
    port.resolve(native.id)
  }
  assert.equal(offer({ ...valid, name: 'edit_file', kind: 'edit', rawInput: { Path: path, Edits: ['PRIVATE_EDIT'] } }), DEFERRED)
  const edit = cards.at(-1)!
  assert.ok(edit.kind === 'approval')
  assert.equal(edit.scope, 'Edit via directory link · docs/guide.md → ~/notes/guide.md')
  assert.equal(port.respond(edit.interactionId, { kind: 'approval', decision: 'allow_once' }), 'submitted')
  assert.deepEqual(replies.pop(), { outcome: { outcome: 'selected', optionId: 'yes' } })
  port.resolve(native.id)
  // AGY sends the resolved path for live requests, and the lexical path on replay.
  for (const [request, changed] of [[read(path), false], [valid, false], [valid, true]] as const) {
    assert.equal(offer(request), DEFERRED)
    const card = cards.at(-1)!
    assert.ok(card.kind === 'approval')
    assert.equal(card.scope, 'Read via directory link · docs/guide.md → ~/notes/guide.md')
    assert.ok(!JSON.stringify(card).includes(root))
    assert.ok(!JSON.stringify(card).includes('PRIVATE_TITLE'))
    if (changed) {
      const replacement = join(home, 'replacement')
      mkdirSync(replacement)
      writeFileSync(join(replacement, 'guide.md'), 'different file')
      rmSync(docs)
      symlinkSync(replacement, docs)
    }
    assert.equal(port.respond(card.interactionId, { kind: 'approval', decision: 'allow_once' }), 'submitted')
    port.resolve(native.id)
  }
  const grant = { outcome: { outcome: 'selected', optionId: 'yes' } }
  assert.deepEqual(replies, [grant, grant, fallback])
})

test('a missing or ambiguous ACP rejection option cannot select a grant', () => {
  const reject = { kind: 'reject_once', optionId: 'shared' }
  for (const options of [[], [reject, reject], [reject, { kind: 'allow_once', optionId: 'shared' }],
    [{ kind: 'reject_always', optionId: 'forever' }]]) {
    assert.deepEqual(acpRejection(options), { outcome: { outcome: 'cancelled' } })
  }
})

test('AGY approval covers command, file creation and other tools without exposing unrelated fields', t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'agy-tools-')))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const cards: Interaction[] = []
  const answers: unknown[] = []
  const port = new Interactions({ taskId: 't', executionId: 'e', memberId: 'm' }, card => cards.push(card))
  const options = [{ kind: 'allow_always', optionId: 'persistent' }, { kind: 'allow_once', optionId: 'once' },
    { kind: 'reject_once', optionId: 'denied' }]
  const refusal = acpRejection(options)
  const native = { id: 7, send(value: unknown) { answers.push(value); return true }, abandon() {} }
  const offer = (call: Record<string, unknown>, product: 'agy' | 'kimi' = 'agy', choices = options) =>
    acpApproval(port, native, call, choices, cwd, refusal, product)
  const command = 'echo "line 1"\nscp "file name.md" demo:/tmp/test && ssh demo "sha256sum /tmp/test"'
  const run = { kind: 'execute', name: 'run_command', rawInput: { CommandLine: command, Cwd: 'docs' } }
  assert.equal(offer(run, 'kimi'), refusal)
  for (const choices of [options.slice(0, 1), [...options, options[1]!], [...options, { kind: 'reject_once', optionId: 'once' }]]) {
    assert.equal(offer(run, 'agy', choices), refusal)
  }
  for (const call of [
    { ...run, args: { CommandLine: 'something else' } }, { ...run, args: { Cwd: 'different' } },
    { ...run, kind: 'edit' }, { ...run, rawInput: { CommandLine: 'curl -H "Authorization: Bearer PRIVATE_KEY"' } },
    { ...run, rawInput: { CommandLine: 'echo ok\u202econfusing' } },
    { ...run, rawInput: { CommandLine: 'x'.repeat(66_000) } },
  ]) assert.equal(offer(call), refusal)
  assert.equal(cards.length, 0)
  const review = (call: Record<string, unknown>) => {
    const before = answers.length
    assert.equal(offer(call), DEFERRED)
    const card = cards.at(-1)!
    assert.equal(card.kind, 'approval')
    assert.deepEqual(card.options, ['allow_once', 'deny'])
    assert.doesNotMatch(JSON.stringify(card), /PRIVATE_|persistent/)
    assert.equal(answers.length, before)
    return card
  }
  const allow = (card: Interaction) => {
    assert.equal(port.respond(card.interactionId, { kind: 'approval', decision: 'allow_once' }), 'submitted')
    port.resolve(native.id)
    return answers.at(-1)
  }
  const grant = { outcome: { outcome: 'selected', optionId: 'once' } }
  const card = review(run)
  assert.equal(card.scope, 'Run command · ' + join(cwd, 'docs') + '\n' + command)
  assert.deepEqual(allow(card), grant)
  const other = review({ kind: 'other', name: 'custom_tool', rawInput: {
    query: 'what to look up', options: { api_key: 'PRIVATE_KEY' }, headers: { auth: 'PRIVATE_AUTH' },
    sessionId: 'PRIVATE_SESSION', toolSummary: 'PRIVATE_TITLE', body: 'PRIVATE_BODY',
  } })
  assert.match(other.scope, /custom_tool/)
  assert.match(other.scope, /what to look up/)
  assert.match(other.scope, /\[redacted\]/)
  assert.deepEqual(allow(other), grant)
  const create = review({ name: 'write_file', args: { Path: 'new.md', Content: 'PRIVATE_FILE_BODY' } })
  assert.match(create.scope, /new.md/)
  writeFileSync(join(cwd, 'new.md'), 'another application created this')
  assert.deepEqual(allow(create), refusal)
})
