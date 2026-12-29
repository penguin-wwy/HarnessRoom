import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { openRuntime } from '../src/index.js'
import { controlCommand } from '../src/standalone/controls.js'
import { sqlRoom, until } from './fixtures/sql-room.js'

const user = { kind: 'human' } as const
const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)

test('changes affect only future dispatches, keep old replies intact and survive a cold start', async t => {
  const { rt, room, a, finish, calls, start, pending } = await sqlRoom(t)
  const update = (expectedRevision: number, model: string) => rt.application.setModel(user, {
    room: room.id, memberId: a, expectedRevision, provider: 'private', model,
  })
  assert.deepEqual(await update(0, 'v1'), { settings: { revision: 1, provider: 'private', model: 'v1' } })
  await room.send('@a first')
  await until(() => pending.has(a))
  await room.send('@a second')
  assert.deepEqual(calls[0]?.selection, { provider: 'private', model: 'v1' })
  await update(1, 'v2')
  assert.equal((await update(2, 'v2')).settings.revision, 2)
  await assert.rejects(update(1, 'stale'), /stale-configuration/)
  await assert.rejects(rt.application.setModel(user, { room: room.id, memberId: a, expectedRevision: 2, model: 'half' }),
    /invalid-model/)
  assert.equal(calls.length, 1)
  finish(a, { status: 'completed', text: 'done' })
  await until(() => pending.has(a))
  assert.deepEqual(calls[1]?.selection, { provider: 'private', model: 'v2' })
  assert.doesNotMatch(calls[1]!.input, /private|v1|v2|modelSettings/)
  finish(a, { status: 'completed', text: 'new' })
  await room.waitForIdle()
  await rt.dispose()
  const restored = await start()
  const state = await restored.rooms.open(room.id).getState(room.id)
  assert.deepEqual(state.members[0]?.modelSettings, { provider: 'private', model: 'v2', revision: 2 })
  assert.deepEqual(state.messages.flatMap(m => m.from.kind === 'member' ? m.from.modelInfo?.model : []), ['v1', 'v2'])
  assert.equal(calls.length, 2)
  const reset = await restored.application.setModel(user, { room: room.id, memberId: a, expectedRevision: 2 })
  assert.deepEqual(reset.settings, { revision: 3 })
})

for (const kind of ['kimi', 'mcode', 'agy'] as const) {
  test(kind + ' reads one scoped ACP catalog on demand and selects native options before prompting', { timeout: 20_000 }, async t => {
    const cwd = mkdtempSync(join(tmpdir(), 'acp-picker-'))
    const rt = await openRuntime({ entry })
    t.after(async () => { try { await rt.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) } })
    writeFileSync(join(cwd, 'catalog-options'), '')
    const trace = () => readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(line =>
      JSON.parse(line) as { method: string; params: Record<string, string> })
    const room = rt.rooms.create({ name: kind, cwd, members: [] })
    const query = { room: room.id, kind, transport: 'acp' } as const
    const models = (params: object) => rt.application.listModels(user, { ...query, ...params })
    assert.equal((await models({})).status, 'not-loaded')
    await assert.rejects(models({ profileRef: 'other', discover: true }), /invalid-request/)
    await assert.rejects(models({ cwd: '/tmp', discover: true }), /invalid-request/)
    await assert.rejects(models({ provider: 'untrusted' }), /invalid-model/)
    await assert.rejects(rt.application.listModels({ kind: 'external-agent' }, query), /forbidden/)
    await assert.rejects(rt.application.listModels({ kind: 'human', permissions: ['read'] }, query), /forbidden/)
    await assert.rejects(rt.application.listModels({ kind: 'human', roomIds: [] }, query), /forbidden/)
    assert.equal(rt.servers().length, 0)
    assert(!existsSync(join(cwd, 'trace')))
    const [first, other] = await Promise.all([models({ discover: true }), models({ discover: true })])
    assert.deepEqual(first, other)
    assert.equal(first.status, 'ready')
    assert.equal(first.defaultModel, 'mock/minimax')
    assert.deepEqual(first.models.map(m => [m.id, m.efforts.length]), [['mock/minimax', 0], ['alternate', 0]])
    const chosen = await models({ discover: true, model: 'alternate' })
    const options = kind === 'kimi' ? ['off', 'on'] : ['low', 'max']
    assert.deepEqual(chosen.models[1]?.efforts.map(e => e.id), options)
    assert.equal(chosen.models[1]?.defaultEffort, options[0])
    assert.doesNotMatch(JSON.stringify(chosen), /permission|bypass|PRIVATE|token|trace/)
    assert.equal((await models({ transport: 'cli' })).models[1]?.efforts.length, kind === 'kimi' ? 0 : 2)
    const back = await models({ discover: true })
    assert.equal(back.models[1]?.efforts.length, 0)
    assert.equal(trace().filter(m => m.method === 'session/new').length, 1)
    assert(!trace().some(m => m.method === 'session/prompt'))
    assert.equal(trace().filter(m => m.method === 'session/set_config_option').length, 0)
    assert.equal((await room.getState(room.id)).members.length, 0)
    const { member } = await rt.application.addMember(user, {
      ...query, handle: 'dev', model: 'alternate', reasoningEffort: options[1],
    })
    assert.equal((await models({ memberId: member.id })).status, 'not-loaded')
    await assert.rejects(models({ memberId: member.id, transport: 'cli' }), /invalid-request/)
    await room.send('@dev end_turn')
    await room.waitForIdle()
    const firstTurn = await room.getState(room.id)
    assert.equal(firstTurn.deliveries[0]?.state, 'replied')
    const live = await models({ memberId: member.id, model: 'alternate' })
    assert.deepEqual(live.models[1]?.efforts.map(e => e.id), options)
    await assert.rejects(rt.application.setModel(user, {
      room: room.id, memberId: member.id, expectedRevision: 0, model: 'alternate', reasoningEffort: 'bypassPermissions',
    }), /unsupported-effort/)
    assert.deepEqual(firstTurn.members[0]?.modelInfo, {
      model: 'alternate', reasoningEffort: options[1], source: 'reported',
    })
    const changes = trace().filter(m => m.method === 'session/set_config_option')
    assert.deepEqual(changes.map(m => [m.params.configId, m.params.value]),
      [[kind === 'agy' ? 'thought_level' : kind === 'kimi' ? 'thinking' : 'thinkingEffort', options[1]]])
    await rt.application.setModel(user, {
      room: room.id, memberId: member.id, expectedRevision: 0, model: 'alternate', reasoningEffort: options[0],
    })
    assert.equal(trace().filter(m => m.method === 'session/prompt').length, 1)
    await room.send('@dev end_turn')
    await room.waitForIdle()
    const second = await room.getState(room.id)
    assert.equal(second.members[0]?.modelInfo?.reasoningEffort, options[0])
    assert.deepEqual(second.messages.flatMap(m => m.from.kind === 'member' ? m.from.modelInfo?.reasoningEffort : []),
      [options[1], options[0]])
    assert.equal(trace().filter(m => m.method === 'session/new').length, 2)
    assert.doesNotMatch(JSON.stringify(trace().filter(m => m.method === 'session/prompt')), /reasoningEffort|alternate|PRIVATE/)
  })
}

test('terminal model commands scope their selection to a known member and never forward JSON as a prompt', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'terminal-picker-'))
  const rt = await openRuntime({ entry })
  t.after(async () => { try { await rt.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) } })
  writeFileSync(join(cwd, 'catalog-options'), '')
  const room = rt.rooms.create({ name: 'test', cwd, members: [{ handle: 'dev', kind: 'kimi' }] })
  const run = (arg: string, verb = '/model') => controlCommand(room, rt, verb, '@dev ' + arg).then(text => JSON.parse(text))
  assert.deepEqual(await run(''), { revision: 0 })
  await assert.rejects(run('{"memberId":"another"}'), /invalid-request/)
  await assert.rejects(run('{"cwd":"/"}', '/models'), /invalid-request/)
  assert.equal(rt.servers().length, 0)
  const result = await run('{"model":"alternate"}', '/models')
  assert.deepEqual(result.models[1].efforts.map((e: { id: string }) => e.id), ['off', 'on'])
  const choice = { model: 'alternate', reasoningEffort: 'on' }
  assert.deepEqual(await run(JSON.stringify(choice)), { revision: 1, ...choice })
  assert.deepEqual(await run('reset'), { revision: 2 })
  assert.equal((await room.getState(room.id)).messages.length, 0)
  assert.doesNotMatch(readFileSync(join(cwd, 'trace'), 'utf8'), /session\/prompt/)
})
