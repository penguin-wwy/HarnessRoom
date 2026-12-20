import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { cliWorld } from './fixtures/cli-world.js'
import { canShareKimiSession } from '../src/agent/protocol/kimi-web.js'
import { createRuntime } from '../src/index.js'

const bounds = { skip: process.platform === 'win32', timeout: 18_000 }
const user = { kind: 'human' } as const
interface Row {
  pid?: number
  method?: string
  args?: string[]
  path?: string
  params?: { sessionId?: string; prompt?: { text: string }[] }
  body?: { ids: string[]; target: string }
  authenticated?: boolean
  cronOff?: boolean
  telemetryOff?: boolean
  profile?: boolean
}

function setup(t: TestContext, enabled = true, ...flags: string[]) {
  const { runtime, cwd } = cliWorld(t, enabled)
  for (const flag of ['web-test', ...flags]) writeFileSync(join(cwd, flag), '')
  function rows(file: string): Row[] {
    const path = join(cwd, file)
    if (!existsSync(path)) return []
    return readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as Row)
  }
  const room = runtime.rooms.create({ name: 'dev', cwd, members: [{ kind: 'kimi', handle: 'dev', transport: 'acp' }] })
  const id = room.getSessions()[0]!.memberId
  const adapter = runtime.adapters.get(id)
  const send = async () => {
    await room.send('@dev end_turn')
    await room.waitForIdle()
    return room.getState(room.id)
  }
  return { runtime, room, id, adapter, send, cwd, acp: () => rows('trace'), web: () => rows('web-trace') }
}

test('Kimi web visibility needs a recognized backend, a fresh session reference and close/load support', () => {
  const init = { agentInfo: { name: 'Kimi Code CLI', version: '2.10.1' },
    agentCapabilities: { loadSession: true, sessionCapabilities: { close: {} } } }
  assert(canShareKimiSession(init, 'session_a'))
  for (const id of ['foreign', '', 'session_a\n', 'session_../hidden']) assert(!canShareKimiSession(init, id))
  for (const patch of [{ agentInfo: { name: 'Other', version: '2.10.1' } },
    { agentInfo: { name: 'Kimi Code CLI', version: '2.9.1' } }, { agentCapabilities: { loadSession: true } },
    { agentCapabilities: { sessionCapabilities: { close: {} } } }]) {
    assert(!canShareKimiSession({ ...init, ...patch }, 'session_a'))
  }
  assert.throws(() => createRuntime({ shareKimiWithWeb: 'true' as unknown as boolean }), /invalid-configuration/)
})

test('an opted-in room shares exactly one fresh ACP session before the first prompt and never its preview', bounds, async t => {
  const { runtime, room, id, adapter, send, acp, web } = setup(t)
  const visible: string[] = []
  room.subscribe(room.id, e => visible.push(JSON.stringify(e)))
  await runtime.application.listModels(user, { room: room.id, kind: 'kimi', transport: 'acp', discover: true })
  assert.equal(web().length, 0)
  const first = await send()
  const sessionId = adapter.sessionId!
  assert(sessionId)
  assert.equal(first.members[0]?.kimiWebShared, true)
  assert.equal(first.deliveries[0]?.state, 'replied')
  assert.equal(first.messages[1]?.text, 'hello world')
  const [boot, imported] = web()
  assert.deepEqual(boot?.args, ['web', '--json', '--no-open', '--host', '127.0.0.1', '--port', '0'])
  assert(boot?.cronOff && boot.telemetryOff)
  assert(imported?.authenticated)
  assert.equal(imported?.method, 'POST')
  assert.equal(imported?.path, '/api/v1/sessions:import')
  assert.deepEqual(imported?.body, { ids: [sessionId], target: 'cli' })
  const commands = acp().filter(r => r.params?.sessionId === sessionId)
  assert.deepEqual(commands.map(row => row.method), ['session/close', 'session/load', 'session/prompt'])
  assert.match(commands.at(-1)!.params!.prompt![0]!.text, /You are @dev/)
  await send()
  await room.control(id, 'disconnect')
  await room.control(id, 'reconnect')
  await send()
  assert.equal(adapter.sessionId, sessionId)
  assert.equal(web().length, 2)
  const prompts = acp().filter(r => r.method === 'session/prompt')
  assert.equal(prompts.length, 3)
  assert.equal(prompts.filter(r => r.params!.prompt![0]!.text.includes('You are @dev')).length, 1)
  assert.equal(prompts.map(r => r.params!.prompt![0]!.text).join('\n').match(/# Delegation protocol/g)?.length, 1)
  assert.ok(prompts.every(r => r.params!.prompt![0]!.text.includes('Context policy (group)')))
  assert(!visible.join('').includes(sessionId))
  assert.doesNotMatch(visible.join(''), /Bearer |127\.0\.0\.1|PRIVATE|replayed history/)
  await room.control(id, 'reset')
  assert.notEqual(adapter.sessionId, sessionId)
  assert.deepEqual(web()[3]?.body, { ids: [adapter.sessionId], target: 'cli' })
  assert.equal(acp().filter(r => r.method === 'session/prompt').length, 3)
  await room.dispose()
})

test('sharing defaults off, ignores non-ACP routes, and cannot be requested by member input', bounds, async t => {
  const { runtime, adapter, room, send, web, acp } = setup(t, false)
  const s = await send()
  assert.equal(s.members[0]?.kimiWebShared, undefined)
  assert.equal(adapter.kimiWebShared, undefined)
  assert(!acp().some(e => e.method === 'session/close'))
  assert.deepEqual(web(), [])
  assert.throws(() => room.addMember({ kind: 'kimi', handle: 'extra', ...{ shareKimiWithWeb: true } }), /invalid-member/)
  for (const config of [{ kind: 'kimi', transport: 'cli' }, { kind: 'mcode', transport: 'acp' },
    { kind: 'codex', transport: 'app-server' }] as const) {
    assert.throws(() => runtime.prepareRemoteMember({ memberId: 'no', cwd: process.cwd(), ...config,
      shareKimiWithWeb: true }), /invalid-configuration/)
  }
})

for (const flag of ['old-kimi', 'reject-close', 'bad-origin', 'busy', 'redirect', 'wrong-id', 'bad-envelope', 'oversized']) {
  test('visibility unconfirmed still sends only to the original ACP session: ' + flag, bounds, async t => {
    const { send, adapter, acp, web, runtime } = setup(t, true, flag)
    const state = await send()
    assert.equal(state.members[0]?.kimiWebShared, false)
    assert.equal(state.deliveries[0]?.state, 'replied')
    assert.doesNotMatch(JSON.stringify(state), /PRIVATE|Bearer |127\.0\.0\.1|session_/)
    assert.equal(acp().filter(row => row.method === 'session/prompt').length, 1)
    assert.equal(acp().find(row => row.method === 'session/prompt')?.params?.sessionId, adapter.sessionId)
    assert.equal(web().length, ['old-kimi', 'reject-close'].includes(flag) ? 0 : flag === 'bad-origin' ? 1 : 2)
    assert.equal((await runtime.inspect())[0]?.ownedGroups, 1)
  })
}

for (const flag of ['reject-load', 'wrong-loaded-id']) {
  test('an unverified reload blocks the first prompt: ' + flag, bounds, async t => {
    const { send, acp, runtime } = setup(t, true, flag)
    const s = await send()
    assert.equal(s.deliveries[0]?.error, 'resume_failed')
    assert.equal(acp().filter(row => row.method === 'session/new').length, 1)
    assert(!acp().some(row => row.method === 'session/prompt'))
    assert.equal((await runtime.inspect())[0]?.ownedGroups, 0)
  })
}

for (const flag of ['hang-start', 'hang-import']) {
  test('cancel during ' + flag + ' retires the owned helper without sending a prompt', bounds, async t => {
    const { room, web, acp, runtime } = setup(t, true, flag)
    await room.send('@dev end_turn')
    const task = room.getTasks()[0]!
    const count = flag === 'hang-start' ? 1 : 2
    for (let i = 0; i < 300 && web().length < count; i++) await delay(15)
    assert.equal(web().length, count)
    assert.equal(await room.cancel(task.taskId), true)
    await room.waitForIdle()
    const state = await room.getState(room.id)
    assert.equal(state.deliveries[0]?.state, 'cancelled')
    assert(!acp().some(row => row.method === 'session/prompt'))
    assert.equal((await runtime.inspect())[0]?.ownedGroups, 0)
    assert.throws(() => process.kill(web()[0]!.pid!, 0), { code: 'ESRCH' })
  })
}

test('visibility belongs to the binding and restart never imports an older unshared conversation', bounds, async t => {
  const { runtime, room, cwd, send, adapter, web } = setup(t, false)
  await send()
  const prior = adapter.sessionId
  await runtime.dispose()
  const next = createRuntime({ dataDir: cwd, storage: 'json', shareKimiWithWeb: true })
  try {
    const current = next.rooms.open(room.id)
    await current.send('@dev end_turn')
    await current.waitForIdle()
    assert.equal(next.adapters.get(adapter.memberId).sessionId, prior)
    assert.equal(web().length, 0)
    assert.equal((await current.getState(room.id)).members[0]?.kimiWebShared, undefined)
    await current.control(adapter.memberId, 'reset')
    assert.notEqual(next.adapters.get(adapter.memberId).sessionId, prior)
    assert.equal(web().length, 2)
  } finally { await next.dispose() }
  const last = createRuntime({ dataDir: cwd, storage: 'json' })
  try {
    const current = last.rooms.open(room.id)
    assert.equal(current.getSessions()[0]?.kimiWebShared, true)
    assert.equal((await current.getState(room.id)).members[0]?.kimiWebShared, true)
    assert.equal(web().length, 2)
    await current.control(adapter.memberId, 'reset')
    assert.equal(current.getSessions()[0]?.kimiWebShared, undefined)
    assert.equal(web().length, 2)
  } finally { await last.dispose() }
})

test('the helper uses the trusted profile and configures the loaded session before any prompt', bounds, async t => {
  const { cwd, bin } = cliWorld(t)
  writeFileSync(join(cwd, 'web-test'), '')
  writeFileSync(join(cwd, 'catalog-options'), '')
  const runtime = createRuntime({
    shareKimiWithWeb: true,
    kimiProfiles: { local: { identityRef: 'PRIVATE', home: join(cwd, 'test-profile'), command: join(bin, 'kimi') } },
  })
  try {
    const room = runtime.rooms.create({ name: 'private', cwd, members: [{
      kind: 'kimi', handle: 'dev', profileRef: 'local', model: 'alternate', reasoningEffort: 'on', permission: 'reject',
    }] })
    await room.send('@dev end_turn')
    await room.waitForIdle()
    const result = await room.getState(room.id)
    assert.equal(result.deliveries[0]?.state, 'replied')
    assert.equal(result.members[0]?.kimiWebShared, true)
    assert.equal(result.members[0]?.modelInfo?.reasoningEffort, 'on')
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE|test-profile|profileRef|session_/)
    const boot: Row = JSON.parse(readFileSync(join(cwd, 'web-trace'), 'utf8').split('\n')[0]!)
    assert.equal(boot.profile, true)
    const methods = readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(line => (JSON.parse(line) as Row).method)
    assert.deepEqual(methods.slice(0, 7), ['initialize', 'session/new', 'session/close', 'session/load',
      'session/set_model', 'session/set_config_option', 'session/prompt'])
  } finally { await runtime.dispose() }
})

test('a stalled visibility check has a finite lifetime and does not give the ACP prompt a deadline',
  { ...bounds, timeout: 28_000 }, async t => {
    const { send, web, acp, runtime } = setup(t, true, 'hang-import')
    const state = await send()
    assert.equal(state.members[0]?.kimiWebShared, false)
    assert.equal(state.deliveries[0]?.state, 'replied')
    assert.equal(web().length, 2)
    assert.equal(acp().filter(row => row.method === 'session/prompt').length, 1)
    assert.equal((await runtime.inspect())[0]?.ownedGroups, 1)
  })
