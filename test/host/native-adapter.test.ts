/** F3.6b: the DSH Native Adapter against a fake agent registry, event bus and clock. */
import test from 'node:test'
import assert from 'node:assert/strict'
import type { AdapterBinding, AgentAdapter, AgentEvent, DispatchResult, NativeAgentSpec } from '../../vendor/agent-room-runtime/index.js'
import { createNativeAdapter, type BindingStore, type NativeClock } from '../../src/integrations/dsh/native-adapter.js'

interface FakeAgent {
  session: { id: string; events: unknown[]; snapshotEvents(): unknown[] }
  followup(message: unknown): void
  cancel(): void
  model: { current(): unknown }
  messages: unknown[]
}

function fakeHost(options: { createGate?: Promise<void>; resumeGate?: Promise<void>; persisted?: boolean } = {}) {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  const state = { creates: 0, resumes: 0, followups: 0, cancels: 0, disposes: 0, created: [] as unknown[], resumed: [] as unknown[] }
  const live: FakeAgent[] = []
  const make = (id: string): FakeAgent => {
    const agent: FakeAgent = {
      session: { id, events: [], snapshotEvents() { return this.events } },
      followup(message) { state.followups += 1; agent.messages.push(message) },
      cancel() { state.cancels += 1 },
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
    async create(opts: { sessionId: string }) {
      state.creates += 1
      state.created.push(opts)
      if (options.createGate !== undefined) await options.createGate
      return handle(make(opts.sessionId))
    },
    async resume(opts: { resumeSessionId: string }) {
      state.resumes += 1
      state.resumed.push(opts)
      if (options.resumeGate !== undefined) await options.resumeGate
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
      if (name === 'sessionPersistence' && options.persisted === true) return { stat: async () => true }
      return undefined
    },
  }
  const bindings = new Map<string, string>()
  const store: BindingStore = {
    get: id => bindings.get(id),
    set: (id, sessionId) => { bindings.set(id, sessionId) },
    clear: id => { bindings.delete(id) },
  }
  return { ctx, emit, state, bindings, store, last: (): FakeAgent => live[live.length - 1]! }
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
const savedBinding: AdapterBinding = { memberId: 'm1', kind: 'dsh', cwd: '/tmp', sessionId: 'session-1', firstTurnPending: false }
const request = (executionId: string) => ({ taskId: `task-${executionId}`, executionId, input: 'Current request from human:\nhello' })

function collect(adapter: AgentAdapter): AgentEvent[] {
  const events: AgentEvent[] = []
  adapter.subscribe(event => events.push(event))
  return events
}

/** Resolve after the microtasks that follow a synchronous fake call. */
const tick = (): Promise<void> => new Promise(resolve => setImmediate(resolve))

test('a member creates its agent on the first execution only and sends the Runtime input once', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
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
  assert.equal(host.bindings.get('m1'), (host.state.created[0] as { sessionId: string }).sessionId)
})

test('the followup keeps the room source and does not rebuild history', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
  void adapter.execute(request('e1'))
  await tick()
  assert.equal(host.last().messages.length, 1)
  const message = host.last().messages[0] as { role: string; content: unknown; source: { roomId: string } }
  assert.equal(message.role, 'user')
  assert.deepEqual(message.content, [{ type: 'text', text: 'Current request from human:\nhello' }])
  assert.equal(message.source.roomId, 'room-1')
})

test('stream frames are checked by turn, step, attempt and revision; a tool step keeps the last text', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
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
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store, clock: time.clock, cancelConfirmMs: 1000 }, member)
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
  const late = createNativeAdapter({ ctx: slow.ctx, bindings: slow.store }, member)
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
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store, clock: time.clock, cancelConfirmMs: 1000 }, member)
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
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member, savedBinding)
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
  const lost = fakeHost()
  const strict = createNativeAdapter({ ctx: lost.ctx, bindings: lost.store }, member, savedBinding)
  assert.deepEqual(await strict.execute(request('e2')), { status: 'failed', code: 'resume_failed' })
  assert.equal(lost.state.creates, 0)
  assert.equal(await strict.recover(), false)

  await adapter.reset()
  assert.equal(host.bindings.get('m1'), undefined)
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
  const first = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
  const second = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, { ...member, memberId: 'm2' })
  const events = collect(first)
  const running = first.execute(request('e1'))
  await tick()
  const agent = host.last()
  endTurn(host.emit, agent, 1, { kind: 'cancelled' })
  await running

  await first.disconnect()
  assert.equal(host.state.disposes, 1)
  assert.equal(host.bindings.get('m1'), agent.session.id, 'disconnect keeps the resume reference')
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
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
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
  const custom = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, { ...member, memberId: 'm2', provider: 'p', model: 'm' })
  void custom.execute(request('e2'))
  await tick()
  assert.deepEqual((host.state.created[1] as { agentOptions: Record<string, unknown> }).agentOptions, { provider: 'p', model: 'm' })

  // A half route that does not match the default is refused instead of guessed.
  const half = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, { ...member, memberId: 'm3', provider: 'other-provider' })
  assert.deepEqual(await half.execute(request('e3')), { status: 'failed', code: 'invalid_request' })
  const matching = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, { ...member, memberId: 'm4', provider: 'default-provider' })
  void matching.execute(request('e4'))
  await tick()
  assert.deepEqual((host.state.created[2] as { agentOptions: Record<string, unknown> }).agentOptions, { provider: 'default-provider', model: 'default-model', reasoningEffort: 'medium' })
})

test('ack only acknowledges a delivered result', async () => {
  const host = fakeHost()
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, member)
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
  const adapter = createNativeAdapter({ ctx: host.ctx, bindings: host.store }, { ...member, instructions: 'ROOM RULES' })
  let announced = 0
  adapter.subscribeBinding?.(() => { announced += 1 })
  assert.equal(adapter.firstPromptPending, true)

  const first = adapter.execute(request('e1'))
  await tick()
  assert.equal(host.last().messages.length, 1)
  assert.equal((host.last().messages[0] as { content: Array<{ text: string }> }).content[0]?.text, 'ROOM RULES\n\nCurrent request from human:\nhello')
  endTurn(host.emit, host.last(), 1)
  await first
  assert.equal(adapter.firstPromptPending, false)
  assert.ok(announced >= 2, 'the binding and the first prompt are announced')

  const second = adapter.execute(request('e2'))
  await tick()
  assert.equal((host.last().messages[1] as { content: Array<{ text: string }> }).content[0]?.text, 'Current request from human:\nhello')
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
  assert.equal(adapter.status, 'created')
  const running = adapter.execute(request('e2'))
  await tick()
  assert.equal(host.state.resumes, 1, 'recovery verifies the original binding')
  endTurn(host.emit, host.last(), 1)
  assert.notEqual((await running).status, 'interrupted', 'the fence is lifted')
})
