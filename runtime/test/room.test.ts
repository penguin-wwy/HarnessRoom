import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { instructions, roomRules } from '../src/room/context.js'
import { parseDelegations } from '../src/room/segments.js'
import { fileURLToPath } from 'node:url'
import {
  AdapterRegistry, RoomService, createRuntime, parseMentions,
  type AgentAdapter, type AgentEvent, type ExecutionRequest, type ExecutionResult,
  type RoomEvent, type RoomOptions, type Snapshot,
} from '../src/index.js'

const options: RoomOptions = {
  name: 'demo', cwd: process.cwd(),
  members: [
    { kind: 'kimi', handle: 'kimi' }, { kind: 'codex', handle: 'codex' },
    { kind: 'kimi', handle: 'minimax' },
  ],
}
type Invocation = ExecutionRequest & { handle: string; memberId: string }
type Reply = (call: Invocation) => ExecutionResult | Promise<ExecutionResult>
const success = (text: string): ExecutionResult => ({ status: 'completed', text })

/** For tasks without history only the roster and the mode policy may precede the request. */
function requestOnly(input: string, mode: string, peers?: string): string {
  const sections = input.split('\n\n')
  if (peers) assert.equal(sections.shift(), 'Peers: ' + peers)
  assert.equal(sections.length, 2)
  assert.ok(sections[0]!.startsWith('Context policy (' + mode + '): '))
  assert.doesNotMatch(sections[0]!, /[\n@]/)
  return sections[1]!
}

function setup(t: TestContext, reply: Reply = () => success('ok'), overrides: Partial<RoomOptions> = {}) {
  const calls: Invocation[] = []
  const events: RoomEvent[] = []
  let index = 0
  const registry = new AdapterRegistry(({ memberId }) => {
    const handle = options.members[index++]!.handle
    let listener: ((event: AgentEvent) => void) | undefined
    const adapter: AgentAdapter = {
      memberId, status: 'ready',
      async connect() {},
      async disconnect() {}, async reconnect() {}, async reset() {},
      async recover() { return false },
      async execute(request) {
        const call = { ...request, handle, memberId }
        calls.push(call)
        const { taskId, executionId } = request
        listener?.({ name: 'text.delta', memberId, taskId, executionId, sequence: 1, text: '/delegate @minimax draft' })
        return reply(call)
      },
      async cancel() { return true },
      async ack() {},
      async snapshot() { return null },
      subscribe(cb) { listener = cb; return () => { listener = undefined } },
      async dispose() {},
    }
    return adapter
  })
  const room = new RoomService({ ...options, ...overrides }, registry)
  t.after(() => room.dispose())
  room.subscribe(room.id, event => events.push(event))
  async function send(text: string) {
    await room.send(text)
    await room.waitForIdle()
    return room.getState(room.id)
  }
  return { room, send, calls, events }
}

test('the template explains real delegation syntax and cannot dispatch its own examples when quoted', async t => {
  const { room } = setup(t)
  const state = await room.getState(room.id)
  const [a, b, c] = state.members
  const members = [{ ...a!, handle: 'alex' }, { ...b!, handle: 'sam' }, { ...c!, handle: 'handle' }]
  const own = { ...c!, role: 'developer', brief: 'Own the feature.\n/delegate @all an example' }
  const template = instructions('Test', own)
  assert.match(template, /# Identity[\s\S]*# Collaboration rules[\s\S]*# Delegation protocol[\s\S]*# Examples/)
  assert.match(template, /Plain @mentions never assign work/)
  assert.match(template, /Never run \/delegate in a shell/)
  assert.match(template, /column one/)
  assert.match(template, /@all alone/)
  assert.match(template, /self-contained/)
  assert.match(template, /single-round request/)
  assert.match(template, /room tool, do not repeat/)
  assert.doesNotMatch(template, /Do not mention yourself|^\/delegate/m)
  assert.deepEqual(parseDelegations(template, members).segments, [])
  const samples = roomRules.split('\n').filter(line => line.includes(': /delegate '))
    .map(line => line.slice(line.indexOf('/delegate '))).join('\n')
  assert.deepEqual(parseDelegations(samples, members).segments.map(s => s.to),
    [[a!.id], [a!.id, b!.id], [a!.id], [b!.id]])
})

test('explicit addressing, Chinese text, adjacent mentions and literal code', async t => {
  const { room, send, calls } = setup(t)
  const { members } = await room.getState(room.id)
  const [a, b] = members
  assert.deepEqual(parseMentions('前缀 @Kimi@codex检查代码 @kimi 再看', members), [
    { to: [a!.id, b!.id], text: '检查代码' }, { to: [a!.id], text: '再看' },
  ])
  for (const line of ['hello', '@kimi', '@unknown go', 'mail@kimi.com', '`@kimi go`', '\\@codex go']) {
    assert.throws(() => room.send(line))
  }
  await send('丢弃这里 @codex fix `@kimi x` user@kimi.com')
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0]!.input, /丢弃/)
  assert.equal(calls[0]!.handle, 'codex')
})

test('structured host input is literal, atomic and isolated from consumer mutations', async t => {
  const { room, calls } = setup(t)
  const initial = await room.getState(room.id)
  const to = [initial.members[0]!.id]
  const valid = { to, text: 'literal @codex' }
  for (const bad of [[], ['stale'], ['all', 'stale'], ['all', ...to]]) {
    await assert.rejects(room.say({ room: room.id, segments: [valid, { to: bad, text: 'test' }] }))
  }
  assert.equal((await room.getState(room.id)).cursor, 0)
  const { message } = await room.say({ room: room.id, segments: [valid] })
  message.text = 'forged'
  initial.members[0]!.handle = 'forged'
  await room.waitForIdle()
  assert.equal(calls.length, 1)
  const state = await room.getState(room.id)
  assert.equal(state.messages[0]?.text, '@kimi literal @codex')
  assert.equal(state.members[0]?.handle, 'kimi')
  assert.equal((await room.getHistory(room.id, 1)).messages.length, 1)
  await assert.rejects(room.getState('other'), /unknown-room/)
})

test('group merges non-adjacent equivalent recipient sets, preserving order and reply sources', async t => {
  const { send, calls } = setup(t)
  const state = await send('@codex@kimi alpha @minimax gamma @kimi@codex@kimi beta')
  assert.equal(calls.length, 3)
  assert.equal(state.messages.length, 4)
  assert.equal(new Set(state.deliveries.map(d => d.groupId)).size, 2)
  for (const d of state.deliveries) {
    const source = state.messages.find(m => m.id === d.replyMessageId)!.source!
    assert.equal(source.taskId, d.id)
    assert.deepEqual(source.segmentIds, d.segmentIds)
    assert.equal(source.executionId, d.executionId)
    const input = calls.find(c => c.taskId === d.id)!.input
    if (d.handle === 'minimax') assert.doesNotMatch(input, /alpha|beta/)
    else {
      assert.match(input, /alpha\nbeta$/)
      assert.doesNotMatch(input, /gamma/)
    }
  }
})

test('overlapping groups serialize one member without leaking sibling prompts', async t => {
  const { send, calls } = setup(t)
  const state = await send('@codex@kimi LLVM @codex@minimax CUDA')
  const both = calls.filter(c => c.handle === 'codex')
  assert.equal(both.length, 2)
  assert.equal(calls.length, 4)
  assert.equal(both[0]!.memberId, both[1]!.memberId)
  assert.notEqual(both[0]!.taskId, both[1]!.taskId)
  assert.doesNotMatch(both[0]!.input, /CUDA/)
  assert.doesNotMatch(both[1]!.input, /LLVM/)
  const codex = state.deliveries.filter(d => d.handle === 'codex')
  assert.ok(codex[0]!.completedAt! <= codex[1]!.startedAt!)
})

for (const mode of ['full', 'group', 'direct'] as const) {
  test(mode + ' filters incremental history before prompt formatting', async t => {
    const { calls, send } = setup(t, ({ handle }) => success(handle === 'kimi' ? 'AAA' : 'BBB'), { mode })
    await send('@kimi@codex 你们当前进度')
    await send('@kimi 优先测试结果')
    await send('@minimax 挂定时任务')
    assert.equal(calls.length, 4)
    assert.equal(calls[2]!.input.includes('BBB'), mode !== 'direct')
    assert.doesNotMatch(calls[2]!.input, /AAA/)
    assert.equal(calls[3]!.input.includes('你们当前进度'), mode === 'full')
    assert.equal(calls[3]!.input.includes('优先测试结果'), mode === 'full')
  })
}

for (const mode of ['full', 'group', 'direct'] as const) {
  test(mode + ' introductions mentioning other members never create follow-up tasks', async t => {
    const intro = '只介绍了自己，没有替 @codex 和 @kimi 发言——他们的角色由他们各自回复说明。'
    const { calls, send } = setup(t, c => success(c.handle === 'minimax' ? intro : '你好'), { mode })
    const state = await send('@codex@minimax@kimi 分别介绍一下你们是谁')
    assert.equal(calls.length, 3)
    assert.equal(state.deliveries.length, 3)
    assert.equal(state.messages.length, 4)
    assert.deepEqual(state.messages.find(m => m.text === intro)?.segments, [])
    assert.ok(state.deliveries.every(d => d.messageId === state.messages[0]!.id))
  })
}

test('blocked transfers give no group or direct history to an outside member', async t => {
  for (const mode of ['full', 'group', 'direct'] as const) {
    const { room, calls } = setup(t, c => success(c.handle === 'codex'
      ? 'result\n/delegate @minimax hidden-assignment' : 'ok'), { mode })
    await room.send('@codex@kimi private', { singleRound: true })
    await room.waitForIdle()
    const state = await room.getState(room.id)
    assert.equal(state.deliveries.length, 2)
    const outsider = state.members.find(m => m.handle === 'minimax')!
    const inside = state.members.find(m => m.handle === 'kimi')!
    assert.equal(room.read(outsider.id).some(m => m.text.includes('hidden-assignment')), mode === 'full')
    assert.equal(room.read(inside.id).some(m => m.text.includes('hidden-assignment')), mode !== 'direct')
    assert.equal(state.messages.filter(m => m.delegationBlocked).length, 1)
    await room.send('@minimax next')
    await room.waitForIdle()
    assert.equal(calls[2]!.input.includes('hidden-assignment'), mode === 'full')
    assert.doesNotMatch(calls[2]!.input, /\/delegate|Single round only/)
  }
})

test('commands are standalone, outside code, complete and addressed to known handles', async t => {
  const lines = [
    '    /delegate @kimi indented code',
    '@all ordinary mention', '@kimi please do this', '系统示例 /delegate @kimi inline',
    '`/delegate @kimi inline code`', '> /delegate @kimi quoted', '- /delegate @kimi list',
    '\\/delegate @kimi escaped', '/delegated @kimi typo', '/delegate@kimi typo',
    '/delegate @kimi', '/delegate @kimi    ', '/delegate @kimi请检查', '/delegate @kimi, quoted',
    '/delegate @kimi.com email', '/delegate @kimi @absent unknown', '/delegate @all @kimi mixed',
    '/delegate @codex self', '/delegate @unknown fail', '/delegate @kimi@unknown fail',
    '````md', '/delegate @kimi code', '```', '/delegate @minimax still code', '````',
    '  ~~~text', '/delegate @kimi tildes', '  ~~~',
    'ordinary @all', '```', '/delegate @kimi unclosed',
  ]
  const { calls, send } = setup(t, c => success(c.handle === 'codex' ? lines.join('\r\n') : 'unexpected'))
  const state = await send('@codex describe delegation')
  assert.equal(calls.length, 1)
  assert.equal(state.messages.length, 2)
  assert.deepEqual(state.messages[1]!.segments, [])
  assert.match(state.messages[1]!.text, /@all ordinary mention/)
})

test('only the leading addresses of each command select recipients and matching groups merge', async t => {
  const { calls, send } = setup(t, c => success(c.handle === 'codex' ? [
    '前言 @all', '/delegate @Kimi 先读 @minimax 的报告', '这段不属于任务',
    '/delegate @absent invalid', '/delegate @kimi@minimax 共同检查', '/delegate @kimi 补充测试',
    '/delegate @minimax @kimi 再检查', '```md', '/delegate @all code', '```',
  ].join('\r\n') : 'ok'), { mode: 'direct' })
  const state = await send('@codex plan')
  assert.equal(calls.length, 4)
  assert.equal(state.deliveries.length, 4)
  assert.deepEqual(calls.filter(c => c.handle === 'kimi').map((c, i) => requestOnly(c.input, 'direct', i === 0 ? '@codex, @minimax' : undefined)), [
    'Current request from @codex:\n先读 @minimax 的报告\n补充测试',
    'Current request from @codex:\n共同检查\n再检查',
  ])
  assert.equal(requestOnly(calls.find(c => c.handle === 'minimax')!.input, 'direct', '@kimi, @codex'), 'Current request from @codex:\n共同检查\n再检查')
  const reply = state.messages[1]!
  assert.equal(reply.segments.length, 4)
  assert.match(reply.text, /前言 @all\n@Kimi 先读 @minimax 的报告/)
  assert.match(reply.text, /\/delegate @all code/)
  assert.match(reply.text, /\/delegate @absent invalid/)
})

test('single round covers every original group, leaves replies readable and expires on the next send', async t => {
  const { room, calls } = setup(t, c => success(c.handle === 'minimax'
    ? 'verified' : 'my reply\n/delegate @minimax verify'))
  const { message } = await room.send('@kimi@codex shared @codex separate', { singleRound: true })
  await room.waitForIdle()
  assert.equal(message.singleRound, true)
  const initial = await room.getState(room.id)
  assert.equal(initial.capabilities.singleRound, true)
  assert.equal(calls.length, 3)
  assert.ok(calls.every(c => c.input.includes('Single round only for this request.')))
  assert.equal(initial.messages.length, 4)
  assert.ok(initial.messages.slice(1).every(m => !m.segments.length && m.delegationBlocked && m.text === 'my reply\n@minimax verify'))
  await room.send('@codex next')
  await room.waitForIdle()
  assert.deepEqual(calls.slice(3).map(c => c.handle), ['codex', 'minimax'])
  assert.doesNotMatch(calls[3]!.input, /Single round only/)
  assert.equal((await room.getState(room.id)).messages[4]?.singleRound, undefined)
})

test('a group transfer shares the result without extending earlier context or waking the parent again', async t => {
  const { calls, send } = setup(t, c => {
    if (c.input.endsWith('private') && c.handle === 'codex') return success('prefix\n/delegate @minimax 请测试性能')
    if (c.handle === 'minimax') return success('gain 15%')
    return success('ok')
  })
  const first = await send('@kimi@codex private')
  assert.equal(first.deliveries.length, 3)
  assert.equal(requestOnly(calls[2]!.input, 'group', '@kimi, @codex'), 'Current request from @codex:\n请测试性能')
  await send('@kimi follow-up')
  assert.match(calls.at(-1)!.input, /gain 15%/)
  await send('@minimax next')
  assert.doesNotMatch(calls.at(-1)!.input, /private|prefix|follow-up/)
})

test('direct transfer does not expose the original request, sibling reply or sender prefix', async t => {
  const { send, calls } = setup(t, ({ handle }) => success(handle === 'codex'
    ? '好的。\n/delegate @kimi 提供一下需求文档' : '文档'), { mode: 'direct' })
  await send('@codex 干活')
  assert.equal(requestOnly(calls[1]!.input, 'direct', '@codex, @minimax'), 'Current request from @codex:\n提供一下需求文档')
  await send('@codex next')
  assert.doesNotMatch(calls[2]!.input, /文档/)
})

test('@all expands only the current segment and does not change group visibility', async t => {
  const { send, calls } = setup(t)
  await send('@codex secret')
  await send('@all public @kimi special')
  await send('@codex private')
  await send('@minimax next')
  const reads = calls.filter(c => c.handle === 'minimax')
  assert.equal(reads.length, 2)
  assert.match(reads[0]!.input, /public/)
  for (const c of reads) assert.doesNotMatch(c.input, /secret|private|special/)
})

test('failure, cancellation, refusal, clipping and preview text never dispatch mentions', async t => {
  const outcomes: ExecutionResult[] = [
    { status: 'failed', code: 'backend_failure' }, { status: 'cancelled' },
    { status: 'refused', text: '/delegate @kimi hi' }, { status: 'truncated', reason: 'max_tokens', text: '/delegate @kimi hi' },
    success('/delegate @kimi ' + 'x'.repeat(17_000)),
  ]
  const { room, send, calls } = setup(t, () => outcomes.shift()!)
  while (outcomes.length) await send('@codex t')
  assert.equal(calls.length, 5)
  assert.ok(calls.every(c => c.handle === 'codex'))
  const state = await room.getState(room.id)
  assert.ok(state.deliveries.every(d => !d.partial))
  assert.equal(state.deliveries.at(-1)?.outcome, 'truncated')
  assert.match(state.messages.at(-1)!.text, /\[truncated\]$/)
})

test('a queued task excludes later input and cancellation wins over a late backend completion', async t => {
  let release!: (result: ExecutionResult) => void
  const first = new Promise<ExecutionResult>(resolve => { release = resolve })
  let initial = true
  const { room, calls } = setup(t, () => {
    if (initial) { initial = false; return first }
    return success('ok')
  })
  await room.send('@codex one')
  await room.send('@codex two')
  await room.send('@codex three')
  const [a,,c] = (await room.getState(room.id)).deliveries
  assert.equal(await room.cancel(c!.id), true)
  assert.equal(await room.cancel(a!.id), true)
  release(success('/delegate @kimi late'))
  await room.waitForIdle()
  assert.equal(calls.length, 2)
  assert.doesNotMatch(calls[1]!.input, /three|late/)
  const state = await room.getState(room.id)
  assert.deepEqual(state.deliveries.map(d => d.state), ['cancelled', 'replied', 'cancelled'])
})

test('manual retry keeps task and input, replacing execution identity', async t => {
  const { room, send, calls } = setup(t, () => calls.length === 1 ? { status: 'failed', code: 'rejected' } : success('ok'))
  const state = await send('@kimi original')
  const id = state.deliveries[0]!.id
  room.retry(id)
  await room.waitForIdle()
  assert.equal(calls.length, 2)
  assert.equal(calls[0]!.input, calls[1]!.input)
  assert.equal(calls[0]!.taskId, calls[1]!.taskId)
  assert.notEqual(calls[0]!.executionId, calls[1]!.executionId)
  assert.throws(() => room.retry(id))
})

test('fanout shares one additional budget and terminates despite repeated explicit delegations', async t => {
  const { send, calls } = setup(t, () => success('/delegate @all repeat'))
  const state = await send('@all start')
  assert.equal(calls.length, 27)
  assert.equal(state.deliveries.length, 27)
})

test('room snapshots agree with replay of grouped events', async t => {
  const { send, events } = setup(t)
  const final = await send('@kimi@codex hello')
  const replay: Snapshot = { ...final, messages: [], deliveries: [], cursor: 0 }
  for (const e of events) {
    assert.equal(e.cursor, ++replay.cursor)
    if (e.type === 'message') replay.messages.push(e.message)
    if (e.type === 'delivery') {
      const index = replay.deliveries.findIndex(d => d.id === e.delivery.id)
      if (index === -1) replay.deliveries.push(e.delivery)
      else replay.deliveries[index] = e.delivery
    }
    if (e.type === 'delta') {
      const d = replay.deliveries.find(d => d.id === e.deliveryId)!
      d.partial += e.text
    }
  }
  assert.deepEqual(replay, final)
})

test('room and CLI can run without DSH or starting real agents', async t => {
  const runtime = createRuntime({ entry: new URL('./fixtures/worker.js', import.meta.url) })
  const room = new RoomService({ ...options, members: options.members.slice(0, 2) }, runtime.adapters)
  t.after(async () => { await room.dispose(); await runtime.dispose() })
  await room.send('@kimi@codex parallel')
  await room.waitForIdle()
  assert.equal(runtime.servers().length, 2)
  assert.deepEqual((await room.getState(room.id)).deliveries.map(d => d.state), ['replied', 'replied'])
  const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))],
    { encoding: 'utf8', input: '/sessions\n/servers\n/context direct\n/quit\n', timeout: 3000 })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /created/)
  assert.match(cli.stdout, /direct/)
  const controls = spawnSync(process.execPath, [fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))],
    { encoding: 'utf8', input: '/disconnect @kimi\n@kimi queued\n/tasks\n/cancel @kimi\n/tasks\n/servers\n', timeout: 3000 })
  assert.equal(controls.status, 0, controls.stderr)
  assert.match(controls.stdout, /"state":"queued"/)
  assert.match(controls.stdout, /"state":"cancelled"/)
  const malformed = spawnSync(process.execPath, [fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))],
    { encoding: 'utf8', input: '/reset @kimi extra\n/servers\n', timeout: 3000 })
  assert.equal(malformed.status, 1)
  assert.match(malformed.stdout, /Unexpected argument.*\n\[\]/)
  const invalid = spawnSync(process.execPath, [fileURLToPath(new URL('../src/standalone/main.js', import.meta.url))],
    { encoding: 'utf8', input: 'hello\n', timeout: 3000 })
  assert.equal(invalid.status, 1)
  assert.match(invalid.stdout, /missing-address/)
})

test('interrupted work blocks only that lane and is never silently retried', async t => {
  const { room, calls } = setup(t, c => c.handle === 'kimi' ? { status: 'interrupted' } : success('ok'))
  await room.send('@kimi first')
  await room.send('@kimi second @codex other')
  await room.waitForIdle()
  assert.equal(calls.length, 2)
  const { deliveries } = await room.getState(room.id)
  assert.deepEqual(deliveries.map(d => d.state), ['failed', 'accepted', 'replied'])
  assert.throws(() => room.retry(deliveries[0]!.id), /not-retryable/)
  assert.ok(await room.cancel(deliveries[1]!.id))
})

test('queue overflow is visible and does not discard accepted or unrelated work', async t => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const { room, calls } = setup(t, async c => {
    if (c.handle === 'kimi') await gate
    return success('ok')
  }, { queueLimit: 1 })
  await room.send('@kimi first')
  await room.send('@kimi second')
  await room.send('@kimi@codex third')
  release()
  await room.waitForIdle()
  assert.equal(calls.length, 3)
  const { deliveries } = await room.getState(room.id)
  assert.equal(deliveries.filter(d => d.state === 'replied').length, 3)
  assert.equal(deliveries.find(d => d.error === 'queue_full')?.handle, 'kimi')
})

function injectedHistory(input: string) {
  if (!input.includes('Room history (JSONL):\n')) return []
  return input.split('Room history (JSONL):\n')[1]!.split('\n\n')[0]!.split('\n')
    .map(line => JSON.parse(line) as { seq: number; from: string; text: string; truncated?: true })
}

test('group keeps an entire 14,213-character peer report exactly once on the next addressed request', async t => {
  const report = 'R'.repeat(14_213)
  const { send, calls } = setup(t, ({ handle }) => success(handle === 'codex' ? report : 'my own answer'), { mode: 'group' })
  await send('@codex@kimi report')
  await send('@minimax separate')
  await send('@kimi verify')
  await send('@kimi next')
  const member = calls.filter(call => call.handle === 'kimi')
  const rows = injectedHistory(member[1]!.input)
  assert.deepEqual(rows.map(m => [m.from, m.text]), [['@codex', report]])
  assert.deepEqual(injectedHistory(member[2]!.input), [])
  assert.equal(requestOnly(member[2]!.input, 'group'), 'Current request from human:\nnext')
})

for (const mode of ['direct', 'group', 'full'] as const) {
  test(mode + ' delivers every visible unseen message across the old count and size boundaries', async t => {
    const { room, calls } = setup(t, () => success('done'), { mode })
    const target = room.getSessions().find(row => row.handle === 'kimi')!.memberId
    await room.control(target, 'disconnect')
    // Cancel pending work before dispatch. The addressed messages are still in the room log.
    const bodies = Array.from({ length: 19 }, (_, i) => 'message-' + i + '-' + '中'.repeat(14_100))
    for (const body of bodies) {
      await room.send('@kimi ' + body + ' @codex sibling')
      const task = room.getTasks().filter(item => item.handle === 'kimi').at(-1)!
      assert(await room.cancel(task.taskId))
    }
    await room.waitForIdle()
    await room.send('@kimi read-me')
    await room.control(target, 'reconnect')
    await room.waitForIdle()
    const first = calls.find(call => call.handle === 'kimi')!
    assert(first.input.length > 256_000)
    const rows = injectedHistory(first.input)
    if (mode === 'full') {
      assert.equal(rows.length, bodies.length * 2)
      assert.deepEqual(rows.filter(r => r.from === 'human').map(r => r.text), bodies.map(b => '@kimi ' + b + '\n@codex sibling'))
    } else {
      assert.deepEqual(rows.map(m => m.text), bodies)
      assert.doesNotMatch(first.input, /sibling|done/)
    }
    assert.equal(rows.some(row => row.truncated), false)
    await room.send('@kimi next')
    await room.waitForIdle()
    assert.equal(requestOnly(calls.at(-1)!.input, mode), 'Current request from human:\nnext')
    assert(!(await room.getState(room.id)).deliveries.some(d => d.historyTruncated))
  })
}

test('full count limits apply after visibility, ignore character budgets and mark only actual omissions', async t => {
  const long = 'x'.repeat(15_000)
  const { room, calls, send, events } = setup(t, c => success(c.handle === 'codex' ? long : 'self'), {
    mode: 'full', historyPolicy: { maxMessages: 2 },
  })
  await send('@kimi warm')
  await send('@codex first')
  const exact = await send('@kimi second')
  assert.deepEqual(injectedHistory(calls.at(-1)!.input).map(m => m.text), ['@codex first', long])
  assert(!exact.deliveries.at(-1)?.historyTruncated)
  assert.doesNotMatch(calls.at(-1)!.input, /omits part of the visible history/)
  await send('@codex earlier')
  await send('@codex latest')
  const limited = await send('@kimi latest-request')
  assert.deepEqual(injectedHistory(calls.at(-1)!.input).map(m => m.text), ['@codex latest', long])
  assert(calls.at(-1)!.input.endsWith('latest-request'))
  assert.match(calls.at(-1)!.input, /Context policy \(full\): .*omits part of the visible history/)
  assert(limited.deliveries.at(-1)?.historyTruncated)
  assert(events.some(e => e.type === 'delivery' && e.delivery.historyTruncated))
  assert.equal((await room.getHistory(room.id)).messages.length, limited.messages.length)
})

test('character limits take the recent suffix before JSON escaping without splitting surrogate pairs or the current request', async t => {
  const report = 'old😄\n"中'
  const { send, calls, room } = setup(t, () => success(report), {
    mode: 'full', historyPolicy: { maxCharacters: 4 },
  })
  await send('@codex history')
  const request = 'this is longer than the configured history limit'
  const limited = await send('@kimi ' + request)
  assert.deepEqual(injectedHistory(calls.at(-1)!.input), [{ seq: 2, from: '@codex', text: '😄\n"中', truncated: true }])
  assert(calls.at(-1)!.input.endsWith(request))
  assert(limited.deliveries.at(-1)?.historyTruncated)
  assert.equal(limited.messages[1]?.text, report)
  assert.match(calls.at(-1)!.input, /omits part of the visible history/)
  await room.setHistoryPolicy({ room: room.id, expectedRevision: 0, historyPolicy: { maxCharacters: 9, maxMessages: 3 } })
  await send('@codex abcdef')
  await send('@kimi next')
  assert.deepEqual(injectedHistory(calls.at(-1)!.input).map(row => row.text), ['ef', report])
})

test('history policy edits do not alter a retry, unhide siblings, or advance the cursor for another member', async t => {
  const { room, send, calls } = setup(t, call => call.handle === 'kimi'
    ? { status: 'failed', code: 'rejected' } : success('reply'), { mode: 'full', historyPolicy: { maxMessages: 1 } })
  await send('@codex first')
  const s = await send('@kimi inspect')
  const frozen = calls.at(-1)!.input
  const changed = await room.setHistoryPolicy({ room: room.id, expectedRevision: 0, historyPolicy: {} })
  assert.deepEqual(changed, { historyRevision: 1, historyPolicy: {} })
  await send('@codex later')
  room.retry(s.deliveries.at(-1)!.id)
  await room.waitForIdle()
  assert.equal(calls.at(-1)!.input, frozen)
  await send('@minimax fresh')
  assert(injectedHistory(calls.at(-1)!.input).some(row => row.text.includes('first')))
})
