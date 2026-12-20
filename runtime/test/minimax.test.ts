import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { openRuntime, type AgentAdapter } from '../src/index.js'

const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const bounds = { timeout: 15_000 }
const mini = { kind: 'mcode', transport: 'acp' } as const
async function setup(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'room-acp-'))
  const rt = await openRuntime({ entry, dataDir: cwd })
  t.after(async () => {
    try { await rt.dispose() } finally { rmSync(cwd, { force: true, recursive: true }) }
  })
  function trace() {
    return readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(line =>
      JSON.parse(line) as { method: string; params: { configId?: string; value?: string; prompt?: Array<{ text: string }> }; pid: number })
  }
  return { rt, cwd, trace }
}
async function send(adapter: AgentAdapter, input: string) {
  const executionId = randomUUID()
  const reply = await adapter.execute({ input, taskId: input, executionId })
  if (adapter.requiresAck?.(executionId, reply)) await adapter.ack(executionId)
  return reply
}

test('MiniMax ACP keeps process-scoped modes and session references separate on a shared worker', bounds, async t => {
  const { rt, cwd, trace } = await setup(t)
  const caps = rt.resolveRemoteBackend(mini)
  assert.equal(caps.permissionFields[0]?.name, 'permissionMode')
  assert.deepEqual(caps.permissionFields[0]?.options.map(option => option.value), ['default', 'auto', 'bypassPermissions'])
  const room = rt.rooms.create({ name: 'ACP', cwd, members: [
    { ...mini, handle: 'a', permission: 'auto', model: 'provider/first' },
    { ...mini, handle: 'b', model: 'provider/second' },
  ] })
  await room.send('@all settings')
  await room.waitForIdle()
  const first = await room.getState(room.id)
  assert.deepEqual(first.messages.slice(1).map(m => m.text).sort(), ['provider/first auto', 'provider/second default'])
  const bindings = () => room.getSessions().map(m => rt.adapters.get(m.memberId).sessionId)
  const sessions = bindings()
  assert.equal(new Set(sessions).size, 2)
  assert.equal(new Set(trace().map(r => r.pid)).size, 2)
  assert.equal(rt.servers().length, 1)
  assert.equal(rt.servers()[0]!.key, 'mcode:persistent')
  assert.deepEqual(trace().filter(r => r.method === 'session/set_config_option').map(r => r.params.value), ['auto'])
  for (const m of room.getSessions()) await room.control(m.memberId, 'reconnect')
  await room.send('@all settings')
  await room.waitForIdle()
  assert.deepEqual(bindings(), sessions)
  assert.equal(trace().filter(r => r.method === 'session/load').length, 2)
  assert.equal(trace().filter(r => r.method === 'session/new').length, 2)
  const inputs = trace().filter(r => r.method === 'session/prompt').map(r => r.params.prompt![0]!.text)
  assert.equal(inputs.length, 4)
  assert.ok(inputs.every(value => value.includes('Context policy (group)')))
  for (const input of inputs.slice(0, 2)) assert.equal(input.match(/# Delegation protocol/g)?.length, 1)
  for (const input of inputs.slice(2)) assert.doesNotMatch(input, /# Identity|# Delegation protocol|[Pp]eers:/)
  const after = await room.getState(room.id)
  assert.deepEqual(after.messages.slice(-2).map(m => m.text).sort(), ['provider/first auto', 'provider/second default'])
  assert(!after.messages.some(m => m.text.includes('replayed history')))
  assert(after.members.every(m => m.modelInfo?.reasoningEffort === 'high'))
  await rt.rooms.archive(room.id)
  assert.equal((await rt.inspect())[0]?.ownedGroups, 0)
})

for (const [flag, code] of [['no-mode', 'unsupported'], ['reject-mode', 'unsupported'], ['unauthenticated', 'authentication_required']]) {
  test('MiniMax fails before prompting when setup is unconfirmed: ' + flag, bounds, async t => {
    const { rt, cwd, trace } = await setup(t)
    writeFileSync(join(cwd, flag!), '')
    const adapter = rt.adapters.register({ ...mini, memberId: 'm', cwd, permission: 'auto' })
    assert.deepEqual(await send(adapter, 'settings'), { status: 'failed', code })
    assert(!trace().some(r => r.method === 'session/prompt'))
    assert.equal(adapter.sessionId, undefined)
  })
}

test('MiniMax ACP isolates a cancelled stream, resumes the original binding and refuses lost history', bounds, async t => {
  const { rt, cwd, trace } = await setup(t)
  const adapter = rt.adapters.register({ ...mini, memberId: 'm', cwd })
  const events: string[] = []
  adapter.subscribe(event => { if (event.name === 'text.delta') events.push(event.text) })
  const running = send(adapter, 'hang')
  for (let i = 0; !events.length && i < 300; i++) await wait(10)
  assert.deepEqual(events, ['partial @other'])
  const id = adapter.sessionId
  assert.equal(await adapter.cancel('hang'), true)
  assert.equal((await running).status, 'cancelled')
  const next = await send(adapter, 'settings')
  assert.equal(next.status === 'completed' && next.text, 'mock/minimax default')
  assert.equal(adapter.sessionId, id)
  writeFileSync(join(cwd, 'reject-load'), '')
  await adapter.disconnect()
  assert.deepEqual(await send(adapter, 'settings'), { status: 'failed', code: 'resume_failed' })
  assert.equal(trace().filter(r => r.method === 'session/new').length, 1)
})

test('MiniMax requires explicit ACP and binds both data directory and profile', bounds, async t => {
  const { rt, cwd } = await setup(t)
  const spec = { ...mini, memberId: 'm', cwd }
  assert.throws(() => rt.adapters.register({ ...spec, transport: undefined }))
  assert.throws(() => rt.adapters.register({ ...spec, permission: 'allow' }))
  assert.throws(() => rt.prepareRemoteMember({ ...spec, home: 'PRIVATE' }), { code: 'unmatched-profile' })
  const member = rt.adapters.register(spec)
  const prev = process.env.MINIMAX_PROFILE
  process.env.MINIMAX_PROFILE = 'changed'
  try {
    assert.deepEqual(await send(member, 'settings'), { status: 'failed', code: 'resume_failed' })
    assert.deepEqual(rt.health(), [])
  } finally {
    if (prev === undefined) delete process.env.MINIMAX_PROFILE
    else process.env.MINIMAX_PROFILE = prev
  }
})
