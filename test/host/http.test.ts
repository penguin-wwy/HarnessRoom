/** F3.6c: v2 HTTP and SSE. Public fields only, whole-message refusals, bounded streams. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { API_PREFIX, createRoomHttp, type V2Room, type V2Rooms } from '../../src/integrations/dsh/http.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, owner } from './fakes.js'

const PRIVATE = /PRIVATE_|mockInputs/

function coded(code: string): Error {
  return Object.assign(new Error(`PRIVATE_RAW ${code}`), { code })
}

function fakeRoom() {
  const members = [{
    id: 'm1', roomId: 'room-1', handle: 'kimi', name: 'Kimi', role: '评审员', brief: '', status: 'idle', lastError: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    adapter: {
      kind: 'kimi', transport: 'acp', model: 'kimi-k2', env: { TOKEN: 'PRIVATE_ENV' }, home: 'PRIVATE_HOME',
      command: 'PRIVATE_CMD', args: ['PRIVATE_ARG'], sessionId: 'PRIVATE_SESSION', token: 'PRIVATE_TOKEN',
    },
    modelInfo: { model: 'kimi-k2', reasoningEffort: null, source: 'reported', secret: 'PRIVATE_MODEL' },
  }]
  const messages: Array<Record<string, unknown>> = []
  const deliveries: Array<Record<string, unknown>> = []
  const listeners = new Set<(event: unknown) => void>()
  let cursor = 0
  let modelCalls = 0
  let subscriptions = 0
  let failure: Error | null = null
  const upsert = (list: Array<Record<string, unknown>>, item: Record<string, unknown>): void => {
    const index = list.findIndex(entry => entry.id === item.id)
    if (index < 0) list.push(item)
    else list[index] = item
  }
  const emit = (body: Record<string, unknown>): void => {
    const event = { version: 2, roomId: 'room-1', cursor: ++cursor, ...body }
    // The room state follows its own events, so a later snapshot agrees with the stream.
    if (body.type === 'message') upsert(messages, body.message as Record<string, unknown>)
    else if (body.type === 'delivery') upsert(deliveries, body.delivery as Record<string, unknown>)
    else if (body.type === 'member') upsert(members, body.member as Record<string, unknown>)
    else if (body.type === 'delta') {
      const delivery = deliveries.find(entry => entry.id === body.deliveryId)
      if (delivery !== undefined && delivery.state === 'running' && delivery.executionId === body.executionId) {
        delivery.partial = `${String(delivery.partial)}${String(body.text)}`
      }
    }
    for (const listener of listeners) listener(structuredClone(event))
  }
  const room: V2Room = {
    id: 'room-1',
    async getState() {
      return {
        room: { id: 'room-1', name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: messages.length + 1, createdAt: '2026-01-01T00:00:00.000Z', secret: 'PRIVATE_ROOM' },
        members, messages, deliveries, cursor,
      }
    },
    async getHistory(since: number) {
      return { messages: messages.filter(message => Number(message.seq) > since) }
    },
    async say(segments, _requestId, singleRound) {
      // The room service validates the whole message before anything runs.
      for (const segment of segments) {
        if (segment.to.length === 0 || segment.text.trim() === '') throw coded('invalid-segment')
        if (segment.to.includes('all') && segment.to.length !== 1) throw coded('ambiguous-all')
        if (segment.to.some(id => id !== 'all' && !members.some(member => member.id === id))) throw coded('unknown-recipient')
      }
      if (failure !== null) throw failure
      modelCalls += segments.length
      const seq = messages.length + 1
      const message = {
        id: `msg-${seq}`, seq, kind: 'chat', from: { kind: 'human', name: 'User' }, text: segments.map(segment => segment.text).join('\n'),
        segments: segments.map((segment, index) => ({
          id: `msg-${seq}-s${index + 1}`, groupId: `msg-${seq}-g1`, to: segment.to, recipients: segment.to,
          labels: segment.to.map(id => '@' + id), text: segment.text,
        })),
        ...(singleRound && { singleRound }),
        source: null, hop: 0, createdAt: '2026-01-01T00:00:01.000Z', prompt: 'PRIVATE_PROMPT',
      }
      messages.push(message)
      emit({ type: 'message', message })
      for (const id of [...new Set(segments.flatMap(segment => segment.to))]) {
        const delivery = {
          id: `task-${deliveries.length + 1}`, roomId: 'room-1', messageId: message.id, seq, memberId: id, name: 'Kimi', handle: 'kimi',
          role: '评审员', state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null, replyMessageId: null,
          groupId: `msg-${seq}-g1`, segmentIds: [`msg-${seq}-s1`], executionId: null, returnAudienceIds: [id], input: 'PRIVATE_INPUT',
        }
        deliveries.push(delivery)
        emit({ type: 'delivery', delivery })
      }
      return { message }
    },
    subscribe(listener) {
      subscriptions += 1
      listeners.add(listener)
      return () => { subscriptions -= 1; listeners.delete(listener) }
    },
  }
  return {
    room, members, deliveries, emit,
    counters: () => ({ messages: messages.length, deliveries: deliveries.length, modelCalls, subscriptions }),
    fail(error: Error | null) { failure = error },
  }
}

function fakeTimers() {
  const live = new Map<number, () => void>()
  let id = 0
  return {
    timers: {
      setInterval(fn: () => void) { live.set(++id, fn); return id },
      clearInterval(handle: unknown) { live.delete(handle as number) },
    },
    count: () => live.size,
    tick() { for (const fn of [...live.values()]) fn() },
  }
}

function open(room: V2Room, options: { write?: () => boolean; backlogLimit?: number } = {}) {
  const rooms: V2Rooms = {
    get: id => (id === 'room-1' ? room : undefined),
  }
  const logs: unknown[][] = []
  const time = fakeTimers()
  const http = createRoomHttp({
    rooms,
    backlogLimit: options.backlogLimit ?? 4,
    heartbeatMs: 1000,
    timers: time.timers,
    logger: { warn: (...args: unknown[]) => logs.push(args) },
  })
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, remote = '127.0.0.1') => {
    const req = Object.assign(new EventEmitter(), { url: API_PREFIX + path, method, headers, socket: { remoteAddress: remote } })
    let status = 0
    let payload: Record<string, unknown> | undefined
    let ended = false
    const chunks: string[] = []
    const res = Object.assign(new EventEmitter(), {
      writeHead(value: number) { status = value },
      write(chunk: string) { chunks.push(chunk); return options.write ? options.write() : true },
      end(text?: string) { ended = true; if (text !== undefined) payload = JSON.parse(text) },
    })
    const done = http.route.handler(req, res, owner())
    if (body !== undefined) {
      req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
      req.emit('end')
    }
    return {
      req, res, chunks,
      ended: () => ended,
      events: () => chunks.filter(chunk => chunk.startsWith('data: ')).map(chunk => JSON.parse(chunk.slice(6)) as Record<string, unknown>),
      async result() {
        await done
        return { status, payload }
      },
    }
  }
  return { http, call, logs, time }
}

test('v2 accepts valid segments and answers with public fields only', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  const said = await call('POST', '/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: '查日志' }] }).result()
  assert.equal(said.status, 200)
  assert.equal(said.payload?.ok, true)
  assert.equal(said.payload?.version, 2)

  const state = await call('GET', '/v2/state?room=room-1').result()
  assert.equal(state.status, 200)
  const snapshot = state.payload as { members: Array<{ adapter: Record<string, unknown> }>; messages: unknown[]; deliveries: unknown[] }
  assert.deepEqual(Object.keys(snapshot.members[0]?.adapter ?? {}).sort(), ['kind', 'model', 'transport'])
  assert.doesNotMatch(JSON.stringify(state.payload), PRIVATE)
  const history = await call('GET', '/v2/history?room=room-1&since=0').result()
  assert.equal((history.payload as { messages: unknown[] }).messages.length, 1)
  assert.doesNotMatch(JSON.stringify(history.payload), PRIVATE)
})

test('singleRound is strictly negotiated, validated and retained on every public message view', async () => {
  const fake = fakeRoom()
  const body = { room: 'room-1', segments: [{ to: ['m1'], text: '介绍自己' }] }
  const legacy = open(fake.room)
  const refused = await legacy.call('POST', '/v2/say', { ...body, singleRound: true }).result()
  assert.equal(refused.payload?.code, 'unsupported-action')
  const { call, http } = open({ ...fake.room, supportsSingleRound: true,
    async getState() {
      return { ...await fake.room.getState() as object, capabilities: { actions: [], singleRound: true } }
    } })
  for (const singleRound of ['false', 1, null, {}]) {
    const res = await call('POST', '/v2/say', { ...body, singleRound }).result()
    assert.equal(res.payload?.code, 'invalid-request')
  }
  assert.equal(fake.counters().messages, 0)
  const stream = call('GET', '/v2/events?room=room-1')
  await stream.result()
  const result = await call('POST', '/v2/say', { ...body, singleRound: true }).result()
  assert.equal(result.status, 200)
  assert.equal((result.payload?.message as {singleRound?: true}).singleRound, true)
  assert.equal((stream.events()[0]?.message as {singleRound?: true}).singleRound, true)
  for (const path of ['state', 'history']) {
    const { payload } = await call('GET', '/v2/' + path + '?room=room-1').result()
    assert.equal((payload?.messages as {singleRound?: true}[])[0]?.singleRound, true)
    if (path === 'state') assert.equal((payload?.capabilities as {singleRound?: true}).singleRound, true)
  }
  const normal = await call('POST', '/v2/say', { ...body, singleRound: false }).result()
  assert.equal(Object.hasOwn(normal.payload?.message as object, 'singleRound'), false)
  http.close()
})

test('text only, stale ids, another room and forged sources are refused as a whole', async () => {
  const fake = fakeRoom()
  const { call, logs } = open(fake.room)
  const before = fake.counters()
  const attempts: Array<[string, unknown, number, string]> = [
    ['/v2/say', { room: 'room-1', text: '@kimi hi' }, 400, 'invalid-request'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'x', groupId: 'forged', recipients: ['m1'] }] }, 400, 'invalid-request'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'x' }], from: { kind: 'human' }, source: { taskId: 'forged' } }, 400, 'invalid-request'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['ghost'], text: 'x' }] }, 400, 'unknown-recipient'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'ok' }, { to: ['ghost'], text: 'bad' }] }, 400, 'unknown-recipient'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['all', 'm1'], text: 'x' }] }, 400, 'ambiguous-all'],
    ['/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: '   ' }] }, 400, 'invalid-segment'],
    ['/v2/say', { room: 'room-2', segments: [{ to: ['m1'], text: 'x' }] }, 404, 'unknown-room'],
    ['/v2/say', { room: 'old', segments: [{ to: ['m1'], text: 'x' }] }, 404, 'unknown-room'],
    ['/v2/say', '{not json', 400, 'invalid-json'],
  ]
  for (const [path, body, status, code] of attempts) {
    const result = await call('POST', path, body).result()
    assert.equal(result.status, status, `${JSON.stringify(body)} → ${status}`)
    assert.equal(result.payload?.ok, false)
    assert.equal(result.payload?.code, code)
    assert.equal(typeof result.payload?.error, 'string')
  }
  assert.deepEqual(fake.counters(), before, 'a refusal adds no message, no task and no model call')

  // An unexpected backend failure is reported by category only.
  fake.fail(new Error('PRIVATE_RAW backend exploded'))
  const failed = await call('POST', '/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'x' }] }).result()
  assert.equal(failed.status, 500)
  assert.equal(failed.payload?.code, 'internal')
  assert.doesNotMatch(JSON.stringify(failed.payload), PRIVATE)
  assert.doesNotMatch(JSON.stringify(logs), PRIVATE)

  const large = await call('POST', '/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'x'.repeat(70 * 1024) }] }).result()
  assert.equal(large.status, 413)
  assert.equal(large.payload?.code, 'too-large')
  assert.deepEqual(fake.counters(), before)
})

test('Runtime configuration failures keep their stable code and repair guidance', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  const codes = ['invalid-configuration', 'unsupported-transport', 'unsupported-permission',
    'external-override', 'unmatched-profile', 'binding-mismatch', 'binding-key-required']
  for (const code of codes) {
    fake.fail(coded(code))
    const failed = await call('POST', '/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: 'x' }] }).result()
    assert.equal(failed.status, 400, code)
    assert.equal(failed.payload?.code, code)
    assert.equal(typeof failed.payload?.error, 'string')
    assert.notEqual(failed.payload?.error, 'the room could not process the request')
    assert.doesNotMatch(String(failed.payload?.error), PRIVATE)
  }
})

test('LAN owners can read, subscribe and send from the DSH Web origin', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  const host = '192.168.1.10:3080'
  for (const remote of ['10.0.0.1', '172.16.0.1', '172.31.255.254', '192.168.1.20',
    '::ffff:192.168.1.20', '::ffff:c0a8:114', 'fd12::2']) {
    const state = await call('GET', '/v2/state?room=room-1', undefined, { host }, remote).result()
    assert.equal(state.status, 200, remote)
  }
  const remote = '::ffff:192.168.1.20'
  const stream = call('GET', '/v2/events?room=room-1', undefined, { host }, remote)
  assert.equal((await stream.result()).status, 200)
  const body = { room: 'room-1', segments: [{ to: ['m1'], text: 'LAN' }] }
  const sent = await call('POST', '/v2/say', body, { host, origin: 'http://' + host }, remote).result()
  assert.equal(sent.status, 200)
  assert.equal(fake.counters().messages, 1)
  assert.ok(stream.events().some(event => event.type === 'message'))
  stream.req.emit('close')
})

test('LAN writes require a matching Origin even without Fetch Metadata', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  const host = '192.168.1.10:3080'
  const body = { room: 'room-1', segments: [{ to: ['m1'], text: 'blocked' }] }
  const invalid: Record<string, string>[] = [{ host }, { host, origin: 'null' }, { host, origin: 'http://192.168.1.10:3081' },
    { host, origin: 'http://other.example' }, { host, origin: 'http://' + host, 'sec-fetch-site': 'cross-site' }]
  for (const headers of invalid) {
    const result = await call('POST', '/v2/say', body, headers, '192.168.1.20').result()
    assert.equal(result.status, 403)
  }
  assert.equal(fake.counters().messages, 0)
})

test('an untrusted caller receives no room content', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  for (const [headers, remote] of [
    [{}, '10.0.0.1'],
    [{ host: 'room.test', 'x-forwarded-for': '192.168.1.20' }, '203.0.113.1'],
    [{ host: 'room.test' }, '172.15.255.255'],
    [{ host: 'room.test' }, '172.32.0.1'],
    [{ host: 'room.test' }, '::ffff:203.0.113.1'],
    [{ host: 'room.test' }, '2001:db8::1'],
    [{ host: 'room.test' }, '192.168.invalid'],
    [{ 'sec-fetch-site': 'cross-site' }, '127.0.0.1'],
    [{ origin: 'https://evil.example', host: '127.0.0.1:3080' }, '127.0.0.1'],
  ] as Array<[Record<string, string>, string]>) {
    const result = await call('GET', '/v2/state?room=room-1', undefined, headers, remote).result()
    assert.equal(result.status, 403)
    assert.equal(result.payload?.code, 'forbidden')
    assert.doesNotMatch(JSON.stringify(result.payload), /Compiler|kimi|m1/)
  }
  assert.equal(fake.counters().messages, 0)
})

test('a snapshot and its stream replay to the final snapshot, and closing returns subscriptions and timers', async () => {
  const fake = fakeRoom()
  const { call, time } = open(fake.room)
  const initial = (await call('GET', '/v2/state?room=room-1').result()).payload as Record<string, unknown>
  const stream = call('GET', '/v2/events?room=room-1')
  assert.deepEqual(fake.counters(), { messages: 0, deliveries: 0, modelCalls: 0, subscriptions: 1 }, 'subscribing sends no command')
  await call('POST', '/v2/say', { room: 'room-1', segments: [{ to: ['m1'], text: '查日志' }] }).result()
  const task = fake.deliveries[0]!
  fake.emit({ type: 'delivery', delivery: { ...task, state: 'running', executionId: 'exec-1', startedAt: 1 } })
  fake.emit({ type: 'delta', deliveryId: String(task.id), executionId: 'exec-1', text: 'partial' })
  fake.emit({ type: 'member', member: { ...fake.members[0], status: 'running' } })
  fake.emit({ type: 'delivery', delivery: { ...task, state: 'replied', executionId: 'exec-1', startedAt: 1, completedAt: 2, partial: '', replyMessageId: 'msg-2' } })
  fake.emit({ type: 'message', message: { id: 'msg-2', seq: 2, kind: 'chat', from: { kind: 'member', id: 'm1', handle: 'kimi', name: 'Kimi', role: '评审员', modelInfo: { model: 'kimi-k2', reasoningEffort: null, source: 'reported' } }, text: 'done', segments: [], source: { messageId: 'msg-1', groupId: 'msg-1-g1', segmentIds: ['msg-1-s1'], taskId: 'task-1', executionId: 'exec-1', returnAudienceIds: ['m1'] }, hop: 1, createdAt: '2026-01-01T00:00:02.000Z' } })
  fake.emit({ type: 'member', member: { ...fake.members[0], status: 'idle' } })
  const final = (await call('GET', '/v2/state?room=room-1').result()).payload as Record<string, unknown>

  // Replay the public stream onto the initial snapshot the way the panel does.
  const state = structuredClone(initial) as { room: { nextSeq: number }; members: Array<{ id: string }>; messages: Array<{ id: string }>; deliveries: Array<{ id: string; partial: string; executionId: string | null; state: string }>; cursor: number }
  for (const event of stream.events()) {
    assert.equal(event.version, 2)
    assert.equal(event.roomId, 'room-1')
    assert.equal(event.cursor, ++state.cursor)
    if (event.type === 'message') {
      const message = event.message as { id: string; seq: number }
      state.messages.push(message)
      state.room.nextSeq = message.seq + 1
    } else if (event.type === 'delivery') {
      const delivery = event.delivery as { id: string }
      const index = state.deliveries.findIndex(entry => entry.id === delivery.id)
      if (index < 0) state.deliveries.push(event.delivery as never)
      else state.deliveries[index] = event.delivery as never
    } else if (event.type === 'member') {
      const member = event.member as { id: string }
      const index = state.members.findIndex(entry => entry.id === member.id)
      state.members[index] = member
    } else if (event.type === 'delta') {
      const delivery = state.deliveries.find(entry => entry.id === event.deliveryId)
      if (delivery !== undefined && delivery.state === 'running' && delivery.executionId === event.executionId) delivery.partial += String(event.text)
    } else {
      assert.fail(`unexpected event ${String(event.type)}`)
    }
  }
  assert.deepEqual(state, final, 'replay equals the final snapshot by id, order, receipts, labels and cursor')
  assert.doesNotMatch(JSON.stringify(stream.chunks), PRIVATE)

  stream.res.emit('close')
  assert.equal(fake.counters().subscriptions, 0)
  assert.equal(time.count(), 0, 'the heartbeat is cleared')
})

test('heartbeats carry no cursor and a slow connection is disconnected instead of buffered', async () => {
  const fake = fakeRoom()
  const { call, time } = open(fake.room, { backlogLimit: 3, write: () => false })
  const stream = call('GET', '/v2/events?room=room-1')
  const before = (await call('GET', '/v2/state?room=room-1').result()).payload as { cursor: number }
  time.tick()
  assert.equal(stream.chunks.filter(chunk => chunk.startsWith(': ping')).length, 1)
  assert.equal(stream.events().length, 0)
  assert.equal((await call('GET', '/v2/state?room=room-1').result()).payload?.cursor, before.cursor, 'a heartbeat changes no cursor')

  // A connection that drains stays open however many events it receives.
  const other = fakeRoom()
  let blocked = true
  const draining = open(other.room, { backlogLimit: 3, write: () => !blocked })
  const patient = draining.call('GET', '/v2/events?room=room-1')
  for (let i = 0; i < 6; i += 1) {
    other.emit({ type: 'delta', deliveryId: 'task-1', executionId: 'exec-1', text: 'x' })
    blocked = false
    patient.res.emit('drain')
    blocked = true
  }
  assert.equal(patient.ended(), false)
  assert.equal(other.counters().subscriptions, 1)
  assert.equal(draining.time.count(), 1)

  // A connection that never drains is closed once it falls too far behind.
  for (let i = 0; i < 6; i += 1) fake.emit({ type: 'delta', deliveryId: 'task-1', executionId: 'exec-1', text: 'y' })
  assert.equal(stream.ended(), true)
  assert.equal(fake.counters().subscriptions, 0)
  assert.equal(time.count(), 0, 'its heartbeat is cleared as well')
})

test('retired endpoints never dispatch, including when the target is an active room', async () => {
  const fake = fakeRoom()
  const { call } = open(fake.room)
  const before = fake.counters()
  for (const path of ['/state', '/history', '/events', '/room', '/room/remove', '/member', '/member/remove', '/say']) {
    const read = ['/state', '/history', '/events'].includes(path)
    const result = await call(read ? 'GET' : 'POST', path, read ? undefined : { room: 'room-1', text: '@kimi hi' }).result()
    assert.equal(result.status, 404, path)
    assert.equal(result.payload?.code, 'unknown-route')
    assert.equal(result.payload?.version, 2)
  }
  assert.deepEqual(fake.counters(), before)
})

test('the panel manages rooms only through the v2 directory and Runtime', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'room-http-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  t.after(() => plugin.dispose())
  const route = fake.routes[0]!
  const request = async (method: string, path: string, body?: unknown, remote = '127.0.0.1') => {
    const req = Object.assign(new EventEmitter(), { url: API_PREFIX + path, method, headers: {}, socket: { remoteAddress: remote } })
    let status = 0
    let payload: Record<string, unknown> | undefined
    const res = Object.assign(new EventEmitter(), {
      writeHead(value: number) { status = value },
      end(text?: string) { if (text !== undefined) payload = JSON.parse(text) as Record<string, unknown> },
      write() { return true },
    })
    const done = route.handler(req, res, owner())
    if (body !== undefined) {
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
    }
    await done
    res.emit('close')
    return { status, payload: payload ?? {} }
  }

  const empty = await request('GET', '/v2/rooms')
  assert.deepEqual(empty.payload, { version: 2, ok: true, rooms: [], capabilities: { memberFork: { codex: true, agy: true }, diagnostics: true, historyPolicy: true, roomCwd: true, models: { list: true, update: true }, history: { archives: true, timeline: true } } })
  for (const unsupported of [{ protocol: 1 }, { policy: 'broadcast' }, { contextMode: 'unknown' }]) {
    const refusal = await request('POST', '/v2/room', { name: 'invalid', ...unsupported })
    assert.equal(refusal.payload.ok, false)
  }
  const created = await request('POST', '/v2/room', { name: 'Modern', contextMode: 'direct' })
  assert.equal(created.payload.version, 2)
  const room = created.payload.room as { id: string; contextMode: string }
  assert.equal(room.contextMode, 'direct')
  assert.equal(plugin.runtime.rooms.protocolOf(room.id), 2)
  assert.deepEqual((await request('GET', '/v2/rooms')).payload.rooms, [
    { id: room.id, name: 'Modern', protocol: 2, contextMode: 'direct' },
  ])
  const member = { room: room.id, name: 'Kimi', kind: 'kimi' }
  for (const [patch, code] of [
    [{ env: { K: 'PRIVATE_ENV' }, command: 'PRIVATE_CMD', home: 'PRIVATE_HOME' }, 'forbidden'],
    [{ transport: 'cli', permission: 'allow' }, 'unsupported-permission'],
    [{ kind: 'codex', transport: 'cli', permission: ' read-only ' }, 'unsupported-permission'],
    [{ kind: 'dsh', transport: 'acp' }, 'unsupported-transport'],
    [{ kind: 'dsh', permission: 'read-only' }, 'unsupported-permission'],
    [{ kind: 'dsh', permission: 'PRIVATE_POLICY' }, 'unsupported-permission'],
    [{ kind: 'mcode' }, 'unsupported-transport'],
    [{ kind: 'mcode', transport: 'cli', permission: 'auto' }, 'unsupported-permission'],
    [{ kind: 'unknown', transport: 'acp' }, 'unsupported-backend'],
    [{ kind: 'codex', permission: 'dangerFullAccess' }, 'unsupported-permission'],
  ] as const) {
    const input = { ...member, ...patch }
    const refused = await request('POST', '/v2/member', input)
    assert.equal(refused.payload.code, code)
    assert.doesNotMatch(JSON.stringify(refused), /PRIVATE_/)
    const tool = await fake.tool('harness_room_add_member').execute(input) as { code: string }
    assert.equal(tool.code, code)
  }
  assert.equal((await plugin.runtime.rooms.get(room.id)!.getState()).members.length, 0)
  const added = await request('POST', '/v2/member', { ...member, transport: 'acp', permission: 'read-only' })
  assert.equal(added.payload.ok, true)
  const saved = added.payload.member as { id: string; adapter: { transport: string; permission: string } }
  assert.equal(saved.adapter.transport, 'acp')
  assert.equal(saved.adapter.permission, 'read-only')
  assert.deepEqual(plugin.runtime.servers(), [])
  const removed = await request('POST', '/v2/member/remove', { room: room.id, member: saved.id })
  assert.equal(removed.payload.removed, true)
  const untrusted = await request('POST', '/v2/room/archive', { room: room.id }, '10.0.0.1')
  assert.equal(untrusted.status, 403)
  assert.doesNotMatch(JSON.stringify(untrusted.payload), /Modern|Kimi/)
  assert.equal((await request('GET', '/v2/state?room=' + room.id)).status, 200)
  const archived = await request('POST', '/v2/room/archive', { room: room.id })
  assert.equal(archived.payload.removed, true)
  assert.deepEqual((await request('GET', '/v2/rooms')).payload.rooms, [])
  assert.equal(plugin.runtime.rooms.list(true)[0]?.id, room.id)
  const gone = await request('GET', '/v2/state?room=' + room.id)
  assert.equal(gone.status, 404)
  assert.equal(gone.payload.code, 'unknown-room')
})
