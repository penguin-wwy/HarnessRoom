import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, remoteCapabilities, RemoteConfigurationError } from '../src/index.js'
import { incoming } from '../src/contracts/ipc.js'

const cwd = process.cwd()
const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const kimi = { kind: 'kimi', transport: 'acp', memberId: 'a', cwd } as const
const codex = { kind: 'codex', transport: 'app-server', memberId: 'b', cwd } as const
const prior = { memberId: 'a', kind: 'kimi', cwd, sessionId: 'old', firstTurnPending: false } as const
const privateProfile = { identityRef: 'PRIVATE_ACCOUNT', home: '/PRIVATE_HOME',
  command: '/PRIVATE_KIMI', env: { PRIVATE_ENV: 'PRIVATE_VALUE' } }

function refusal(code: string) {
  return (error: unknown) => {
    assert.ok(error instanceof RemoteConfigurationError)
    assert.equal(error.code, code)
    assert.doesNotMatch(String(error) + JSON.stringify(error), /PRIVATE/)
    return true
  }
}

test('trusted profile matching strips private launch data and preserves the requested model and permission', async t => {
  const runtime = createRuntime({ kimiProfiles: { reviewer: privateProfile } })
  t.after(() => runtime.dispose())
  const raw = { ...kimi, home: privateProfile.home, env: { ...privateProfile.env },
    command: privateProfile.command, permission: 'read-only', model: 'custom/alias' }
  const before = structuredClone(raw)
  const checked = runtime.prepareRemoteMember(raw)
  assert.deepEqual(raw, before)
  assert.deepEqual(checked.spec, { kind: 'kimi', memberId: 'a', cwd, model: 'custom/alias',
    profileRef: 'reviewer', permission: 'read-only' })
  assert.doesNotMatch(JSON.stringify(checked), /PRIVATE/)
  assert.equal(runtime.adapters.register(checked.spec).bindingKey, checked.bindingKey)
  const wire = { type: 'request', version: 1, serverGeneration: 'g', requestId: 'r',
    command: { method: 'session.ensure', spec: checked.spec, sessionGeneration: 's' } }
  assert.equal(incoming.safeParse(wire).success, true)
  for (const setting of [{ home: raw.home }, { command: raw.command }, { env: raw.env }, { args: ['acp'] }]) {
    assert.equal(incoming.safeParse({ ...wire, command: { ...wire.command, spec: { ...checked.spec, ...setting } } }).success, false)
  }
  assert.equal(runtime.health().length, 0)
})

test('unsupported remote settings fail before worker startup and cannot reuse an earlier identity', async t => {
  const runtime = createRuntime({ kimiProfiles: { reviewer: privateProfile } })
  t.after(() => runtime.dispose())
  assert.equal(remoteCapabilities('codex').ownership, 'external')
  assert.equal(remoteCapabilities('kimi').ownership, 'dedicated')
  assert.equal(runtime.prepareRemoteMember(kimi, prior).spec.profileRef, undefined)
  assert.throws(() => runtime.prepareRemoteMember({ ...kimi, transport: 'cli' }), refusal('unsupported-transport'))
  assert.throws(() => runtime.prepareRemoteMember({ ...kimi, permission: 'PRIVATE' }), refusal('unsupported-permission'))
  assert.throws(() => runtime.prepareRemoteMember({ ...kimi, command: '/PRIVATE' }), refusal('unmatched-profile'))
  assert.throws(() => runtime.prepareRemoteMember({ ...kimi, profileRef: 'PRIVATE' }), refusal('unmatched-profile'))
  assert.throws(() => runtime.prepareRemoteMember({ ...kimi, profileRef: 'reviewer' }, prior), refusal('binding-key-required'))
  for (const extra of [{ home: '/PRIVATE' }, { command: '/PRIVATE' }, { env: { KEY: 'PRIVATE' } },
    { profileRef: 'PRIVATE' }, { args: ['PRIVATE'] }]) {
    assert.throws(() => runtime.prepareRemoteMember({ ...codex, ...extra }), refusal('external-override'))
  }
  const member = { ...kimi, profileRef: 'reviewer', permission: 'reject' }
  const { spec, bindingKey } = runtime.prepareRemoteMember(member)
  const saved = { ...prior, bindingKey }
  assert.doesNotThrow(() => runtime.prepareRemoteMember(member, saved))
  assert.throws(() => runtime.adapters.register({ ...spec, permission: 'allow' }, saved), refusal('binding-mismatch'))
  const other = createRuntime({ kimiProfiles: { reviewer: { ...privateProfile, identityRef: 'different' } } })
  t.after(() => other.dispose())
  assert.throws(() => other.adapters.register(spec, saved), refusal('binding-mismatch'))
  assert.deepEqual(runtime.servers(), [])
  assert.deepEqual(other.servers(), [])
})

test('one ACP worker keeps two identities and permissions separate across reconnect and runtime reload',
  { timeout: 20_000 }, async t => {
    const dataDir = mkdtempSync(join(tmpdir(), 'profile-test-'))
    const command = join(dataDir, 'PRIVATE_EXECUTABLE')
    if (process.platform !== 'win32') symlinkSync(process.execPath, command)
    const profile = (name: string) => ({
      identityRef: 'PRIVATE_ACCOUNT_' + name,
      command: process.platform !== 'win32' && name === 'a' ? command : undefined,
      home: join(dataDir, 'PRIVATE_HOME_' + name),
      env: { ROOM_TEST_NAME: name, ['ONLY_' + name]: 'PRIVATE_VALUE_' + name },
    })
    const kimiProfiles = { red: profile('a'), blue: profile('b') }
    const options = { entry, dataDir, kimiProfiles }
    const first = createRuntime(options)
    t.after(async () => {
      try { await first.dispose() } finally { rmSync(dataDir, { recursive: true, force: true }) }
    })
    const room = first.rooms.create({ name: 'private', cwd: dataDir, members: [
      { handle: 'a', kind: 'kimi', profileRef: 'red', permission: 'read-only' },
      { handle: 'b', kind: 'kimi', profileRef: 'blue', permission: 'reject' },
    ] })
    const events: string[] = []
    const verify = async (service: typeof room, count: number) => {
      const stop = service.subscribe(service.id, event => events.push(JSON.stringify(event)))
      await service.send('@all check-profile')
      await service.waitForIdle()
      stop()
      const state = await service.getState(service.id)
      const replies = state.messages.flatMap(m => m.from.kind === 'member' ? [[m.from.handle, m.text]] : [])
      assert.equal(replies.length, count * 2)
      for (const [name, text] of replies) {
        assert.equal(text, name === 'a' ? 'a,once,cancelled,cancelled,cancelled' : 'b,cancelled,cancelled,cancelled,cancelled')
      }
      assert.doesNotMatch(JSON.stringify([events, state, await service.getHistory(service.id)]), /PRIVATE_|profileRef|bindingKey/)
    }
    await assert.rejects(first.application.addMember({ kind: 'human' }, {
      room: room.id, kind: 'kimi', handle: 'extra', profileRef: 'red',
    }), /forbidden-setting/)
    const originalHome = process.env.KIMI_CODE_HOME
    await verify(room, 1)
    const refs = room.getSessions().map(s => first.adapters.get(s.memberId).sessionId)
    assert.equal(first.servers().length, 1)
    assert.equal(first.servers()[0]?.ownedGroups, process.platform === 'win32' ? 0 : 2)
    for (const member of room.getSessions()) await room.control(member.memberId, 'reconnect')
    await verify(room, 2)
    const old = first.servers()[0]!
    process.kill(old.pid!, 'SIGKILL')
    for (let i = 0; first.servers().length && i < 300; i++) await wait(10)
    await verify(room, 3)
    assert.notEqual(first.servers()[0]!.generation, old.generation)
    assert.deepEqual(room.getSessions().map(s => first.adapters.get(s.memberId).sessionId), refs)
    assert.equal(process.env.KIMI_CODE_HOME, originalHome)
    await first.dispose()
    const store = readFileSync(join(dataDir, 'runtime-v2.json'), 'utf8')
    assert.doesNotMatch(store, /PRIVATE_|ONLY_a|ONLY_b|ROOM_TEST_NAME/)
    const second = createRuntime(options)
    try {
      const reopened = second.rooms.open(room.id)
      assert.deepEqual(reopened.getSessions().map(s => second.adapters.get(s.memberId).sessionId), refs)
      await verify(reopened, 4)
      assert.doesNotMatch(JSON.stringify(await second.inspect()), /PRIVATE_|profileRef|bindingKey/)
    } finally { await second.dispose() }

    const changed = createRuntime({ ...options, kimiProfiles: { ...kimiProfiles, red: profile('b') } })
    try {
      assert.throws(() => changed.rooms.open(room.id), refusal('binding-mismatch'))
      assert.deepEqual(changed.health(), [])
    } finally { await changed.dispose() }
  })

test('profile approval is immutable and raw process settings cannot be registered or serialized', async t => {
  const approved = { ...privateProfile, env: { ...privateProfile.env } }
  const runtime = createRuntime({ kimiProfiles: { trusted: approved } })
  t.after(() => runtime.dispose())
  const input = { ...kimi, home: approved.home, command: approved.command, env: { ...approved.env } }
  const { spec, bindingKey } = runtime.prepareRemoteMember(input)
  approved.env.PRIVATE_ENV = 'PRIVATE_CHANGED'
  assert.equal(runtime.prepareRemoteMember(input).bindingKey, bindingKey)
  assert.throws(() => runtime.prepareRemoteMember({ ...input, env: approved.env }), refusal('unmatched-profile'))
  assert.throws(() => runtime.adapters.register({ ...spec, ...{ command: 'PRIVATE' } }), refusal('invalid-configuration'))
  assert.throws(() => createRuntime({ kimiProfiles: { bad: { ...approved, env: { NODE_OPTIONS: 'PRIVATE' } } } }),
    refusal('invalid-configuration'))
  assert.equal(runtime.health().length, 0)
})

test('the same checks govern v1 import, without copying secrets or adopting an old conversation', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'legacy-profile-'))
  const source = join(dataDir, 'state.json')
  const runtime = createRuntime({ entry, dataDir, kimiProfiles: { verified: privateProfile } })
  t.after(async () => {
    try { await runtime.dispose() } finally { rmSync(dataDir, { recursive: true, force: true }) }
  })
  const createdAt = new Date().toISOString()
  const fixture = (home: string) => JSON.stringify({
    rooms: { r: { id: 'r', name: 'legacy', cwd: dataDir, nextSeq: 1, createdAt } },
    members: { r: [{ id: 'a', roomId: 'r', name: 'A', handle: 'a', createdAt, adapter: {
      kind: 'kimi', transport: 'acp', command: privateProfile.command, cwd: dataDir, home,
      env: privateProfile.env, permission: 'read-only', sessionId: 'PRIVATE_SESSION',
    } }] }, messages: { r: [] },
  })
  writeFileSync(source, fixture('/other'))
  assert.throws(() => runtime.rooms.importLegacy(dataDir, 'r', { contextMode: 'group' }), refusal('unmatched-profile'))
  assert.deepEqual(runtime.rooms.list(), [])
  assert.equal(readFileSync(source, 'utf8'), fixture('/other'))
  writeFileSync(source, fixture(privateProfile.home))
  const room = runtime.rooms.importLegacy(dataDir, 'r', { contextMode: 'group' })
  const snapshot = await room.getState('r')
  assert.equal(snapshot.members[0]?.adapter.permission, 'read-only')
  assert.equal(runtime.adapters.get('a').sessionId, undefined)
  const persisted = readFileSync(join(dataDir, 'runtime-v2.json'), 'utf8')
  assert.match(persisted, /"profileRef":"verified"/)
  assert.doesNotMatch(persisted + JSON.stringify(snapshot), /PRIVATE_/)
  assert.equal(readFileSync(source, 'utf8'), fixture(privateProfile.home))
  assert.deepEqual(runtime.servers(), [])
})

test('environment drift prevents dispatch, reconnect and reset before an old binding can change', async t => {
  const runtime = createRuntime({ entry })
  t.after(() => runtime.dispose())
  const saved = { ...prior, memberId: codex.memberId, kind: codex.kind }
  const checked = runtime.prepareRemoteMember(codex, saved)
  const adapter = runtime.adapters.register(checked.spec, saved)
  const original = process.env.CODEX_HOME
  try {
    process.env.CODEX_HOME = join(cwd, 'PRIVATE_HOME_FOR_TEST')
    assert.throws(() => runtime.prepareRemoteMember(codex, saved), refusal('binding-mismatch'))
    await assert.rejects(adapter.reconnect(), /binding-mismatch/)
    await assert.rejects(adapter.reset(), /binding-mismatch/)
    assert.deepEqual(await adapter.execute({ taskId: 't', executionId: 'e', input: 'do not send' }),
      { status: 'failed', code: 'resume_failed' })
    assert.equal(adapter.sessionId, saved.sessionId)
    assert.deepEqual(runtime.health(), [])
  } finally {
    if (original === undefined) delete process.env.CODEX_HOME
    else process.env.CODEX_HOME = original
  }
})
