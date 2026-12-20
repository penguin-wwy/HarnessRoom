import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  createRuntime, type AgentAdapter, type AgentEvent, type AdapterBinding,
  type NativeAgentSpec, type NativeFactory, type RoomEvent,
} from '../src/index.js'
import { incoming } from '../src/contracts/ipc.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)
const cwd = process.cwd()
const config = { kind: 'dsh', handle: 'review', role: 'reviewer', provider: 'local',
  model: 'alias', preset: 'team', permission: 'asProvided' } as const

function fixture() {
  const specs: NativeAgentSpec[] = []
  const bindings: Array<AdapterBinding | undefined> = []
  const inputs: string[] = []
  const acks: string[] = []
  const released: string[] = []
  const native: NativeFactory = (spec, binding) => {
    specs.push(spec)
    bindings.push(binding)
    const listeners = new Set<(event: AgentEvent) => void>()
    let id = binding?.sessionId
    const adapter: AgentAdapter = {
      memberId: spec.memberId,
      get sessionId() { return id },
      status: 'ready',
      async connect() {}, async reconnect() {}, async disconnect() {},
      async recover() { return false },
      async reset() { id = undefined },
      async snapshot() { return null },
      async cancel() { return false },
      async ack(executionId) { acks.push(executionId) },
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      async dispose() { released.push(spec.memberId); listeners.clear() },
      async execute({ taskId, executionId, input }) {
        id ??= randomUUID()
        inputs.push(input)
        if (input.endsWith('throw')) throw new Error('PRIVATE')
        const run = { memberId: spec.memberId, taskId, executionId }
        for (const listener of listeners) {
          listener({ ...run, sequence: 1, name: 'task.started' })
          listener({ ...run, sequence: 2, name: 'model.reported', model: 'actual', reasoningEffort: 'off' })
          listener({ ...run, sequence: 3, name: 'text.delta', text: 'preview' })
          listener({ ...run, sequence: 3, name: 'text.delta', text: 'duplicate' })
          listener({ ...run, executionId: 'old', sequence: 4, name: 'text.delta', text: 'stale' })
        }
        return { status: 'completed', text: input.endsWith('pass') ? '/delegate @b inspect' : 'finished' }
      },
    }
    return adapter
  }
  return { native, specs, inputs, acks, bindings, released }
}

test('a native factory receives private bindings and configuration, with one remote worker for delegation', async t => {
  const host = createRuntime({ entry })
  t.after(() => host.dispose())
  const { native, specs, inputs, acks, bindings, released } = fixture()
  host.useNative(native)
  host.useNative(native)
  assert.throws(() => host.useNative(fixture().native), /already registered/)
  const room = host.rooms.create({ name: 'mixed', cwd, members: [
    config, { kind: 'codex', handle: 'b', model: 'receiver' },
  ] })
  assert.deepEqual(host.servers(), [])
  const events: RoomEvent[] = []
  room.subscribe(room.id, e => events.push(e))
  assert.equal(specs[0]?.roomId, room.id)
  assert.equal(specs[0]?.provider, config.provider)
  assert.equal(specs[0]?.preset, config.preset)
  assert.equal(specs[0]?.permission, 'asProvided')
  await room.send('@review pass')
  await room.waitForIdle()
  assert.deepEqual(host.servers().map(s => s.key), ['codex:persistent'])
  const state = await room.getState(room.id)
  assert.deepEqual(state.messages.map(m => m.text), ['@review pass', '@b inspect', 'received'])
  const from = state.messages[1]!.from
  assert.ok(from.kind === 'member')
  assert.deepEqual(from.modelInfo, { model: 'actual', reasoningEffort: 'off', source: 'reported' })
  assert.deepEqual(acks, [state.deliveries[0]!.executionId])
  assert.deepEqual(events.flatMap(e => e.type === 'delta' && e.deliveryId === state.deliveries[0]!.id ? [e.text] : []),
    ['preview'])
  const original = host.adapters.get(from.id).sessionId
  assert.ok(original)
  assert.ok(!JSON.stringify(state).includes(original))
  await host.rooms.close(room.id)
  const restored = host.rooms.open(room.id)
  assert.equal(bindings[1]!.sessionId, original)
  assert.equal(bindings[1]!.firstTurnPending, false)
  await restored.send('@review second')
  await restored.waitForIdle()
  assert.match(inputs[0]!, /You are @review/)
  assert.match(inputs[0]!, /\/delegate @handle task/)
  assert.doesNotMatch(inputs[1]!, /\/delegate/)
  assert.doesNotMatch(inputs[1]!, /You are @review|actual|reasoningEffort/)
  await restored.control(from.id, 'reset')
  await restored.send('@review fresh')
  await restored.waitForIdle()
  assert.match(inputs[2]!, /You are @review/)
  assert.notEqual(host.adapters.get(from.id).sessionId, original)
  await Promise.all([host.dispose(), host.dispose()])
  assert.deepEqual(released, [from.id, from.id])
  assert.throws(() => host.useNative(native), /closed/)
})

test('a missing native backend is visible without opening a worker or falling back', async t => {
  const host = createRuntime({ entry })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'without native', cwd, members: [config] })
  assert.equal((await room.getState(room.id)).members[0]?.lastError, 'unavailable')
  await room.send('@review test')
  await room.waitForIdle()
  assert.equal(room.getTasks()[0]?.error, 'unavailable')
  assert.deepEqual(host.health(), [])
  assert.throws(() => room.addMember({ ...config, transport: 'acp', handle: 'bad' }), /invalid-member/)
  assert.throws(() => room.addMember({ handle: 'bad', kind: 'codex', transport: 'acp' }), /invalid-member/)
  assert.throws(() => room.addMember({ handle: 'bad', kind: 'codex', ...{ command: 'forbidden' } }), /invalid-member/)
  const command = { method: 'session.ensure', spec: { kind: 'dsh', memberId: 'a', cwd }, sessionGeneration: 'a' }
  assert.equal(incoming.safeParse({ type: 'request', version: 1, requestId: 'r', serverGeneration: 'g', command }).success, false)
})

test('a native exception after dispatch is isolated without publishing raw errors or replaying the input', async t => {
  const { native, inputs } = fixture()
  const host = createRuntime({ entry, nativeFactory: native })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'unknown', cwd, members: [config, { ...config, handle: 'other' }] })
  await room.send('@review throw')
  await room.send('@review queued @other unrelated')
  await room.waitForIdle()
  assert.deepEqual(room.getTasks().map(task => task.state), ['interrupted', 'queued', 'completed'])
  assert.equal(inputs.length, 2)
  assert.doesNotMatch(JSON.stringify(await room.getState(room.id)), /PRIVATE/)
  assert.deepEqual(host.servers(), [])
})

test('native initialization and cleanup failures do not leak host details or skip remaining releases', async () => {
  const stub = fixture()
  const runtime = createRuntime({ entry, nativeFactory(spec, prior) {
    if (spec.provider === 'broken') throw new Error('PRIVATE')
    const a = stub.native(spec, prior)
    return spec.provider === 'unclean' ? { ...a, async dispose() {
      await a.dispose()
      throw new Error('PRIVATE')
    } } : a
  } })
  const room = runtime.rooms.create({ name: 'bad', cwd })
  assert.throws(() => room.addMember({ ...config, provider: 'broken' }), /^Error: Native adapter registration failed$/)
  assert.equal(room.getSessions().length, 0)
  room.addMember({ ...config, provider: 'unclean' })
  room.addMember({ ...config, handle: 'second' })
  assert.throws(() => runtime.adapters.register({ memberId: 'other', kind: 'dsh', cwd, ...{ sessionId: 'foreign' } }),
    /Invalid native member/)
  await assert.rejects(runtime.dispose(), /^Error: Room cleanup failed$/)
  assert.equal(stub.released.length, 2)
  assert.equal(runtime.servers().length, 0)
})

test('native restore refuses a replacement session before sending and retains the verified reference', async t => {
  const stub = fixture()
  const saved: Array<string | undefined> = []
  const host = createRuntime({ entry, nativeFactory(spec, binding) {
    saved.push(binding?.sessionId)
    const adapter = stub.native(spec, binding)
    if (saved.length === 2) {
      let id: string | undefined
      return { ...adapter, get sessionId() { return id }, async connect() { id = 'wrong' } }
    }
    return adapter
  } })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'verify', cwd, members: [config] })
  await room.send('@review original')
  await room.waitForIdle()
  const original = host.adapters.get(room.getSessions()[0]!.memberId).sessionId
  assert.ok(original)
  await room.dispose()
  const wrong = host.rooms.open(room.id)
  await wrong.send('@review private')
  await wrong.waitForIdle()
  assert.equal(wrong.getTasks()[0]!.error, 'resume_failed')
  assert.equal(host.rooms.sessionMember('wrong'), undefined)
  assert.equal(stub.inputs.length, 1)
  await wrong.dispose()
  const recovered = host.rooms.open(room.id)
  assert.deepEqual(saved, [undefined, original, original])
  assert.equal(host.adapters.get(recovered.getSessions()[0]!.memberId).sessionId, original)
})

test('partial native subscription failure tears down prior listeners and leaves other lanes usable', async t => {
  const stub = fixture()
  let listening = 0
  const host = createRuntime({ nativeFactory(spec, binding) {
    const adapter = stub.native(spec, binding)
    if (spec.preset !== 'broken') return adapter
    return {
      ...adapter,
      subscribe() { listening++; return () => { listening-- } },
      subscribeBinding() { throw new Error('PRIVATE') },
    }
  } })
  t.after(() => host.dispose())
  const room = host.rooms.create({ name: 'partial', cwd, members: [config] })
  assert.throws(() => room.addMember({ ...config, handle: 'bad', preset: 'broken' }), /member-initialization-failed/)
  await room.send('@review after')
  await room.waitForIdle()
  assert.equal(listening, 0)
  assert.equal(stub.released.length, 1)
  assert.equal(room.getTasks()[0]!.state, 'completed')
  assert.equal(room.getSessions().length, 1)
})
