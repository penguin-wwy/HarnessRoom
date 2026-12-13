import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAdapters } from '../src/adapters.js'
import { createHub } from '../src/hub.js'
import { createStore } from '../src/store.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

/**
 * Fake Host context for the DSH member adapter: one agent whose session events
 * the test appends, and an event bus the test drives by hand. Create and resume
 * can be paused so cancellation during initialization is observable.
 * @param {{ createGate?: Promise<void>, resumeGate?: Promise<void>,
 *   persisted?: boolean }} [options] - initialization controls.
 */
function createFakeContext(options = {}) {
  const handlers = new Map()
  const state = { creates: 0, resumes: 0, disposes: 0, followups: 0, cancels: 0 }
  const agent = {
    session: {
      id: 'session-1',
      events: [],
      snapshotEvents() {
        return this.events
      },
    },
    followup() {
      state.followups += 1
    },
    cancel() {
      state.cancels += 1
    },
  }
  const emit = (event, ...args) => handlers.get(event)?.(...args)
  const handle = () => ({
    agent,
    dispose: async () => {
      state.disposes += 1
      emit('agent/disposed', { agent })
    },
  })
  const agents = {
    get() {
      return undefined
    },
    async create() {
      state.creates += 1
      if (options.createGate !== undefined) await options.createGate
      return handle()
    },
    async resume() {
      state.resumes += 1
      if (options.resumeGate !== undefined) await options.resumeGate
      return handle()
    },
    withoutInitiator: async (callback) => callback(),
  }
  const ctx = {
    on(event, handler) {
      handlers.set(event, handler)
      return () => {}
    },
    get(name) {
      if (name === 'agents') return agents
      if (name === 'agentDefaultModel') {
        return { currentSelection: () => ({ provider: 'test-provider', model: 'test-model' }) }
      }
      if (name === 'sessionPersistence' && options.persisted === true) {
        return { stat: async () => true }
      }
      return undefined
    },
  }
  return { ctx, agent, emit, state }
}

function member(timeoutMs = 500) {
  return {
    id: 'member-1',
    roomId: 'room-1',
    handle: 'alpha',
    name: 'Alpha',
    role: '',
    brief: '',
    adapter: { kind: 'dsh', cwd: '/tmp', preset: 'standard', timeoutMs },
  }
}

function context() {
  return {
    room: { id: 'room-1', name: 'room' },
    member: { handle: 'alpha', name: 'Alpha', role: '', brief: 'Test member.' },
    roster: [],
    history: '',
    request: '<room from="you">hello</room>',
  }
}

/** Reconstruct the preview the client would show from both callbacks. */
function previewRecorder() {
  let text = ''
  const snapshots = []
  return {
    onDelta(chunk) {
      text = `${text}${chunk}`.slice(-4000)
      snapshots.push(text)
    },
    onReplace(next) {
      text = String(next ?? '').slice(-4000)
      snapshots.push(text)
    },
    get snapshots() {
      return snapshots
    },
    get text() {
      return text
    },
  }
}

/**
 * Drive one assistant stream with the per-frame incrementing revisions the real
 * Agent emits. An explicit `revision` on a frame is only used to replay an old,
 * duplicate or out-of-order frame and does not advance the counter.
 * @param {(event: string, payload: object) => void} emit - event bus.
 * @param {object} agent - the fake agent.
 */
function createStream(emit, agent) {
  let revision = 0
  const send = (frame) => emit('agent/assistant-stream', { agent, frame })
  const end = (attemptId, outcome, override) => {
    const current = override ?? revision + 1
    if (override === undefined) revision = current
    send({ type: 'end', attemptId, revision: current, index: 0, outcome })
  }
  return {
    start({ turn, step = 1, attemptId, revision: override }) {
      const current = override ?? revision + 1
      if (override === undefined) revision = current
      send({ type: 'start', turn, step, attemptId, revision: current })
    },
    chunk({ attemptId, text, revision: override }) {
      const current = override ?? revision + 1
      if (override === undefined) revision = current
      send({
        type: 'chunk',
        attemptId,
        revision: current,
        index: 0,
        chunk: { type: 'text-delta', text },
      })
    },
    commit(attemptId, override) {
      end(attemptId, { kind: 'committed', eventType: 'assistant/message' }, override)
    },
    abandon(attemptId, override) {
      end(attemptId, { kind: 'abandoned' }, override)
    },
    failedAttempt(attemptId, override) {
      end(attemptId, { kind: 'committed', eventType: 'assistant/attempt' }, override)
    },
    turnEnd(turn, reason = { kind: 'completed' }) {
      emit('session/event', agent.session, { type: 'turn/end', data: { turn, reason } })
    },
  }
}

/** Emit one committed assistant attempt and close the turn. */
function completeTurn(stream, { turn, step = 1, attemptId, text }) {
  stream.start({ turn, step, attemptId })
  stream.chunk({ attemptId, text })
  stream.commit(attemptId)
  stream.turnEnd(turn)
}

test('completes a DSH turn with its committed stream text', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    await waitUntil(() => state.followups === 1)
    completeTurn(createStream(emit, agent), { turn: 1, attemptId: 'attempt-1', text: 'hello' })
    const result = await pending
    assert.equal(result.text, 'hello')
  } finally {
    adapters.dispose()
  }
})

test('streams every chunk with incrementing revisions and keeps the final text once', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const preview = previewRecorder()
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: preview.onDelta,
      onReplace: preview.onReplace,
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'O' })
    stream.chunk({ attemptId: 'attempt-1', text: 'K' })
    assert.deepEqual(preview.snapshots, ['O', 'OK'])
    stream.commit('attempt-1')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'OK')
  } finally {
    adapters.dispose()
  }
})

test('delivers a single-block reply through onDelta when onReplace is absent', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const deltas = []
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: text => deltas.push(text),
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'hello' })
    stream.commit('attempt-1')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'hello')
    assert.deepEqual(deltas, ['hello'])
  } finally {
    adapters.dispose()
  }
})

test('delivers every accepted block through onDelta across multiple steps', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const deltas = []
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: text => deltas.push(text),
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, step: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'thinking' })
    stream.commit('attempt-1')
    stream.start({ turn: 1, step: 2, attemptId: 'attempt-2' })
    stream.chunk({ attemptId: 'attempt-2', text: 'fi' })
    stream.chunk({ attemptId: 'attempt-2', text: 'nal' })
    stream.commit('attempt-2')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'final')
    assert.deepEqual(deltas, ['thinking', 'fi', 'nal'])
  } finally {
    adapters.dispose()
  }
})

test('ignores a late turn end from the previous turn', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  agent.session.events.push({ type: 'turn/end', data: { turn: 1 } })
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    let settled = false
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    pending.then(() => { settled = true }, () => { settled = true })
    await waitUntil(() => state.followups === 1)
    emit('session/event', agent.session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    await delay(30)
    assert.equal(settled, false)
    completeTurn(createStream(emit, agent), { turn: 2, attemptId: 'attempt-2', text: 'new' })
    const result = await pending
    assert.equal(result.text, 'new')
  } finally {
    adapters.dispose()
  }
})

test('reports a DSH timeout instead of an earlier answer', async () => {
  const { ctx, agent, state } = createFakeContext()
  agent.session.events.push({
    type: 'assistant/message',
    data: { turn: 1, message: { content: [{ type: 'text', text: 'old answer' }] } },
  })
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    await assert.rejects(
      adapters.run({ member: member(60), context: context(), message: { id: 'msg-1' } }),
      /timed out/,
    )
    assert.equal(state.cancels, 1)
  } finally {
    adapters.dispose()
  }
})

test('stops waiting when the member is disposed', async () => {
  const { ctx, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(5000), context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /disposed/)
    await waitUntil(() => state.followups === 1)
    adapters.disposeMember('member-1')
    await rejected
  } finally {
    adapters.dispose()
  }
})

test('ignores text chunks from a previous attempt', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-new' })
    stream.chunk({ attemptId: 'attempt-old', text: 'OLD', revision: 2 })
    stream.chunk({ attemptId: 'attempt-new', text: 'NEW' })
    stream.commit('attempt-new')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'NEW')
  } finally {
    adapters.dispose()
  }
})

test('ignores an old chunk that arrives before any start frame', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.chunk({ attemptId: 'attempt-old', text: 'OLD', revision: 1 })
    completeTurn(stream, { turn: 1, attemptId: 'attempt-new', text: 'NEW' })
    assert.equal((await pending).text, 'NEW')
  } finally {
    adapters.dispose()
  }
})

test('rejects a late start whose turn is older than the bound turn', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 2, attemptId: 'attempt-new' })
    stream.start({ turn: 1, attemptId: 'attempt-old', revision: 10 })
    stream.chunk({ attemptId: 'attempt-old', text: 'OLD', revision: 11 })
    stream.chunk({ attemptId: 'attempt-new', text: 'NEW' })
    stream.commit('attempt-new')
    stream.turnEnd(2)
    assert.equal((await pending).text, 'NEW')
  } finally {
    adapters.dispose()
  }
})

test('ignores duplicate, regressing and stale-attempt frames', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const preview = previewRecorder()
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: preview.onDelta,
      onReplace: preview.onReplace,
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'A' })
    stream.chunk({ attemptId: 'attempt-1', text: 'X', revision: 2 })
    stream.chunk({ attemptId: 'attempt-1', text: 'Y', revision: 1 })
    stream.chunk({ attemptId: 'attempt-old', text: 'Z', revision: 10 })
    stream.chunk({ attemptId: 'attempt-1', text: 'B' })
    stream.commit('attempt-1')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'AB')
    assert.deepEqual(preview.snapshots, ['A', 'AB'])
  } finally {
    adapters.dispose()
  }
})

test('rolls back an abandoned attempt and keeps the retry text', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const previews = []
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onReplace: (text) => previews.push(text),
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-old' })
    stream.chunk({ attemptId: 'attempt-old', text: '@beta OLD' })
    stream.abandon('attempt-old')
    stream.start({ turn: 1, attemptId: 'attempt-new' })
    stream.chunk({ attemptId: 'attempt-new', text: 'NEW' })
    stream.commit('attempt-new')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'NEW')
    assert.ok(previews.includes(''))
  } finally {
    adapters.dispose()
  }
})

test('does not keep an attempt committed as assistant/attempt', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-old' })
    stream.chunk({ attemptId: 'attempt-old', text: 'OLD' })
    stream.failedAttempt('attempt-old')
    stream.start({ turn: 1, attemptId: 'attempt-new' })
    stream.chunk({ attemptId: 'attempt-new', text: 'NEW' })
    stream.commit('attempt-new')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'NEW')
  } finally {
    adapters.dispose()
  }
})

test('uses the last successful step of a multi-step turn', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const preview = previewRecorder()
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: preview.onDelta,
      onReplace: preview.onReplace,
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, step: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'thinking' })
    stream.commit('attempt-1')
    assert.equal(preview.text, 'thinking')
    stream.start({ turn: 1, step: 2, attemptId: 'attempt-2' })
    stream.chunk({ attemptId: 'attempt-2', text: 'fi' })
    assert.equal(preview.text, 'fi')
    stream.chunk({ attemptId: 'attempt-2', text: 'nal' })
    assert.equal(preview.text, 'final')
    stream.commit('attempt-2')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'final')
    assert.deepEqual(preview.snapshots, ['thinking', 'fi', 'final'])
  } finally {
    adapters.dispose()
  }
})

test('restores the last successful preview when a later step fails and retries', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const preview = previewRecorder()
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: preview.onDelta,
      onReplace: preview.onReplace,
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, step: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'thinking' })
    stream.commit('attempt-1')
    stream.start({ turn: 1, step: 2, attemptId: 'attempt-2' })
    stream.chunk({ attemptId: 'attempt-2', text: 'bad' })
    assert.equal(preview.text, 'bad')
    stream.abandon('attempt-2')
    assert.equal(preview.text, 'thinking')
    stream.start({ turn: 1, step: 2, attemptId: 'attempt-3' })
    stream.chunk({ attemptId: 'attempt-3', text: 'final' })
    stream.commit('attempt-3')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'final')
    assert.deepEqual(preview.snapshots, ['thinking', 'bad', 'thinking', 'final'])
  } finally {
    adapters.dispose()
  }
})

test('keeps the preview across a tool-only step', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const preview = previewRecorder()
  try {
    const pending = adapters.run({
      member: member(),
      context: context(),
      message: { id: 'msg-1' },
      onDelta: preview.onDelta,
      onReplace: preview.onReplace,
    })
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, step: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'a' })
    stream.commit('attempt-1')
    stream.start({ turn: 1, step: 2, attemptId: 'attempt-2' })
    stream.commit('attempt-2')
    stream.start({ turn: 1, step: 3, attemptId: 'attempt-3' })
    stream.chunk({ attemptId: 'attempt-3', text: 'b' })
    stream.commit('attempt-3')
    stream.turnEnd(1)
    assert.equal((await pending).text, 'b')
    assert.deepEqual(preview.snapshots, ['a', 'b'])
  } finally {
    adapters.dispose()
  }
})

test('rejects a turn whose stream committed but the turn was aborted', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /aborted/)
    await waitUntil(() => state.followups === 1)
    const stream = createStream(emit, agent)
    stream.start({ turn: 1, attemptId: 'attempt-1' })
    stream.chunk({ attemptId: 'attempt-1', text: 'PARTIAL' })
    stream.commit('attempt-1')
    stream.turnEnd(1, { kind: 'aborted', reason: { kind: 'user' } })
    await rejected
  } finally {
    adapters.dispose()
  }
})

test('cancels a DSH create that is still starting', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { ctx, state } = createFakeContext({ createGate: gate })
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /disposed/)
    await waitUntil(() => state.creates === 1)
    adapters.disposeMember('member-1')
    release()
    await rejected
    assert.equal(state.followups, 0)
    assert.equal(state.disposes, 1)
  } finally {
    adapters.dispose()
  }
})

test('cancels a DSH resume that is still starting', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { ctx, state } = createFakeContext({ resumeGate: gate, persisted: true })
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const target = member()
  target.adapter.sessionId = 'session-persisted'
  try {
    const pending = adapters.run({ member: target, context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /disposed/)
    await waitUntil(() => state.resumes === 1)
    adapters.disposeMember('member-1')
    release()
    await rejected
    assert.equal(state.followups, 0)
    assert.equal(state.disposes, 1)
  } finally {
    adapters.dispose()
  }
})

test('cancels an initializing DSH task when the plugin unloads', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { ctx, state } = createFakeContext({ createGate: gate })
  const adapters = createAdapters({ ctx, logger: silentLogger })
  try {
    const pending = adapters.run({ member: member(), context: context(), message: { id: 'msg-1' } })
    const rejected = assert.rejects(pending, /unloaded/)
    await waitUntil(() => state.creates === 1)
    adapters.dispose()
    release()
    await rejected
    assert.equal(state.followups, 0)
    assert.equal(state.disposes, 1)
  } finally {
    adapters.dispose()
  }
})

test('cancels an initializing DSH task when its room is removed', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { ctx, state } = createFakeContext({ createGate: gate })
  const directory = mkdtempSync(join(tmpdir(), 'harness-room-dsh-'))
  const store = createStore(directory, silentLogger)
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'dsh-init', cwd: directory })
  const target = store.addMember(room.id, { name: 'Alpha', kind: 'dsh' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: `@${target.handle} hi` })
    await waitUntil(() => state.creates === 1)
    assert.equal(hub.removeRoom(room.id), true)
    release()
    await waitUntil(() => state.disposes === 1)
    await delay(50)
    assert.equal(state.followups, 0)
    assert.equal(store.getRoom(room.id), undefined)
    assert.deepEqual(store.messages(room.id), [])
  } finally {
    hub.dispose()
    adapters.dispose()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('projects only the active DSH selection when the agent is ready', async () => {
  const { ctx, agent, emit, state } = createFakeContext()
  agent.model = { current: () => ({ model: 'MiniMax-M4', reasoningEffort: 'max', secret: 'PRIVATE' }) }
  const adapters = createAdapters({ ctx, logger: silentLogger })
  const reports = []
  try {
    const pending = adapters.run({ member: member(), context: context(), onModel: info => reports.push(info) })
    await waitUntil(() => state.followups === 1)
    completeTurn(createStream(emit, agent), { turn: 1, attemptId: 'first', text: 'OK' })
    await pending
    assert.deepEqual(reports, [{ model: 'MiniMax-M4', reasoningEffort: 'max' }])
  } finally {
    adapters.dispose()
  }
})
