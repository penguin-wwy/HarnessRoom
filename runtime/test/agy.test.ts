import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test, { type TestContext } from 'node:test'
import { createRuntime, forkIntroduction } from '../src/index.js'
import { cliWorld } from './fixtures/cli-world.js'

const owner = { kind: 'human', principalId: 'owner' } as const
const bounds = { skip: process.platform === 'win32', timeout: 20_000 }
const bypass = '--dangerously-skip-permissions'

function launches(cwd: string): string[][] {
  return readFileSync(join(cwd, 'agy-launches'), 'utf8').trim().split('\n').map(line => JSON.parse(line).args)
}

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
  const input = { ...confirm(check.previewId), permission: 'bypassPermissions', terminalSandbox: 'enabled' as const }
  const add = () => runtime.application.addForkedMember(owner, input)
  const [first, second] = await Promise.all([add(), add()])
  assert.deepEqual(first, second)
  assert.deepEqual(trace('session/fork'), [{ sessionId: source.sessionId, cwd, mcpServers: [] }])
  const target = runtime.adapters.get(first.member.id).sessionId
  assert.ok(target && target !== source.sessionId)
  assert.deepEqual(trace('session/close'), [{ sessionId: target }])
  assert.equal(trace('session/prompt').length, 0)
  assert.ok(launches(cwd).every(args => args.length === 1 && args[0] === 'acp'))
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
    assert.deepEqual(launches(cwd).at(-1), ['acp', '--sandbox', bypass])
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

test('Antigravity reloads only the selected ACP process when native flags change', bounds, async t => {
  const { runtime, room, cwd, trace } = fixture(t)
  const member = room.addMember({ kind: 'agy', transport: 'acp', handle: 'a', permission: 'ask' })
  room.addMember({ kind: 'agy', transport: 'acp', handle: 'b' })
  const target = { room: room.id, memberId: member.id }
  const adapter = runtime.adapters.get(member.id)
  const send = async (name: string) => {
    await room.send('@' + name + ' end_turn')
    await room.waitForIdle()
    assert.equal((await room.getState(room.id)).deliveries.at(-1)?.state, 'replied')
  }
  await send('a')
  const original = adapter.sessionId
  const key = adapter.bindingKey
  const elevated = { permission: 'bypassPermissions', terminalSandbox: 'enabled' }
  const pending = await room.setPermissions({ ...target, expectedRevision: 0, action: 'set', values: elevated })
  assert.equal(pending.applyState, 'pending')
  assert.deepEqual(pending.effective, { permission: 'ask', mode: 'default', terminalSandbox: 'default' })
  assert.deepEqual(launches(cwd), [['acp']])
  await send('a')
  assert.notEqual(adapter.bindingKey, key)
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective, { ...elevated, mode: 'default' })
  await send('b')
  assert.deepEqual(launches(cwd), [['acp'], ['acp', '--sandbox', bypass], ['acp']])
  const sandboxed = { permission: 'ask', terminalSandbox: 'enabled' }
  assert.equal((await room.setPermissions({ ...target, expectedRevision: 1, action: 'set', values: sandboxed })).applyState, 'pending')
  await send('a')
  const local = await room.setPermissions({ ...target, expectedRevision: 2, action: 'set',
    values: { ...sandboxed, permission: 'reject' } })
  assert.deepEqual(local.effective, { permission: 'reject', mode: 'default', terminalSandbox: 'enabled' })
  assert.equal(local.applyState, 'applied')
  await send('a')
  assert.equal((await room.setPermissions({ ...target, expectedRevision: 3, action: 'reset' })).applyState, 'pending')
  await send('a')
  assert.deepEqual(launches(cwd).slice(3), [['acp', '--sandbox'], ['acp']])
  assert.equal(adapter.sessionId, original)
  assert.deepEqual(trace('session/load').map(p => p.sessionId), [original, original, original])
  assert.equal(trace('session/prompt').length, 6)
  assert.equal(trace('session/new').length, 2)
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective,
    { permission: 'reject', mode: 'default', terminalSandbox: 'default' })
})

test('Antigravity switches native ACP mode in place without restarting the process and rejects unsupported modes', bounds, async t => {
  const { runtime, room, cwd, trace } = fixture(t)
  const member = room.addMember({ kind: 'agy', transport: 'acp', handle: 'a', permission: 'ask', mode: 'accept-edits' })
  const target = { room: room.id, memberId: member.id }
  const adapter = runtime.adapters.get(member.id)
  assert.equal(member.permissions?.effective, null)
  assert.equal(member.permissions?.applyState, 'unknown')
  await room.send('@a mode')
  await room.waitForIdle()
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'accept-edits')
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective,
    { permission: 'ask', mode: 'accept-edits', terminalSandbox: 'default' })
  const original = adapter.sessionId
  assert.deepEqual(launches(cwd), [['acp']])
  assert.deepEqual(trace('session/set_config_option'),
    [{ sessionId: original, configId: 'mode', value: 'accept-edits' }])

  // Local permission change while keeping confirmed native mode applies immediately.
  const local = await room.setPermissions({ ...target, expectedRevision: 0, action: 'set',
    values: { permission: 'reject', mode: 'accept-edits' } })
  assert.equal(local.applyState, 'applied')
  assert.deepEqual(local.effective, { permission: 'reject', mode: 'accept-edits', terminalSandbox: 'default' })

  // Switching native mode (and permission) applies in-place before the next turn without respawning.
  const pending = await room.setPermissions({ ...target, expectedRevision: 1, action: 'set',
    values: { permission: 'ask', mode: 'auto' } })
  assert.equal(pending.applyState, 'pending')
  await room.send('@a mode')
  await room.waitForIdle()
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'auto')
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective,
    { permission: 'ask', mode: 'auto', terminalSandbox: 'default' })
  assert.deepEqual(launches(cwd), [['acp']])
  assert.equal(adapter.sessionId, original)

  // Rejected mode blocks dispatch without sending the prompt and keeps last confirmed mode.
  writeFileSync(join(cwd, 'reject-agy-mode'), '')
  await room.setPermissions({ ...target, expectedRevision: 2, action: 'set', values: { permission: 'ask', mode: 'plan' } })
  await room.send('@a mode')
  await room.waitForIdle()
  const rejected = (await room.getState(room.id)).members[0]!.permissions!
  assert.equal(rejected.applyState, 'rejected')
  assert.equal(rejected.effective?.mode, 'auto')
  assert.equal(room.getTasks().at(-1)?.state, 'deferred')
  assert.equal(trace('session/prompt').length, 2)

  // Resetting returns to default mode in place and drains deferred work.
  unlinkSync(join(cwd, 'reject-agy-mode'))
  await room.setPermissions({ ...target, expectedRevision: 3, action: 'reset' })
  await room.waitForIdle()
  assert.equal(room.getTasks().at(-1)?.state, 'completed')
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'default')
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective,
    { permission: 'reject', mode: 'default', terminalSandbox: 'default' })
  assert.deepEqual(launches(cwd), [['acp']])
})

test('switching to bypass never approves an existing card or grants access to other sessions', bounds, async t => {
  const { runtime, room, cwd } = fixture(t)
  const member = room.addMember({ kind: 'agy', transport: 'acp', handle: 'a', permission: 'ask' })
  await room.send('@a approve-command')
  for (let i = 0; i < 400 && !(await room.getState(room.id)).deliveries[0]?.interactions?.length; i++) await delay(10)
  const first = await room.getState(room.id)
  const card = first.deliveries[0]?.interactions?.[0]
  assert.ok(card && card.kind === 'approval')
  const target = { room: room.id, memberId: member.id }
  const pending = await room.setPermissions({ ...target, expectedRevision: 0,
    action: 'set', values: { permission: 'bypassPermissions' } })
  assert.equal(pending.applyState, 'pending')
  assert.deepEqual(launches(cwd), [['acp']])
  assert.equal((await room.getState(room.id)).deliveries[0]?.interactions?.[0]?.interactionId, card.interactionId)
  await runtime.application.respond({ kind: 'human', permissions: ['read', 'respond'] }, {
    ...target, streamId: first.streamId, taskId: card.taskId, executionId: card.executionId,
    interactionId: card.interactionId, expectedRevision: card.revision, requestId: 'decline-original',
    kind: 'approval', decision: 'deny',
  })
  await room.waitForIdle()
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'declined')
  await room.send('@a check-profile')
  await room.waitForIdle()
  assert.match((await room.getState(room.id)).messages.at(-1)!.text, /,once,once,cancelled,cancelled$/)
  assert.deepEqual(launches(cwd), [['acp'], ['acp', bypass]])
  await room.setPermissions({ ...target, expectedRevision: 1, action: 'reset' })
  await room.send('@a approve-command')
  await room.waitForIdle()
  assert.equal((await room.getState(room.id)).messages.at(-1)?.text, 'declined')
  assert.deepEqual(launches(cwd).at(-1), ['acp'])
})

test('an Antigravity coordinator and other members never inherit an elevated member launch', bounds, async t => {
  const { cwd } = cliWorld(t)
  const runtime = createRuntime({ dataDir: join(cwd, 'planning'), storage: 'sqlite' })
  try {
    await runtime.ready
    const room = runtime.rooms.create({ name: 'Coordinator', cwd, members: [
      { kind: 'agy', transport: 'acp', handle: 'a', permission: 'bypassPermissions', terminalSandbox: 'enabled' },
      { kind: 'agy', transport: 'acp', handle: 'b' },
    ] })
    const state = await room.getState(room.id)
    await room.orchestrate('owner', { action: 'configure', room: room.id, streamId: state.streamId,
      requestId: 'config', expectedRevision: 0, config: { kind: 'agy' } })
    await room.send('@a @b mock coordination')
    await room.waitForIdle()
    const done = await room.getState(room.id)
    assert.equal(done.orchestration?.plans[0]?.state, 'completed')
    assert.deepEqual(done.deliveries.map(d => d.handle), ['a', 'b'])
    assert.deepEqual(launches(cwd), [['acp'], ['acp', '--sandbox', bypass], ['acp']])
  } finally { await runtime.dispose() }
})

test('an unstarted sandbox stays unconfirmed even after a local policy edit', bounds, async t => {
  const { room, runtime, cwd } = fixture(t)
  const member = room.addMember({ kind: 'agy', transport: 'acp', handle: 'a', terminalSandbox: 'enabled' })
  const target = { room: room.id, memberId: member.id }
  assert.equal(member.permissions?.effective, null)
  const values = { permission: 'ask', terminalSandbox: 'enabled' }
  const pending = await room.setPermissions({ ...target, expectedRevision: 0, action: 'set', values })
  assert.equal(pending.effective, null)
  assert.equal(pending.applyState, 'pending')
  assert.deepEqual(runtime.servers(), [])
  await room.send('@a end_turn')
  await room.waitForIdle()
  assert.deepEqual(launches(cwd), [['acp', '--sandbox']])
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective, { ...values, mode: 'default' })
})

test('a failed sandbox launch defers work without sending a prompt or retrying with weaker flags', bounds, async t => {
  const { room, cwd, trace, runtime } = fixture(t)
  const member = room.addMember({ kind: 'agy', transport: 'acp', handle: 'a', permission: 'ask' })
  await room.send('@a end_turn')
  await room.waitForIdle()
  const session = runtime.adapters.get(member.id).sessionId
  const target = { room: room.id, memberId: member.id }
  writeFileSync(join(cwd, 'unsupported-sandbox'), '')
  await room.setPermissions({ ...target, expectedRevision: 0, action: 'set',
    values: { terminalSandbox: 'enabled', permission: 'bypassPermissions' } })
  await room.send('@a end_turn')
  await room.waitForIdle()
  const blocked = (await room.getState(room.id)).members[0]!.permissions!
  assert.ok(blocked.error)
  assert.equal(blocked.effective?.permission, 'ask')
  assert.equal(room.getTasks().at(-1)?.state, 'deferred')
  assert.deepEqual(launches(cwd), [['acp'], ['acp', '--sandbox', bypass]])
  assert.equal(trace('session/prompt').length, 1)
  await room.setPermissions({ ...target, expectedRevision: 1, action: 'reset' })
  await room.waitForIdle()
  assert.equal(room.getTasks().at(-1)?.state, 'completed')
  assert.equal(trace('session/prompt').length, 2)
  assert.equal(runtime.adapters.get(member.id).sessionId, session)
  assert.deepEqual(launches(cwd).at(-1), ['acp'])
})

test('Antigravity CLI applies per-turn flags, restores a saved binding and removes both flags on reset', bounds, async t => {
  const { runtime, cwd, calls } = cliWorld(t)
  const room = runtime.rooms.create({ name: 'CLI permissions', cwd })
  const member = room.addMember({ kind: 'agy', transport: 'cli', handle: 'a' })
  const target = { room: room.id, memberId: member.id }
  const key = runtime.adapters.get(member.id).bindingKey
  await room.send('@a end_turn')
  await room.waitForIdle()
  const values = { permission: 'bypassPermissions', mode: 'accept-edits', terminalSandbox: 'enabled' }
  const change = await room.setPermissions({ ...target, expectedRevision: 0, action: 'set', values })
  assert.equal(change.applyState, 'pending')
  assert.equal(calls().length, 1)
  await room.send('@a end_turn')
  await room.waitForIdle()
  assert.deepEqual((await room.getState(room.id)).members[0]?.permissions?.effective, values)
  assert.notEqual(runtime.adapters.get(member.id).bindingKey, key)
  await runtime.dispose()
  const restored = createRuntime({ dataDir: cwd, storage: 'json' })
  try {
    const same = restored.rooms.open(room.id)
    await same.send('@a end_turn')
    await same.waitForIdle()
    await same.setPermissions({ ...target, expectedRevision: 1, action: 'reset' })
    await same.send('@a end_turn')
    await same.waitForIdle()
    assert.equal(restored.adapters.get(member.id).bindingKey, key)
    const log = calls()
    assert.deepEqual(log.map(row => row.args.filter(arg => arg === bypass || arg === '--sandbox' || arg.startsWith('--mode='))),
      [[], ['--sandbox', bypass, '--mode=accept-edits'], ['--sandbox', bypass, '--mode=accept-edits'], []])
    assert.ok(log.slice(1).every(row => row.resume === log[0]!.sessionId))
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

test('Antigravity ask shows complete commands and other tools, including partial permission requests', bounds, async t => {
  const { runtime, cwd } = cliWorld(t)
  const room = runtime.rooms.create({ name: 'Command approvals', cwd,
    members: [{ kind: 'agy', transport: 'acp', handle: 'review', permission: 'ask' }] })
  for (const command of ['approve-command', 'approve-partial', 'approve-search']) {
    await room.send('@review ' + command)
    for (let i = 0; i < 400; i++) {
      const state = await room.getState(room.id)
      const delivery = state.deliveries.at(-1)!
      const card = delivery.interactions?.[0]
      if (!card && !delivery.completedAt) { await delay(10); continue }
      assert.ok(card?.kind === 'approval', command)
      assert.deepEqual(card.options, ['allow_once', 'deny'])
      assert.equal(delivery.progress?.activity, 'waiting_approval')
      assert.doesNotMatch(JSON.stringify(card), /PRIVATE_|permanent|WaitMsBeforeAsync/)
      if (command === 'approve-search') {
        assert.match(card.scope, /search_files/)
        assert.match(card.scope, /sample query/)
      } else {
        assert.ok(card.scope.includes(cwd))
        assert.match(card.scope, /scp docs\/guide.md .* && ssh test-host "sha256sum \/docs\/guide.md" # x{540}$/)
      }
      await runtime.application.respond({ ...owner, permissions: ['read', 'respond'] }, {
        room: room.id, streamId: state.streamId, memberId: card.memberId, taskId: card.taskId,
        executionId: card.executionId, interactionId: card.interactionId, expectedRevision: 0,
        requestId: command, kind: 'approval', decision: command === 'approve-partial' ? 'deny' : 'allow_once',
      })
      break
    }
    await room.waitForIdle()
  }
  const state = await room.getState(room.id)
  assert.deepEqual(state.messages.filter(m => m.from.kind === 'member').map(m => m.text), ['one grant', 'declined', 'one grant'])
  assert.doesNotMatch(JSON.stringify(state), /test-host|PRIVATE_SUMMARY|sample query/)
  const trace = readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(trace.filter(r => r.id === 'approval').map(r => r.result.outcome.optionId), ['once', 'denied', 'once'])
})

test('Antigravity reports empty and denied turns, then resumes the same conversation without replay', bounds, async t => {
  const { runtime, cwd } = cliWorld(t)
  writeFileSync(join(cwd, 'guide.md'), 'example')
  const room = runtime.rooms.create({ name: 'Approvals', cwd, mode: 'full',
    members: [{ kind: 'agy', transport: 'acp', handle: 'review', permission: 'ask' }] })
  for (const command of ['denied-tool', 'denied-read', 'empty-turn', 'end_turn']) {
    await room.send('@review ' + command)
    if (command === 'denied-read') {
      for (let i = 0; i < 400; i++) {
        const state = await room.getState(room.id)
        const card = state.deliveries.at(-1)?.interactions?.[0]
        if (!card) { await delay(10); continue }
        assert.equal(card.kind, 'approval')
        await runtime.application.respond({ kind: 'human', permissions: ['read', 'respond'] }, {
          room: room.id, streamId: state.streamId, memberId: card.memberId, taskId: card.taskId,
          executionId: card.executionId, interactionId: card.interactionId, expectedRevision: 0,
          requestId: 'deny', kind: 'approval', decision: 'deny',
        })
        break
      }
    }
    await room.waitForIdle()
  }
  const state = await room.getState(room.id)
  assert.deepEqual(state.deliveries.map(d => [d.state, d.error]), [
    ['failed', 'tool_approval_unavailable'], ['failed', 'tool_permission_denied'],
    ['failed', 'empty_response'], ['replied', null],
  ])
  assert.equal(state.messages.length, 5)
  assert.equal(state.messages.at(-1)?.text, 'hello world')
  const trace = readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const prompts = trace.filter(row => row.method === 'session/prompt')
  assert.equal(prompts.length, 4)
  assert.equal(new Set(prompts.map(row => row.params.sessionId)).size, 1)
  assert.equal(trace.filter(row => row.method === 'session/new').length, 1)
  assert.deepEqual(trace.filter(row => row.id === 'silent').map(row => row.result.outcome),
    Array(2).fill({ outcome: 'selected', optionId: 'denied' }))
})

test('Antigravity releases settled approval slots across consecutive linked reads', bounds, async t => {
  const previous = process.env.HOME
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'agy-links-')))
  process.env.HOME = home
  const runtime = createRuntime({ entry: new URL('./fixtures/protocol-worker.js', import.meta.url),
    dataDir: home, storage: 'sqlite' })
  t.after(async () => {
    try { await runtime.dispose() } finally {
      if (previous === undefined) delete process.env.HOME
      else process.env.HOME = previous
      rmSync(home, { recursive: true, force: true })
    }
  })
  await runtime.ready
  const work = join(home, 'work'), notes = join(home, 'notes')
  mkdirSync(work)
  mkdirSync(notes)
  symlinkSync(notes, join(work, 'docs'))
  writeFileSync(join(notes, 'guide.md'), 'example')
  const room = runtime.rooms.create({ name: 'Links', cwd: work, mode: 'full',
    members: [{ kind: 'agy', transport: 'acp', handle: 'review', permission: 'ask' }] })
  await room.send('@review linked-reads')
  let count = 0
  for (let i = 0; i < 600 && count < 9; i++) {
    const state = await room.getState(room.id)
    const delivery = state.deliveries[0]
    const card = delivery?.interactions?.find(item => item.state === 'pending')
    if (delivery?.state === 'failed' || delivery?.state === 'replied') break
    if (!card) { await delay(10); continue }
    assert.equal(card.kind, 'approval')
    assert.equal(card.scope, 'Read via directory link · docs/guide.md → ~/notes/guide.md')
    await runtime.application.respond({ kind: 'human', permissions: ['read', 'respond'] }, {
      room: room.id, streamId: state.streamId, memberId: card.memberId, taskId: card.taskId,
      executionId: card.executionId, interactionId: card.interactionId, expectedRevision: 0,
      requestId: 'allow-' + count++, kind: 'approval', decision: 'allow_once',
    })
  }
  assert.equal(count, 9)
  await room.waitForIdle()
  const final = await room.getState(room.id)
  assert.equal(final.messages.at(-1)?.text, 'nine grants')
  assert.equal(final.deliveries[0]?.interactions, undefined)
})
