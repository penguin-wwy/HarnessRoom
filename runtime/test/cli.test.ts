import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, type AgentAdapter } from '../src/index.js'
import { cliWorld } from './fixtures/cli-world.js'

const bounds = { skip: process.platform === 'win32', timeout: 20_000 }
async function until(test: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (test()) return
    await wait(10)
  }
  assert.fail('condition not reached')
}
async function run(adapter: AgentAdapter, input: string) {
  const executionId = randomUUID()
  const result = await adapter.execute({ taskId: input, executionId, input })
  if (adapter.requiresAck?.(executionId, result)) await adapter.ack(executionId)
  return result
}
const gone = (pid: number) => {
  try { process.kill(pid, 0); return false } catch (cause) { return (cause as NodeJS.ErrnoException).code === 'ESRCH' }
}

for (const kind of ['kimi', 'codex', 'mcode', 'agy'] as const) {
  test(kind + ' CLI executes once per turn, retains a private conversation and never streams', bounds, async t => {
    const { runtime, cwd, calls } = cliWorld(t)
    const permission = kind === 'codex' ? 'read-only' : kind === 'mcode' ? 'smart' : undefined
    const spec = { memberId: 'a', kind, cwd, permission, instructions: 'ROLE', model: 'private/alias', transport: 'cli' } as const
    const adapter = runtime.adapters.register(spec)
    const deltas: string[] = []
    adapter.subscribe(event => { if (event.name === 'text.delta') deltas.push(event.text) })
    await adapter.connect()
    assert.equal(adapter.sessionId, undefined)
    assert.equal(calls().length, 0)
    for (const input of ['--dangerous-looking $(touch injected)', 'second']) {
      const result = await run(adapter, input)
      assert.equal(result.status === 'completed' && result.text, 'final-' + kind)
      if (kind === 'mcode' && result.status === 'completed') assert.equal(result.modelInfo?.model, 'test/selected')
      await adapter.reconnect()
    }
    const trace = calls()
    assert.equal(trace.length, 2)
    assert.notEqual(trace[0]!.pid, trace[1]!.pid)
    assert.equal(trace[0]!.input, 'ROLE\n\n--dangerous-looking $(touch injected)')
    assert.equal(trace[1]!.input, 'second')
    assert.equal(trace[1]!.resume, trace[0]!.sessionId)
    assert.equal(adapter.sessionId, trace[1]!.sessionId)
    assert(trace.every(c => c.args.includes('--model=private/alias')))
    if (kind === 'agy') assert(trace.every(c => c.args.includes('--disable-slash-commands') && !c.args.join(' ').includes('injected')))
    if (permission) assert(trace.every(c => c.args.includes(permission)))
    if (kind === 'codex') assert(trace[1]!.args.indexOf('--sandbox') < trace[1]!.args.indexOf('resume'))
    assert(!existsSync(join(cwd, 'injected')))
    assert.deepEqual(deltas, [])
    assert.equal(runtime.servers()[0]?.key, kind + ':oneshot')
    assert.equal((await runtime.inspect())[0]?.ownedGroups, 0)
    assert.equal((await run(adapter, 'mismatch')).status, 'failed')
    assert.equal(adapter.sessionId, trace[0]!.sessionId)
    await adapter.reset()
    assert.equal(adapter.sessionId, undefined)
    assert.equal((await run(adapter, 'fresh')).status, 'completed')
    assert.notEqual(adapter.sessionId, trace[0]!.sessionId)
  })

  test(kind + ' CLI discards partial output, malformed results, process failure and signals', bounds, async t => {
    const { runtime, cwd, calls } = cliWorld(t)
    const room = runtime.rooms.create({ name: 'Failures', cwd, members: [
      { kind, transport: 'cli', handle: 'a' }, { kind, transport: 'cli', handle: 'peer' },
    ] })
    for (const name of ['nonzero', 'signal', 'incomplete', 'garbage', 'overflow']) {
      await room.send('@a ' + name)
      await room.waitForIdle()
    }
    const s = await room.getState(room.id)
    assert.equal(calls().length, 5)
    assert.equal(s.messages.length, 5)
    assert.equal(s.deliveries.length, 5)
    assert(s.deliveries.every(d => d.state === 'failed' && !d.partial && !d.replyMessageId))
    assert(!s.members.some(m => runtime.adapters.get(m.id).sessionId))
    assert.doesNotMatch(JSON.stringify(s), /PRIVATE/)
  })
}

test('CLI and ACP of the same product have independent workers, session bindings and restart behavior', bounds, async t => {
  const { runtime, cwd, calls } = cliWorld(t)
  const room = runtime.rooms.create({ name: 'Mixed', cwd, members: [
    { kind: 'kimi', transport: 'cli', handle: 'a' }, { kind: 'kimi', transport: 'acp', handle: 'b' },
  ] })
  await room.send('@all end_turn')
  await room.waitForIdle()
  const first = await room.getState(room.id)
  assert.deepEqual(first.members.map(m => m.adapter.transport), ['cli', 'acp'])
  assert.deepEqual(runtime.servers().map(s => s.key).sort(), ['kimi:oneshot', 'kimi:persistent'])
  const ids = first.members.map(m => runtime.adapters.get(m.id).sessionId)
  assert(ids.every(Boolean) && ids[0] !== ids[1])
  await runtime.dispose()
  const next = createRuntime({ dataDir: cwd })
  try {
    const restored = next.rooms.open(room.id)
    assert.deepEqual(first.members.map(m => next.adapters.get(m.id).sessionId), ids)
    await restored.send('@all end_turn')
    await restored.waitForIdle()
    assert.equal(calls()[1]!.resume, ids[0])
    assert.deepEqual((await restored.getState(room.id)).deliveries.map(d => d.state), ['replied', 'replied'])
  } finally { await next.dispose() }
})

for (const action of ['cancel', 'remove', 'shutdown', 'crash', 'orphan'] as const) {
  test('CLI reaps the entire owned process group on ' + action, bounds, async t => {
    const { runtime, cwd, calls } = cliWorld(t)
    const adapter = runtime.adapters.register({ memberId: 'm', kind: 'mcode', transport: 'cli', cwd })
    const command = action === 'orphan' ? 'orphan' : 'tree'
    const executing = run(adapter, command)
    const child = join(cwd, 'child.pid')
    await until(() => existsSync(child) && !!readFileSync(child, 'utf8'))
    const descendant = Number(readFileSync(child, 'utf8'))
    const leader = calls()[0]!.pid
    assert(descendant > 1 && leader > 1)
    if (action === 'cancel') assert(await adapter.cancel(command))
    if (action === 'remove') await runtime.adapters.remove('m')
    if (action === 'shutdown') await runtime.dispose()
    if (action === 'crash') process.kill(runtime.servers()[0]!.pid!, 'SIGKILL')
    const reply = await executing
    if (action === 'orphan') assert.equal(reply.status, 'completed')
    else assert.notEqual(reply.status, 'completed')
    if (action === 'crash') {
      assert.equal(reply.status, 'interrupted')
      assert.equal((await run(adapter, 'next')).status, 'interrupted')
      assert.equal(await adapter.recover(), false)
    }
    await until(() => gone(leader) && gone(descendant) && gone(-leader))
    assert.equal(calls().length, 1)
  })
}

test('CLI applies per-turn model and effort with literal native arguments and rejects unsupported thinking', bounds, async t => {
  const { runtime, cwd, calls } = cliWorld(t)
  const room = runtime.rooms.create({ name: 'Routes', cwd, members: [
    { handle: 'cc', kind: 'codex', transport: 'cli', provider: 'local', model: 'private/cc', reasoningEffort: 'high' },
    { handle: 'mm', kind: 'mcode', transport: 'cli', model: 'private/mm', reasoningEffort: 'max' },
  ] })
  await assert.rejects(runtime.application.addMember({ kind: 'human' }, {
    room: room.id, handle: 'k', kind: 'kimi', transport: 'cli', reasoningEffort: 'on',
  }), /unsupported-effort/)
  for (const handle of ['cc', 'mm']) {
    await room.send('@' + handle + ' run')
    await room.waitForIdle()
  }
  const trace = calls()
  assert.equal(trace.length, 2)
  assert(trace[0]!.args.includes('model_provider="local"'))
  assert(trace[0]!.args.includes('model_reasoning_effort="high"'))
  assert(trace[0]!.args.includes('--model=private/cc'))
  assert(trace[1]!.args.includes('--model=private/mm'))
  assert.equal(trace[1]!.args[trace[1]!.args.indexOf('--effort') + 1], 'max')
  const id = room.getSessions()[1]!.memberId
  await room.setModel({ room: room.id, memberId: id, expectedRevision: 0, model: 'next', reasoningEffort: 'low' })
  await room.send('@mm again')
  await room.waitForIdle()
  const last = calls().at(-1)!
  assert.equal(last.resume, trace[1]!.sessionId)
  assert(last.args.includes('--model=next'))
  assert.equal(last.args[last.args.indexOf('--effort') + 1], 'low')
})

test('Kimi CLI returns an explicit error before launch when the OS rejects the argument size', {
  skip: !['darwin', 'linux'].includes(process.platform), timeout: 20_000,
}, async t => {
  const { runtime, cwd, calls } = cliWorld(t)
  const agent = runtime.adapters.register({ memberId: 'large', kind: 'kimi', transport: 'cli', cwd })
  const executionId = randomUUID()
  const result = await agent.execute({ input: 'x'.repeat(2 * 1024 * 1024), executionId, taskId: 'long' })
  assert.deepEqual(result, { status: 'failed', code: 'input_too_large' })
  await agent.ack(executionId)
  assert.equal(agent.sessionId, undefined)
  assert.equal(calls().length, 0)
  assert.equal((await run(agent, 'normal')).status, 'completed')
  assert.equal(calls().length, 1)
})

test('room prompts on CLI supply fixed instructions once per conversation and visibility every turn', bounds, async t => {
  const { runtime, cwd, calls } = cliWorld(t)
  const kinds = ['kimi', 'codex', 'mcode', 'agy'] as const
  const room = runtime.rooms.create({ name: 'CLI', cwd, mode: 'direct',
    members: kinds.map(kind => ({ handle: kind, kind, transport: 'cli' })) })
  await room.send('@all introduce', { singleRound: true })
  await room.waitForIdle()
  await room.send('@all continue')
  await room.waitForIdle()
  for (const kind of kinds) {
    const trace = calls().filter(row => row.kind === kind)
    assert.equal(trace.length, 2)
    const first = trace[0]!.input
    const second = trace[1]!.input
    assert.equal(first.match(/# Delegation protocol/g)?.length, 1)
    assert.ok(first.includes('You are @' + kind))
    assert.match(first, /Single round only/)
    assert.doesNotMatch(second, /# Identity|# Delegation protocol|[Pp]eers:|Single round only/)
    assert.match(first, /Context policy \(direct\): Members see only text addressed to them/)
    assert.match(second, /Context policy \(direct\): Members see only text addressed to them/)
    assert.equal(trace[1]!.resume, trace[0]!.sessionId)
  }
})
