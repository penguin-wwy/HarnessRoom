/** M3.6.2: v1 results are confirmed only after the Host settles them. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../../src/store.js'
import { createHub } from '../../src/hub.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { createRoutingAdapters, type LegacyAdapters, type LegacyReply } from '../../src/integrations/dsh/routing.js'
import { createRuntime } from '../../src/integrations/dsh/runtime.js'
import type { Runtime } from '../../src/integrations/dsh/runtime.js'
import type { AdapterBinding, AgentSpec } from '../../vendor/agent-room-runtime/index.js'
import { fakeContext } from './fakes.js'
import { silentLogger, waitUntil } from '../helpers.js'

const ackEntry = new URL('./fixtures/ack-worker.js', import.meta.url)

interface AfterContext {
  after(fn: () => void | Promise<void>): void
}

interface StoredAdapter {
  kind: string
  transport?: string
  model?: string
  permission?: string
  sessionId?: string
  bindingKey?: string
  firstTurnPending?: boolean
}

interface StoredMember {
  id: string
  handle: string
  name: string
  adapter: StoredAdapter
}

interface StoredMessage {
  id: string
  seq?: number
  from: { kind: string; id?: string; handle?: string }
  text: string
}

interface StoredDelivery {
  id: string
  memberId: string
  state: string
  error?: string | null
  replyMessageId?: string | null
}

interface AckStore {
  createRoom(spec: { name: string; cwd?: string }): { id: string }
  addMember(roomId: string, spec: Record<string, unknown>): StoredMember
  getRoom(roomId: string): { id: string; cwd: string } | undefined
  findMember(roomId: string, reference: string): StoredMember | undefined
  members(roomId: string): StoredMember[]
  messages(roomId: string, since?: number): StoredMessage[]
  appendMessage(roomId: string, spec: Record<string, unknown>): StoredMessage
  touch(): void
  close(): void
  removeRoom(roomId: string): boolean
  removeMember(roomId: string, reference: string): boolean
}

interface AckHub {
  post(input: { roomId: string; from: Record<string, unknown>; text: string }): StoredMessage
  subscribe(roomId: string, listener: (event: Record<string, unknown>) => void): () => void
  state(roomId: string): {
    members: StoredMember[]
    messages: StoredMessage[]
    deliveries: StoredDelivery[]
  }
  removeMember(roomId: string, reference: string): boolean
  dispose(): void
}

interface SeedSpec {
  name: string
  handle: string
  model?: string
  kind?: string
  transport?: string
  permission?: string
}

interface AckTraceEntry {
  memberId: string
  sessionId: string
  executions: number
  model?: string
}

interface StoreHooks {
  write?(spec: Record<string, unknown>, roomId: string): void
  fail?(spec: Record<string, unknown>, roomId: string): boolean | undefined
}

type AckHook = (memberId: string, attempt: number, original: () => Promise<void>) => Promise<void>

function seed(store: AckStore, dir: string, specs: SeedSpec[]): { roomId: string; members: StoredMember[] } {
  const room = store.createRoom({ name: 'Ack', cwd: dir })
  const members = specs.map(spec => store.addMember(room.id, {
    name: spec.name, handle: spec.handle, kind: spec.kind ?? 'kimi', transport: spec.transport ?? 'acp',
    ...(spec.model === undefined ? {} : { model: spec.model }),
    ...(spec.permission === undefined ? {} : { permission: spec.permission }),
  }))
  return { roomId: room.id, members }
}

function traceEntries(file: string): AckTraceEntry[] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').trim().split('\n').filter(line => line !== '')
    .map(line => JSON.parse(line) as AckTraceEntry)
}

function instrumentStore(base: AckStore, hooks: StoreHooks): AckStore {
  return {
    ...base,
    appendMessage(roomId, spec) {
      hooks.write?.(spec, roomId)
      if (hooks.fail?.(spec, roomId) === true) throw new Error('store write failed')
      return base.appendMessage(roomId, spec)
    },
    touch() { base.touch() },
  }
}

function instrumentRuntime(options: {
  dataDir: string
  onAck?: AckHook
  onExecute?: (memberId: string, request: unknown) => void
  order?: string[]
}): { runtime: Runtime; real: ReturnType<typeof createRuntime>; executes: Map<string, number>; acks: Map<string, number> } {
  const real = createRuntime({ entry: ackEntry, dataDir: options.dataDir })
  const executes = new Map<string, number>()
  const acks = new Map<string, number>()
  const adapters = {
    register(spec: AgentSpec, binding?: AdapterBinding) {
      const adapter = real.adapters.register(spec, binding)
      const execute = adapter.execute.bind(adapter)
      const ack = adapter.ack.bind(adapter)
      adapter.execute = async request => {
        executes.set(spec.memberId, (executes.get(spec.memberId) ?? 0) + 1)
        options.onExecute?.(spec.memberId, request)
        return execute(request)
      }
      adapter.ack = async executionId => {
        const attempt = (acks.get(spec.memberId) ?? 0) + 1
        acks.set(spec.memberId, attempt)
        options.order?.push(`ack:${spec.memberId}`)
        if (options.onAck !== undefined) return options.onAck(spec.memberId, attempt, () => ack(executionId))
        await ack(executionId)
      }
      return adapter
    },
    get(memberId: string) { return real.adapters.get(memberId) },
    remove(memberId: string) { return real.adapters.remove(memberId) },
    acknowledgements(memberId: string, wake?: () => void) { return real.adapters.acknowledgements(memberId, wake) },
    dispose() { return real.adapters.dispose() },
  }
  const runtime = { ...real, adapters } as unknown as Runtime
  return { runtime, real, executes, acks }
}

function manualWorld(t: AfterContext, specs: SeedSpec[], options: {
  hooks?: StoreHooks
  onAck?: AckHook
  onExecute?: (memberId: string, request: unknown) => void
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'room-ack-'))
  const traceFile = join(dir, 'trace')
  const previousTrace = process.env.ACK_TRACE
  process.env.ACK_TRACE = traceFile
  const order: string[] = []
  const base = createStore(dir, silentLogger) as unknown as AckStore
  const seeded = seed(base, dir, specs)
  const hooks = options.hooks ?? {}
  const store = instrumentStore(base, {
    write(spec, roomId) {
      const from = spec.from as { kind?: string; id?: string } | undefined
      if (from?.kind === 'member') order.push(`write:${from.id}`)
      hooks.write?.(spec, roomId)
    },
    fail(spec, roomId) { return hooks.fail?.(spec, roomId) },
  })
  const instrumented = instrumentRuntime({
    dataDir: join(dir, 'runtime'), onAck: options.onAck, onExecute: options.onExecute, order,
  })
  const legacyCalls: string[] = []
  const legacy: LegacyAdapters = {
    async run(spec) { legacyCalls.push(spec.member.id); return { text: 'legacy', sessionId: 'legacy' } },
    prompt: () => 'legacy prompt',
    dispose() {},
  }
  const routing = createRoutingAdapters({ legacy, runtime: instrumented.runtime })
  const hub = createHub({ ctx: {}, store, adapters: routing, logger: silentLogger }) as unknown as AckHub
  let closed = false
  const close = async (): Promise<void> => {
    if (closed) return
    closed = true
    hub.dispose()
    await routing.dispose()
    await instrumented.runtime.dispose()
    base.close()
    if (previousTrace === undefined) delete process.env.ACK_TRACE
    else process.env.ACK_TRACE = previousTrace
    rmSync(dir, { recursive: true, force: true })
  }
  t.after(close)
  return {
    dir, roomId: seeded.roomId, members: seeded.members, store, hub, routing, legacyCalls, order, traceFile,
    real: instrumented.real, runtime: instrumented.runtime, executes: instrumented.executes, acks: instrumented.acks,
    close,
  }
}

test('a result is acknowledged only after the reply, receipt and association commit', { timeout: 20_000 }, async t => {
  const world = manualWorld(t, [
    { name: 'A', handle: 'a', model: 'delegate' },
    { name: 'B', handle: 'b', model: 'receiver' },
  ])
  const aId = world.members[0]!.id
  const bId = world.members[1]!.id
  world.hub.subscribe(world.roomId, event => {
    if (event.type === 'message') {
      const message = event.message as { from?: { kind?: string; handle?: string } }
      if (message.from?.kind === 'member') world.order.push(`message:${message.from.handle ?? ''}`)
    } else if (event.type === 'delivery') {
      const delivery = event.delivery as { memberId?: string; state?: string }
      if (delivery.state === 'replied' || delivery.state === 'failed' || delivery.state === 'cancelled') {
        const handle = world.members.find(member => member.id === delivery.memberId)?.handle ?? ''
        world.order.push(`receipt:${handle}:${delivery.state}`)
      }
    }
  })
  world.hub.post({ roomId: world.roomId, from: { kind: 'human', name: 'user' }, text: '@a start' })
  await waitUntil(() => world.hub.state(world.roomId).messages.filter(message => message.from.kind === 'member').length >= 2, 10_000)
  await waitUntil(() => (world.acks.get(aId) ?? 0) >= 1 && (world.acks.get(bId) ?? 0) >= 1, 10_000)
  const order = world.order
  const write = order.indexOf(`write:${aId}`)
  const message = order.indexOf('message:a')
  const receipt = order.indexOf('receipt:a:replied')
  const ack = order.indexOf(`ack:${aId}`)
  assert.ok(write >= 0 && message > write && receipt > message && ack > receipt, JSON.stringify(order))
  assert.equal(world.acks.get(aId), 1)
  assert.equal(world.acks.get(bId), 1)
  const state = world.hub.state(world.roomId)
  assert.deepEqual(state.messages.map(entry => entry.text), ['@a start', '@b task', 'received'])
  assert.equal(state.deliveries.filter(delivery => delivery.memberId === bId).length, 1)
  assert.equal(state.deliveries.find(delivery => delivery.memberId === aId)?.state, 'replied')
  assert.equal(state.deliveries.find(delivery => delivery.memberId === bId)?.state, 'replied')
  for (const item of [...state.members, ...state.messages, ...state.deliveries]) {
    assert.equal('executionId' in item, false)
    assert.equal('confirm' in item, false)
  }
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 0
  }, 10_000)
  assert.equal(world.executes.get(aId), 1)
  assert.equal(world.executes.get(bId), 1)
})

test('a failed store write withholds the ACK and the downstream wake', { timeout: 20_000 }, async t => {
  const world = manualWorld(t, [
    { name: 'A', handle: 'a', model: 'delegate' },
    { name: 'B', handle: 'b', model: 'receiver' },
  ], {
    hooks: {
      fail(spec) {
        const from = spec.from as { kind?: string } | undefined
        return from?.kind === 'member'
      },
    },
  })
  const aId = world.members[0]!.id
  const bId = world.members[1]!.id
  world.hub.post({ roomId: world.roomId, from: { kind: 'human', name: 'user' }, text: '@a start' })
  await waitUntil(() => world.hub.state(world.roomId).deliveries.find(delivery => delivery.memberId === aId)?.state === 'cancelled', 10_000)
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 1
  }, 10_000)
  assert.equal(world.acks.get(aId) ?? 0, 0)
  const state = world.hub.state(world.roomId)
  assert.deepEqual(state.messages.map(entry => entry.text), ['@a start'])
  assert.equal(state.deliveries.some(delivery => delivery.memberId === bId), false)
  assert.equal(world.executes.get(aId), 1)
  assert.equal(world.executes.get(bId) ?? 0, 0)
  assert.equal(world.legacyCalls.length, 0)
})

test('a terminal for another execution is never settled or confirmed', { timeout: 10_000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'room-ack-owner-'))
  const store = createStore(dir, silentLogger) as unknown as AckStore
  const room = store.createRoom({ name: 'Owner', cwd: dir })
  store.addMember(room.id, { name: 'A', handle: 'a', kind: 'kimi', transport: 'acp' })
  const b = store.addMember(room.id, { name: 'B', handle: 'b', kind: 'kimi', transport: 'acp' })
  let called = false
  let confirms = 0
  const hub = createHub({
    ctx: {}, store, logger: silentLogger,
    adapters: {
      async run() {
        called = true
        return { text: '@b late', sessionId: '', status: 'ok', executionId: 'stale-execution', confirm: () => { confirms += 1 } }
      },
      prompt: () => 'prompt',
      dispose() {},
    },
  }) as unknown as AckHub
  t.after(() => {
    hub.dispose()
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@a start' })
  await waitUntil(() => called, 5_000)
  await new Promise(resolve => setTimeout(resolve, 50))
  const state = hub.state(room.id)
  assert.deepEqual(state.messages.map(message => message.text), ['@a start'])
  assert.equal(state.deliveries.some(delivery => delivery.memberId === b.id), false)
  assert.equal(confirms, 0)
})

test('a duplicate confirmation neither acknowledges twice nor adds a reply', { timeout: 20_000 }, async t => {
  let aId = ''
  const world = manualWorld(t, [
    { name: 'A', handle: 'a', model: 'delegate' },
    { name: 'B', handle: 'b', model: 'receiver' },
  ], {
    onAck: async (memberId, attempt, original) => {
      if (memberId === aId && attempt <= 2) throw new Error('lost ACK')
      await original()
    },
  })
  aId = world.members[0]!.id
  const bId = world.members[1]!.id
  const replies: Array<{ memberId: string; reply: LegacyReply }> = []
  const run = world.routing.run.bind(world.routing)
  world.routing.run = async spec => {
    const reply = await run(spec)
    replies.push({ memberId: spec.member.id, reply })
    return reply
  }
  world.hub.post({ roomId: world.roomId, from: { kind: 'human', name: 'user' }, text: '@a start' })
  await waitUntil(() => world.hub.state(world.roomId).messages.filter(message => message.from.kind === 'member').length >= 2, 10_000)
  await waitUntil(() => (world.acks.get(aId) ?? 0) === 3, 10_000)
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 0
  }, 10_000)
  const state = world.hub.state(world.roomId)
  assert.deepEqual(state.messages.map(entry => entry.text), ['@a start', '@b task', 'received'])
  assert.equal(state.deliveries.filter(delivery => delivery.memberId === bId).length, 1)
  assert.equal(world.executes.get(aId), 1)
  assert.equal(world.executes.get(bId), 1)
  const a = replies.find(entry => entry.memberId === aId)!
  assert.equal(a.reply.status, 'ok')
  assert.equal(typeof a.reply.confirm, 'function')
  const beforeMessages = state.messages.length
  a.reply.confirm!()
  a.reply.confirm!()
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.equal(world.acks.get(aId), 3)
  assert.equal(world.hub.state(world.roomId).messages.length, beforeMessages)
  assert.equal(world.hub.state(world.roomId).deliveries.filter(delivery => delivery.memberId === bId).length, 1)
})

test('accepted terminal kinds settle, confirm and expose no public execution reference', { timeout: 30_000 }, async t => {
  const world = manualWorld(t, [
    { name: 'Cancel', handle: 'cancel', model: 'cancel' },
    { name: 'Empty', handle: 'empty', model: 'empty' },
    { name: 'Fail', handle: 'fail', model: 'fail' },
    { name: 'Truncate', handle: 'truncate', model: 'truncate' },
    { name: 'Refuse', handle: 'refuse', model: 'refuse' },
    { name: 'Interrupt', handle: 'interrupt', model: 'interrupt' },
    { name: 'B', handle: 'b', model: 'receiver' },
  ])
  const ids = new Map(world.members.map(member => [member.handle, member.id]))
  world.hub.post({
    roomId: world.roomId, from: { kind: 'human', name: 'user' },
    text: '@cancel @empty @fail @truncate @refuse @interrupt start',
  })
  const terminal = new Set(['replied', 'failed', 'cancelled'])
  await waitUntil(() => {
    const state = world.hub.state(world.roomId)
    return state.deliveries.length === 6 && state.deliveries.every(delivery => terminal.has(delivery.state))
  }, 20_000)
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 0
  }, 10_000)
  const state = world.hub.state(world.roomId)
  for (const handle of ['cancel', 'empty', 'fail', 'truncate', 'refuse', 'interrupt']) {
    assert.equal(world.acks.get(ids.get(handle)!), 1, handle)
    assert.equal(world.executes.get(ids.get(handle)!), 1, handle)
  }
  const delivery = (handle: string) => state.deliveries.find(entry => entry.memberId === ids.get(handle))!
  assert.equal(delivery('cancel').state, 'cancelled')
  assert.equal(delivery('cancel').replyMessageId, null)
  assert.equal(delivery('empty').state, 'replied')
  assert.equal(delivery('empty').replyMessageId, null)
  assert.equal(delivery('fail').state, 'failed')
  assert.match(delivery('fail').error ?? '', /执行失败/)
  assert.equal(delivery('truncate').state, 'replied')
  assert.equal(delivery('refuse').state, 'replied')
  assert.equal(delivery('interrupt').state, 'failed')
  assert.match(delivery('interrupt').error ?? '', /连接中断/)
  const memberMessages = state.messages.filter(message => message.from.kind === 'member')
  assert.deepEqual(memberMessages.map(message => message.from.handle).sort(), ['refuse', 'truncate'])
  assert.match(memberMessages.find(message => message.from.handle === 'truncate')!.text, /回答达到长度上限/)
  assert.match(memberMessages.find(message => message.from.handle === 'refuse')!.text, /成员拒绝了本次请求/)
  const systemMessages = state.messages.filter(message => message.from.kind === 'system')
  assert.equal(systemMessages.length, 2)
  assert.match(systemMessages.find(message => message.text.includes('@fail'))!.text, /运行失败/)
  assert.match(systemMessages.find(message => message.text.includes('@interrupt'))!.text, /连接中断/)
  assert.equal(JSON.stringify(state).includes('executionId'), false)
  assert.equal(state.deliveries.some(entry => entry.memberId === ids.get('b')), false)
  for (const item of [...state.members, ...state.messages, ...state.deliveries]) {
    assert.equal('confirm' in item, false)
  }
})

test('a cancelled delivery confirms the admitted result but publishes nothing', { timeout: 20_000 }, async t => {
  const world = manualWorld(t, [{ name: 'Slow', handle: 'slow', model: 'slow' }])
  const slowId = world.members[0]!.id
  world.hub.post({ roomId: world.roomId, from: { kind: 'human', name: 'user' }, text: '@slow start' })
  await waitUntil(() => world.hub.state(world.roomId).deliveries.find(delivery => delivery.memberId === slowId)?.state === 'running', 10_000)
  await waitUntil(() => traceEntries(world.traceFile).some(entry => entry.memberId === slowId), 10_000)
  assert.equal(world.hub.removeMember(world.roomId, slowId), true)
  await new Promise(resolve => setTimeout(resolve, 300))
  const state = world.hub.state(world.roomId)
  assert.deepEqual(state.messages.map(message => message.text), ['@slow start'])
  assert.equal(state.deliveries.find(delivery => delivery.memberId === slowId)?.state, 'cancelled')
  assert.equal(world.acks.get(slowId) ?? 0, 0)
})

test('unloading the plugin stops pending acknowledgement retries', { timeout: 20_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'room-ack-unload-'))
  const traceFile = join(dir, 'trace')
  const previousTrace = process.env.ACK_TRACE
  process.env.ACK_TRACE = traceFile
  const seeded = createStore(dir, silentLogger) as unknown as AckStore
  const room = seeded.createRoom({ name: 'Unload', cwd: dir })
  const member = seeded.addMember(room.id, { name: 'K', handle: 'k', kind: 'kimi', transport: 'acp' })
  seeded.close()
  const instrumented = instrumentRuntime({
    dataDir: join(dir, 'runtime'),
    onAck: async () => { throw new Error('lost ACK') },
  })
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: instrumented.runtime })
  try {
    await fake.tool('harness_room_say').execute({ room: room.id, text: '@k start' })
    await waitUntil(async () => {
      const history = await fake.tool('harness_room_history').execute({ room: room.id }) as {
        messages?: Array<{ from: { kind: string } }>
      }
      return (history.messages ?? []).some(message => message.from.kind === 'member')
    }, 10_000)
    const queue = instrumented.real.adapters.acknowledgements(member.id)
    await waitUntil(() => queue.size === 1, 5_000)
    assert.ok((instrumented.acks.get(member.id) ?? 0) >= 1)
    await plugin.dispose()
    const atDispose = instrumented.acks.get(member.id) ?? 0
    await new Promise(resolve => setTimeout(resolve, 300))
    assert.equal(instrumented.acks.get(member.id) ?? 0, atDispose)
    assert.equal(queue.size, 0)
  } finally {
    await plugin.dispose().catch(() => {})
    if (previousTrace === undefined) delete process.env.ACK_TRACE
    else process.env.ACK_TRACE = previousTrace
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a full unacknowledged queue preserves results and resumes admission after ACK recovery', { timeout: 60_000 }, async t => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const world = manualWorld(t, [{ name: 'A', handle: 'a' }], {
    onAck: async (_memberId, _attempt, original) => {
      await gate
      await original()
    },
  })
  const member = world.members[0]!
  const confirms: Array<() => void> = []
  for (let i = 0; i < 256; i += 1) {
    const reply = await world.routing.run({ member, context: {} })
    assert.equal(reply.status, 'ok')
    assert.equal(typeof reply.confirm, 'function')
    confirms.push(reply.confirm!)
  }
  assert.equal(world.acks.get(member.id) ?? 0, 0)
  for (const confirm of confirms) confirm()
  const queue = world.real.adapters.acknowledgements(member.id)
  assert.equal(queue.full, true)
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 256
  }, 10_000)
  let settled = false
  const pending = world.routing.run({ member, context: {} }).then(reply => {
    settled = true
    return reply
  })
  await new Promise(resolve => setTimeout(resolve, 80))
  assert.equal(settled, false)
  assert.equal(world.executes.get(member.id), 256)
  release()
  const reply = await pending
  assert.equal(reply.status, 'ok')
  reply.confirm!()
  await waitUntil(() => queue.size === 0, 20_000)
  assert.equal(world.executes.get(member.id), 257)
})

test('pre-admission busy retries without acknowledgement and is admitted after capacity returns', { timeout: 60_000 }, async t => {
  const world = manualWorld(t, [
    { name: 'A', handle: 'a' },
    { name: 'B', handle: 'b' },
  ])
  const [a, b] = world.members
  const confirmations: Array<() => void> = []
  for (let i = 0; i < 256; i += 1) {
    const reply = await world.routing.run({ member: b!, context: {} })
    assert.equal(reply.status, 'ok')
    assert.equal(typeof reply.confirm, 'function')
    confirmations.push(reply.confirm!)
  }
  await waitUntil(async () => {
    const servers = await world.real.inspect()
    return (servers[0]?.worker?.awaitingAck ?? 0) === 256
  }, 10_000)
  const pending = world.routing.run({ member: a!, context: {} })
  await waitUntil(() => (world.executes.get(a!.id) ?? 0) >= 2, 10_000)
  assert.equal(world.acks.get(a!.id) ?? 0, 0)
  for (const confirm of confirmations) confirm()
  const reply = await pending
  assert.equal(reply.status, 'ok')
  reply.confirm!()
  await waitUntil(() => (world.acks.get(a!.id) ?? 0) === 1, 20_000)
  const aTrace = traceEntries(world.traceFile).filter(entry => entry.memberId === a!.id)
  assert.equal(aTrace.length, 1)
  assert.equal(aTrace[0]?.executions, 1)
})
