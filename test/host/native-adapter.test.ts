/** F3.6b: the DSH Native Adapter against a fake agent registry, event bus and clock. */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { AdapterBinding, AgentAdapter, AgentEvent, DispatchResult, NativeAgentSpec } from '../../vendor/agent-room-runtime/index.js'
import { createNativeAdapter, type NativeClock } from '../../src/integrations/dsh/native-adapter.js'

interface FakeAgent {
  id: string
  session: { id: string; header: { id: string; cwd: string }; events: unknown[]; snapshotEvents(): unknown[] }
  status?: 'idle' | 'running'
  inbox: { remove(id: string): boolean }
  whenIdle(): Promise<void>
  followup(message: unknown): void
  cancel(): void
  model: { current(): unknown; select?(value: unknown): unknown }
  messages: unknown[]
}

function fakeHost(options: { createGate?: Promise<void>; resumeGate?: Promise<void>; persisted?: boolean; manualClaim?: boolean; agentCtx?: unknown } = {}) {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  const state = { creates: 0, resumes: 0, followups: 0, cancels: 0, disposes: 0, created: [] as unknown[], resumed: [] as unknown[] }
  const live: FakeAgent[] = []
  const make = (id: string): FakeAgent => {
    let turn = 0
    const agent: FakeAgent = {
      id, status: 'idle',
      session: { id, header: { id, cwd: '/tmp' }, events: [], snapshotEvents() { return this.events } },
      inbox: { remove() { return false } },
      whenIdle: () => new Promise(() => {}),
      followup(message) {
        state.followups += 1
        agent.messages.push(message)
        if (options.manualClaim) return
        for (const event of agent.session.events as Array<{ type: string; data: { turn: number } }>) {
          if (event.type === 'turn/end') turn = Math.max(turn, event.data.turn)
        }
        emit('agent/inbox/claimed', { agent, message, turn: ++turn })
      },
      cancel(_cause?: unknown, options?: unknown) {
        assert.deepEqual(options, { keepInbox: true })
        state.cancels += 1
      },
      model: { current: () => ({ model: 'reported-model', reasoningEffort: 'high', secret: 'PRIVATE' }) },
      messages: [],
    }
    live.push(agent)
    return agent
  }
  const emit = (event: string, ...args: unknown[]): void => { for (const listener of handlers.get(event) ?? []) listener(...args) }
  const handle = (agent: FakeAgent) => ({
    agent,
    dispose: async () => { state.disposes += 1; emit('agent/disposed', { agent }) },
  })
  const agents = {
    async create(opts: { sessionId: string; setup?(ctx: unknown): Promise<void> }) {
      state.creates += 1
      state.created.push(opts)
      if (options.createGate !== undefined) await options.createGate
      await opts.setup?.(options.agentCtx ?? {})
      return handle(make(opts.sessionId))
    },
    async resume(opts: { resumeSessionId: string; setup?(ctx: unknown): Promise<void> }) {
      state.resumes += 1
      state.resumed.push(opts)
      if (options.resumeGate !== undefined) await options.resumeGate
      await opts.setup?.(options.agentCtx ?? {})
      return handle(make(opts.resumeSessionId))
    },
    async withoutInitiator<T>(callback: () => Promise<T>): Promise<T> { return callback() },
  }
  const ctx = {
    on(event: string, listener: (...args: unknown[]) => void) {
      const set = handlers.get(event) ?? new Set()
      set.add(listener)
      handlers.set(event, set)
      return () => { set.delete(listener) }
    },
    get(name: string): unknown {
      if (name === 'agents') return agents
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-provider', model: 'default-model', reasoningEffort: 'medium' }) }
      if (name === 'sessionPersistence' && options.persisted !== undefined) return { stat: async () => options.persisted }
      return undefined
    },
  }
  return { ctx, agents, emit, make, state, last: (): FakeAgent => live[live.length - 1]! }
}

function manualClock() {
  const timers = new Map<number, { fn: () => void; at: number }>()
  let now = 0
  let id = 0
  const clock: NativeClock = {
    setTimeout(fn, ms) { const handle = ++id; timers.set(handle, { fn, at: now + ms }); return handle },
    clearTimeout(handle) { timers.delete(handle as number) },
  }
  return {
    clock,
    advance(ms: number) {
      now += ms
      for (const [handle, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(handle)
          timer.fn()
        }
      }
    },
  }
}

function stream(emit: (event: string, ...args: unknown[]) => void, agent: FakeAgent) {
  let revision = 0
  const next = (override?: number): number => {
    const current = override ?? revision + 1
    if (override === undefined) revision = current
    return current
  }
  const send = (frame: unknown): void => emit('agent/assistant-stream', { agent, frame })
  return {
    start(input: { turn: number; step?: number; attemptId: string; revision?: number }) {
      send({ type: 'start', turn: input.turn, step: input.step ?? 1, attemptId: input.attemptId, revision: next(input.revision), index: 0 })
    },
    chunk(attemptId: string, text: string, override?: number) {
      send({ type: 'chunk', attemptId, revision: next(override), index: 0, chunk: { type: 'text-delta', text } })
    },
    end(attemptId: string, outcome: unknown = { kind: 'committed', eventType: 'assistant/message' }, override?: number) {
      send({ type: 'end', attemptId, revision: next(override), index: 0, outcome })
    },
  }
}

function endTurn(emit: (event: string, ...args: unknown[]) => void, agent: FakeAgent, turn: number, reason: unknown = { kind: 'completed' }): void {
  emit('session/event', agent.session, { type: 'turn/end', data: { turn, reason } })
}

const member: NativeAgentSpec = { kind: 'dsh', memberId: 'm1', roomId: 'room-1', cwd: '/tmp' }
test('a native coordinator masks inherited tools and rejects direct calls without mounting a preset', async () => {
  const filters: unknown[] = []
  const guards: Array<() => string> = []
  const tools = { restrict(filter: unknown) { filters.push(filter) }, guard(rule: () => string) { guards.push(rule) } }
  const host = fakeHost({ agentCtx: { tools } })
  let lookups = 0
  const svc = services(host, {
    agentPresets: { mount() { assert.fail('a coordinator must not mount a preset') } },
    workspaceRegistry: { resolveByPath() { lookups++ } },
  })
  const adapter = createNativeAdapter(svc, { ...member, coordinator: true })
  try {
    await adapter.connect()
    assert.equal(lookups, 0, 'a private coordinator is not a workspace member')
    assert.deepEqual(filters, [{ allow: [] }])
    assert.match(guards[0]!(), /only propose/)
  } finally { await adapter.dispose() }
})

test('a native coordinator cannot silently fall back when the scoped tool policy is unavailable', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter(services(host), { ...member, coordinator: true })
  try {
    await assert.rejects(adapter.connect())
    assert.equal(host.state.followups, 0)
  } finally { await adapter.dispose() }
})
const savedBinding: AdapterBinding = { memberId: 'm1', kind: 'dsh', cwd: '/tmp', sessionId: 'session-1', firstTurnPending: false }
const request = (executionId: string) => ({ taskId: `task-${executionId}`, executionId, input: 'Current request from human:\nhello' })

function collect(adapter: AgentAdapter): AgentEvent[] {
  const events: AgentEvent[] = []
  adapter.subscribe(event => events.push(event))
  return events
}

/** Resolve after the microtasks that follow a synchronous fake call. */
const tick = (): Promise<void> => new Promise(resolve => setImmediate(resolve))

function services(host: ReturnType<typeof fakeHost>, overrides: Record<string, unknown> = {}) {
  const warnings: string[] = []
  return {
    ctx: { ...host.ctx, get: (key: string) => Object.hasOwn(overrides, key) ? overrides[key] : host.ctx.get(key) },
    logger: { warn(...args: unknown[]) { warnings.push(args.join(' ')) } }, warnings,
  }
}

function liveSession(workspaceRegistry?: unknown) {
  const host = fakeHost({ manualClaim: true, persisted: true })
  const agent = host.make(savedBinding.sessionId!)
  // Version 0.1.0 did not put the member id on its persisted relays.
  const source = { kind: 'harness-room', form: 'relay', roomId: member.roomId }
  agent.session.events.push(
    { type: 'user/message', data: { source } },
    { type: 'turn/end', data: { turn: 1 } },
    { type: 'session/title', data: { title: 'PRIVATE rename' } },
  )
  const agents = { ...host.agents, get: (_id: string): FakeAgent | undefined => agent }
  const sessionController = { resolveAgent: async (_id: string) => ({ agent }) }
  const svc = services(host, { agents, sessionController, workspaceRegistry })
  return { host, agent, agents, sessionController, source, svc }
}

test('a member joins its existing workspace once per session, including after a reset', async () => {
  const host = fakeHost({ persisted: true })
  const sessionIds: string[] = []
  const paths: string[] = []
  const workspaceRegistry = {
    async resolveByPath(cwd: string) {
      paths.push(cwd)
      return { sessionIds, async attachSession(id: string) { sessionIds.push(id) } }
    },
  }
  const adapter = createNativeAdapter(services(host, { workspaceRegistry }), member)
  assert.deepEqual(paths, [], 'registering a member does not open a session')
  const first = adapter.execute(request('first'))
  await tick()
  const id = host.last().id
  assert.deepEqual(sessionIds, [id])
  endTurn(host.emit, host.last(), 1, { kind: 'cancelled' })
  await first
  await adapter.connect()
  await adapter.reconnect()
  assert.deepEqual(sessionIds, [id], 'a resume must preserve membership and ordering')
  await adapter.reset()
  await adapter.connect()
  assert.notEqual(adapter.sessionId, id)
  assert.deepEqual(sessionIds, [id, adapter.sessionId])
  assert.ok(paths.every(cwd => cwd === member.cwd))
  await adapter.dispose()
})

test('verified saved and live private sessions gain workspace membership without sending a prompt', async () => {
  for (const live of [false, true]) {
    const { host, agents, sessionController } = liveSession()
    const sessionIds: string[] = []
    const svc = services(host, {
      ...(live && { agents, sessionController }),
      workspaceRegistry: { resolveByPath: async () => ({ sessionIds, async attachSession(id: string) { sessionIds.push(id) } }) },
    })
    const adapter = createNativeAdapter(svc, member, savedBinding)
    await adapter.connect()
    assert.deepEqual(sessionIds, [savedBinding.sessionId])
    await adapter.disconnect()
    sessionIds.length = 0
    await adapter.connect()
    assert.deepEqual(sessionIds, [savedBinding.sessionId], 'the workspace could have been recreated while disconnected')
    assert.equal(host.state.resumes, live ? 0 : 2)
    assert.equal(host.state.creates + host.state.followups, 0)
    await adapter.dispose()
    assert.equal(host.state.disposes, live ? 0 : 2)
  }
})

test('DSH 0.4 preserves workspace ownership and only attaches an unowned session to a unique match', async () => {
  const host = fakeHost({ persisted: true })
  const writes: string[] = []
  const workspace = (name: string) => ({ async attachSession(id: string) { writes.push(name + ':' + id) } })
  const first = workspace('first')
  const second = workspace('second')
  let owner: typeof first | undefined = second
  let matches = [first, second]
  const workspaceRegistry = {
    resolveBySession: () => owner,
    findByMainDirectory: async () => matches,
    resolveByPath: async () => first,
  }
  const adapter = createNativeAdapter(services(host, { workspaceRegistry }), member, savedBinding)
  await adapter.connect()
  assert.deepEqual(writes, [], 'a workspace chosen by DSH takes precedence over the first path match')
  owner = undefined
  await adapter.reconnect()
  assert.deepEqual(writes, [], 'never choose between two workspaces by list order')
  matches = []
  await adapter.connect()
  assert.deepEqual(writes, [], 'an empty result must not fall back to a different lookup')
  matches = [second]
  await adapter.connect()
  assert.deepEqual(writes, ['second:session-1'])
  await adapter.dispose()
})

test('a private turn that starts during workspace registration keeps the room request queued', async () => {
  const { host, agent, svc } = liveSession({
    resolveByPath: async () => ({ async attachSession() { agent.status = 'running' } }),
  })
  const adapter = createNativeAdapter(svc, member, savedBinding)
  assert.deepEqual(await adapter.execute(request('overlap')), { status: 'busy' })
  assert.equal(host.state.followups, 0)
  agent.status = 'idle'
  const sent = adapter.execute(request('overlap'))
  await tick()
  assert.equal(host.state.followups, 1)
  host.emit('agent/inbox/claimed', { agent, message: agent.messages[0], turn: 2 })
  endTurn(host.emit, agent, 2, { kind: 'cancelled' })
  assert.equal((await sent).status, 'cancelled')
  await adapter.dispose()
})

test('workspace lookup and attachment can retry without interrupting delivery or leaking paths', async () => {
  const host = fakeHost()
  const joined: string[] = []
  let attempts = 0
  const failure = new Error('PRIVATE /folder/token')
  const svc = services(host, { workspaceRegistry: {
    async resolveByPath() {
      if (++attempts === 1) return undefined
      if (attempts === 2) throw failure
      return { async attachSession(id: string) {
        if (attempts === 3) throw failure
        joined.push(id)
      } }
    },
  } })
  const adapter = createNativeAdapter(svc, member)
  for (let turn = 1; turn <= 4; turn++) {
    const running = adapter.execute(request(String(turn)))
    await tick()
    const agent = host.last()
    agent.session.events.push({ type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text: 'reply' }] } } })
    endTurn(host.emit, agent, turn)
    assert.equal((await running).status, 'completed')
  }
  assert.equal(host.state.creates, 1)
  assert.equal(host.state.followups, 4)
  assert.deepEqual(joined, [adapter.sessionId])
  assert.equal(svc.warnings.length, 2)
  assert.ok(svc.warnings.every(line => line.includes('workspace-attach')))
  assert.doesNotMatch(svc.warnings.join(' '), /PRIVATE|folder|token|harness-[a-f0-9]{8}-/)
  await adapter.dispose()
})

test('shared DSH replies belong to the claimed room message, including a private steer in its turn', async () => {
  const { host, agent, svc } = liveSession()
  const adapter = createNativeAdapter(svc, member, savedBinding)
  const events = collect(adapter)
  const turns: string[] = []
  adapter.subscribeEvidence?.(e => { if (e.kind === 'located') turns.push(e.turn) })
  const frames = stream(host.emit, agent)
  const claim = (message: unknown, turn: number) => host.emit('agent/inbox/claimed', { agent, message, turn })
  const record = (turn: number | undefined, text: string) => agent.session.events.push({
    type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text }] } },
  })
  agent.status = 'running'
  assert.deepEqual(await adapter.execute(request('A')), { status: 'busy' })
  assert.equal(host.state.followups, 0)
  agent.status = 'idle'
  const result = adapter.execute(request('A'))
  await tick()
  const message = agent.messages[0] as { id: string }
  assert.ok(message.id)
  assert.equal(host.state.creates + host.state.resumes, 0)

  // Neither an earlier private request nor a lookalike Agent can claim the room delivery.
  claim({ id: 'private' }, 2)
  host.emit('agent/inbox/claimed', { agent: { ...agent }, message, turn: 2 })
  frames.start({ turn: 2, attemptId: 'direct' })
  frames.chunk('direct', 'PRIVATE draft')
  frames.end('direct')
  record(2, '/delegate @other PRIVATE reply')
  endTurn(host.emit, agent, 2)
  assert.equal((await adapter.snapshot())?.preview, '')
  assert.deepEqual(turns, [])
  assert.equal(adapter.ownsToolCall?.('A', agent, 'private-call'), false)

  claim(message, 3)
  frames.start({ turn: 3, attemptId: 'before' })
  frames.chunk('before', 'working')
  frames.end('before')
  claim({ id: 'B', content: [{ type: 'text', text: 'PRIVATE steer' }] }, 3)
  host.emit('session/event', agent.session, { type: 'tool/call', data: { turn: 3, callId: 'ok' } })
  host.emit('session/event', agent.session, { type: 'tool/call', data: { turn: 4, callId: 'private-call' } })
  assert.equal(adapter.ownsToolCall?.('A', agent, 'ok'), true)
  assert.equal(adapter.ownsToolCall?.('A', { ...agent }, 'ok'), false)
  assert.equal(adapter.ownsToolCall?.('A', agent, 'private-call'), false)
  assert.equal(adapter.ownsToolCall?.('X', agent, 'ok'), false)
  host.emit('session/event', agent.session, { type: 'tool/result', data: { turn: 3, message: { toolCallId: 'ok' } } })
  assert.equal(adapter.ownsToolCall?.('A', agent, 'ok'), false)

  // A missed final stream is recovered only from the exact assistant turn.
  record(3, 'C')
  record(undefined, 'PRIVATE no turn')
  record(4, 'PRIVATE later')
  frames.start({ turn: 4, attemptId: 'later' })
  frames.chunk('later', 'PRIVATE')
  endTurn(host.emit, agent, 4)
  host.emit('session/event', agent.session, { type: 'turn/end', data: { reason: { kind: 'completed' } } })
  assert.equal((await adapter.snapshot())?.preview, 'working')
  endTurn(host.emit, agent, 3)
  assert.deepEqual(await result, { status: 'completed', text: 'C', modelInfo: adapter.modelInfo })
  assert.deepEqual(turns, ['3'])
  assert.doesNotMatch(JSON.stringify([events, svc.warnings, agent.messages]), /PRIVATE/)
  assert.equal(host.state.followups, 1)
  await adapter.disconnect()
  await adapter.reconnect()
  await adapter.reset()
  await adapter.dispose()
  assert.equal(host.state.disposes + host.state.cancels, 0)
})

test('the registry, ordinary session controller and prior relay must agree before sharing a live Agent', async () => {
  for (const conflict of ['room', 'member', 'cwd', 'missing', 'controller', 'replacement', 'fork'] as const) {
    let lookups = 0
    const { host, agent, agents, sessionController, source, svc } = liveSession({ resolveByPath() { lookups++ } })
    if (conflict === 'room') source.roomId = 'other'
    if (conflict === 'member') Object.assign(source, { memberId: 'other' })
    if (conflict === 'cwd') agent.session.header.cwd = '/other'
    if (conflict === 'missing') agent.session.events = [{ type: 'user/message', data: { source: { kind: 'user' } } }]
    if (conflict === 'controller') sessionController.resolveAgent = async () => ({ agent: { ...agent } })
    if (conflict === 'replacement') sessionController.resolveAgent = async () => {
      agents.get = () => ({ ...agent })
      return { agent }
    }
    if (conflict === 'fork') Object.assign(agent.session.header, { isSeeded: true })
    const adapter = createNativeAdapter(svc, member, savedBinding)
    assert.deepEqual(await adapter.execute(request(conflict)), { status: 'failed', code: 'resume_failed',
      nativeFailure: { stage: 'session-open', reason: 'binding-mismatch' } }, conflict)
    await adapter.dispose()
    assert.equal(lookups, 0, 'unverified sessions must not be registered in any workspace')
    assert.equal(host.state.creates + host.state.resumes + host.state.followups + host.state.disposes, 0)
    assert.doesNotMatch(svc.warnings.join(' '), /PRIVATE/)
  }
})

test('a live preset change cannot silently alter room tools or remount a private Agent', async () => {
  const { host, agent, agents, sessionController } = liveSession()
  const ctx = {}
  Object.assign(agent, { ctx })
  let preset = 'room-tools'
  const svc = services(host, { agents, sessionController, agentPresets: {
    mount: () => assert.fail('a borrowed Agent has its own setup'),
    composedPreset(actual: unknown) { assert.equal(actual, ctx); return preset },
    presetForSession: () => 'room-tools',
  } })
  const adapter = createNativeAdapter(svc, { ...member, preset }, savedBinding)
  await adapter.connect()
  preset = 'other-tools'
  assert.deepEqual(await adapter.execute(request('preset')), { status: 'failed', code: 'resume_failed',
    nativeFailure: { stage: 'preset-mount', reason: 'preset-mismatch' } })
  assert.equal(host.state.followups, 0)
  preset = 'room-tools'
  await adapter.connect()
  await adapter.dispose()
  assert.equal(host.state.disposes, 0)
})

test('an unclaimed room message never uses the next private reply and cancellation only removes that message', async () => {
  const { host, agent, svc } = liveSession()
  const adapter = createNativeAdapter(svc, member, savedBinding)
  const removed: string[] = []
  agent.inbox.remove = id => { removed.push(id); return true }
  const first = adapter.execute(request('queued'))
  await tick()
  assert.equal(await adapter.cancel('task-queued'), true)
  assert.deepEqual(await first, { status: 'cancelled' })
  assert.deepEqual(removed, [(agent.messages[0] as { id: string }).id])
  assert.equal(host.state.cancels, 0)

  const second = adapter.execute(request('discarded'))
  await tick()
  host.emit('agent/inbox/discarded', { agent, message: agent.messages[0] })
  assert.equal((await adapter.snapshot())?.executionId, 'discarded')
  host.emit('agent/inbox/discarded', { agent, message: agent.messages[1] })
  assert.deepEqual(await second, { status: 'cancelled' })

  let idle!: () => void
  agent.whenIdle = () => new Promise(resolve => { idle = resolve })
  const last = adapter.execute(request('uncertain'))
  await tick()
  endTurn(host.emit, agent, 2)
  idle()
  assert.deepEqual(await last, { status: 'interrupted' })
  assert.deepEqual(await adapter.execute(request('again')), { status: 'interrupted' })
  assert.equal(await adapter.recover(), true)
  assert.equal(host.state.followups, 3)
  await adapter.dispose()
  assert.equal(host.state.disposes, 0)
})

test('a cancelled claim returned before its first step cannot be replayed by subsequent private chat', async () => {
  const { host, agent, svc } = liveSession()
  const adapter = createNativeAdapter(svc, member, savedBinding)
  const pending = adapter.execute(request('cancel'))
  await tick()
  const message = agent.messages[0] as { id: string }
  const removed: string[] = []
  agent.inbox.remove = id => { removed.push(id); return true }
  host.emit('agent/inbox/claimed', { agent, message, turn: 2 })
  await adapter.cancel('task-cancel')
  host.emit('agent/inbox/inserted', { agent, message: { id: 'private' } })
  host.emit('agent/inbox/inserted', { agent, message })
  endTurn(host.emit, agent, 2, { kind: 'aborted' })
  assert.deepEqual(await pending, { status: 'cancelled' })
  assert.deepEqual(removed, [message.id])
  assert.equal(host.state.cancels, 1)
  await adapter.dispose()
})

test('a standalone resume racing a room resume is verified once and used without a second prompt', async () => {
  const { host, agent, agents, svc } = liveSession()
  let published = false
  agents.get = () => published ? agent : undefined
  agents.resume = async () => {
    published = true
    throw Object.assign(new Error('writer held'), { name: 'SessionAlreadyOwnedError' })
  }
  const adapter = createNativeAdapter(svc, member, savedBinding)
  const pending = adapter.execute(request('race'))
  await tick()
  assert.equal(host.state.followups, 1)
  host.emit('agent/inbox/claimed', { agent, message: agent.messages[0], turn: 2 })
  endTurn(host.emit, agent, 2, { kind: 'cancelled' })
  assert.deepEqual(await pending, { status: 'cancelled' })
  assert.deepEqual(svc.warnings, [])
  await adapter.dispose()
  assert.equal(host.state.disposes, 0)
})

test('releasing a room-created Agent lets an independent private turn finish first', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  await adapter.connect()
  const agent = host.last()
  agent.status = 'running'
  let idle!: () => void
  agent.whenIdle = () => new Promise(resolve => { idle = resolve })
  const closing = adapter.dispose()
  await tick()
  assert.equal(host.state.cancels + host.state.disposes, 0)
  agent.status = 'idle'
  idle()
  await closing
  assert.equal(host.state.disposes, 1)
})

test('Native preparation classifies write ownership, registration and storage failures without leaking host errors', async () => {
  for (const [error, code, stage, reason] of [
    [new Error('PRIVATE wrapper', { cause: Object.assign(new Error('PRIVATE'), { name: 'SessionAlreadyOwnedError' }) }),
      'session_busy', 'session-write-owner', 'writer-active'],
    [new Error('session "session-1" is already owned by an active write handle'),
      'session_busy', 'session-write-owner', 'writer-active'],
    [new Error('agent "session-1" is already registered'), 'session_busy', 'agent-register', 'agent-already-registered'],
    [Object.assign(new Error('PRIVATE'), { name: 'SessionOwnershipLostError' }), 'resume_failed', 'session-write-owner', 'ownership-lost'],
    [Object.assign(new Error('PRIVATE'), { name: 'SessionAlreadyOwnedError', sessionId: 'PRIVATE-other' }),
      'resume_failed', 'session-open', 'open-failed'],
    [Object.assign(new Error('PRIVATE'), { name: 'SessionPersistenceCorruptionError' }), 'resume_failed', 'session-open', 'session-unreadable'],
    [Object.assign(new Error('PRIVATE user message and password'), { code: 'EACCES' }), 'resume_failed', 'session-open', 'open-failed'],
    [new Error('model route PRIVATE from another error'), 'resume_failed', 'session-open', 'open-failed'],
    [new Error('session message projection "PRIVATE" is already registered'), 'resume_failed', 'session-open', 'open-failed'],
  ] as const) {
    const host = fakeHost({ persisted: true })
    host.agents.resume = async () => { throw error }
    const svc = services(host)
    const adapter = createNativeAdapter(svc, { ...member, provider: 'kimi-coding', model: 'k3.1-pro',
      reasoningEffort: 'max' }, savedBinding)
    const result = await adapter.execute(request('exec-1'))
    assert.deepEqual(result, { status: 'failed', code, nativeFailure: { stage, reason } })
    assert.equal(host.state.creates + host.state.followups, 0)
    assert.equal(adapter.sessionId, savedBinding.sessionId)
    assert.equal(await adapter.snapshot(), null)
    assert.equal(svc.warnings.length, 1)
    assert.match(svc.warnings[0]!, /"memberId":"m1".*"taskId":"task-exec-1".*"executionId":"exec-1"/)
    assert.ok(svc.warnings[0]!.includes(stage))
    if (error.cause) assert.match(svc.warnings[0]!, /SessionAlreadyOwnedError/)
    if ('code' in error) assert.match(svc.warnings[0]!, /EACCES/)
    assert.doesNotMatch(JSON.stringify([result, svc.warnings]), /session-1|PRIVATE|hello|password|k3.1-pro/)
    await adapter.dispose()
  }
})

test('an unverified Agent is never adopted, disposed or sent room input, even when its session id matches', async () => {
  const host = fakeHost({ persisted: true })
  let foreign = true
  const stranger = { session: { id: savedBinding.sessionId }, followup: () => assert.fail('foreign prompt') }
  const svc = services(host, { agents: { ...host.agents, get: () => foreign ? stranger : host.last() } })
  const adapter = createNativeAdapter(svc, member, { ...savedBinding, interruptedExecutionId: 'prior' })
  assert.equal(await adapter.recover(), false)
  assert.equal(adapter.status, 'interrupted')
  assert.equal(host.state.creates + host.state.resumes + host.state.followups + host.state.disposes, 0)
  assert.match(svc.warnings[0]!, /agent-already-registered/)
  foreign = false
  assert.equal(await adapter.recover(), true)
  assert.equal(host.state.followups, 0)
  const running = adapter.execute(request('live'))
  await tick()
  host.emit('session/event', stranger.session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  host.emit('agent/disposed', { agent: stranger })
  assert.equal((await adapter.snapshot())?.executionId, 'live')
  endTurn(host.emit, host.last(), 1, { kind: 'cancelled' })
  assert.equal((await running).status, 'cancelled')
  assert.equal(host.state.resumes, 1)
  assert.equal(host.state.followups, 1)
  await adapter.dispose()
})

test('an idle renamed session with a prior direct turn resumes on its valid route without touching defaults', async () => {
  const host = fakeHost({ persisted: true })
  const route = { provider: 'kimi-coding', model: 'k3.1-pro', reasoningEffort: 'max' }
  const svc = services(host, {
    agentDefaultModel: { currentSelection() { assert.fail('the deployment default is unrelated') } },
    llm: { resolveCallConfig() { assert.fail('the selected route already matches') } },
  })
  const adapter = createNativeAdapter(svc, { ...member, ...route }, savedBinding)
  await adapter.connect()
  const target = host.last()
  target.model = { current: () => route, select() { assert.fail('no change needed') } }
  target.session.events.push(
    { type: 'user/message', data: { turn: 6 } },
    { type: 'assistant/message', data: { turn: 6, message: { content: [{ type: 'text', text: 'PRIVATE direct reply' }] } } },
    { type: 'turn/end', data: { turn: 6 } },
    { type: 'session/title', data: { title: 'Renamed' } },
  )
  target.status = 'running'
  assert.deepEqual(await adapter.execute(request('busy')), { status: 'busy' })
  assert.deepEqual(svc.warnings, [])
  assert.equal(host.state.followups, 0)
  target.status = 'idle'
  const next = adapter.execute(request('next'))
  await tick()
  endTurn(host.emit, target, 6)
  assert.equal((await adapter.snapshot())?.executionId, 'next')
  target.session.events.push({ type: 'assistant/message', data: {
    turn: 7, message: { content: [{ type: 'text', text: 'current reply' }] },
  } })
  endTurn(host.emit, target, 7)
  assert.deepEqual(await next, { status: 'completed', text: 'current reply',
    modelInfo: { model: route.model, reasoningEffort: route.reasoningEffort, source: 'reported' } })
  assert.equal(host.state.resumes, 1)
  assert.equal(target.messages.length, 1)
  assert.doesNotMatch(JSON.stringify([svc.warnings, target.messages]), /PRIVATE|Renamed/)
  await adapter.dispose()
})

test('a wrong resume handle is released once and cannot replace the saved identity', async () => {
  const host = fakeHost({ persisted: true })
  const resume = host.agents.resume.bind(host.agents)
  host.agents.resume = opts => resume({ ...opts, resumeSessionId: 'PRIVATE-other' })
  const svc = services(host)
  const adapter = createNativeAdapter(svc, member, savedBinding)
  assert.deepEqual(await adapter.execute(request('wrong')), { status: 'failed', code: 'resume_failed',
    nativeFailure: { stage: 'session-open', reason: 'binding-mismatch' } })
  assert.equal(adapter.sessionId, savedBinding.sessionId)
  assert.equal(host.state.creates + host.state.followups, 0)
  await adapter.dispose()
  assert.equal(host.state.disposes, 1)
  assert.doesNotMatch(svc.warnings.join(' '), /PRIVATE|session-1/)
})

test('session snapshots before and after dispatch have different retry semantics', async () => {
  const host = fakeHost()
  const svc = services(host)
  const adapter = createNativeAdapter(svc, member)
  await adapter.connect()
  const target = host.last()
  const fail = () => { throw new Error('PRIVATE snapshot') }
  target.session.snapshotEvents = fail
  assert.deepEqual(await adapter.execute(request('before')), { status: 'failed', code: 'native_preparation_failed',
    nativeFailure: { stage: 'session-init', reason: 'initialization-failed' } })
  assert.equal(host.state.followups, 0)
  target.session.snapshotEvents = () => []
  const sent = adapter.execute(request('after'))
  await tick()
  target.session.snapshotEvents = fail
  endTurn(host.emit, target, 1)
  assert.deepEqual(await sent, { status: 'failed', code: 'backend_failure' })
  assert.equal(host.state.followups, 1)
  assert.match(svc.warnings.at(-1)!, /after.*result-read/)
  assert.doesNotMatch(svc.warnings.join(' '), /PRIVATE/)
  await adapter.dispose()
})

test('mount, session initialization and registration failures remain distinct and do not publish a binding', async () => {
  for (const stage of ['preset-mount', 'session-init', 'agent-register'] as const) {
    const host = fakeHost()
    const cause = Object.assign(new TypeError('Bearer PRIVATE and hello'), { code: 'PRIVATE_TOKEN' })
    const svc = services(host, { agentPresets: { async mount() { if (stage === 'preset-mount') throw cause } } })
    host.agents.create = async opts => {
      if (stage !== 'session-init') await opts.setup?.({})
      throw cause
    }
    const adapter = createNativeAdapter(svc, member)
    const result = await adapter.execute(request('e'))
    assert(result.status === 'failed')
    assert.equal(result.code, 'native_preparation_failed')
    assert.equal(result.nativeFailure?.stage, stage)
    assert.equal(adapter.sessionId, undefined)
    assert.equal(host.state.followups, 0)
    assert.match(svc.warnings[0]!, /TypeError/)
    assert.doesNotMatch(JSON.stringify(svc.warnings), /PRIVATE|Bearer|hello/)
    await adapter.dispose()
  }
})

test('model resolution, selection and readback failures remain pre-dispatch and can retry on the same handle', async () => {
  const host = fakeHost()
  const desired = { provider: 'kimi-coding', model: 'k3.1-pro', reasoningEffort: 'max' }
  let phase = 'resolve'
  const svc = services(host, {
    agentDefaultModel: { currentSelection() { throw new Error('an explicit route must not read the default') } },
    llm: { async resolveCallConfig() {
      if (phase === 'resolve') throw Object.assign(new Error('PRIVATE credential'), {
        name: 'LlmError', code: 'UNSUPPORTED_REASONING_EFFORT', failure: { message: 'PRIVATE body' },
      })
    } },
  })
  const adapter = createNativeAdapter(svc, { ...member, ...desired })
  await adapter.connect()
  let applied = false
  host.last().model = {
    current: () => applied ? desired : { model: 'old' },
    select() {
      if (phase === 'write') throw Object.assign(new Error('PRIVATE write access'), {
        name: 'SessionOwnershipLostError', sessionId: adapter.sessionId,
      })
      if (phase === 'select') throw new Error('PRIVATE selection failure')
      applied = phase === 'ok'
    },
  }
  for (const [step, stage, reason] of [
    ['resolve', 'model-resolve', 'resolve-failed'],
    ['write', 'session-write-owner', 'ownership-lost'],
    ['select', 'model-select', 'select-failed'],
    ['readback', 'model-select', 'selection-mismatch'],
  ] as const) {
    phase = step
    const result = await adapter.execute(request(phase))
    assert(result.status === 'failed')
    assert.deepEqual(result.nativeFailure, { stage, reason })
    assert.equal(host.state.followups, 0)
    assert.equal(adapter.firstPromptPending, true)
  }
  assert.match(svc.warnings[0]!, /LlmError.*UNSUPPORTED_REASONING_EFFORT/)
  assert.doesNotMatch(JSON.stringify(svc.warnings), /PRIVATE|hello|k3.1-pro/)
  phase = 'ok'
  const retry = adapter.execute(request('retry'))
  await tick()
  assert.equal(host.state.creates, 1)
  assert.equal(host.state.followups, 1)
  endTurn(host.emit, host.last(), 1, { kind: 'cancelled' })
  await retry
  await adapter.dispose()
})

test('a throwing followup is uncertain and a broken logger cannot turn it into a retryable failure', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx, logger: { warn() { throw new Error('bad logger') } } }, member)
  await adapter.connect()
  const target = host.last()
  const followup = target.followup
  target.followup = message => { followup(message); throw new Error('PRIVATE after enqueue') }
  assert.deepEqual(await adapter.execute(request('ambiguous')), { status: 'interrupted' })
  assert.deepEqual(await adapter.execute(request('another')), { status: 'interrupted' })
  assert.equal(host.state.followups, 1)
  await adapter.dispose()
})

test('a member creates its agent on the first execution only and sends the Runtime input once', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  const events = collect(adapter)
  assert.equal(adapter.status, 'created')
  assert.equal(await adapter.snapshot(), null, 'reading state starts nothing')
  assert.equal(host.state.creates, 0)

  const running = adapter.execute(request('e1'))
  await tick()
  assert.equal(host.state.creates, 1)
  assert.equal(host.state.followups, 1)
  assert.equal(events.find(event => event.name === 'task.started')?.executionId, 'e1')

  const target = host.last()
  const frames = stream(host.emit, target)
  frames.start({ turn: 1, attemptId: 'a1' })
  frames.chunk('a1', 'Hello ')
  frames.chunk('a1', 'world')
  frames.end('a1')
  endTurn(host.emit, target, 1)
  assert.deepEqual(await running, { status: 'completed', text: 'Hello world', modelInfo: { model: 'reported-model', reasoningEffort: 'high', source: 'reported' } })

  const second = adapter.execute(request('e2'))
  await tick()
  assert.equal(host.state.creates, 1, 'the same handle serves the next execution')
  assert.equal(host.state.followups, 2)
  endTurn(host.emit, target, 2)
  assert.deepEqual(await second, { status: 'failed', code: 'backend_failure' }, 'an empty turn is not a reply')
  assert.equal(adapter.sessionId, (host.state.created[0] as { sessionId: string }).sessionId)
})

test('the followup keeps the room source and does not rebuild history', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  void adapter.execute(request('e1'))
  await tick()
  assert.equal(host.last().messages.length, 1)
  const message = host.last().messages[0] as { role: string; content: Array<{ text: string }>; source: { roomId: string; memberId: string } }
  assert.equal(message.role, 'user')
  assert.match(message.content[0]!.text, /Keep them private.*\n\nCurrent request from human:\nhello$/)
  assert.equal(message.source.roomId, 'room-1')
  assert.equal(message.source.memberId, 'm1')
})

test('stream frames are checked by turn, step, attempt and revision; a tool step keeps the last text', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  const events = collect(adapter)
  const running = adapter.execute(request('e1'))
  await tick()
  const agent = host.last()
  const other = { session: { id: 'other-session', events: [], snapshotEvents: () => [] } } as unknown as FakeAgent
  const frames = stream(host.emit, agent)
  const foreign = stream(host.emit, other)

  frames.start({ turn: 1, attemptId: 'a1' })
  frames.chunk('a1', 'Hello ')
  frames.chunk('a1', 'world')
  frames.end('a1')
  // Old, duplicated, foreign and out-of-order frames never reach the preview.
  frames.chunk('a1', 'OLD', 1)
  frames.chunk('other-attempt', 'OTHER')
  foreign.start({ turn: 1, attemptId: 'a1' })
  foreign.chunk('a1', 'FOREIGN')
  endTurn(host.emit, other, 1)
  frames.start({ turn: 1, attemptId: 'a1', revision: 1 })

  // A tool step rolls the preview back to the last committed text.
  frames.start({ turn: 1, step: 2, attemptId: 'a2' })
  frames.chunk('a2', 'tool noise')
  frames.end('a2', { kind: 'aborted' })
  endTurn(host.emit, agent, 1)
  assert.deepEqual(await running, { status: 'completed', text: 'Hello world', modelInfo: { model: 'reported-model', reasoningEffort: 'high', source: 'reported' } })

  const texts = events.filter(event => event.name === 'text.delta' || event.name === 'text.replace').map(event => (event as { text: string }).text)
  assert.deepEqual(texts, ['Hello ', 'world', 'tool noise', 'Hello world'])
})

test('a cancelled turn never publishes, an unconfirmed stop is interrupted, and a late handle is released once', async () => {
  const host = fakeHost()
  const time = manualClock()
  const adapter = createNativeAdapter({ ctx: host.ctx, clock: time.clock, cancelConfirmMs: 1000 }, member)
  const running = adapter.execute(request('e1'))
  await tick()
  const agent = host.last()
  const frames = stream(host.emit, agent)
  frames.start({ turn: 1, attemptId: 'a1' })
  frames.chunk('a1', 'committed text')
  frames.end('a1')
  assert.equal(await adapter.cancel('task-e1'), true)
  assert.equal(host.state.cancels, 1)
  endTurn(host.emit, agent, 1, { kind: 'cancelled' })
  assert.deepEqual(await running, { status: 'cancelled' }, 'a committed stream does not publish a cancelled turn')
  assert.equal(await adapter.cancel('task-e1'), false, 'a settled execution cannot be cancelled again')

  // The backend never confirms the stop.
  const silent = adapter.execute(request('e2'))
  await tick()
  assert.equal(await adapter.cancel('task-e2'), true)
  time.advance(1000)
  assert.deepEqual(await silent, { status: 'interrupted' })

  // Cancellation while the handle is still being created.
  let open: () => void = () => {}
  const gate = new Promise<void>(resolve => { open = resolve })
  const slow = fakeHost({ createGate: gate })
  const late = createNativeAdapter({ ctx: slow.ctx }, member)
  const creating = late.execute(request('e3'))
  await tick()
  assert.equal(await late.cancel('task-e3'), true)
  open()
  assert.deepEqual(await creating, { status: 'cancelled' })
  assert.equal(slow.state.followups, 0, 'a cancelled creation never sends')
  assert.equal(slow.state.disposes, 1, 'the late handle is released exactly once')
})

test('no turn timeout: a silent task keeps running past the old bound and a manual cancel still finishes it', async () => {
  const host = fakeHost()
  const time = manualClock()
  const adapter = createNativeAdapter({ ctx: host.ctx, clock: time.clock, cancelConfirmMs: 1000 }, member)
  const running = adapter.execute(request('e1'))
  await tick()
  time.advance(10 * 60_000)
  assert.equal(await Promise.race([running.then(() => 'settled'), Promise.resolve('running')]), 'running')
  const snapshot = await adapter.snapshot() as { status: string; preview: string }
  assert.equal(snapshot.status, 'running')
  assert.equal(await adapter.cancel('task-e1'), true)
  endTurn(host.emit, host.last(), 1, { kind: 'cancelled' })
  assert.deepEqual(await running, { status: 'cancelled' })
})

test('a saved binding is verified, a failed resume is never a new conversation, and reset starts a new one', async () => {
  const host = fakeHost({ persisted: true })
  const adapter = createNativeAdapter({ ctx: host.ctx }, member, savedBinding)
  assert.equal(adapter.sessionId, 'session-1', 'the binding is the resume reference')
  assert.equal(adapter.firstPromptPending, false)
  assert.equal(await adapter.recover(), true, 'the original binding is checked without sending')
  const running = adapter.execute(request('e1'))
  await tick()
  assert.equal(host.state.resumes, 1)
  assert.equal(host.state.creates, 0)
  endTurn(host.emit, host.last(), 1)
  await running

  // The saved conversation is gone: report it instead of quietly creating another.
  const lost = fakeHost({ persisted: false })
  const strict = createNativeAdapter({ ctx: lost.ctx }, member, savedBinding)
  assert.deepEqual(await strict.execute(request('e2')), { status: 'failed', code: 'resume_failed',
    nativeFailure: { stage: 'session-open', reason: 'session-missing' } })
  assert.equal(lost.state.creates, 0)
  assert.equal(await strict.recover(), false)

  await adapter.reset()
  assert.equal(adapter.sessionId, undefined)
  const fresh = adapter.execute(request('e3'))
  await tick()
  assert.equal(host.state.creates, 1, 'reset opens a new conversation')
  assert.notEqual((host.state.created[0] as { sessionId: string }).sessionId, 'session-1')
  endTurn(host.emit, host.last(), 1)
  await fresh
})

test('disconnect keeps the reference, dispose releases only its own handle and stops listening', async () => {
  const host = fakeHost({ persisted: true })
  const first = createNativeAdapter({ ctx: host.ctx }, member)
  const second = createNativeAdapter({ ctx: host.ctx }, { ...member, memberId: 'm2' })
  const events = collect(first)
  const running = first.execute(request('e1'))
  await tick()
  const agent = host.last()
  endTurn(host.emit, agent, 1, { kind: 'cancelled' })
  await running

  await first.disconnect()
  assert.equal(host.state.disposes, 1)
  assert.equal(first.sessionId, agent.session.id, 'disconnect keeps the resume reference')
  assert.equal(first.status, 'disconnected')
  await first.reconnect()
  assert.equal(host.state.resumes, 1, 'reconnect resumes the same member')
  assert.equal(host.state.creates, 1)

  await first.dispose()
  await first.dispose()
  assert.equal(first.status, 'disposed')
  assert.deepEqual(await first.execute(request('e2')), { status: 'failed', code: 'disposed' })
  const before = events.length
  stream(host.emit, agent).start({ turn: 9, attemptId: 'late' })
  assert.equal(events.length, before, 'a disposed adapter no longer listens')
  assert.equal(second.status, 'created', 'another member is untouched')
})

test('the model report projects two fields and a route is never half-guessed', async () => {
  const host = fakeHost()
  const events: AgentEvent[] = []
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  adapter.subscribe(event => events.push(event))
  const running = adapter.execute(request('e1'))
  await tick()
  const report = events.find(event => event.name === 'model.reported') as { model: string; reasoningEffort: string | null; scope?: string }
  assert.deepEqual({ model: report.model, reasoningEffort: report.reasoningEffort, scope: report.scope }, { model: 'reported-model', reasoningEffort: 'high', scope: 'session' })
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE/)
  const options = host.state.created[0] as { agentOptions: Record<string, unknown> }
  assert.deepEqual(options.agentOptions, { provider: 'default-provider', model: 'default-model', reasoningEffort: 'medium' })
  endTurn(host.emit, host.last(), 1)
  await running

  // An explicit route carries no default effort.
  const custom = createNativeAdapter({ ctx: host.ctx }, { ...member, memberId: 'm2', provider: 'p', model: 'm' })
  void custom.execute(request('e2'))
  await tick()
  assert.deepEqual((host.state.created[1] as { agentOptions: Record<string, unknown> }).agentOptions, { provider: 'p', model: 'm' })

  // A half route that does not match the default is refused instead of guessed.
  const half = createNativeAdapter({ ctx: host.ctx }, { ...member, memberId: 'm3', provider: 'other-provider' })
  assert.deepEqual(await half.execute(request('e3')), { status: 'failed', code: 'invalid_request',
    nativeFailure: { stage: 'model-resolve', reason: 'route-incomplete' } })
  const matching = createNativeAdapter({ ctx: host.ctx }, { ...member, memberId: 'm4', provider: 'default-provider' })
  void matching.execute(request('e4'))
  await tick()
  assert.deepEqual((host.state.created[2] as { agentOptions: Record<string, unknown> }).agentOptions, { provider: 'default-provider', model: 'default-model', reasoningEffort: 'medium' })
})

test('ack only acknowledges a delivered result', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, member)
  await adapter.ack('never-executed')
  const running = adapter.execute(request('e1'))
  await tick()
  // No stream text: the answer is the committed message recorded after this run started.
  host.last().session.events.push(
    { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'from events' }] } } },
    { type: 'assistant/message', data: { turn: 0, message: { content: [{ type: 'text', text: 'older turn' }] } } },
  )
  endTurn(host.emit, host.last(), 1)
  const result: DispatchResult = await running
  assert.deepEqual(result, { status: 'completed', text: 'from events', modelInfo: { model: 'reported-model', reasoningEffort: 'high', source: 'reported' } })
  await adapter.ack('e1')
  await adapter.ack('e1')
})

test('the fixed instructions are set once per session and a binding change is announced', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx }, { ...member, instructions: 'ROOM RULES' })
  assert.equal(adapter.usesSessionInstructions, true)
  let announced = 0
  adapter.subscribeBinding?.(() => { announced += 1 })
  assert.equal(adapter.firstPromptPending, true)

  const first = adapter.execute(request('e1'))
  await tick()
  assert.equal(host.last().messages.length, 1)
  const firstPrompt = (host.last().messages[0] as { content: Array<{ text: string }> }).content[0]!.text
  assert.match(firstPrompt, /^ROOM RULES\n\n.*\n\nCurrent request from human:\nhello$/)
  endTurn(host.emit, host.last(), 1)
  await first
  assert.equal(adapter.firstPromptPending, false)
  assert.ok(announced >= 2, 'the binding and the first prompt are announced')

  const second = adapter.execute(request('e2'))
  await tick()
  assert.equal((host.last().messages[1] as { content: Array<{ text: string }> }).content[0]?.text, firstPrompt.slice('ROOM RULES\n\n'.length))
  endTurn(host.emit, host.last(), 2)
  await second
  const models: unknown[] = []
  adapter.subscribeModel?.(info => models.push(info))
  const third = adapter.execute(request('e3'))
  await tick()
  assert.deepEqual(models.at(-1), { model: 'reported-model', reasoningEffort: 'high', source: 'reported' })
  host.last().session.events.push({ type: 'assistant/message', data: { turn: 3, message: { content: [{ type: 'text', text: 'hello world' }] } } })
  endTurn(host.emit, host.last(), 3)
  assert.deepEqual(await third, { status: 'completed', text: 'hello world', modelInfo: { model: 'reported-model', reasoningEffort: 'high', source: 'reported' } })
})

test('an interrupted binding is fenced until the original conversation is verified', async () => {
  const host = fakeHost({ persisted: true })
  const adapter = createNativeAdapter({ ctx: host.ctx }, member, { ...savedBinding, interruptedExecutionId: 'exec-9' })
  assert.equal(adapter.status, 'interrupted')
  assert.deepEqual(await adapter.execute(request('e1')), { status: 'interrupted' })
  await tick()
  assert.equal(host.state.creates + host.state.resumes, 0, 'nothing is sent while fenced')

  assert.equal(await adapter.recover(), true)
  assert.equal(adapter.status, 'ready')
  assert.equal(host.state.resumes, 1, 'recovery must reacquire the original write handle without sending')
  assert.equal(host.state.followups, 0)
  const running = adapter.execute(request('e2'))
  await tick()
  assert.equal(host.state.resumes, 1, 'recovery verifies the original binding')
  endTurn(host.emit, host.last(), 1)
  assert.notEqual((await running).status, 'interrupted', 'the fence is lifted')
})
