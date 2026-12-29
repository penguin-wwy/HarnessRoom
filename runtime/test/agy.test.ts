import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { createRuntime, forkIntroduction } from '../src/index.js'
import { cliWorld } from './fixtures/cli-world.js'

const owner = { kind: 'human', principalId: 'owner' } as const
const bounds = { skip: process.platform === 'win32', timeout: 20_000 }

function fixture(t: TestContext) {
  const { cwd, runtime } = cliWorld(t)
  const room = runtime.rooms.create({ name: 'Agy', cwd, mode: 'full' })
  const source = { sessionId: randomUUID(), cwd, title: 'PRIVATE_TITLE', updatedAt: '2026-08-15T11:32:00.123456Z' }
  const save = () => writeFileSync(join(cwd, 'source.json'), JSON.stringify(source))
  save()
  const input = { room: room.id, kind: 'agy', transport: 'acp' } as const
  const preview = () => runtime.application.previewMemberFork(owner, { ...input, sessionId: source.sessionId })
  const confirm = (previewId: string) => ({ ...input, handle: 'review', permission: 'ask',
    fork: { previewId, confirmed: true as const, history: 'since-join' as const } })
  const trace = (method: string) => readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n')
    .map(line => JSON.parse(line)).filter(row => row.method === method).map(row => row.params)
  return { runtime, room, cwd, source, save, preview, confirm, trace }
}

test('Antigravity forks once, restores only the child and introduces the room on its first prompt', bounds, async t => {
  const { runtime, room, cwd, source, preview, confirm, trace } = fixture(t)
  const check = await preview()
  assert.equal(check.completedAt, Date.parse(source.updatedAt))
  assert.equal(trace('session/list').length, 2)
  assert.equal(trace('session/load').length, 0)
  const input = confirm(check.previewId)
  const add = () => runtime.application.addForkedMember(owner, input)
  const [first, second] = await Promise.all([add(), add()])
  assert.deepEqual(first, second)
  assert.deepEqual(trace('session/fork'), [{ sessionId: source.sessionId, cwd, mcpServers: [] }])
  const target = runtime.adapters.get(first.member.id).sessionId
  assert.ok(target && target !== source.sessionId)
  assert.deepEqual(trace('session/close'), [{ sessionId: target }])
  assert.equal(trace('session/prompt').length, 0)
  await runtime.dispose()
  const restored = createRuntime({ dataDir: cwd, storage: 'json' })
  try {
    const reopened = restored.rooms.open(room.id)
    for (let i = 0; i < 2; i++) {
      await reopened.send('@review end_turn')
      await reopened.waitForIdle()
    }
    const state = await reopened.getState(room.id)
    assert.equal(state.members[0]?.forked, true)
    assert.deepEqual(state.deliveries.map(d => d.state), ['replied', 'replied'])
    assert.deepEqual(trace('session/load').map(r => r.sessionId), [target])
    const prompts = trace('session/prompt')
    assert.deepEqual(prompts.map(p => p.sessionId), [target, target])
    assert.ok(prompts[0].prompt[0].text.includes(forkIntroduction))
    assert.ok(!prompts[1].prompt[0].text.includes(forkIntroduction))
    for (const value of [source.sessionId, target, source.title, 'replayed history']) {
      assert.ok(!JSON.stringify([check, first, state]).includes(value))
    }
  } finally { await restored.dispose() }
})

test('Antigravity rejects cross-backend tickets, changed sources, wrong workspaces and self-forks', bounds, async t => {
  const { runtime, room, cwd, source, save, preview, confirm, trace } = fixture(t)
  const { application } = runtime
  const input = confirm((await preview()).previewId)
  await assert.rejects(application.addForkedMember(owner, { ...input, kind: 'codex', transport: 'app-server', permission: 'read-only' }), /unsupported-action/)
  await assert.rejects(application.addForkedMember(owner, { ...input, transport: 'cli' }), /unsupported-action/)
  source.updatedAt = '2026-08-15T11:32:00.123457Z'
  save()
  await assert.rejects(application.addForkedMember(owner, input), /fork-changed/)
  source.cwd = join(cwd, 'bin')
  save()
  await assert.rejects(preview(), /fork-workspace/)
  assert.equal(trace('session/fork').length, 0)
  source.cwd = cwd
  save()
  writeFileSync(join(cwd, 'change-during-fork'), '')
  await assert.rejects(application.addForkedMember(owner, confirm((await preview()).previewId)), /fork-changed/)
  writeFileSync(join(cwd, 'same-id'), '')
  await assert.rejects(application.addForkedMember(owner, confirm((await preview()).previewId)), /fork-changed/)
  writeFileSync(join(cwd, 'no-fork'), '')
  await assert.rejects(preview(), /fork-unavailable/)
  assert.equal((await room.getState(room.id)).members.length, 0)
  assert.equal(trace('session/prompt').length, 0)
  assert.equal(trace('session/close').length, 0)
})
