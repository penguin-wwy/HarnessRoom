import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createRuntime, RoomService } from '../src/index.js'
import { controlCommand } from '../src/standalone/controls.js'

const entry = new URL('./fixtures/protocol-worker.js', import.meta.url)
const bounds = { timeout: 15_000 }

function setup(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'room-controls-'))
  const runtime = createRuntime({ entry })
  const room = new RoomService({ name: 'test', cwd, members: [
    { handle: 'a', kind: 'kimi' }, { handle: 'b', kind: 'kimi' },
  ] }, runtime.adapters)
  t.after(async () => {
    try { await room.dispose(); await runtime.dispose() } finally { rmSync(cwd, { recursive: true, force: true }) }
  })
  const a = runtime.adapters.get(room.getSessions()[0]!.memberId)
  const command = (verb: string, arg = '') => controlCommand(room, runtime, verb, arg)
  const prompts = (): string[] => readFileSync(join(cwd, 'trace'), 'utf8').trim().split('\n')
    .map(row => JSON.parse(row)).filter(e => e.method === 'session/prompt').map(e => e.params.prompt[0].text)
  async function preview() {
    for (let i = 0; i < 500; i++) {
      if (a.lastSnapshot?.preview === 'partial @other') return
      await wait(10)
    }
    assert.fail('Expected preview')
  }
  async function interrupt() {
    await room.send('@a hang')
    await room.send('@a end_turn')
    await preview()
    const memberSession = a.sessionId
    const task = room.getTasks()[0]!
    process.kill(runtime.servers()[0]!.pid!, 'SIGKILL')
    await room.waitForIdle()
    assert.deepEqual(room.getTasks().map(d => d.state), ['interrupted', 'queued'])
    assert.equal((await room.getTask(task.taskId)).observation, 'last_known')
    return { task, memberSession }
  }
  return { room, runtime, a, command, prompts, preview, interrupt, cwd }
}

test('disconnect pauses only that member, reconnect preserves binding and FIFO', bounds, async t => {
  const { room, command, a, prompts, runtime } = setup(t)
  await room.send('@a end_turn')
  await room.waitForIdle()
  const original = a.sessionId
  assert.ok(original)
  assert.match(await command('/disconnect', '@a'), /paused/)
  await command('/disconnect', '@a')
  assert.equal(runtime.servers()[0]?.ownedGroups, 0)
  await room.send('@a one\nend_turn @b end_turn')
  await room.send('@a two\nend_turn')
  await room.waitForIdle()
  assert.equal(room.getSessions()[0]?.queued, 2)
  assert.deepEqual(room.getTasks().map(d => d.state), ['completed', 'queued', 'completed', 'queued'])
  assert.match(await command('/sessions'), /paused/)
  assert.match(await command('/status'), /"queued":2/)
  assert.match(await command('/servers'), /healthy/)
  assert.doesNotMatch(await command('/sessions'), new RegExp(original))
  await command('/reconnect', '@A')
  await room.waitForIdle()
  assert.equal(a.sessionId, original)
  assert.equal(room.getSessions()[0]?.queued, 0)
  assert.equal(prompts().length, 4)
  assert.match(prompts()[2]!, /one\nend_turn$/)
  assert.match(prompts()[3]!, /two\nend_turn$/)
  assert.match(await command('/history'), /hello world/)
  await assert.rejects(command('/reset', original), /member handle/)
})

test('live inspection, busy controls and explicit retry preserve attempt history', bounds, async t => {
  const { room, command, preview } = setup(t)
  await room.send('@a hang')
  await preview()
  const task = room.getTasks()[0]!
  assert.match(await command('/tasks'), /running/)
  const detail = await room.getTask(task.taskId)
  assert.equal(detail.observation, 'live')
  assert.equal(detail.snapshot?.preview, 'partial @other')
  assert.equal(detail.snapshot?.activity, 'generating')
  for (const verb of ['/reset', '/disconnect', '/reconnect', '/recover']) {
    await assert.rejects(command(verb, '@a'), /member-busy/)
  }
  await command('/cancel', '@a')
  await room.waitForIdle()
  assert.match(await command('/tasks', task.taskId), /cancelled/)
  await command('/retry', task.taskId)
  await preview()
  const retried = room.getTasks()[0]!
  assert.equal(task.taskId, retried.taskId)
  assert.notEqual(task.executionId, retried.executionId)
  await command('/cancel', task.taskId)
  await room.waitForIdle()
  const history = await room.getTask(task.taskId)
  assert.deepEqual(history.attempts.map(a => a.executionId), [task.executionId, retried.executionId])
  assert.ok(history.attempts.every(a => a.outcome === 'cancelled' && a.completedAt >= a.startedAt))
  history.attempts.length = 0
  assert.equal((await room.getTask(task.taskId)).attempts.length, 2)
  await assert.rejects(command('/tasks', 'unknown'), /unknown-task/)
})

test('recovery failure stays fenced, successful verification releases only queued input', bounds, async t => {
  const { room, command, interrupt, prompts, cwd, a } = setup(t)
  const { task, memberSession } = await interrupt()
  writeFileSync(join(cwd, 'reject-load'), '')
  await assert.rejects(command('/reconnect', '@a'), /recovery-required/)
  await assert.rejects(command('/recover', '@a'), /recovery-unconfirmed/)
  await assert.rejects(command('/retry', task.taskId), /not-retryable/)
  assert.equal(prompts().length, 1)
  rmSync(join(cwd, 'reject-load'))
  await command('/recover', '@a')
  await room.waitForIdle()
  assert.equal(a.sessionId, memberSession)
  assert.deepEqual(room.getTasks().map(d => d.state), ['interrupted', 'completed'])
  assert.equal(room.getTasks()[0]!.retryable, true)
  assert.equal(prompts().length, 2)
  assert.match(prompts()[1]!, /end_turn$/)
  await assert.rejects(command('/recover', '@a'), /no-interrupted-task/)
})

test('reset replaces a binding, drops earlier context and cannot authorize replay of an unknown turn', bounds, async t => {
  const { room, command, a, interrupt, prompts } = setup(t)
  const { task, memberSession } = await interrupt()
  assert.match(await command('/reset', '@a'), /may still run externally/)
  await room.waitForIdle()
  assert.ok(a.sessionId && a.sessionId !== memberSession)
  assert.deepEqual(room.getTasks().map(d => d.state), ['interrupted', 'completed'])
  await assert.rejects(command('/retry', task.taskId), /not-retryable/)
  assert.equal(prompts().length, 2)
  assert.doesNotMatch(prompts()[1]!, /hang/)
  assert.match(prompts()[1]!, /You are @a/)
  const before = a.sessionId
  const reset = a.reset()
  assert.equal(a.reset(), reset)
  await reset
  assert.notEqual(a.sessionId, before)
})

test('queued cancellation while paused and a failed reconnect never start queued work', bounds, async t => {
  const { room, command, prompts, cwd } = setup(t)
  await room.send('@a end_turn')
  await room.waitForIdle()
  await command('/disconnect', '@a')
  await room.send('@a hang')
  await room.send('@a end_turn')
  await command('/cancel', '@a')
  writeFileSync(join(cwd, 'reject-load'), '')
  await assert.rejects(command('/reconnect', '@a'), /resume_failed/)
  await room.waitForIdle()
  assert.deepEqual(room.getTasks().map(t => t.state), ['completed', 'cancelled', 'queued'])
  assert.equal(prompts().length, 1)
  await command('/reset', '@a')
  await room.waitForIdle()
  assert.equal(prompts().length, 2)
})

test('standalone permission changes retain native values and support explicit reset', bounds, async t => {
  const { command } = setup(t)
  const before = JSON.parse(await command('/permissions', '@a'))
  assert.equal(before.configRevision, 0)
  const after = JSON.parse(await command('/permissions', '@a {"permission": "read-only"}'))
  assert.deepEqual(after.effective, { permission: 'read-only' })
  assert.equal(after.applyState, 'applied')
  await assert.rejects(command('/permissions', '@a {"permission": true}'), /unsupported-permission/)
  const reset = JSON.parse(await command('/permissions', '@a reset'))
  assert.deepEqual(reset.desired, {})
  assert.deepEqual(reset.effective, { permission: 'reject' })
})
