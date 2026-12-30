import test from 'node:test'
import assert from 'node:assert/strict'
import { mountHost } from './mount.js'
import { eventView, snapshotView } from '../../src/integrations/dsh/http.js'
import type { Snapshot } from '../../contracts/room-ui/v2.js'

test('panel orchestration uses the dedicated native adapter, authenticated commands and private control blocks', async t => {
  const { dir, request, plugin, fake } = await mountHost(t, false, input => {
    if (input.includes('This is the Coordinator') || input.includes('"plans":')) {
      const value = input.includes('status?') ? { action: 'reply' } :
        { action: 'create_plan', plan: { sequence: [{ agent: 'a', prompt: 'fix' }, { agent: 'b', prompt: 'review' }] } }
      return 'Coordinator message\n```decision\n' + JSON.stringify(value) + '\n```'
    }
    return input.includes('assignment') ? 'ordinary member result' : 'ordinary chat'
  })
  const service = plugin.runtime.rooms.create({
    name: 'Plan', cwd: dir, mode: 'group',
    members: [{ kind: 'dsh', handle: 'a' }, { kind: 'dsh', handle: 'b' }]
  })
  const room = service.id
  await service.flush()
  const read = async () => (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  const state = await read()
  assert.equal(state.capabilities?.orchestration, true, JSON.stringify(state))
  assert.equal(state.orchestration?.enabled, false)
  const setup = { room, action: 'configure', config: { kind: 'dsh', name: '排期员' }, streamId: state.streamId, expectedRevision: 0, requestId: 'setup' }
  assert.equal((await request('POST', '/v2/orchestration', setup, undefined, null)).status, 401)
  assert.equal((await request('POST', '/v2/orchestration', { ...setup, config: { kind: 'dsh', sessionId: 'PRIVATE' } })).status, 400)
  assert.equal((await request('POST', '/v2/orchestration', setup)).status, 200)
  assert.equal(fake.dsh.creates, 0)
  const stream = await request('GET', '/v2/events?room=' + room)
  t.after(() => stream.close())
  const send = await request('POST', '/v2/say', { room, segments: [{ to: state.members.map(m => m.id), text: 'S3' }], requestId: 'send' })
  assert.equal(send.status, 200)
  await service.waitForIdle()
  const after = await read()
  assert.equal(after.orchestration?.plans[0]?.state, 'completed', JSON.stringify(after.orchestration))
  assert.equal(after.messages[1]?.coordinator, true)
  assert.equal(after.messages[1]!.text, 'Coordinator message')
  assert.equal(after.orchestration?.config?.name, '排期员')
  assert.equal(after.orchestration?.activeConfig?.name, '排期员')
  assert.deepEqual(after.messages[1]!.from, {
    kind: 'system', name: '排期员', modelInfo: { model: 'native-model', reasoningEffort: null, source: 'reported' }
  })
  const live = stream.events.find(e => e.type === 'message' && e.message.coordinator)
  assert.ok(live?.type === 'message')
  assert.deepEqual(live.message.from, after.messages[1]!.from)
  assert.deepEqual(after.deliveries.map(d => d.handle), ['a', 'b'])
  assert.equal(fake.dsh.creates, 3)
  assert.equal(fake.dsh.followups, 3)
  assert.ok(stream.events.some(e => e.type === 'orchestration'))
  assert.doesNotMatch(JSON.stringify([stream.events, after]), /sessionId|bindingKey|\x60{3}decision|scheduling role/)
  const body = { room, text: 'status?', requestId: 'question' }
  assert.equal((await request('POST', '/v2/coordinator/ask', body, undefined, null)).status, 401)
  assert.equal((await request('POST', '/v2/coordinator/ask', body)).status, 200)
  assert.equal((await request('POST', '/v2/coordinator/ask', body)).status, 200)
  await service.waitForIdle()
  assert.equal(fake.dsh.followups, 4)
  assert.equal(fake.dsh.creates, 3)
  const receipt = await request('GET', '/v2/send-receipt?room=' + room + '&requestId=question')
  assert.equal(receipt.payload.known, true)
  const history = await request('GET', '/v2/timeline?room=' + room + '&view=messages')
  assert.match(JSON.stringify(history.payload), /message.coordinator/)
  assert.match(JSON.stringify(history.payload), /"sender":"排期员"/)
  assert.doesNotMatch(JSON.stringify(history.payload), /\x60{3}decision/)
})

test('an authenticated plan approval applies the displayed subset through the panel API and SSE', async t => {
  const { dir, plugin, request, fake } = await mountHost(t, false, input =>
    input.includes('"plans":') ? 'Only the author.\n```decision\n{"action":"create_plan","plan":{"agent":"a","prompt":"fix"}}\n```' : 'fixed')
  const service = plugin.runtime.rooms.create({
    name: 'Approval', cwd: dir, mode: 'full',
    members: [{ kind: 'dsh', handle: 'a' }, { kind: 'dsh', handle: 'b' }]
  })
  const room = service.id
  await service.flush()
  const read = async () => (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  const state = await read()
  const setup = { room, action: 'configure', streamId: state.streamId, requestId: 'setup', expectedRevision: 0,
    config: { kind: 'dsh', planApproval: 'review' } }
  assert.equal((await request('POST', '/v2/orchestration', { ...setup, config: { kind: 'dsh', planApproval: 'bad' } })).status, 400)
  assert.equal((await request('POST', '/v2/orchestration', setup)).status, 200)
  const stream = await request('GET', '/v2/events?room=' + room)
  t.after(() => stream.close())
  await service.send('@a @b do the work')
  await service.waitForIdle()
  const pending = await read()
  const proposal = pending.orchestration!.requests[0]!
  assert.equal(pending.orchestration!.config!.planApproval, 'review')
  assert.equal(proposal.state, 'awaiting_approval')
  assert.deepEqual(proposal.review, {
    text: 'Only the author.', issues: [{ code: 'incomplete-plan', agents: ['b'] }],
    steps: [{ kind: 'call', agent: 'a', prompt: 'fix', depth: 0 }]
  })
  assert.equal(pending.messages.length, 1)
  assert.equal(pending.deliveries.length, 0)
  assert.ok(stream.events.some(e => e.type === 'orchestration' && e.orchestration.requests[0]?.state === 'awaiting_approval'))
  assert.doesNotMatch(JSON.stringify([stream.events, pending]), /bindingId|sessionId|bindingKey|\x60{3}decision|scheduling role/)
  const cmd = { room, streamId: state.streamId, requestId: 'approve', expectedRevision: pending.orchestration!.revision,
    action: 'approve', coordinationId: proposal.id }
  assert.equal((await request('POST', '/v2/orchestration', cmd, undefined, null)).status, 401)
  assert.equal((await request('POST', '/v2/orchestration', { ...cmd, decision: 'override' })).status, 400)
  assert.equal((await request('POST', '/v2/orchestration', cmd)).status, 200)
  await service.waitForIdle()
  const applied = await read()
  assert.deepEqual(applied.deliveries.map(d => d.handle), ['a'])
  assert.equal(applied.messages[1]?.text, 'Only the author.')
  assert.equal(applied.orchestration?.requests[0]?.review, undefined)
  assert.equal(fake.dsh.followups, 2)
})

test('old capabilities and extra private fields cannot leak through orchestration snapshots and SSE', () => {
  const orchestration = {
    enabled: true, status: 'idle', revision: 1, config: { kind: 'codex', sessionId: 'PRIVATE' },
    plans: [], requests: [], binding: { ref: 'PRIVATE' }, token: 'PRIVATE'
  }
  const snapshot = { orchestration, capabilities: { actions: [], orchestration: true }, room: { contextMode: 'group' } }
  const event = eventView({ type: 'orchestration', orchestration })
  assert.ok(event.orchestration)
  assert.doesNotMatch(JSON.stringify([snapshotView(snapshot), event]), /PRIVATE/)
  assert.equal(snapshotView({ ...snapshot, capabilities: { actions: [] } }).orchestration, undefined)
  assert.equal(snapshotView({ ...snapshot, room: { contextMode: 'direct' } }).orchestration, undefined)
  assert.equal(eventView({ type: 'orchestration', orchestration: { ...orchestration, plans: [null] } }).type, 'invalidate')
})

test('coordinator cards expose only the public model fields and never tag unrelated system notices', () => {
  const info = { model: 'actual', reasoningEffort: 'high', source: 'reported' }
  const from = { kind: 'system', name: 'Lead', modelInfo: { ...info, token: 'PRIVATE' }, sessionId: 'PRIVATE' }
  const messages = [{ coordinator: true, from }, { from }, { coordinator: true, from: { ...from, kind: 'human' } }]
  const snapshot = snapshotView({ messages }) as unknown as Snapshot
  assert.deepEqual(snapshot.messages[0]?.from, { kind: 'system', name: 'Lead', modelInfo: info })
  assert.deepEqual(snapshot.messages[1]?.from, { kind: 'system', name: 'Lead' })
  assert.deepEqual(snapshot.messages[2]?.from, { kind: 'human', name: 'Lead' })
  assert.equal(snapshot.messages[2]?.coordinator, undefined)
  assert.doesNotMatch(JSON.stringify(snapshot.messages), /PRIVATE/)
})
