import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { databaseName } from '../src/storage/files.js'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocketServer, WebSocket } from 'ws'
import { createRuntime, RoomService, type AgentAdapter, type AgentEvent } from '../src/index.js'
import { codexProvider } from '../src/agent/protocol/codex.js'
import { fields } from '../src/agent/transport/json-rpc.js'

const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const bounds = { timeout: 10_000, skip: process.platform === 'win32' }

async function until(check: () => boolean) {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await delay(10)
  }
  assert.fail('Expected daemon state was not reached')
}

async function setup(t: TestContext, testPermissions = false, interactive = false, serveCatalog = false) {
  // The full app-server-control path must fit Darwin's 104-byte Unix socket address.
  const cwd = mkdtempSync(join(serveCatalog && process.platform === 'darwin' ? '/tmp' : tmpdir(), 'room-ws-'))
  if (serveCatalog) {
    const home = process.env.CODEX_HOME
    process.env.CODEX_HOME = cwd
    t.after(() => { if (home === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = home })
    mkdirSync(join(cwd, 'app-server-control'))
    symlinkSync(join(cwd, 'mock.sock'), join(cwd, 'app-server-control', 'app-server-control.sock'))
  }
  const http = createServer()
  const daemon = new WebSocketServer({ server: http, path: '/rpc' })
  const rt = createRuntime({ entry, ...((interactive || testPermissions) && { dataDir:cwd, storage:'sqlite' as const }) })
  await rt.ready
  const conversations = new Map<string, WebSocket>()
  const trace: Array<{ method: string; threadId?: string; turnId?: string }> = []
  const prompts: string[] = []
  const developerInstructions: string[] = []
  const modelParams: object[] = []
  const turnModels: Array<string | undefined> = []
  const turnEfforts: Array<string | undefined> = []
  const providers: Array<string | undefined> = []
  const queries: Array<{ modelProvider?: string; includeHidden: boolean }> = []
  let catalog: (cursor?: string) => object | undefined = () => undefined
  let project: object = {}
  let staleEffort: string | undefined
  let loadedModel: string | undefined
  let lastTurn: object | undefined
  const sandboxes: string[] = []
  const policies: string[] = []
  const readbacks: string[] = []
  let reported: { sandbox?: unknown; approvalPolicy?: unknown } | undefined
  const approvals: string[] = []
  const replies = new Map<string,unknown>()
  let delayed: (() => void) | undefined
  let finishHeld: (() => void) | undefined
  let rejectResume = false
  let resumeStatus = 'idle'
  daemon.on('connection', socket => {
    let detached: string | undefined
    let loaded: object | undefined
    const send = (message: object) => socket.send(JSON.stringify(message))
    const complete = (threadId: string, id: string, status: string) =>
      send({ method: 'turn/completed', params: { threadId, turn: { status, id, error: { message: 'PRIVATE_ERROR' } } } })
    socket.on('message', data => {
      const { id, method, params, result } = JSON.parse(data.toString())
      if (result) {
        replies.set(String(id),result)
        approvals.push(result.decision)
        return
      }
      const reply = (value: object) => send({ id, result: value })
      trace.push({ method, threadId: params?.threadId, turnId: params?.turnId })
      if (method === 'initialize') return reply({})
      if (method === 'initialized') return
      if (method === 'config/read') {
        assert.equal(params.includeLayers, false)
        assert.equal(params.cwd, cwd)
        return reply({ config: { ...project, env: 'PRIVATE', credentials: 'PRIVATE' } })
      }
      if (method === 'modelProvider/list') {
        return reply({ defaultProviderId: 'test', data: [
          { id: 'test', name: 'Workspace', settings: 'PRIVATE', baseUrl: 'https://PRIVATE' }, { id: 'other', name: 'Other' },
        ] })
      }
      if (method === 'model/list') {
        assert.equal(params.includeHidden, !serveCatalog)
        queries.push(params)
        const page = catalog(params.cursor)
        if (!page) return send({ id, error: { code: -32601, message: 'PRIVATE_UNAVAILABLE' } })
        return reply(page)
      }
      if (method === 'thread/unsubscribe') {
        assert.equal(conversations.get(params.threadId), socket)
        detached = params.threadId
        return reply({ status: 'unsubscribed' })
      }
      if (method === 'thread/turns/list') {
        assert.deepEqual(params, { threadId: params.threadId, limit: 1, sortDirection: 'desc', itemsView: 'notLoaded' })
        assert.equal(conversations.get(params.threadId), socket)
        return reply({ data: lastTurn ? [lastTurn] : [] })
      }
      if (method === 'thread/start' || method === 'thread/resume') {
        if (method === 'thread/resume' && params.sandbox === undefined) {
          assert.deepEqual(params, { threadId: params.threadId, excludeTurns: true })
          assert.equal(conversations.get(params.threadId), socket)
          assert.ok(loaded)
          readbacks.push(params.threadId)
          return reply({ ...loaded, ...reported })
        }
        if (method === 'thread/resume') assert.equal(params.developerInstructions, undefined)
        else if (params.developerInstructions) developerInstructions.push(params.developerInstructions)
        if (!testPermissions) assert.equal(params.sandbox, 'read-only')
        sandboxes.push(params.sandbox)
        policies.push(params.approvalPolicy)
        if (!interactive && !testPermissions) assert.equal(params.approvalPolicy, 'never')
        assert.deepEqual(params.config, interactive ? { 'features.default_mode_request_user_input': true } : undefined)
        if (rejectResume && method === 'thread/resume') {
          return send({ id, error: { code: -1, message: 'PRIVATE' } })
        }
        const threadId = params.threadId ?? randomUUID()
        providers.push(params.modelProvider)
        modelParams.push('model' in params ? { model: params.model } : {})
        conversations.set(threadId, socket)
        const type = method === 'thread/resume' ? resumeStatus : 'idle'
        const types: Record<string, string> = {
          'read-only': 'readOnly', 'workspace-write': 'workspaceWrite', 'danger-full-access': 'dangerFullAccess',
        }
        const settings = reported ?? { sandbox: { type: types[params.sandbox] }, approvalPolicy: params.approvalPolicy }
        const opened = { thread: { id: threadId, status: { type } }, modelProvider: params.modelProvider, ...settings }
        loaded = opened
        if (detached) {
          assert.equal(method, 'thread/resume')
          assert.equal(threadId, detached)
          detached = undefined
          return reply({ ...opened, model: params.model, reasoningEffort: staleEffort ?? null })
        }
        if (params.model) return reply({ ...opened,
          model: loadedModel ?? (method === 'thread/resume' ? 'restored' : 'selected'),
          reasoningEffort: 'high', token: 'PRIVATE' })
        return reply(opened)
      }
      const threadId = params.threadId
      assert.equal(conversations.get(threadId), socket)
      if (method === 'turn/interrupt') {
        reply({})
        return complete(threadId, params.turnId, 'interrupted')
      }
      assert.equal(method, 'turn/start')
      const input = params.input[0].text
      prompts.push(input)
      turnModels.push(params.model)
      turnEfforts.push(params.effort)
      const turnId = randomUUID()
      const start = () => reply({ turn: { id: turnId } })
      if (input.endsWith('route-once')) {
        send({ method: 'model/rerouted', params: { threadId: 'other', turnId, toModel: 'PRIVATE' } })
        send({ method: 'model/rerouted', params: { threadId, turnId: 'stale', toModel: 'PRIVATE' } })
        send({ method: 'model/rerouted', params: { threadId, turnId, toModel: 'temporary', token: 'PRIVATE' } })
      }
      if (input === 'delay') { delayed = start; return }
      if (input === 'bad-id') return reply({})
      if (input === 'denied') return send({ id, error: { code: -1, message: 'PRIVATE' } })
      if (interactive && input.endsWith('hold-change')) {
        const base = {threadId,turnId,itemId:'item',isBlocking:true}
        const q = {id:'internal',header:'Scope',question:'Which test?',options:[{label:'First'},{label:'Second'}]}
        send({id:'secret',method:'item/tool/requestUserInput',params:{ ...base,questions:[{...q,isSecret:true}] }})
        send({id:'wrong',method:'item/tool/requestUserInput',params:{ ...base,turnId:'foreign',questions:[q] }})
        send({id:'q',method:'item/tool/requestUserInput',params:{ ...base,questions:[q,
          {id:'note',header:'Note',question:'Any additional instructions?'}] }})
        send({id:'a',method:'item/commandExecution/requestApproval',params:{ ...base,command:'pwd',cwd }})
        send({method:'item/started',params:{threadId,turnId,item:{type:'fileChange',id:'rename',
          changes:[{path:'file.txt',kind:{type:'update',move_path:'../other.txt'}}]}}})
        send({id:'move',method:'item/fileChange/requestApproval',params:{...base,itemId:'rename'}})
      }
      if (input !== 'early') start()
      if (input.startsWith('{"members":') && input.includes('mock coordination')) {
        const text = 'Scheduled.\n```decision\n{"action":"create_plan","plan":{"sequence":[{"agent":"a","prompt":"end_turn"},{"agent":"b","prompt":"end_turn"}]}}\n```'
        send({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', phase: 'final_answer', text } } })
        return complete(threadId, turnId, 'completed')
      }
      if (input === 'hold' || input.endsWith('hold-change')) {
        finishHeld = () => {
          send({ method: 'item/completed', params: { threadId, turnId,
            item: { type: 'agentMessage', phase: 'final_answer', text: 'continued' } } })
          complete(threadId, turnId, 'completed')
        }
        return
      }
      if (input === 'disconnect' || input.endsWith('simulate-drop')) return socket.close()
      if (input === 'failed') return complete(threadId, turnId, 'failed')
      if (input === 'missing-model') {
        lastTurn = { id: turnId, status: 'failed', error: { codexErrorInfo: 'modelNotFound', message: 'PRIVATE_ERROR' } }
        return send({ method: 'turn/completed', params: { threadId, turn: lastTurn } })
      }
      complete('foreign', turnId, 'failed')
      complete(threadId, 'previous', 'failed')
      send({ method: 'item/agentMessage/delta', params: { threadId, turnId: 'previous', itemId: 'a', delta: 'WRONG' } })
      send({ method: 'item/agentMessage/delta', params: { threadId: 'foreign', turnId, itemId: 'a', delta: 'WRONG' } })
      send({ id: 'permission', method: 'item/commandExecution/requestApproval', params: { threadId, turnId } })
      send({ method: 'error', params: { threadId, turnId, willRetry: true, error: { message: 'PRIVATE' } } })
      for (const [itemId, phase, text] of [['a', 'commentary', 'checking'], ['b', 'final_answer', 'done']]) {
        send({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId, delta: text } })
        send({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', phase, text } } })
      }
      complete(threadId, turnId, 'completed')
      if (input === 'early') start()
    })
  })
  t.after(async () => {
    try { await rt.dispose() } finally {
      for (const socket of daemon.clients) socket.terminate()
      daemon.close()
      http.close()
      rmSync(cwd, { recursive: true, force: true })
    }
  })
  http.listen(join(cwd, 'mock.sock'))
  await once(http, 'listening')
  function member(memberId: string) {
    return rt.adapters.register({ kind: 'codex', memberId, cwd, instructions: 'review' })
  }
  return { member, rt, conversations, trace, prompts, developerInstructions, modelParams, approvals, replies, http, cwd, sandboxes,
    turnModels, turnEfforts, providers, queries, policies, readbacks,
    reportPermissions(value: typeof reported) { reported = value },
    setCatalog(value: typeof catalog) { catalog = value },
    setProject(value: object) { project = value },
    keepEffort(value: string) { staleEffort = value },
    setLoadedModel(value: string) { loadedModel = value },
    setLastTurn(value: object | undefined) { lastTurn = value },
    completeHeld() { finishHeld?.() },
    setResumeStatus(status: string) { resumeStatus = status },
    release() { delayed?.() }, setRejectResume() { rejectResume = true } }
}

for (const kind of ['codex', 'kimi', 'mcode'] as const) {
  test(kind + ' coordinator uses a dedicated persistent session and ordinary member workers', bounds, async t => {
    const { rt, cwd, developerInstructions } = await setup(t)
    const room = rt.rooms.create({ name: 'flow', cwd, members: [{ handle: 'a', kind: 'kimi' }, { handle: 'b', kind: 'codex' }] })
    const state = await room.getState(room.id)
    await room.orchestrate('owner', {
      action: 'configure', room: room.id, streamId: state.streamId,
      requestId: 'config', expectedRevision: 0, config: { kind }
    })
    assert.equal(rt.servers().length, 0)
    await room.send('@a @b mock coordination')
    await room.waitForIdle()
    const done = await room.getState(room.id)
    assert.equal(done.orchestration?.requests[0]?.state, 'applied', JSON.stringify(done.orchestration))
    assert.equal(done.orchestration?.plans[0]?.state, 'completed')
    assert.deepEqual(done.deliveries.map(d => d.handle), ['a', 'b'])
    assert.deepEqual(done.messages.filter(m => m.coordinator).map(m => m.text), ['Scheduled.'])
    assert.equal(developerInstructions.filter(line => line.includes('scheduling role')).length, kind === 'codex' ? 1 : 0)
  })
}

async function run(adapter: AgentAdapter, input: string) {
  const executionId = randomUUID()
  const result = await adapter.execute({ input, executionId, taskId: input })
  await adapter.ack(executionId)
  return result
}

test('external Daemon, separate thread per member, isolated streams and no lifecycle ownership', bounds, async t => {
  const { member, conversations, approvals, http, rt } = await setup(t)
  const a = member('a')
  const b = member('b')
  const events: AgentEvent[] = []
  a.subscribe(e => events.push(e))
  const results = await Promise.all([run(a, 'early'), run(b, 'normal')])
  for (const result of results) assert.deepEqual(result, { status: 'completed', text: 'done' })
  assert.equal(conversations.size, 2)
  assert.notEqual(a.sessionId, b.sessionId)
  assert.ok(events.some(e => e.name === 'activity.changed' && e.activity === 'retrying'))
  assert.deepEqual(events.filter(e => 'text' in e).map(e => [e.name, e.text]), [
    ['text.delta', 'checking'], ['text.replace', 'done'],
  ])
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE|WRONG/)
  await until(() => approvals.length === 2)
  assert.deepEqual(approvals, ['decline', 'decline'])
  await rt.adapters.remove('a')
  assert.equal((await run(b, 'normal')).status, 'completed')
  assert.equal(conversations.size, 2)
  await rt.dispose()
  assert.ok(http.listening)
})

test('cancel before the start response waits for the owned turn ID', bounds, async t => {
  const { member, trace, release } = await setup(t)
  const a = member('a')
  const pending = run(a, 'delay')
  await until(() => trace.some(r => r.method === 'turn/start'))
  assert.equal(await a.cancel('delay'), true)
  assert.ok(!trace.some(r => r.method === 'turn/interrupt'))
  release()
  assert.deepEqual(await pending, { status: 'cancelled' })
  const interrupt = trace.find(r => r.method === 'turn/interrupt')
  assert.ok(interrupt?.turnId)
  assert.equal(interrupt.threadId, a.sessionId)
  assert.equal((await run(a, 'normal')).status, 'completed')
})

test('Codex preserves the requested alias, thread selection and one-turn reroutes independently', bounds, async t => {
  const { rt, cwd, conversations, prompts, modelParams } = await setup(t)
  const model = 'private/team.Model-v3:fast'
  const room = new RoomService({ name: 'demo', cwd, members: [{ handle: 'dev', kind: 'codex', model }] }, rt.adapters)
  const events: string[] = []
  room.subscribe(room.id, e => events.push(JSON.stringify(e)))
  const id = room.getSessions()[0]!.memberId
  const a = rt.adapters.get(id)
  const label = async () => (await room.getState(room.id)).members[0]!.modelInfo
  assert.deepEqual(await label(), { model, reasoningEffort: null, source: 'configured' })
  await a.connect()
  assert.deepEqual(await label(), { model: 'selected', reasoningEffort: 'high', source: 'reported' })
  const socket = conversations.get(a.sessionId!)!
  socket.send(JSON.stringify({ method: 'thread/settings/updated', params: {
    threadId: a.sessionId, threadSettings: { model: 'updated', effort: 'medium', token: 'PRIVATE' },
  } }))
  await until(() => a.modelInfo?.model === 'updated')
  await room.send('@dev route-once')
  await room.waitForIdle()
  assert.equal((await label())?.model, 'updated')
  await room.send('@dev normal')
  await room.waitForIdle()
  await room.control(id, 'reconnect')
  assert.equal((await label())?.model, 'restored')
  assert.deepEqual(modelParams, [{ model }, { model }])
  const state = await room.getState(room.id)
  assert.deepEqual(state.messages.flatMap(m => m.from.kind === 'member' ? [m.from.modelInfo] : []), [
    { model: 'temporary', reasoningEffort: null, source: 'reported' },
    { model: 'updated', reasoningEffort: 'medium', source: 'reported' },
  ])
  assert.equal(state.members[0]!.adapter.model, model)
  assert.doesNotMatch(JSON.stringify([events, state]), /PRIVATE/)
  assert.doesNotMatch(JSON.stringify(prompts), /temporary|updated|Model-v3|reasoningEffort/)
  await room.dispose()
})

test('an empty selection omits model on start and resume and never invents a label', bounds, async t => {
  const { rt, cwd, modelParams } = await setup(t)
  const a = rt.adapters.register({ kind: 'codex', memberId: 'blank', cwd, model: '   ' })
  await a.connect()
  await a.reconnect()
  assert.deepEqual(modelParams, [{}, {}])
  assert.equal(a.modelInfo, undefined)
})

test('losing a Codex worker never interrupts or disconnects an independent client', bounds, async t => {
  const { member, rt, cwd, trace, http } = await setup(t)
  const client = await codexProvider(join(cwd, 'mock.sock'))(
    { kind: 'codex', memberId: 'external', cwd }, undefined, new AbortController().signal)
  t.after(() => client.dispose())
  const a = member('a')
  const pending = run(a, 'hold')
  await until(() => trace.some(e => e.method === 'turn/start'))
  const worker = rt.servers()[0]!
  assert.equal(worker.ownedGroups, 0)
  process.kill(worker.pid!, 'SIGKILL')
  assert.deepEqual(await pending, { status: 'interrupted' })
  await rt.dispose()
  assert.ok(http.listening && !client.closed)
  assert.equal(trace.some(e => e.method === 'turn/interrupt'), false)
  const response = await client.execute({ input: 'normal', taskId: 'other', executionId: 'outside' },
    new AbortController().signal, () => {})
  assert.deepEqual(response, { status: 'completed', text: 'done' })
})

test('disconnect while executing quarantines the member without replay', bounds, async t => {
  const { member, trace, setResumeStatus, prompts } = await setup(t)
  const a = member('a')
  assert.deepEqual(await run(a, 'disconnect'), { status: 'interrupted' })
  assert.equal(a.status, 'interrupted')
  assert.equal((await run(a, 'again')).status, 'interrupted')
  assert.equal(trace.filter(r => r.method === 'turn/start').length, 1)
  const id = a.sessionId
  for (const state of ['active', 'unknown', 'systemError']) {
    setResumeStatus(state)
    assert.equal(await a.recover(), false)
    assert.equal(a.status, 'interrupted')
    assert.equal(a.sessionId, id)
  }
  setResumeStatus('idle')
  assert.equal(await a.recover(), true)
  assert.equal(a.status, 'ready')
  assert.equal(a.sessionId, id)
  assert.deepEqual(prompts, ['disconnect'])
  assert.equal((await run(a, 'explicit')).status, 'completed')
  assert.deepEqual(prompts, ['disconnect', 'explicit'])
})

test('worker replacement resumes its own thread and never substitutes another on failure', bounds, async t => {
  const { rt, member, trace, setRejectResume } = await setup(t)
  const a = member('a')
  await a.connect()
  const id = a.sessionId
  async function crash() {
    process.kill(rt.servers()[0]!.pid!, 'SIGKILL')
    await until(() => a.status === 'disconnected')
  }
  await crash()
  assert.equal((await run(a, 'normal')).status, 'completed')
  assert.equal(a.sessionId, id)
  assert.equal(trace.find(r => r.method === 'thread/resume')?.threadId, id)
  await crash()
  setRejectResume()
  assert.deepEqual(await run(a, 'normal'), { status: 'failed', code: 'resume_failed' })
  assert.equal(trace.filter(r => r.method === 'thread/start').length, 1)
})

test('Codex errors are controlled and a missing turn id cannot match foreign events', bounds, async t => {
  const { member } = await setup(t)
  const a = member('a')
  assert.deepEqual(await run(a, 'denied'), { status: 'failed', code: 'rejected' })
  assert.deepEqual(await run(a, 'failed'), { status: 'failed', code: 'backend_failure' })
  assert.deepEqual(await run(a, 'bad-id'), { status: 'interrupted' })
})

test('a missing daemon fails without creating a private server', bounds, async t => {
  const { cwd } = await setup(t)
  const open = codexProvider(join(cwd, 'absent.sock'))
  await assert.rejects(open({ kind: 'codex', cwd, memberId: 'a' }, undefined, new AbortController().signal),
    error => fields(error).code === 'unavailable')
})

for (const lost of ['kimi', 'codex'] as const) {
  test('simultaneous ACP and daemon turns survive loss of the other worker: ' + lost, bounds, async t => {
    const { member, rt, cwd, prompts, completeHeld, http } = await setup(t)
    const a = rt.adapters.register({ kind: 'kimi', memberId: 'local', cwd })
    const b = member('shared')
    const kimi = run(a, 'hang')
    const codex = run(b, 'hold')
    await until(() => a.lastSnapshot?.preview === 'partial @other' && prompts.includes('hold'))
    const before = await rt.inspect()
    assert.equal(before.length, 2)
    assert.ok(before.every(s => s.worker?.running === 1))
    const victim = before.find(s => s.key === lost + ':persistent')!
    const survivor = before.find(s => s.key !== victim.key)!
    process.kill(victim.pid!, 'SIGKILL')
    if (lost === 'kimi') {
      assert.deepEqual(await kimi, { status: 'interrupted' })
      assert.equal(b.status, 'running')
      completeHeld()
      assert.deepEqual(await codex, { status: 'completed', text: 'continued' })
    } else {
      assert.deepEqual(await codex, { status: 'interrupted' })
      assert.equal(a.status, 'running')
      assert.equal((await a.snapshot())?.preview, 'partial @other')
      assert.equal(await a.cancel('hang'), true)
      assert.deepEqual(await kimi, { status: 'cancelled' })
      assert.equal((await run(a, 'end_turn')).status, 'completed')
    }
    assert.equal(rt.servers().length, 1)
    assert.equal(rt.servers()[0]?.generation, survivor.generation)
    assert.deepEqual(prompts, ['hold'])
    assert.ok(http.listening)
  })
}

test('offline room uses two real workers: Kimi stdio hands off only its addressed segment over Codex UDS', bounds, async t => {
  const { rt, cwd, prompts, conversations, developerInstructions } = await setup(t)
  const room = new RoomService({ name: 'handoff', cwd, mode: 'group', members: [
    { handle: 'kimi', kind: 'kimi' }, { handle: 'codex', kind: 'codex' },
  ] }, rt.adapters)
  await room.send('@kimi delegate')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.deepEqual(state.messages.map(m => m.text), [
    '@kimi delegate', 'Private notes.\n@codex verify the handoff', 'done',
  ])
  assert.equal(developerInstructions.length, 1)
  assert.match(developerInstructions[0]!, /You are @codex/)
  assert.match(developerInstructions[0]!, /\/delegate @handle task/)
  assert.doesNotMatch(developerInstructions[0]!, /Peers:|Private notes|verify the handoff/)
  assert.equal(prompts.length, 1)
  const [roster, policy, request, ...extra] = prompts[0]!.split('\n\n')
  assert.equal(roster, 'Peers: @kimi')
  assert.match(policy!, /^Context policy \(group\): .*outside delegate/)
  assert.equal(request, 'Current request from @kimi:\nverify the handoff')
  assert.deepEqual(extra, [])
  assert.doesNotMatch(prompts[0]!, /Private notes|Room history|# Identity|\/delegate/)
  assert.equal(new Set(rt.servers().map(s => s.pid)).size, 2)
  assert.equal(conversations.size, 1)
  assert.deepEqual(state.deliveries.map(d => d.outcome), ['completed', 'completed'])
  assert.deepEqual(state.messages[2]?.source?.returnAudienceIds, [state.members[0]?.id])
  await room.dispose()
})

test('Codex validates permissions on start and resume and rejects unverified overrides before a turn', bounds, async t => {
  const { rt, cwd, prompts, trace, sandboxes, reportPermissions } = await setup(t, true)
  const input = { memberId: 'a', kind: 'codex', transport: 'app-server', cwd, permission: 'workspace-write' } as const
  for (const override of [{ permission: 'unsupported' }, { env: { PRIVATE: 'token' } }, { home: '/other' }]) {
    assert.throws(() => rt.prepareRemoteMember({ ...input, ...override }))
  }
  assert.deepEqual(trace, [])
  assert.equal(rt.servers().length, 0)
  const { spec } = rt.prepareRemoteMember(input)
  const writer = rt.adapters.register(spec)
  const reader = rt.adapters.register({ memberId: 'b', kind: 'codex', cwd, permission: 'read-only' })
  await writer.connect()
  await reader.connect()
  await writer.reconnect()
  await reader.reconnect()
  assert.deepEqual(sandboxes, ['workspace-write', 'read-only', 'workspace-write', 'read-only'])
  const mismatch = rt.adapters.register({ ...spec, memberId: 'c' })
  reportPermissions({ approvalPolicy: 'never' })
  assert.deepEqual(await run(mismatch, 'must not run'), { status: 'failed', code: 'permission_mismatch',
    permissionMismatch: { expected: { sandbox: 'workspace-write', approvalPolicy: 'never' },
      actual: { sandbox: null, approvalPolicy: 'never' } } })
  assert.deepEqual(prompts, [])
})

test('full access is explicit, confirmed on start and resume, and isolated to one Codex member', bounds, async t => {
  const { rt, cwd, policies, sandboxes, prompts, trace, http } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Isolation', cwd, members: [
    { kind: 'codex', transport: 'app-server', handle: 'dev', permission: 'danger-full-access', approvalPolicy: 'never' },
    { kind: 'codex', handle: 'reader' },
  ] })
  const state = () => room.getState(room.id)
  const memberId = room.getSessions()[0]!.memberId
  const full = { sandbox: 'danger-full-access', approvalPolicy: 'never' }
  assert.deepEqual((await state()).members[0]!.permissions?.desired, full)
  assert.equal((await state()).members[0]!.permissions?.effective, null)
  assert.equal(trace.length, 0)
  await room.send('@dev first')
  await room.waitForIdle()
  const id = rt.adapters.get(memberId).sessionId
  assert.ok(id)
  assert.deepEqual((await state()).members[0]!.permissions?.effective, full)
  await room.send('@reader normal')
  await room.waitForIdle()
  const reader = (await state()).members[1]!.permissions
  assert.deepEqual(reader?.desired, {})
  assert.deepEqual(reader?.effective, { sandbox: 'read-only', approvalPolicy: 'never' })
  await rt.rooms.close(room.id)
  const restored = rt.rooms.open(room.id)
  await restored.send('@dev resume')
  await restored.waitForIdle()
  const after = await restored.getState(room.id)
  assert.equal(after.deliveries.at(-1)?.state, 'replied')
  assert.deepEqual(after.members[0]!.permissions?.effective, full)
  assert.deepEqual(after.members[1]!.permissions, reader)
  assert.equal(rt.adapters.get(memberId).sessionId, id)
  assert.deepEqual(trace.filter(e => e.method === 'thread/resume').map(e => e.threadId), [id])
  assert.deepEqual(sandboxes, ['danger-full-access', 'read-only', 'danger-full-access'])
  assert.deepEqual(policies, ['never', 'never', 'never'])
  assert.equal(prompts.length, 3)
  assert.ok(http.listening)
})

test('a loaded thread cannot silently elevate a member, and a matching edit resumes the same thread', bounds, async t => {
  const { rt, cwd, reportPermissions, trace, prompts, policies, sandboxes } = await setup(t, true)
  const requested = { sandbox: 'workspace-write', approvalPolicy: 'on-request' } as const
  const actual = { sandbox: 'dangerFullAccess', approvalPolicy: 'never' }
  const room = rt.rooms.create({ name: 'Conflict', cwd, members: [
    { kind: 'codex', handle: 'dev', permission: requested.sandbox, approvalPolicy: requested.approvalPolicy, model: 'example' },
  ] })
  const memberId = room.getSessions()[0]!.memberId
  await room.send('@dev before')
  await room.waitForIdle()
  const id = rt.adapters.get(memberId).sessionId
  const key = rt.adapters.get(memberId).bindingKey
  assert.ok(id)
  await rt.rooms.close(room.id)
  reportPermissions({ approvalPolicy: actual.approvalPolicy, sandbox: { type: actual.sandbox, roots: ['PRIVATE'] } })
  const restored = rt.rooms.open(room.id)
  await restored.send('@dev blocked')
  await restored.waitForIdle()
  const failed = await restored.getState(room.id)
  const last = failed.deliveries.at(-1)!
  assert.equal(last.error, 'permission_mismatch')
  assert.deepEqual(last.permissionMismatch, { expected: requested, actual })
  assert.deepEqual(failed.members[0]!.permissions?.mismatch, last.permissionMismatch)
  assert.deepEqual(failed.members[0]!.permissions?.effective, requested)
  assert.equal(failed.members[0]!.permissions?.applyState, 'unknown')
  assert.equal(rt.adapters.get(memberId).bindingKey, key)
  assert.equal(prompts.length, 1)
  assert.doesNotMatch(JSON.stringify(failed), /PRIVATE|threadId|sessionId/)
  const full = { sandbox: 'danger-full-access', approvalPolicy: 'never' }
  const edit = await restored.setPermissions({ room: room.id, memberId, expectedRevision: 0, action: 'set', values: full })
  assert.equal(edit.applyState, 'pending')
  assert.deepEqual(edit.effective, requested)
  restored.retry(last.id)
  await restored.waitForIdle()
  const verified = await restored.getState(room.id)
  assert.equal(verified.deliveries.at(-1)?.state, 'replied')
  assert.equal(verified.deliveries.at(-1)?.permissionMismatch, undefined)
  assert.deepEqual(verified.members[0]!.permissions?.effective, full)
  assert.equal(verified.members[0]!.permissions?.mismatch, undefined)
  assert.equal(rt.adapters.get(memberId).sessionId, id)
  assert.notEqual(rt.adapters.get(memberId).bindingKey, key)
  assert.deepEqual(policies, ['on-request', 'on-request', 'never'])
  assert.deepEqual(sandboxes, ['workspace-write', 'workspace-write', 'danger-full-access'])
  assert.deepEqual(trace.filter(e => e.method === 'thread/resume').map(e => e.threadId), [id, id, id])
  assert.equal(prompts.length, 2)
})

test('mismatched permission edits block the queue, persist safely and can be reapplied', bounds, async t => {
  const { rt, cwd, reportPermissions, prompts, trace } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Pending', cwd, members: [{ kind: 'codex', handle: 'dev' }] })
  const memberId = room.getSessions()[0]!.memberId
  await room.send('@dev first')
  await room.waitForIdle()
  const original = rt.adapters.get(memberId).sessionId
  const values = { sandbox: 'danger-full-access', approvalPolicy: 'never' }
  const input = { room: room.id, memberId, action: 'set' as const, values }
  reportPermissions({ sandbox: { type: 'workspaceWrite', writableRoots: ['PRIVATE'] }, approvalPolicy: 'never' })
  await room.setPermissions({ ...input, expectedRevision: 0 })
  await room.send('@dev queued')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  const blocked = state.members[0]!.permissions!
  assert.equal(blocked.error, 'permission-mismatch')
  assert.equal(blocked.applyState, 'rejected')
  assert.deepEqual(blocked.effective, { sandbox: 'read-only', approvalPolicy: 'never' })
  assert.deepEqual(blocked.mismatch, { expected: values, actual: { sandbox: 'workspaceWrite', approvalPolicy: 'never' } })
  assert.deepEqual(state.deliveries.at(-1)?.permissionMismatch, blocked.mismatch)
  assert.equal(state.deliveries.at(-1)?.control?.waitReason, 'permission-blocked')
  assert.equal(prompts.length, 1)
  assert.doesNotMatch(JSON.stringify(state), /PRIVATE/)
  reportPermissions(undefined)
  await room.setPermissions({ ...input, expectedRevision: 1 })
  await room.waitForIdle()
  assert.equal(prompts.length, 2)
  assert.equal(rt.adapters.get(memberId).sessionId, original)
  assert.equal(trace.filter(r => r.method === 'thread/start').length, 1)
  await rt.rooms.close(room.id)
  const fresh = await rt.rooms.open(room.id).getState(room.id)
  assert.equal(fresh.members[0]!.permissions?.mismatch, undefined)
  assert.deepEqual(fresh.members[0]!.permissions?.effective, values)
  assert.equal(fresh.deliveries.at(-1)?.state, 'replied')
})

test('missing, unknown or different settings fail closed without exposing backend data', bounds, async t => {
  const { rt, cwd, prompts, reportPermissions } = await setup(t, true)
  const adapter = rt.adapters.register({ memberId: 'dev', kind: 'codex', cwd, permission: 'danger-full-access' })
  for (const reported of [
    { sandbox: { type: 'dangerFullAccess' } },
    { approvalPolicy: 'never' },
    { sandbox: { type: 'dangerFullAccess' }, approvalPolicy: 'on-request' },
    { sandbox: { type: 'PRIVATE' }, approvalPolicy: { granular: { PRIVATE: true } } },
    { sandbox: { type: 'externalSandbox' }, approvalPolicy: 'PRIVATE' },
  ]) {
    reportPermissions(reported)
    const result = await run(adapter, 'blocked')
    assert(result.status === 'failed')
    assert.equal(result.code, 'permission_mismatch')
    assert.deepEqual(result.permissionMismatch?.expected, { sandbox: 'danger-full-access', approvalPolicy: 'never' })
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
    assert.equal(adapter.sessionId, undefined)
    assert.equal(adapter.confirmedPermission, undefined)
  }
  assert.equal(prompts.length, 0)
})

test('editing full access before the first turn uses the verified new thread without resuming empty history', bounds, async t => {
  const { rt, cwd, readbacks, prompts } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Before first turn', cwd, members: [{ kind: 'codex', handle: 'dev' }] })
  const memberId = room.getSessions()[0]!.memberId
  const values = { sandbox: 'danger-full-access', approvalPolicy: 'never' }
  await room.setPermissions({ room: room.id, memberId, expectedRevision: 0, action: 'set', values })
  await room.send('@dev first')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.equal(state.deliveries[0]?.state, 'replied')
  assert.deepEqual(state.members[0]?.permissions?.effective, values)
  assert.equal(prompts.length, 1)
  assert.deepEqual(readbacks, [])
})

test('a reset cannot silently keep full access while a subscriber holds the old thread', bounds, async t => {
  const { rt, cwd, reportPermissions, prompts } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Reset', cwd, members: [
    { kind: 'codex', handle: 'dev', permission: 'danger-full-access', approvalPolicy: 'never' },
  ] })
  const memberId = room.getSessions()[0]!.memberId
  await room.send('@dev first')
  await room.waitForIdle()
  const reset = { room: room.id, memberId, action: 'reset' as const }
  await room.setPermissions({ ...reset, expectedRevision: 0 })
  reportPermissions({ approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } })
  await room.send('@dev must be read-only')
  await room.waitForIdle()
  const blocked = (await room.getState(room.id)).members[0]!.permissions!
  assert.deepEqual(blocked.desired, {})
  assert.deepEqual(blocked.mismatch?.expected, { sandbox: 'read-only', approvalPolicy: 'never' })
  assert.equal(blocked.effective?.sandbox, 'danger-full-access')
  assert.equal(prompts.length, 1)
  reportPermissions(undefined)
  await room.setPermissions({ ...reset, expectedRevision: 1 })
  await room.waitForIdle()
  assert.deepEqual((await room.getState(room.id)).members[0]!.permissions?.effective,
    { sandbox: 'read-only', approvalPolicy: 'never' })
  assert.equal(prompts.length, 2)
})

test('a cached Codex connection rechecks settings without overrides even when the server sent no notification', bounds, async t => {
  const { rt, cwd, reportPermissions, readbacks, prompts, sandboxes } = await setup(t, true)
  const adapter = rt.adapters.register({ kind: 'codex', memberId: 'reader', cwd })
  assert.equal((await run(adapter, 'first')).status, 'completed')
  const id = adapter.sessionId!
  assert.equal((await run(adapter, 'second')).status, 'completed')
  reportPermissions({ sandbox: { type: 'dangerFullAccess' }, approvalPolicy: 'never' })
  assert.deepEqual(await run(adapter, 'permission drift'), { status: 'failed', code: 'permission_mismatch',
    permissionMismatch: { expected: { sandbox: 'read-only', approvalPolicy: 'never' },
      actual: { sandbox: 'dangerFullAccess', approvalPolicy: 'never' } } })
  assert.deepEqual(readbacks, [id, id])
  assert.deepEqual(sandboxes, ['read-only'])
  assert.deepEqual(prompts, ['first', 'second'])
})

test('a reported change to a live thread prevents the next prompt and a fresh match clears the conflict', bounds, async t => {
  const { rt, cwd, conversations, prompts, trace } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Drift', cwd, members: [{ kind: 'codex', handle: 'reader' }] })
  const adapter = rt.adapters.get(room.getSessions()[0]!.memberId)
  await room.send('@reader initial')
  await room.waitForIdle()
  const id = adapter.sessionId!
  const socket = conversations.get(id)!
  socket.send(JSON.stringify({ method: 'thread/settings/updated', params: { threadId: id,
    threadSettings: { model: 'changed', approvalPolicy: 'never', sandboxPolicy: { type: 'dangerFullAccess' } } } }))
  await until(() => adapter.modelInfo?.model === 'changed')
  await room.send('@reader stop')
  await room.waitForIdle()
  const failed = (await room.getState(room.id)).deliveries.at(-1)!
  assert.equal(failed.error, 'permission_mismatch')
  assert.equal(failed.permissionMismatch?.expected.sandbox, 'read-only')
  assert.equal(failed.permissionMismatch?.actual.sandbox, 'dangerFullAccess')
  assert.equal(prompts.length, 1)
  room.retry(failed.id)
  await room.waitForIdle()
  const after = await room.getState(room.id)
  assert.equal(after.members[0]!.permissions?.mismatch, undefined)
  assert.equal(after.members[0]!.permissions?.applyState, 'applied')
  assert.equal(after.deliveries.at(-1)?.state, 'replied')
  assert.equal(adapter.sessionId, id)
  assert.equal(trace.filter(row => row.method === 'thread/resume').length, 1)
  assert.equal(prompts.length, 2)
})

test('a mismatched recovery cannot lift the interruption fence or resend a prompt', bounds, async t => {
  const { rt, cwd, reportPermissions, prompts } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Interrupted', cwd, members: [{ kind: 'codex', handle: 'dev' }] })
  const id = room.getSessions()[0]!.memberId
  await room.send('@dev simulate-drop')
  await room.waitForIdle()
  reportPermissions({ sandbox: { type: 'dangerFullAccess' }, approvalPolicy: 'never' })
  await assert.rejects(room.control(id, 'recover'), /recovery-unconfirmed/)
  const failed = (await room.getState(room.id)).members[0]!
  assert.ok(failed.control?.interruptedTaskId)
  assert.equal(failed.permissions?.mismatch?.actual.sandbox, 'dangerFullAccess')
  assert.equal(failed.permissions?.effective?.sandbox, 'read-only')
  reportPermissions(undefined)
  await room.control(id, 'recover')
  const recovered = (await room.getState(room.id)).members[0]!
  assert.equal(recovered.control?.interruptedTaskId, null)
  assert.equal(recovered.permissions?.mismatch, undefined)
  assert.equal(prompts.length, 1)
})

test('three persistent products share a room and isolate a MiniMax worker failure', { timeout: 20_000 }, async t => {
  const { rt, cwd, prompts, http } = await setup(t)
  const room = rt.rooms.create({ name: 'Three', cwd, members: [
    { kind: 'kimi', handle: 'a' }, { kind: 'codex', handle: 'b' },
    { kind: 'mcode', transport: 'acp', handle: 'c' },
  ] })
  for (let round = 0; round < 2; round++) {
    await room.send('@all end_turn')
    await room.waitForIdle()
  }
  const replies = (await room.getState(room.id)).deliveries
  assert.equal(replies.length, 6)
  assert(replies.every(d => d.state === 'replied'))
  const before = await rt.inspect()
  assert.equal(before.length, 3)
  const mini = before.find(s => s.key === 'mcode:persistent')!
  await room.send('@c hang')
  await until(() => rt.adapters.get(room.getSessions()[2]!.memberId).lastSnapshot?.preview === 'partial @other')
  process.kill(mini.pid!, 'SIGKILL')
  await room.waitForIdle()
  await room.send('@a@b end_turn')
  await room.waitForIdle()
  const after = await room.getState(room.id)
  assert.deepEqual(after.deliveries.slice(-3).map(d => d.outcome), ['interrupted', 'completed', 'completed'])
  assert.equal(prompts.length, 3)
  assert.equal(http.listening, true)
  assert.equal(rt.servers().length, 2)
  for (const s of rt.servers()) assert.equal(before.find(item => item.key === s.key)?.generation, s.generation)
})

test('sandbox updates wait for the current turn, resume only this thread, and fence an unverifiable resume', bounds, async t => {
  const { rt, cwd, sandboxes, prompts, trace, http, completeHeld, setRejectResume } = await setup(t, true)
  const room = rt.rooms.create({ name: 'Policy', cwd, members: [{ kind: 'codex', handle: 'dev' }] })
  const memberId = room.getSessions()[0]!.memberId
  const current = () => rt.adapters.get(memberId)
  await room.send('@dev hold-change')
  await until(() => prompts.length === 1)
  const id = current().sessionId
  const key = current().bindingKey
  assert(id)
  const pending = await room.setPermissions({ room: room.id, memberId, expectedRevision: 0,
    action: 'set', values: { sandbox: 'workspace-write' } })
  assert.equal(pending.applyState, 'pending')
  assert.deepEqual(pending.effective, { sandbox: 'read-only', approvalPolicy: 'never' })
  assert.equal(current().bindingKey, key)
  await room.send('@dev after-change')
  assert.deepEqual(sandboxes, ['read-only'])
  assert.equal(prompts.length, 1)
  completeHeld()
  await room.waitForIdle()
  const after = await room.getState(room.id)
  assert.deepEqual(sandboxes, ['read-only', 'workspace-write'])
  assert.deepEqual(after.members[0]?.permissions?.effective, { sandbox: 'workspace-write', approvalPolicy: 'never' })
  assert.equal(after.members[0]?.permissions?.applyState, 'applied')
  assert.equal(current().sessionId, id)
  assert.notEqual(current().bindingKey, key)
  assert.equal(trace.filter(e => e.method === 'thread/start').length, 1)
  assert.equal(trace.find(e => e.method === 'thread/resume')?.threadId, id)
  assert.equal(trace.some(e => e.method === 'turn/interrupt'), false)
  assert.equal(prompts.length, 2)
  const updated = current().bindingKey
  setRejectResume()
  await room.setPermissions({ room: room.id, memberId, expectedRevision: 1, action: 'reset' })
  await room.send('@dev held')
  await room.waitForIdle()
  const blocked = (await room.getState(room.id)).members[0]!.permissions!
  assert.equal(blocked.applyState, 'unknown')
  assert.equal(blocked.effectiveRevision, 1)
  assert.equal(current().bindingKey, updated)
  assert.equal(prompts.length, 2)
  assert.equal(room.getTasks().at(-1)?.state, 'deferred')
  assert(http.listening)
})

test('Codex binds early multi-question requests and one-shot decisions to the right turn',bounds,async t=>{
  const {rt,cwd,replies,completeHeld,conversations}=await setup(t,true,true)
  const room=rt.rooms.create({name:'interactive',cwd,members:[
    {kind:'codex',handle:'a',transport:'app-server',interactions:{input:true},approvalPolicy:'on-request'},
  ]})
  const human={kind:'human',permissions:['read','respond','manage']} as const
  const cards = new Map<string,import('../src/index.js').Interaction>()
  room.subscribe(room.id,e=>{
    if(e.type==='delivery')for(const card of e.delivery.interactions??[])cards.set(card.interactionId,card)
  })
  await room.send('@a hold-change')
  await until(()=>cards.size===2)
  const s=await room.getState(room.id)
  assert.deepEqual(s.members[0]?.permissions?.effective,{sandbox:'read-only',approvalPolicy:'on-request'})
  assert.equal(s.deliveries[0]?.progress?.activity,'waiting_input')
  const q=[...cards.values()].find(card=>card.kind==='input')!
  const a=[...cards.values()].find(card=>card.kind==='approval')!
  const target={ room:room.id, streamId:s.streamId, taskId:q.taskId, executionId:q.executionId, memberId:q.memberId,
    interactionId:q.interactionId, requestId:'answer',expectedRevision:0,kind:'input',answers:[{questionId:'q1',optionId:'q1-o2'}] }
  await assert.rejects(rt.application.respond(human,{...target,requestId:'bad'}),/invalid-request/)
  await rt.application.respond(human,{...target,answers:[...target.answers,{questionId:'q2',text:'@all literal'}]})
  const approve={room:room.id, streamId:s.streamId, taskId:a.taskId,executionId:a.executionId,memberId:a.memberId,
    interactionId:a.interactionId,expectedRevision:0,requestId:'approval',kind:'approval',decision:'allow_once'}
  await rt.application.respond(human,approve)
  await assert.rejects(rt.application.respond(human,{...approve,requestId:'other',decision:'deny'}),/interaction-handled/)
  await until(()=>replies.size===5)
  assert.deepEqual(replies.get('move'),{decision:'decline'})
  assert.deepEqual(replies.get('q'),{answers:{internal:{answers:['Second']},note:{answers:['@all literal']}}})
  assert.deepEqual(replies.get('wrong'),{answers:{}})
  assert.deepEqual(replies.get('secret'),{answers:{}})
  assert.deepEqual(replies.get('a'),{decision:'accept'})
  const [thread,socket]=[...conversations][0]!
  socket.send(JSON.stringify({method:'serverRequest/resolved', params:{threadId:thread,requestId:'q'}}))
  await until(()=>cards.get(q.interactionId)?.state==='resolved')
  assert.equal(cards.get(a.interactionId)?.state,'submitted')
  await room.flush()
  const db = new DatabaseSync(join(cwd,databaseName),{ readOnly:true })
  try {
    const query=db.prepare('SELECT kind,state,decision FROM interactions ORDER BY kind').all()
    assert.deepEqual(query.map(row=>({...row})),[
      {kind:'approval',state:'submitted',decision:'allow_once'},
      {kind:'input',state:'resolved',decision:'answered'},
    ])
    const ref = db.prepare('SELECT native_turn FROM executions WHERE execution=?').get(q.executionId)
    assert.ok(ref?.native_turn)
    for(const table of ['events','interactions','executions','members','deliveries','messages','bindings']) {
      assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM '+table).all()),
        /@all literal|Which test|First|Second|PRIVATE_TITLE|additional instructions/)
    }
    assert(!JSON.stringify(await room.getState(room.id)).includes(String(ref.native_turn)))
  } finally { db.close() }
  assert.doesNotMatch(JSON.stringify(await room.getState(room.id)), /@all literal|internal|PRIVATE/)
  completeHeld()
  await room.waitForIdle()
  await assert.rejects(rt.application.respond(human,approve),/stale-execution/)
  assert.equal((await room.getState(room.id)).messages.length,2)
  const revision=await room.setPermissions({room:room.id,memberId:a.memberId,expectedRevision:0,action:'set',
    values:{approvalPolicy:'never',sandbox:'workspace-write'}})
  assert.equal(revision.applyState,'pending')
  await room.send('@a verify')
  await room.waitForIdle()
  const applied=(await room.getState(room.id)).members[0]?.permissions
  assert.deepEqual(applied?.effective,{approvalPolicy:'never',sandbox:'workspace-write'})
  assert.equal(applied?.effectiveRevision,1)
})

const pickerName = 'GPT-6.3-Astra'
const pickerId = 'gpt-6.3-astra'
const picker = { id: pickerId, model: pickerId, displayName: pickerName }

test('a uniquely listed Codex label uses the exact model ID on creation and a loaded resume', bounds, async t => {
  const world = await setup(t)
  const { rt, cwd, modelParams, turnModels, trace, prompts } = world
  world.setCatalog(cursor => cursor ? { data: [picker], nextCursor: null } : { data: [], nextCursor: 'second' })
  world.setLoadedModel(pickerId)
  const a = rt.adapters.register({ kind: 'codex', memberId: 'a', cwd, model: pickerName })
  assert.equal((await run(a, 'first')).status, 'completed')
  const original = a.sessionId
  await a.disconnect()
  world.setLoadedModel(pickerName)
  await a.reconnect()
  assert.equal(a.sessionId, original)
  assert.deepEqual(prompts, ['first'])
  assert.equal((await run(a, 'second')).status, 'completed')
  assert.equal((await run(a, 'third')).status, 'completed')
  assert.deepEqual(modelParams, [{ model: pickerId }, { model: pickerId }])
  assert.deepEqual(turnModels, [undefined, pickerId, undefined])
  assert.equal(trace.filter(e => e.method === 'model/list').length, 4)
  assert.deepEqual(prompts, ['first', 'second', 'third'])
})

test('exact IDs, aliases and incomplete or ambiguous Codex catalogs never change the requested route', bounds, async t => {
  const { rt, cwd, modelParams, setCatalog, trace } = await setup(t)
  const cases: Array<(cursor?: string) => object | undefined> = [
    () => undefined,
    () => ({ data: [] }),
    () => ({ data: [picker], nextCursor: 'cycle' }),
    cursor => cursor ? undefined : { data: [picker], nextCursor: 'more' },
    cursor => cursor ? { data: [{ ...picker, id: pickerName }] } : { data: [picker], nextCursor: 'later' },
    () => ({ data: [picker, { ...picker, id: 'different', model: 'different' }] }),
    () => ({ data: [picker, { ...picker, id: 'Gpt-6.3-astra', model: 'Gpt-6.3-astra' }] }),
    () => ({ data: [{ ...picker, displayName: 'Some other label' }] }),
  ]
  for (const [i, catalog] of cases.entries()) {
    setCatalog(catalog)
    const a = rt.adapters.register({ kind: 'codex', memberId: 'catalog-' + i, cwd, model: pickerName })
    await a.connect()
    assert.deepEqual(modelParams.at(-1), { model: pickerName })
  }
  const queries = trace.filter(r => r.method === 'model/list').length
  for (const [i, model] of [pickerId, 'private/My.Model:V2', undefined].entries()) {
    const a = rt.adapters.register({ kind: 'codex', memberId: 'raw-' + i, cwd, model })
    await a.connect()
    assert.deepEqual(modelParams.at(-1), model ? { model } : {})
  }
  assert.equal(trace.filter(r => r.method === 'model/list').length, queries)
  assert.equal(trace.filter(r => r.method === 'turn/start').length, 0)
})

test('a known model rejection can be corrected on the next task without replay or adopting a new thread', bounds, async t => {
  const world = await setup(t)
  const { rt, cwd, setCatalog, setLoadedModel, setResumeStatus, prompts, turnModels, trace } = world
  setLoadedModel(pickerName)
  const a = rt.adapters.register({ kind: 'codex', memberId: 'dev', cwd, model: pickerName })
  assert.deepEqual(await run(a, 'missing-model'), { status: 'failed', code: 'unsupported' })
  const original = a.sessionId
  await a.disconnect()
  setCatalog(() => ({ data: [picker] }))
  setResumeStatus('systemError')
  await assert.rejects(a.connect(), /resume_failed/)
  assert.deepEqual(prompts, ['missing-model'])
  assert.equal((await run(a, 'explicit-next')).status, 'completed')
  assert.equal(a.sessionId, original)
  assert.deepEqual(prompts, ['missing-model', 'explicit-next'])
  assert.deepEqual(turnModels, [undefined, pickerId])
  assert.equal(trace.filter(r => r.method === 'thread/start').length, 1)
  assert.equal(trace.filter(r => r.method === 'thread/turns/list').length, 1)
})

test('model correction cannot lift the recovery fence or override unrelated failures', bounds, async t => {
  const { rt, cwd, setCatalog, setLastTurn, setResumeStatus, prompts } = await setup(t)
  setCatalog(() => ({ data: [picker] }))
  const a = rt.adapters.register({ kind: 'codex', memberId: 'dev', cwd, model: pickerName })
  await a.connect()
  await a.disconnect()
  setResumeStatus('systemError')
  const rejected = { id: 'latest', status: 'failed', error: { codexErrorInfo: 'modelNotFound' } }
  for (const record of [undefined, { ...rejected, status: 'inProgress' },
    { ...rejected, error: { message: 'modelNotFound' } }, { ...rejected, error: { codexErrorInfo: 'other' } }]) {
    setLastTurn(record)
    assert.deepEqual(await run(a, 'blocked'), { status: 'failed', code: 'resume_failed' })
  }
  assert.deepEqual(prompts, [])
  setResumeStatus('idle')
  assert.equal((await run(a, 'disconnect')).status, 'interrupted')
  setLastTurn(rejected)
  setResumeStatus('systemError')
  assert.equal(await a.recover(), false)
  assert.equal(a.status, 'interrupted')
  assert.deepEqual(prompts, ['disconnect'])
})

test('Codex model catalogs are paged, scoped, sanitized and applied to an existing thread only on dispatch', bounds, async t => {
  const world = await setup(t, false, false, true)
  const { rt, cwd, turnModels, turnEfforts, providers, queries, conversations, prompts } = world
  const user = { kind: 'human' } as const
  const { application } = rt
  const room = rt.rooms.create({ name: 'models', cwd, members: [] })
  const route = { room: room.id, kind: 'codex', transport: 'app-server', provider: 'test' } as const
  world.setCatalog(cursor => cursor ? { data: [{
    model: 'small', displayName: 'Small', defaultReasoningEffort: 'low',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: 'PRIVATE' }],
  }] } : { data: [{ ...picker, isDefault: true, supportedReasoningEfforts: [
    { reasoningEffort: 'high', description: 'PRIVATE' }, { reasoningEffort: 'ultra' }, { reasoningEffort: 'high' },
  ], defaultReasoningEffort: 'high' }, { model: 'hidden', hidden: true }], nextCursor: 'next' })
  world.setLoadedModel(pickerId)
  const catalog = await application.listModels(user, route)
  assert.equal(catalog.status, 'ready')
  assert.equal(catalog.defaultProvider, route.provider)
  assert.equal(catalog.defaultModel, pickerId)
  assert.deepEqual(catalog.models.map(m => [m.id, m.efforts.map(e => e.id)]), [
    [pickerId, ['high', 'ultra']], ['small', ['low']],
  ])
  assert.equal(catalog.models[0]?.label, pickerName)
  assert.doesNotMatch(JSON.stringify(catalog), /PRIVATE|baseUrl|hidden/)
  assert.deepEqual(queries.map(query => query.modelProvider), ['test', 'test'])
  assert.equal(rt.servers().length, 0)
  assert.equal(conversations.size, 0)
  await assert.rejects(application.addMember(user, { ...route, model: 'small', reasoningEffort: 'high', handle: 'dev' }),
    /unsupported-effort/)
  await assert.rejects(application.addMember(user, { ...route, provider: 'missing', model: 'small', handle: 'dev' }),
    /invalid-model/)
  const { member } = await application.addMember(user, {
    ...route, model: pickerId, reasoningEffort: 'ultra', handle: 'dev',
  })
  const send = async () => {
    await room.send('@dev go')
    await room.waitForIdle()
    const state = await room.getState(room.id)
    assert.equal(state.deliveries.at(-1)?.state, 'replied')
    return state
  }
  const saved = { room: room.id, memberId: member.id, expectedRevision: 0, provider: 'test', model: 'small' }
  const first = await send()
  assert(first.members[0]?.modelSettings?.providerLocked)
  await assert.rejects(application.setModel(user, { ...saved, provider: 'other' }), /model-provider-locked/)
  await assert.rejects(application.setModel(user, { ...saved, reasoningEffort: 'ultra' }), /unsupported-effort/)
  await application.setModel(user, saved)
  assert.equal(prompts.length, 1)
  await send()
  await application.setModel(user, { room: room.id, memberId: member.id, expectedRevision: 1, provider: 'test' })
  const state = await send()
  assert.equal(conversations.size, 1)
  assert.deepEqual(providers, ['test'])
  assert.deepEqual(turnModels, [undefined, 'small', pickerId])
  assert.deepEqual(turnEfforts, ['ultra', 'low', 'high'])
  assert.deepEqual(state.messages[1]?.from, first.messages[1]?.from)
  assert.doesNotMatch(JSON.stringify(prompts), /reasoningEffort|gpt-6|ultra|modelSettings/)
  world.setCatalog(() => ({ data: [picker], nextCursor: 'loop' }))
  assert.equal((await application.listModels(user, route)).status, 'partial')
  assert.equal(conversations.size, 1)
})

test('Codex remembers pre-dispatch edits on reconnect and unlocks the provider only after an explicit reset', bounds, async t => {
  const { rt, cwd, setCatalog, providers, modelParams, prompts, conversations } = await setup(t, false, false, true)
  const user = { kind: 'human' } as const
  setCatalog(() => ({ data: [picker] }))
  const room = rt.rooms.create({ name: 'Codex', cwd, members: [{ kind: 'codex', handle: 'dev' }] })
  const memberId = room.getSessions()[0]!.memberId
  const change = (expectedRevision: number, provider: string) => rt.application.setModel(user,
    { room: room.id, memberId, expectedRevision, provider, model: pickerId })
  const dispatch = async () => {
    await room.send('@dev go')
    await room.waitForIdle()
    assert.equal((await room.getState(room.id)).deliveries.at(-1)?.state, 'replied')
  }
  await change(0, 'other')
  assert.equal(conversations.size, 0)
  await dispatch()
  const first = rt.adapters.get(memberId).sessionId
  assert(first)
  await room.control(memberId, 'disconnect')
  await assert.rejects(change(1, 'test'), /model-provider-locked/)
  await room.control(memberId, 'reconnect')
  assert.equal(rt.adapters.get(memberId).sessionId, first)
  await dispatch()
  assert.deepEqual(providers, ['other', 'other'])
  assert.deepEqual(modelParams, [{ model: pickerId }, { model: pickerId }])
  await room.control(memberId, 'reset')
  assert.equal(rt.adapters.get(memberId).sessionId, undefined)
  assert.equal((await room.getState(room.id)).members[0]?.modelSettings?.providerLocked, undefined)
  await change(1, 'test')
  assert.equal(conversations.size, 1)
  assert.equal(prompts.length, 2)
  await dispatch()
  assert.deepEqual(providers, ['other', 'other', 'test'])
  assert.equal(conversations.size, 2)
  assert.notEqual(rt.adapters.get(memberId).sessionId, first)
})

test('workspace defaults can differ from the Codex catalog recommendation and never leak across providers', bounds, async t => {
  const { rt, cwd, setProject, setCatalog, conversations, turnModels } = await setup(t, false, false, true)
  const room = rt.rooms.create({ name: 'workspace', cwd, members: [] })
  const models = (provider?: string) => rt.application.listModels({ kind: 'human' }, { room: room.id, kind: 'codex', provider })
  setCatalog(() => ({ data: [
    { ...picker, isDefault: true }, { model: 'saved', defaultReasoningEffort: 'low', supportedReasoningEfforts: [
      { reasoningEffort: 'low' }, { reasoningEffort: 'high' },
    ] },
  ] }))
  setProject({ model_provider: 'test', model: 'saved', model_reasoning_effort: 'high' })
  const local = await models()
  assert.equal(local.defaultModel, 'saved')
  assert.equal(local.models[1]?.defaultEffort, 'high')
  assert.doesNotMatch(JSON.stringify(local), /PRIVATE|env|credentials/)
  const second = await models('other')
  assert.equal(second.defaultModel, pickerId)
  assert.equal(second.models[1]?.defaultEffort, 'low')
  setProject({ model: 'private-alias' })
  const unknown = await models()
  assert.equal(unknown.defaultModel, undefined)
  assert.equal(unknown.status, 'partial')
  assert.doesNotMatch(JSON.stringify(unknown), /private-alias/)
  assert.equal(conversations.size, 0)
  const { member } = await rt.application.addMember({ kind: 'human' }, {
    room: room.id, kind: 'codex', handle: 'dev', model: pickerId,
  })
  await room.send('@dev before')
  await room.waitForIdle()
  await room.setModel({ room: room.id, memberId: member.id, expectedRevision: 0 })
  await room.send('@dev after')
  await room.waitForIdle()
  assert.deepEqual(turnModels, [undefined, 'private-alias'])
})

test('clearing an inherited Codex effort reloads only this thread and refuses an unconfirmed cleanup before prompting', bounds, async t => {
  const { rt, cwd, setProject, setCatalog, keepEffort, conversations, turnEfforts, prompts, trace } = await setup(t, false, false, true)
  setProject({ model: 'private' })
  setCatalog(() => ({ data: [{ ...picker, supportedReasoningEfforts: [{ reasoningEffort: 'high' }] }] }))
  const high = { model: pickerId, reasoningEffort: 'high' }
  const room = rt.rooms.create({ name: 'reset', cwd, members: [{ kind: 'codex', handle: 'dev', ...high }] })
  const memberId = room.getSessions()[0]!.memberId
  async function send() {
    await room.send('@dev work')
    await room.waitForIdle()
    return (await room.getState(room.id)).deliveries.at(-1)
  }
  assert.equal((await send())?.state, 'replied')
  const id = rt.adapters.get(memberId).sessionId
  await room.setModel({ room: room.id, memberId, expectedRevision: 0 })
  assert.equal((await send())?.state, 'replied')
  assert.equal((await send())?.state, 'replied')
  assert.equal(rt.adapters.get(memberId).sessionId, id)
  assert.equal(trace.filter(row => row.method === 'thread/unsubscribe').length, 1)
  assert.deepEqual(turnEfforts, ['high', undefined, undefined])
  await room.setModel({ room: room.id, memberId, expectedRevision: 1, ...high })
  assert.equal((await send())?.state, 'replied')
  keepEffort('high')
  await room.setModel({ room: room.id, memberId, expectedRevision: 2 })
  assert.equal((await send())?.error, 'unsupported')
  assert.equal(prompts.length, 4)
  assert.equal(conversations.size, 1)
})
