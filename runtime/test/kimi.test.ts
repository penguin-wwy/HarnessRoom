import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createRuntime, RoomService } from '../src/index.js'

const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const bounds = { timeout: 10_000 }

function setup(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'room-kimi-'))
  const rt = createRuntime({ entry })
  t.after(async () => {
    try { await rt.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) }
  })
  const adapter = rt.adapters.register({
    memberId: 'a', kind: 'kimi', cwd, instructions: 'ROLE', model: 'test-model',
  })
  const deltas: string[] = []
  adapter.subscribe(e => { if (e.name === 'text.delta') deltas.push(e.text) })
  async function run(input: string) {
    const executionId = randomUUID()
    const result = await adapter.execute({ executionId, taskId: input, input })
    await adapter.ack(executionId)
    return result
  }
  const trace = () => readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(row => JSON.parse(row))
  return { adapter, run, trace, deltas, cwd, rt }
}

test('Kimi streams a single session, sets optional model, prefixes role once and denies permissions', bounds, async t => {
  const { adapter, run, trace, deltas } = setup(t)
  await adapter.connect()
  const id = adapter.sessionId
  assert.ok(id)
  for (let i = 0; i < 2; i++) assert.deepEqual(await run('end_turn'), { status: 'completed', text: 'hello world' })
  assert.deepEqual(deltas, ['hello ', 'world', 'hello ', 'world'])
  await adapter.dispose()
  const records = trace()
  assert.equal(new Set(records.map(r => r.pid)).size, 1)
  const prompts = records.filter(r => r.method === 'session/prompt')
  assert.deepEqual(prompts.map(r => r.params.prompt[0].text), ['ROLE\n\nend_turn', 'end_turn'])
  assert.ok(prompts.every(r => r.params.sessionId === id))
  assert.equal(records.find(r => r.method === 'session/set_model').params.modelId, 'test-model')
  assert.equal(records.find(r => r.id === 800).result.outcome.outcome, 'cancelled')
})

test('stop reasons fail closed and never surface diagnostic output', bounds, async t => {
  const { run } = setup(t)
  for (const [input, status] of [
    ['refusal', 'refused'], ['max_tokens', 'truncated'], ['max_turn_requests', 'truncated'],
    ['missing', 'failed'], ['other', 'failed'], ['cancelled', 'cancelled'], ['fail', 'failed'],
  ] as const) {
    const result = await run(input)
    assert.equal(result.status, status)
    if (status === 'failed' || status === 'cancelled') assert.equal('text' in result, false)
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
  }
})

test('ACP projects current options, live changes and restored models without polluting context', bounds, async t => {
  const { rt, trace, cwd } = setup(t)
  writeFileSync(join(cwd, 'report-model'), '')
  const room = new RoomService({ name: 'demo', cwd, members: [{ handle: 'a', kind: 'kimi' }] }, rt.adapters)
  const events: string[] = []
  room.subscribe(room.id, event => events.push(JSON.stringify(event)))
  const id = room.getSessions()[0]!.memberId
  await rt.adapters.get(id).connect()
  assert.deepEqual((await room.getState(room.id)).members[0]?.modelInfo,
    { model: 'native-model', reasoningEffort: 'off', source: 'reported' })
  await room.send('@a change-model')
  await room.waitForIdle()
  await room.control(id, 'reconnect')
  await room.send('@a end_turn')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.deepEqual(state.messages.flatMap(m => m.from.kind === 'member' ? [m.from.modelInfo] : []), [
    { model: 'routed', reasoningEffort: 'high', source: 'reported' },
    { model: 'resumed-model', reasoningEffort: 'medium', source: 'reported' },
  ])
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE/)
  assert.doesNotMatch(JSON.stringify(trace().filter(r => r.method === 'session\/prompt')), /modelInfo|routed|PRIVATE/)
  await room.dispose()
})

test('a new connection restores the original session immediately after a cancelled turn', bounds, async t => {
  const { adapter, run, trace, deltas } = setup(t)
  assert.equal((await run('late')).status, 'cancelled')
  const original = adapter.sessionId
  assert.ok(original)
  assert.deepEqual(await run('delayed'), { status: 'completed', text: 'hello world' })
  assert.equal(adapter.sessionId, original)
  assert.deepEqual(deltas, ['hello ', 'world', 'hello ', 'world'])
  const records = trace()
  assert.equal(records.find(r => r.method === 'session/load').params.sessionId, original)
  assert.equal(new Set(records.map(r => r.pid)).size, 2)
})

test('an unused Kimi binding retains its first-turn role through reconnect and worker replacement', bounds, async t => {
  const { adapter, rt, run, trace } = setup(t)
  await adapter.reset()
  const fresh = adapter.sessionId
  await adapter.disconnect()
  await adapter.reconnect()
  assert.equal(adapter.sessionId, fresh)
  process.kill(rt.servers()[0]!.pid!, 'SIGKILL')
  for (let i = 0; i < 300 && rt.servers().length; i++) await delay(10)
  assert.equal((await run('end_turn')).status, 'completed')
  await adapter.reconnect()
  assert.equal((await run('end_turn')).status, 'completed')
  assert.equal(adapter.sessionId, fresh)
  assert.deepEqual(trace().filter(r => r.method === 'session/prompt').map(r => r.params.prompt[0].text),
    ['ROLE\n\nend_turn', 'end_turn'])
})

test('user cancellation notifies the backend and an unavailable history never silently resets', bounds, async t => {
  const { adapter, run, cwd, trace, deltas } = setup(t)
  const pending = run('hang')
  for (let i = 0; !deltas.length && i < 300; i++) await delay(10)
  assert.ok(deltas.length)
  assert.equal(await adapter.cancel('hang'), true)
  assert.deepEqual(await pending, { status: 'cancelled' })
  assert.ok(trace().some(r => r.method === 'session/cancel'))
  writeFileSync(join(cwd, 'reject-load'), '')
  assert.deepEqual(await run('end_turn'), { status: 'failed', code: 'resume_failed' })
  assert.equal(trace().filter(r => r.method === 'session/new').length, 1)
})

test('auth failures preserve the category without prompting for login', bounds, async t => {
  const { cwd, run } = setup(t)
  writeFileSync(join(cwd, 'unauthenticated'), '')
  assert.deepEqual(await run('end_turn'), { status: 'failed', code: 'authentication_required' })
})

test('a stream closing mid-prompt interrupts instead of publishing a partial result', bounds, async t => {
  const { adapter, run } = setup(t)
  assert.deepEqual(await run('die'), { status: 'interrupted' })
  assert.equal(adapter.status, 'interrupted')
})

test('idle stream close retires the old process without disturbing its replacement', bounds, async t => {
  const { run, trace, cwd } = setup(t)
  writeFileSync(join(cwd, 'ignore-eof'), '')
  assert.equal((await run('idle-close')).status, 'completed')
  const pid = trace()[0].pid
  await delay(80)
  assert.equal((await run('end_turn')).status, 'completed')
  await delay(400)
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  assert.equal((await run('end_turn')).status, 'completed')
  assert.equal(trace().filter(e => e.method === 'session/load').length, 1)
})

test('server crash between turns starts a new process with the same ACP session', bounds, async t => {
  const { run, rt, trace, adapter } = setup(t)
  assert.equal((await run('end_turn')).status, 'completed')
  const old = adapter.sessionId
  const worker = rt.servers()[0]!
  assert.ok(worker.pid)
  process.kill(worker.pid, 'SIGKILL')
  for (let i = 0; i < 200 && rt.servers().length; i++) await delay(10)
  assert.equal(adapter.status, 'disconnected')
  assert.equal((await run('end_turn')).status, 'completed')
  assert.notEqual(rt.servers()[0]?.generation, worker.generation)
  assert.equal(adapter.sessionId, old)
  assert.equal(trace().find(e => e.method === 'session/load').params.sessionId, old)
})

for (const fault of ['worker', 'leader', 'member'] as const) {
  test(`owned process group exits after losing the ${fault}, including resistant descendants`,
    { ...bounds, skip: process.platform === 'win32' }, async t => {
      const { run, rt, adapter, cwd, trace } = setup(t)
      const work = run('tree')
      const marker = join(cwd, 'child.pid')
      for (let i = 0; !existsSync(marker) && i < 400; i++) await delay(10)
      assert.ok(existsSync(marker))
      const leader: number = trace()[0].pid
      const descendant = Number(readFileSync(marker, 'utf8'))
      assert.ok(leader > 1 && descendant > 1)
      assert.equal(rt.servers()[0]?.ownedGroups, 1)
      const original = adapter.sessionId
      if (fault === 'member') await rt.adapters.remove('a')
      else process.kill(fault === 'worker' ? rt.servers()[0]!.pid! : leader, 'SIGKILL')
      assert.equal((await work).status, fault === 'member' ? 'cancelled' : 'interrupted')
      if (fault !== 'member') {
        assert.equal(await adapter.recover(), true)
        assert.equal(adapter.sessionId, original)
        assert.equal(trace().filter(r => r.method === 'session/prompt').length, 1)
      }
      for (const pid of [leader, descendant, -leader]) {
        assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
      }
      assert.equal(rt.servers()[0]?.ownedGroups, fault === 'member' ? 0 : 1)
    })
}

test('a complete incremental input larger than the response limit reaches ACP through real Worker IPC', bounds, async t => {
  const { adapter, trace } = setup(t)
  const executionId = randomUUID()
  const input = 'begin\n' + '中文😃'.repeat(70_000) + '\nend_turn'
  const result = await adapter.execute({ executionId, taskId: 'large-history', input })
  assert.equal(result.status, 'completed')
  await adapter.ack(executionId)
  const prompts = trace().filter(row => row.method === 'session/prompt')
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].params.prompt[0].text, 'ROLE\n\n' + input)
})
