import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { waitUntil } from './helpers.js'
import { mountHost } from './mount.js'

test('private chat, room A, private steer B, final C and a queued private turn share only A and C with the room', async t => {
  const { dir, fake, plugin, request } = await mountHost(t)
  const { rooms, adapters } = plugin.runtime
  const original = rooms.create({ name: 'Shared', cwd: dir, mode: 'full',
    members: [{ kind: 'dsh', handle: 'dev' }, { kind: 'dsh', handle: 'peer' }] })
  const room = original.id
  await original.send('@dev initial')
  await original.waitForIdle()
  const memberId = original.getSessions()[0]!.memberId
  const id = adapters.get(memberId).sessionId!
  await rooms.close(room)

  // DSH's standalone UI opened the saved session, renamed it and started a private chat.
  const history: unknown[] = [
    { type: 'user/message', data: { source: { kind: 'harness-room', form: 'relay', roomId: room } } },
    { type: 'turn/end', data: { turn: 1 } },
    { type: 'session/title', data: { title: 'PRIVATE rename' } },
    { type: 'turn/start', data: { turn: 2 } },
  ]
  const session = { id, header: { id, cwd: dir }, snapshotEvents: () => history }
  const prompts: Array<{ id: string; content: Array<{ text: string }> }> = []
  const agent = {
    id, session, status: 'running', inbox: { remove() { return false } },
    whenIdle: () => new Promise<void>(() => {}),
    followup(message: typeof prompts[number]) { prompts.push(message) },
  }
  let resolved = 0
  const oldGet = fake.ctx.get.bind(fake.ctx)
  const registry = { ...oldGet('agents') as object, get: (key: string) => key === id ? agent : undefined }
  const controller = { async resolveAgent() { resolved++; return { agent } } }
  fake.ctx.get = name => name === 'agents' ? registry : name === 'sessionController' ? controller : oldGet(name)
  const service = rooms.open(room)
  const stream = await request('GET', '/v2/events?room=' + room)
  t.after(() => stream.close())
  const event = (type: string, data: unknown) => {
    history.push({ type, data })
    fake.emit('session/event', session, { type, data })
  }
  const claim = (turn: number, message: unknown) => {
    fake.emit('agent/inbox/claimed', { agent, message, turn })
    event('user/message', message)
  }
  const answer = (turn: number, text: string) => {
    event('assistant/message', { turn, message: { content: [{ type: 'text', text }] } })
    event('turn/end', { turn, reason: { kind: 'completed' } })
  }
  const privateSay = () => fake.tool('harness_room_say').execute({ room, text: '/delegate @peer PRIVATE task' },
    { agent, callId: 'private-call' }) as Promise<{ code: string }>

  await service.send('@dev A')
  await waitUntil(() => resolved > 0 && stream.events.some(e =>
    e.type === 'delivery' && e.delivery.state === 'accepted' && !!e.delivery.executionId))
  assert.equal(prompts.length, 0)
  assert.equal(fake.dsh.resumes, 0)
  answer(2, 'PRIVATE answer')
  agent.status = 'idle'
  await waitUntil(() => prompts.length > 0)
  assert.equal((await privateSay()).code, 'stale-execution')
  assert.equal(prompts.length, 1)
  assert.match(prompts[0]!.content[0]!.text, /Current request from human:\nA$/)
  assert.doesNotMatch(JSON.stringify(prompts), /PRIVATE/)
  event('turn/start', { turn: 3 })
  claim(3, prompts[0])
  claim(3, { id: 'steer', source: { kind: 'user' }, content: [{ type: 'text', text: 'PRIVATE B' }] })
  assert.equal((await privateSay()).code, 'stale-execution')
  answer(3, 'C')
  // The next prompt may already be running while the room commits its receipt.
  event('turn/start', { turn: 4 })
  claim(4, { id: 'queued', source: { kind: 'user' } })
  event('tool/call', { turn: 4, callId: 'private-call' })
  const tool = privateSay()
  answer(4, '/delegate @peer PRIVATE reply')
  assert.equal((await tool).code, 'stale-execution')
  await service.waitForIdle()
  const state = await service.getState(room)
  assert.deepEqual(state.messages.slice(2).map(m => m.text), ['@dev A', 'C'])
  assert.equal(state.deliveries.length, 2)
  assert.equal(state.deliveries[1]!.state, 'replied')
  assert.equal(adapters.get(memberId).sessionId, id)
  assert.match(JSON.stringify(history), /PRIVATE B/)
  assert.doesNotMatch(JSON.stringify([state, stream.events]), /PRIVATE/)
  fake.ctx.get = oldGet
  await service.send('@peer read the history')
  await service.waitForIdle()
  const peer = fake.dsh.inputs.at(-1)!
  assert.match(peer, /"text":"C"/)
  assert.doesNotMatch(peer, /PRIVATE/)
  stream.close()
  await rooms.close(room)
  const db = new DatabaseSync(join(dir, 'runtime-v3.sqlite'), { readOnly: true })
  try {
    const rows = db.prepare('SELECT native_turn FROM executions WHERE task=?').all(state.deliveries[1]!.id)
    assert.deepEqual(rows.map(row => row.native_turn), ['3'])
    for (const table of ['messages', 'deliveries', 'events', 'executions']) {
      assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM ' + table).all()), /PRIVATE/)
    }
  } finally { db.close() }
})
