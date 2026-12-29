import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ForkPreview, Member } from '../../contracts/room-ui/v2.js'
import { mountHost } from './mount.js'

type Event = { seq: number; time: number; type: string; data: unknown }
type Plan = {
  cut: { kind: 'exact'; seq: number }
  meta: { parentSession: string }
  beforePresetMount(ctx: unknown, agent: unknown): void
  afterPresetMount(ctx: unknown, agent: unknown): Promise<void>
}
const source = 'session-' + randomUUID()
const child = 'session-' + randomUUID()
const stamp = 1800000000000
const route = { provider: 'demo', model: 'source-model', reasoningEffort: 'high' }
const family = { ...route, token: 'PRIVATE' }
const header = { header: { config: family } }
const entry = (seq: number, type: string, data: unknown): Event => ({ seq, type, data, time: stamp + seq })

async function setup(t: TestContext) {
  const { dir, fake, plugin, request } = await mountHost(t)
  const { rooms } = plugin.runtime
  const service = rooms.create({ name: 'Team', cwd: dir, mode: 'full' })
  await service.flush()
  const room = service.id
  const sourceEvents: Event[] = [
    entry(0, 'turn/start', { turn: 1 }),
    entry(1, 'user/message', { text: 'PRIVATE user' }),
    entry(2, 'request/header', header),
    entry(3, 'assistant/message', { text: 'PRIVATE answer' }),
    entry(4, 'todo/write', { todos: [{ status: 'pending' }] }),
    entry(5, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    entry(6, 'turn/start', { turn: 2 }),
    entry(7, 'turn/end', { turn: 2, reason: { kind: 'aborted' } }),
  ]
  const state = {
    created: 0, cleared: 0, acquired: 0, disposed: 0, resolved: 0, archived: false, active: true,
    badChild: false, stored: undefined as number | undefined, attached: false, preset: 'standard',
    sourceHeader: { id: source, cwd: dir, createdAt: stamp, isSeeded: false, origin: undefined as string | undefined },
  }
  const prompts: string[] = []
  const events: Event[] = []
  const session = {
    id: child, header: { id: child, parentSession: source, cwd: dir, createdAt: stamp + 100, isSeeded: true, agentPreset: 'standard' },
    inheritedEventCount: 6, snapshotEvents: () => events,
    async readEvents(start: number, end: number) { return events.slice(start, end) },
    append(type: string, data: unknown) { events.push(entry(events.length, type, data)) },
  }
  const agent = {
    id: child, status: 'idle', session,
    inbox: { clear() { state.cleared++ }, remove() { return false } },
    model: { current: () => route },
    async whenIdle() {},
    followup(message: { content: Array<{ text: string }> }) {
      prompts.push(message.content[0]!.text)
      const turn = prompts.length + 1
      fake.emit('agent/inbox/claimed', { agent, message, turn })
      session.append('user/message', message)
      session.append('assistant/message', { turn, message: { content: [{ type: 'text', text: 'public reply' }] } })
      session.append('turn/end', { turn, reason: { kind: 'completed' } })
      fake.emit('session/event', session, events.at(-1))
    },
  }
  const query = {
    async observeSession(id: string) {
      if (id !== source && id !== child) throw Error('PRIVATE lookup')
      const original = id === source
      const rows = (original ? sourceEvents : events).slice()
      state.acquired++
      return {
        source: original && state.stored !== undefined ? 'prepared' : 'live',
        header: original ? state.sourceHeader : session.header,
        inheritedEventCount: original ? 0 : session.inheritedEventCount,
        cursor: rows.length - 1, persistedEventCount: original ? state.stored : undefined,
        projections: { values: { agentPreset: state.preset } },
        data: { async readEvents(start: number, end: number) { return rows.slice(start, end) } },
        [Symbol.dispose]() { state.disposed++ },
      }
    },
  }
  const controller = {
    async forkSession(id: string, plan: (observation: unknown) => Promise<Plan>) {
      assert.equal(id, source)
      const observation = await query.observeSession(id)
      try {
        const p = await plan(observation)
        assert.deepEqual(p.cut, { kind: 'exact', seq: 5 })
        assert.equal(p.meta.parentSession, source)
        state.created++
        events.push(...structuredClone(sourceEvents.slice(0, 6)), entry(6, 'session/end-seed', { inherited: true }))
        if (state.badChild) session.header.parentSession = 'foreign'
        p.beforePresetMount(fake.ctx, agent)
        await p.afterPresetMount(fake.ctx, agent)
        state.attached = true
        return { sessionId: child }
      } finally { observation[Symbol.dispose]() }
    },
    async resolveAgent(id: string) {
      assert.equal(id, child)
      state.resolved++
      state.attached = true
      return { agent }
    },
  }
  const old = fake.ctx.get.bind(fake.ctx)
  const agents = { ...old('agents') as object, get: (id: string) =>
    id === child && state.attached ? agent : id === source ? { status: state.active ? 'running' : 'idle' } : undefined }
  fake.ctx.get = name => {
    if (name === 'sessionQuery') return query
    if (name === 'sessionController') return controller
    if (name === 'agents') return agents
    if (name === 'workspaceRegistry') return { archivedSessionIds: state.archived ? [source] : [] }
    if (name === 'sessionProjections') return { getProjections: () => ({ values: {
      plan: { active: true }, goal: { goal: { id: 'old', revision: 1 }, updatedAt: stamp },
    } }) }
    return old(name)
  }
  const input = { room, kind: 'dsh', sessionId: source }
  const preview = async () => {
    const result = await request('POST', '/v2/member/fork/preview', input)
    assert.equal(result.status, 200, JSON.stringify(result.payload))
    return result.payload.preview as ForkPreview
  }
  const add = (id: string, patch = {}) => request('POST', '/v2/member/fork', {
    room, kind: 'dsh', handle: 'review', name: 'Reviewer', role: 'review code',
    fork: { previewId: id, confirmed: true, history: 'since-join' }, ...patch,
  })
  return { room, dir, service, state, session, input, events, sourceEvents, prompts, preview, add, fake, plugin, request }
}

test('native fork pins the confirmed turn, drops inherited work and cold-starts only the child', async t => {
  const f = await setup(t)
  const directory = await f.request('GET', '/v2/rooms')
  assert.deepEqual((directory.payload.capabilities as { memberFork: object }).memberFork, { codex: true, agy: true, dsh: true })
  const checked = await f.preview()
  assert.deepEqual(checked, { previewId: checked.previewId, ...route, preset: 'standard',
    completedAt: stamp + 5, active: true, expiresAt: checked.expiresAt })
  assert.equal(f.state.created, 0)
  f.sourceEvents.push(entry(8, 'turn/start', { turn: 3 }), entry(9, 'user/message', { text: 'PRIVATE later' }),
    entry(10, 'turn/end', { turn: 3, reason: { kind: 'completed' } }))
  const stream = await f.request('GET', '/v2/events?room=' + f.room)
  t.after(() => stream.close())
  const [a, b] = await Promise.all([f.add(checked.previewId), f.add(checked.previewId)])
  assert.equal(a.status, 200, JSON.stringify(a.payload))
  assert.deepEqual(a.payload, b.payload)
  assert.equal(f.state.created, 1)
  assert.equal(f.state.cleared, 1)
  assert.equal(f.state.resolved, 0)
  assert.equal(f.prompts.length, 0)
  assert.deepEqual(f.events.slice(7).map(e => e.type), ['todo/write', 'plan/mode', 'goal/change'])
  assert.equal(f.sourceEvents.length, 11)
  const member = a.payload.member as Member
  assert.equal(member.forked, true)
  assert.equal(member.adapter.preset, 'standard')
  assert.equal(f.plugin.runtime.adapters.get(member.id).sessionId, child)
  const original = await f.service.getState(f.room)
  assert.deepEqual(original.messages, [])
  assert.deepEqual(original.deliveries, [])
  assert.deepEqual(f.plugin.runtime.servers(), [])
  const { rooms } = f.plugin.runtime
  await rooms.close(f.room)
  f.state.attached = false
  const live = rooms.open(f.room)
  await live.send('@review first')
  await live.waitForIdle()
  assert.equal(f.state.resolved, 1)
  assert.equal(f.prompts.length, 1)
  assert.match(f.prompts[0]!, /加入到一个群聊中[\s\S]*@review[\s\S]*review code[\s\S]*\/delegate[\s\S]*first/)
  await rooms.close(f.room)
  const second = rooms.open(f.room)
  await second.send('@review second')
  await second.waitForIdle()
  assert.equal(f.prompts.length, 2)
  assert.doesNotMatch(f.prompts[1]!, /加入到一个群聊中|PRIVATE|# Identity/)
  const after = await f.request('GET', '/v2/state?room=' + f.room)
  const history = await f.request('GET', '/v2/timeline?room=' + f.room + '&view=messages')
  assert.equal((await second.getState(f.room)).deliveries.filter(d => d.state === 'replied').length, 2)
  const serialized = JSON.stringify([a.payload, original, stream.events, after.payload, history.payload])
  for (const value of [source, child, 'PRIVATE', checked.previewId]) assert.ok(!serialized.includes(value))
  assert.equal(f.state.acquired, f.state.disposed)
  assert.equal(f.fake.dsh.creates + f.fake.dsh.resumes + f.fake.dsh.disposes, 0)
  const db = new DatabaseSync(join(f.dir, 'runtime-v3.sqlite'), { readOnly: true })
  try {
    const row = db.prepare('SELECT settings FROM members WHERE room=?').get(f.room)
    const settings = JSON.parse(String(row?.settings))
    assert.equal(settings.fork.source, source)
    assert.equal(settings.binding.sessionId, child)
    assert.equal(settings.binding.firstTurnPending, false)
  } finally { db.close() }
  await second.removeMember(member.id)
  assert.equal(f.state.attached, true)
  assert.equal(f.fake.dsh.disposes, 0)
})

test('only the verified fork joins the workspace, without duplicating an inherited membership', async t => {
  for (const inherited of [false, true]) {
    const f = await setup(t)
    const prior = f.fake.ctx.get.bind(f.fake.ctx)
    const sessionIds: string[] = inherited ? [source, child] : []
    const writes: string[] = []
    const workspaceRegistry = {
      async resolveByPath(cwd: string) {
        return cwd === f.dir ? { sessionIds, async attachSession(id: string) { writes.push(id); sessionIds.push(id) } } : undefined
      },
    }
    f.fake.ctx.get = name => name === 'workspaceRegistry' ? workspaceRegistry : prior(name)
    const preview = await f.preview()
    assert.deepEqual(writes, [])
    assert.equal((await f.add(preview.previewId)).status, 200)
    assert.deepEqual(writes, inherited ? [] : [child])
    assert.equal(f.prompts.length, 0)
    await f.service.send('@review first')
    await f.service.waitForIdle()
    assert.deepEqual(sessionIds, inherited ? [source, child] : [child])
  }
})

test('native fork rejects foreign IDs, archived sessions, invalid cuts, role spoofing and backend switches', async t => {
  const f = await setup(t)
  const inspect = (change = {}) => f.request('POST', '/v2/member/fork/preview', { ...f.input, ...change })
  assert.equal((await inspect({ sessionId: '../PRIVATE' })).status, 400)
  assert.equal((await inspect({ threadId: source })).status, 400)
  assert.equal((await inspect({ sessionId: 'no-source' })).status, 404)
  assert.equal((await inspect({ cwd: '/missing-folder-for-branch' })).payload.code, 'fork-workspace')
  f.state.archived = true
  assert.equal((await inspect()).status, 404)
  f.state.archived = false
  f.state.sourceHeader.origin = 'subagent'
  assert.equal((await inspect()).status, 404)
  f.state.sourceHeader.origin = undefined
  f.state.stored = 5
  assert.equal((await inspect()).payload.code, 'fork-no-turn')
  f.state.stored = 6
  const { previewId } = await f.preview()
  assert.equal((await f.add(previewId, { sessionId: source })).status, 403)
  assert.equal((await f.add(previewId, { kind: 'codex', transport: 'app-server' })).status, 400)
  assert.equal((await f.add(previewId, { preset: 'another' })).status, 400)
  assert.equal((await f.add(previewId, { provider: 'other' })).payload.code, 'fork-provider')
  f.state.preset = 'another'
  assert.equal((await f.add(previewId)).payload.code, 'fork-changed')
  assert.equal(f.state.created, 0)
  assert.equal(f.state.acquired, f.state.disposed)
  assert.equal(f.prompts.length, 0)
})

test('wrong native lineage prevents a member from being published or later receiving a task', async t => {
  const f = await setup(t)
  f.state.badChild = true
  assert.equal((await f.add((await f.preview()).previewId)).payload.code, 'fork-changed')
  assert.equal(f.state.cleared, 0)
  assert.equal((await f.service.getState(f.room)).members.length, 0)
  assert.equal((await f.preview()).checkPrevious, true)
})

test('a changed native seed is fenced before resolving its Agent after a reopen', async t => {
  const f = await setup(t)
  const added = await f.add((await f.preview()).previewId)
  assert.equal(added.status, 200)
  await f.plugin.runtime.rooms.close(f.room)
  f.events[6] = entry(6, 'session/end-seed', {})
  const room = f.plugin.runtime.rooms.open(f.room)
  await room.send('@review do not run')
  await room.waitForIdle()
  assert.equal((await room.getState(f.room)).deliveries[0]?.state, 'failed')
  assert.equal(f.prompts.length, 0)
  assert.equal(f.state.resolved, 0)
  assert.equal(f.fake.dsh.resumes, 0)
})
