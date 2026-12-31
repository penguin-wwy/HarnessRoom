import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { WebSocketServer } from 'ws'
import { openRuntime, type ForkPreviewInput, type RoomEvent } from '../src/index.js'
import { databaseName } from '../src/storage/files.js'
import { until } from './fixtures/sql-room.js'

const owner = { kind: 'human', principalId: 'owner' } as const
const options = { timeout: 20_000, skip: process.platform === 'win32' }
const source = randomUUID()
const cut = randomUUID()
const privateText = 'PRIVATE_CONTENT'
const modelProvider = 'fixture'

/** Full Host -> IPC -> persistent Worker -> Unix WebSocket, with no actual Codex installation. */
async function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'branch-'))
  const home = process.env.CODEX_HOME
  process.env.CODEX_HOME = cwd
  mkdirSync(join(cwd, 'app-server-control'))
  mkdirSync(join(cwd, 'other'))
  const http = createServer()
  const daemon = new WebSocketServer({ server: http, path: '/rpc' })
  const calls: Array<{ method: string; target?: string }> = []
  const prompts: string[] = []
  const introductions: string[] = []
  const branches: string[] = []
  const inserted = new Set<string>()
  const state = {
    active: true, mismatch: false, stale: false, hide: false, empty: false, wrongParent: false,
    lost: false, hold: false, newHead: false, provider: modelProvider,
  }
  let release: (() => void) | undefined
  const turn = { id: cut, status: 'completed', completedAt: 1800000000, items: [] }
  daemon.on('connection', socket => {
    const send = (value: object) => socket.send(JSON.stringify(value))
    socket.on('message', raw => {
      const { id, method, params: p } = JSON.parse(raw.toString())
      const reply = (result: object) => send({ id, result })
      const target = p?.threadId
      calls.push({ method, target })
      if (method === 'initialize') return reply({})
      if (method === 'initialized') return
      const info = (key: string) => ({
        id: key, cwd, modelProvider: state.provider, model: 'fixture-model', reasoningEffort: 'high',
        preview: privateText, name: privateText, ephemeral: false,
        forkedFromId: key === source ? null : state.wrongParent ? randomUUID() : source,
        status: { type: key === source && state.active ? 'active' : 'idle' },
      })
      if (method === 'thread/list') {
        assert.deepEqual(p.includedThreadIds, [source])
        assert.equal(p.currentAccountOnly, true)
        assert.equal(p.archived, false)
        return reply({ data: state.hide ? [] : [info(source)] })
      }
      if (method === 'thread/read') {
        assert.equal(p.includeTurns, false)
        return reply({ thread: info(target) })
      }
      if (method === 'thread/turns/list') {
        assert.equal(p.itemsView, 'notLoaded')
        assert.equal(p.sortDirection, 'desc')
        if (target !== source) return reply({ data: [state.stale ? { ...turn, id: randomUUID() } : turn] })
        if (state.empty) return reply({ data: [] })
        return reply({ data: [{ id: randomUUID(), status: state.newHead ? 'completed' : 'inProgress',
          completedAt: 1800000500 }, turn] })
      }
      const opened = (key: string) => ({
        thread: info(key), cwd, modelProvider: state.provider, approvalPolicy: 'never',
        sandbox: { type: state.mismatch ? 'dangerFullAccess' : 'readOnly' }, model: 'fixture-model', reasoningEffort: 'high',
      })
      if (method === 'thread/fork') {
        assert.equal(target, source)
        assert.equal(p.lastTurnId, cut)
        assert.equal(p.excludeTurns, true)
        assert.equal(p.sandbox, 'read-only')
        assert.equal(p.modelProvider, modelProvider)
        assert.equal(p.config.model_reasoning_effort, 'high')
        const key = randomUUID()
        branches.push(key)
        if (state.hold) { release = () => reply(opened(key)); return }
        return reply(opened(key))
      }
      assert.notEqual(target, source, 'never subscribe to, initialize, cancel or run the source')
      if (method === 'thread/inject_items') {
        assert.ok(branches.includes(target))
        assert.equal(p.items.length, 1)
        assert.equal(p.items[0].role, 'developer')
        introductions.push(p.items[0].content[0].text)
        inserted.add(target)
        if (state.lost) return socket.close()
        return reply({})
      }
      if (method === 'thread/resume') {
        assert.ok(inserted.has(target))
        return reply(opened(target))
      }
      if (method === 'thread/start') return reply(opened(randomUUID()))
      if (method === 'turn/start') {
        prompts.push(p.input[0].text)
        const turnId = randomUUID()
        reply({ turn: { id: turnId } })
        send({ method: 'item/completed', params: { threadId: target, turnId, item: {
          type: 'agentMessage', phase: 'final_answer', text: 'done'
        } } })
        send({ method: 'turn/completed', params: { threadId: target, turn: { id: turnId, status: 'completed' } } })
        return
      }
      assert.fail('unexpected method ' + method)
    })
  })
  http.listen(join(cwd, 'app-server-control', 'app-server-control.sock'))
  await once(http, 'listening')
  const boot = () => openRuntime({ dataDir: join(cwd, 'store'), storage: 'sqlite', identityRef: 'test-owner' })
  let rt = await boot()
  const db = new DatabaseSync(join(cwd, 'store', databaseName), { readOnly: true })
  t.after(async () => {
    db.close()
    try { await rt.dispose() } finally {
      for (const ws of daemon.clients) ws.terminate()
      daemon.close()
      http.close()
      if (home === undefined) delete process.env.CODEX_HOME
      else process.env.CODEX_HOME = home
      rmSync(cwd, { recursive: true, force: true })
    }
  })
  const room = rt.rooms.create({ name: 'Lab', cwd, mode: 'full' })
  await room.flush()
  const input: ForkPreviewInput = { room: room.id, threadId: source, kind: 'codex', transport: 'app-server' }
  const preview = () => rt.application.previewMemberFork(owner, input)
  const confirm = (previewId: string, history: 'since-join' | 'room' = 'since-join') => ({
    kind: 'codex' as const, transport: 'app-server' as const, room: room.id, handle: 'review', role: 'Reviewer',
    fork: { previewId, confirmed: true as const, history },
  })
  return {
    room, db, cwd, state, calls, input, preview, confirm, introductions, branches, prompts, release: () => release?.(),
    get rt() { return rt },
    async reopen() { await rt.dispose(); rt = await boot(); return rt.rooms.open(room.id) },
  }
}

test('a fork persists one pinned branch and never imports private messages into the public feed', options, async t => {
  const f = await fixture(t)
  const events: RoomEvent[] = []
  f.room.subscribe(f.room.id, e => events.push(e))
  const preview = await f.preview()
  assert.equal(preview.completedAt, 1800000000000)
  assert.equal(preview.active, true)
  assert.equal(f.branches.length, 0)
  f.state.newHead = true
  const input = f.confirm(preview.previewId)
  const add = () => f.rt.application.addForkedMember(owner, input)
  const [a, b] = await Promise.all([add(), add()])
  assert.deepEqual(a, b)
  assert.equal(f.branches.length, 1)
  assert.equal(f.prompts.length, 0)
  assert.equal(f.introductions.length, 1)
  assert.match(f.introductions[0]!, /加入到一个群聊中[\s\S]*Lab[\s\S]*@review[\s\S]*Reviewer[\s\S]*\/delegate/)
  const state = await f.room.getState(f.room.id)
  assert.equal(state.messages.length, 0)
  assert.equal(state.deliveries.length, 0)
  assert.equal(state.members[0]?.modelSettings?.providerLocked, true)
  assert.equal(state.members[0]?.forked, true)
  for (const value of [source, cut, f.branches[0]!, privateText, preview.previewId]) {
    assert.ok(!JSON.stringify([state, events, a]).includes(value))
  }
  assert.ok(!JSON.stringify(preview).includes(source))
  assert.ok(!JSON.stringify(preview).includes(privateText))
  assert.equal(f.rt.adapters.get(a.member.id).sessionId, f.branches[0])
  const restored = await f.reopen()
  await assert.rejects(add(), /fork-expired/)
  assert.equal(f.rt.servers().length, 0)
  await restored.send('@review current task')
  await restored.waitForIdle()
  assert.equal((await restored.getState(restored.id)).deliveries[0]?.state, 'replied')
  assert.equal(f.calls.find(c => c.method === 'thread/resume')?.target, f.branches[0])
  assert.equal(f.introductions.length, 1)
  assert.equal(f.prompts.length, 1)
  assert.match(f.prompts[0]!, /current task/)
  assert.doesNotMatch(f.prompts[0]!, /PRIVATE_CONTENT|加入到一个群聊/)
  await restored.removeMember(a.member.id)
  assert.equal(f.calls.filter(c => c.method === 'thread/start').length, 0)
})

test('fork inspection and confirmation are scoped to the owner, workspace, backend and room', options, async t => {
  const f = await fixture(t)
  const app = f.rt.application
  await assert.rejects(app.previewMemberFork({ kind: 'external-agent' }, f.input), /forbidden/)
  await assert.rejects(app.previewMemberFork(owner, { ...f.input, path: '/elsewhere' }), /invalid-request/)
  await assert.rejects(app.previewMemberFork(owner, { ...f.input, threadId: 'latest' }), /invalid-request/)
  assert.equal(f.rt.servers().length, 0)
  await assert.rejects(app.previewMemberFork(owner, { ...f.input, cwd: join(f.cwd, 'other') }), /fork-workspace/)
  f.state.hide = true
  await assert.rejects(f.preview(), /fork-not-found/)
  f.state.hide = false
  f.state.empty = true
  await assert.rejects(f.preview(), /fork-no-turn/)
  f.state.empty = false
  const { previewId } = await f.preview()
  const enrollment = f.confirm(previewId)
  const another = f.rt.rooms.create({ name: 'Other', cwd: f.cwd })
  const add = app.addForkedMember.bind(app)
  await assert.rejects(add({ ...owner, principalId: 'other' }, enrollment), /fork-expired/)
  await assert.rejects(add(owner, { ...enrollment, room: another.id }), /fork-expired/)
  await assert.rejects(add(owner, { ...enrollment, cwd: join(f.cwd, 'other') }), /fork-expired/)
  await assert.rejects(add(owner, { ...enrollment, transport: 'cli' }), /unsupported-action/)
  await assert.rejects(add(owner, { ...enrollment, kind: 'kimi', transport: 'acp' }), /unsupported-action/)
  await assert.rejects(add(owner, { ...enrollment, fork: { ...enrollment.fork, confirmed: false } } as unknown as typeof enrollment),
    /invalid-request/)
  assert.equal(f.branches.length, 0)
  f.state.provider = 'changed'
  await assert.rejects(add(owner, enrollment), /fork-provider/)
  assert.equal(f.branches.length, 0)
  assert.equal((await f.room.getState(f.room.id)).members.length, 0)
})

test('unverified children never receive instructions and a lost initialization cannot silently replay', options, async t => {
  const f = await fixture(t)
  for (const failure of ['wrongParent', 'stale', 'mismatch', 'lost'] as const) {
    const input = f.confirm((await f.preview()).previewId)
    f.state[failure] = true
    const action = () => f.rt.application.addForkedMember(owner, input)
    const code = failure === 'lost' ? 'fork-uncertain' : failure === 'mismatch' ? 'fork-permissions' : 'fork-changed'
    await assert.rejects(action(), { code })
    await assert.rejects(action(), { code })
    f.state[failure] = false
  }
  assert.equal(f.branches.length, 4)
  assert.equal(f.introductions.length, 1)
  const restored = await f.reopen()
  assert.equal((await restored.getState(restored.id)).members.length, 0)
  assert.equal(f.rt.servers().length, 0)
  const check = await f.preview()
  assert.equal(check.checkPrevious, true)
  assert.equal(f.branches.length, 4)
  assert.equal(f.prompts.length, 0)
  const { member } = await f.rt.application.addForkedMember(owner, f.confirm(check.previewId))
  assert.equal(f.rt.adapters.get(member.id).sessionId, f.branches[4])
  assert.equal((await f.preview()).checkPrevious, undefined)
})

test('a pending fork reserves its handle and keeps the confirmed directory across a room edit', options, async t => {
  const f = await fixture(t)
  f.state.hold = true
  const input = f.confirm((await f.preview()).previewId)
  const adding = f.rt.application.addForkedMember(owner, input)
  await until(() => f.branches.length === 1)
  const row = f.db.prepare('SELECT header FROM rooms WHERE room=?').get(f.room.id)
  assert.equal(JSON.parse(String(row?.header)).pendingFork.previewId, input.fork.previewId)
  assert.equal((await f.room.getState(f.room.id)).members.length, 0)
  await assert.rejects(f.rt.application.addForkedMember(owner, { ...input, role: 'different' }), /request-conflict/)
  assert.throws(() => f.room.addMember({ kind: 'codex', handle: 'review' }), /member-busy/)
  await assert.rejects(f.rt.rooms.archive(f.room.id), /member-busy/)
  const project = join(f.cwd, 'another project')
  mkdirSync(project)
  await f.room.setRoomCwd({ room: f.room.id, expectedCwd: f.cwd, cwd: project })
  f.release()
  const { member } = await adding
  assert.equal(f.introductions.length, 1)
  assert.equal(f.rt.rooms.modelScope(f.room.id, member.id).cwd, f.cwd)
  const restored = await f.reopen()
  assert.equal((await restored.getState(restored.id)).room.cwd, project)
  assert.equal(f.rt.rooms.modelScope(restored.id, member.id).cwd, f.cwd)
})

test('full rooms keep separate history boundaries for existing threads and reset creates a clean session', options, async t => {
  const f = await fixture(t)
  const seed = f.room.addMember({ kind: 'codex', handle: 'seed' })
  await f.room.send('@seed earlier-visible-message')
  await f.room.waitForIdle()
  await f.room.removeMember(seed.id)
  const fresh = await f.rt.application.addForkedMember(owner, f.confirm((await f.preview()).previewId))
  await f.rt.application.addForkedMember(owner, {
    ...f.confirm((await f.preview()).previewId, 'room'), handle: 'withhistory',
  })
  const restored = await f.reopen()
  await restored.send('@review first')
  await restored.waitForIdle()
  await restored.send('@withhistory second')
  await restored.waitForIdle()
  assert.equal(f.prompts.length, 3)
  assert.doesNotMatch(f.prompts[1]!, /earlier-visible-message/)
  assert.match(f.prompts[2]!, /earlier-visible-message/)
  await restored.control(fresh.member.id, 'reset')
  await restored.send('@review after-reset')
  await restored.waitForIdle()
  assert.equal(f.branches.length, 2)
  assert.equal(f.introductions.length, 2)
  assert.equal(f.calls.filter(c => c.method === 'thread/start').length, 2)
  const check = await f.reopen()
  assert.deepEqual((await check.getState(check.id)).members.map(m => m.forked), [undefined, true])
  assert.notEqual(f.rt.adapters.get(fresh.member.id).sessionId, f.branches[0])
})

test('a fork confirmation expires before it can create a new thread', options, async t => {
  const f = await fixture(t)
  const preview = await f.preview()
  t.mock.method(Date, 'now', () => preview.expiresAt + 1)
  await assert.rejects(f.rt.application.addForkedMember(owner, f.confirm(preview.previewId)), /fork-expired/)
  assert.equal(f.branches.length, 0)
})
