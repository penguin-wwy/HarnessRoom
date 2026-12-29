import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { createRuntime, listRemoteBackends, resolveRemoteBackend, serverKey, type AdapterBinding } from '../src/index.js'
import { AgentServer } from '../src/agent/server/agent-server.js'
import { Supervisor } from '../src/agent/host/supervisor.js'
import { incoming, outgoing, version } from '../src/contracts/ipc.js'

const entry = new URL('./fixtures/worker.js', import.meta.url)

test('route discovery is read-only, non-probing and detached from private profiles', async t => {
  const runtime = createRuntime({ entry, identityRef: 'PRIVATE_HOST', kimiProfiles: {
    local: { identityRef: 'PRIVATE_ACCOUNT', home: '/PRIVATE_HOME', env: { TOKEN: 'PRIVATE_TOKEN' } },
  } })
  t.after(() => runtime.dispose())
  const catalog = runtime.listRemoteBackends()
  assert.deepEqual(catalog, listRemoteBackends())
  assert.deepEqual(catalog.map(d => serverKey(d.kind, d.mode)).sort(), [
    'agy:oneshot', 'agy:persistent', 'codex:oneshot', 'codex:persistent', 'kimi:oneshot', 'kimi:persistent', 'mcode:oneshot', 'mcode:persistent',
  ])
  assert.doesNotMatch(JSON.stringify(catalog), /PRIVATE|profileRef|sessionId|command|bindingKey/)
  assert.equal(new Set(catalog.map(b => serverKey(b.kind, b.mode))).size, catalog.length)
  for (const backend of catalog) {
    assert.deepEqual(runtime.resolveRemoteBackend({ kind: backend.kind, transport: backend.transport }), backend)
    if (backend.mode === 'oneshot') assert.equal(backend.streaming, false)
  }
  const codex = runtime.resolveRemoteBackend({ kind: 'codex' })
  const kimi = runtime.resolveRemoteBackend({ kind: 'kimi' })
  assert.equal(codex.transport, 'app-server')
  assert.equal(codex.ownership, 'external')
  assert.equal(codex.permissionFields[0]?.source, 'native')
  assert.equal(codex.permissionFields[0]?.name, 'sandbox')
  assert.equal(kimi.transport, 'acp')
  assert.equal(kimi.ownership, 'dedicated')
  assert.equal(kimi.permissionFields[0]?.source, 'local-policy')
  assert.equal(kimi.permissionFields[0]?.defaultValue, 'reject')
  Object.assign(codex.permissionFields[0]!.options[0]!, { value: 'forged' })
  assert.equal(resolveRemoteBackend({ kind: 'codex' }).permissionFields[0]?.options[0]?.value, 'read-only')
  assert.deepEqual(runtime.health(), [])
  assert.deepEqual(runtime.rooms.list(), [])
})

test('unsupported selections cannot allocate a worker, including spoofed modes', async t => {
  const runtime = createRuntime({ entry })
  t.after(() => runtime.dispose())
  for (const kind of ['dsh', 'unknown']) {
    assert.throws(() => runtime.resolveRemoteBackend({ kind }), { code: 'unsupported-backend' })
  }
  for (const [kind, transport] of [['mcode', 'app-server'], ['codex', 'acp'], ['kimi', 'app-server']] as const) {
    assert.throws(() => runtime.resolveRemoteBackend({ kind, transport }), { code: 'unsupported-transport' })
    assert.throws(() => runtime.adapters.register({ kind, transport, memberId: 'bad', cwd: process.cwd() }))
  }
  assert.throws(() => runtime.resolveRemoteBackend({ kind: 'kimi', ...{ mode: 'oneshot' } }),
    { code: 'invalid-configuration' })
  assert.throws(() => runtime.resolveRemoteBackend({ kind: 'mcode' }), { code: 'unsupported-transport' })
  const supervisor = new Supervisor(entry)
  t.after(() => supervisor.dispose())
  await assert.rejects(supervisor.acquire('codex', 'invented' as never), { code: 'unsupported-transport' })
  assert.deepEqual(supervisor.health(), [])
  assert.deepEqual(runtime.servers(), [])
})

test('worker handshake includes mode and rejects missing or conflicting mode', async t => {
  const server = new AgentServer('codex', 'persistent', 'g', async () => { throw new Error('unexpected open') }, () => {})
  t.after(() => server.dispose())
  const envelope = { version, requestId: 'request', serverGeneration: 'g' }
  const old = { method: 'server.initialize', kind: 'codex' } as const
  assert(!incoming.safeParse({ ...envelope, type: 'request', command: old }).success)
  assert(!outgoing.safeParse({ ...envelope, type: 'response', response: { status: 'ready', kind: 'codex', pid: 1 } }).success)
  assert.equal((await server.handle({ ...old, mode: 'oneshot' })).status, 'rejected')
  assert.equal((await server.handle({ method: 'server.ping' })).status, 'rejected')
  assert.deepEqual(await server.handle({ ...old, mode: 'persistent' }),
    { status: 'ready', kind: 'codex', mode: 'persistent', pid: process.pid, capabilities: ['observation','interaction','turn-reference'] })
  assert.equal((await server.handle({ method: 'session.ensure', sessionGeneration: 's',
    spec: { memberId: 'b', kind: 'codex', transport: 'cli', cwd: process.cwd() } })).status, 'rejected')
})

test('implicit and explicit V2 long connections keep their original identity fingerprints', async t => {
  const runtime = createRuntime({ entry, identityRef: 'old' })
  t.after(() => runtime.dispose())
  for (const [kind, transport, permission] of [['codex', 'app-server', 'read-only'], ['kimi', 'acp', 'reject']] as const) {
    const memberId = kind + '-member'
    const cwd = process.cwd()
    const env = JSON.stringify([process.getuid?.(), homedir(), kind === 'kimi' ? process.env.KIMI_CODE_HOME : process.env.CODEX_HOME])
    const bindingKey = createHash('sha256').update(JSON.stringify([
      'old', env, memberId, kind, transport, cwd, null, null, null, null, [], permission,
    ])).digest('hex')
    const prior: AdapterBinding = { memberId, kind, cwd, bindingKey, sessionId: 'saved-' + kind, firstTurnPending: false }
    const original = { memberId, kind, cwd }
    assert.equal(runtime.prepareRemoteMember({ ...original, transport }, prior).bindingKey, bindingKey)
    const adapter = runtime.adapters.register(original, prior)
    await adapter.connect()
    assert.equal(adapter.bindingKey, bindingKey)
    assert.equal(adapter.sessionId, prior.sessionId)
  }
})
