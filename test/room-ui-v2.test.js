import test from 'node:test'
import assert from 'node:assert/strict'
import { composeSegments, groupIndices } from '../contracts/room-ui/segments.js'
import { createMockRoomHostV2 } from '../contracts/room-ui/mock-v2.js'
import { examples, recordExample, scenariosV2 } from '../contracts/room-ui/scenarios-v2.js'

test('composer accepts only address tokens and skips prefixes and empty segments', () => {
  const tokens = [
    { text: 'prefix @kimi <@m2> a@b.com' },
    { id: 'm2' }, { text: ' ' }, { id: 'm1' }, { id: 'm2' }, { text: '查日志' },
    { id: 'm3' }, { text: '普通正文 @codex <@all>' }, { id: 'm1' },
  ]
  assert.deepEqual(composeSegments(tokens), [
    { to: ['m2', 'm1'], text: '查日志' },
    { to: ['m3'], text: '普通正文 @codex <@all>' },
  ])
  assert.deepEqual(composeSegments([{ text: 'mail@example.com' }]), [])
})

test('v2 rejects stale addresses and v1 payloads atomically', async () => {
  const h = createMockRoomHostV2()
  const room = h.roomId
  for (const segments of [undefined, [], [{ to: [], text: 'no address' }],
    [{ to: ['m1'], text: ' ' }], [{ to: ['all', 'stale'], text: 'hi' }],
    [{ to: ['m1'], text: 'valid' }, { to: ['stale'], text: 'invalid' }]]) {
    await assert.rejects(h.say({ room, text: '@kimi', segments }))
  }
  const snapshot = await h.getState(room)
  assert.deepEqual(snapshot.messages, [])
  assert.equal(snapshot.cursor, 0)
  assert.equal(h.advance(), false)
})

test('non-adjacent segments merge in original order only within one message', async () => {
  const { final, mockInputs } = await recordExample('group', [...examples.merge, ...examples.merge])
  assert.equal(final.deliveries.length, 4)
  const codex = final.deliveries.filter(d => d.memberId === 'm2')
  assert.notEqual(codex[0].groupId, codex[1].groupId)
  assert.deepEqual(codex[0].segmentIds, [final.messages[0].segments[0].id, final.messages[0].segments[2].id])
  assert.deepEqual(mockInputs[0].request.texts, ['实现缓存模块', '增加单元测试'])
})

test('recipient order and duplicates are ignored but origin and visibility boundaries are kept', async () => {
  const { final } = await recordExample('group', [[
    { to: ['m2', 'm1'], text: 'one' }, { to: ['m1', 'm2', 'm1'], text: 'two' },
    { to: ['all'], text: 'three' }, { to: ['m3', 'm2', 'm1'], text: 'four' },
  ]])
  assert.equal(final.deliveries.length, 5)
  assert.ok(final.deliveries.every(d => d.segmentIds.length === 2))
  assert.deepEqual(final.messages[0].segments[2].labels, ['@all'])
  const common = { recipients: ['m1'], visibleTo: ['m1','m2'], returnTo: ['m2'], origin: 'A' }
  assert.deepEqual(groupIndices([common, { ...common, origin: 'B' },
    { ...common, returnTo: ['m3'] }, { ...common, visibleTo: ['m1'] }, common]),
  [[0, 4], [1], [2], [3]])
})

test('overlapping groups share the member session, serialize tasks and keep distinct receipts', async () => {
  const { final, events, mockInputs } = await recordExample('group', examples.overlap)
  assert.equal(final.deliveries.length, 4)
  const [first, second] = final.deliveries.filter(d => d.memberId === 'm2')
  assert.ok(first.completedAt < second.startedAt)
  assert.notEqual(first.groupId, second.groupId)
  const [a, b] = mockInputs.filter(i => i.memberId === 'm2')
  assert.equal(a.sessionKey, b.sessionKey)
  assert.notEqual(a.sessionKey, mockInputs.find(i => i.memberId === 'm1').sessionKey)
  assert.deepEqual(b.history, [])
  assert.deepEqual(b.request.texts, ['讨论 CUDA 优化'])
  assert.ok(events.some(e => e.delivery?.id === second.id && e.delivery.state === 'accepted'))
  for (const d of final.deliveries) {
    const source = final.messages.find(m => m.id === d.replyMessageId).source
    assert.equal(source.taskId, d.id)
    assert.equal(source.groupId, d.groupId)
    assert.deepEqual(source.segmentIds, d.segmentIds)
    assert.deepEqual(source.returnAudienceIds, d.returnAudienceIds)
  }
})

test('group shares BBB with Kimi only, full includes prior conversation, direct excludes peer replies', async () => {
  const capture = async mode => (await recordExample(mode, examples.progress)).mockInputs
  const group = await capture('group')
  assert.deepEqual(group[2].history.map(m => m.text), ['BBB'])
  assert.deepEqual(group[3].history, [])
  assert.deepEqual((await capture('direct'))[2].history, [])
  const full = await capture('full')
  assert.deepEqual(full[2].history.map(m => m.text), ['BBB'])
  assert.ok(full[3].history.some(m => m.text.includes('你们当前进度')))
  assert.ok(full[3].history.some(m => m.text === 'AAA'))
})

test('@all does not backfill or permanently expand the group', async () => {
  const { mockInputs } = await recordExample('group', examples.all)
  const [first, later] = mockInputs.filter(i => i.memberId === 'm3')
  assert.deepEqual(first.history, [])
  assert.ok(later.history.some(m => m.text.includes('向所有人汇报进度')))
  assert.ok(later.history.every(m => !m.text.includes('单独跟进') && !m.text.includes('讨论缓存策略')))
})

test('a delegate receives only its segment and its result is visible to the parent without waking it', async () => {
  for (const mode of ['group', 'direct']) {
    const { mockInputs, final } = await recordExample(mode, examples.handoff)
    const delegate = mockInputs.find(i => i.memberId === 'm3')
    assert.deepEqual(delegate.request, { from: 'codex', texts: ['请测试性能'] })
    assert.deepEqual(delegate.history, [])
    assert.equal(final.deliveries.length, 5)
    for (const followup of mockInputs.slice(-2)) {
      assert.equal(followup.history.some(m => m.text === '性能提升 15%'), mode === 'group')
    }
  }
})

test('v2 JSON replays all 15 examples with ordered cursors, independent snapshots and no model inputs in the feed', async () => {
  const data = await scenariosV2()
  assert.equal(Object.keys(data).length, 15)
  assert.deepEqual(data, await scenariosV2())
  for (const { initial, events, final } of Object.values(JSON.parse(JSON.stringify(data)))) {
    const state = structuredClone(initial)
    for (const e of events) {
      assert.equal(e.version, 2)
      assert.equal(e.roomId, state.room.id)
      assert.equal(e.cursor, ++state.cursor)
      if (e.type === 'message') {
        state.messages.push(e.message)
        state.room.nextSeq = e.message.seq + 1
      } else if (e.type === 'delta') {
        const task = state.deliveries.find(d => d.id === e.deliveryId)
        assert.equal(task.executionId, e.executionId)
        task.partial += e.text
      } else {
        const list = e.type === 'member' ? state.members : state.deliveries
        const item = e[e.type]
        const index = list.findIndex(old => old.id === item.id)
        if (index < 0) list.push(item)
        else list[index] = item
      }
    }
    assert.deepEqual(state, final)
    assert.doesNotMatch(JSON.stringify({ events, final }), /sessionKey|mockInputs|backendSessionId/)
  }
})

test('cancellation discards the mock draft and queued input excludes future messages', async () => {
  const h = createMockRoomHostV2({ mode: 'full', reply: () => ({ state: 'cancelled', text: 'private' }) })
  const room = h.roomId
  const seen = []
  const off = h.subscribe(room, e => seen.push(e), () => {})
  for (const text of ['A','B','C']) await h.say({ room, segments: [{ to: ['m1'], text }] })
  off()
  const count = seen.length
  while (h.advance()) { /* finish all */ }
  assert.equal(seen.length, count)
  assert.deepEqual(h.inspect().map(i => i.history), [[], [], []])
  assert.ok((await h.getState(room)).deliveries.every(d => d.state === 'cancelled' && !d.partial))
  assert.equal((await h.getHistory(room, 1)).messages.length, 2)
})

test('mock history respects full-room Unicode limits and passes complete peer replies in group mode', async () => {
  const report = 'x'.repeat(14_210) + '完毕🙂'
  for (const mode of ['group', 'direct', 'full']) {
    const host = createMockRoomHostV2({ mode, reply: ({ memberId }) => ({ text: memberId === 'm2' ? report : 'own' }),
      ...(mode === 'full' && { historyPolicy: { maxCharacters: 3 } }) })
    for (const to of [['m1', 'm2'], ['m1'], ['m1']]) {
      await host.say({ room: host.roomId, segments: [{ to, text: 'check' }] })
      while (host.advance()) { /* drain */ }
    }
    const requests = host.inspect().filter(row => row.memberId === 'm1')
    const visible = requests[1].history
    assert.deepEqual(visible.map(m => m.text), mode === 'full' ? ['完毕🙂'] : mode === 'group' ? [report] : [])
    assert.equal(visible[0]?.truncated, mode === 'full' ? true : undefined)
    assert.deepEqual(requests[2].history, [])
  }
})

test('single round exposes the per-message flag and blocks mocked assignments without blocking future sends', async () => {
  const host = createMockRoomHostV2({ reply: input => input.memberId === 'm1'
    ? { text: '只介绍自己，没有替 @codex 发言', segments: [{ to: ['m2'], text: 'verify' }] }
    : { text: 'verified' } })
  const command = { room: host.roomId, segments: [{ to: ['m1'], text: 'intro' }] }
  await assert.rejects(host.say({ ...command, singleRound: 'false' }), /invalid-message/)
  await host.say({ ...command, singleRound: true })
  while (host.advance()) { /* consume */ }
  const state = await host.getState(host.roomId)
  assert.equal(state.capabilities.singleRound, true)
  assert.equal(state.messages[0].singleRound, true)
  assert.equal(state.messages[1].delegationBlocked, true)
  assert.deepEqual(state.messages[1].segments, [])
  assert.equal(host.inspect()[0].request.singleRound, true)
  assert.equal(state.deliveries.length, 1)
  await host.say(command)
  while (host.advance()) { /* consume */ }
  assert.deepEqual(host.inspect().map(i => i.memberId), ['m1', 'm1', 'm2'])
})
