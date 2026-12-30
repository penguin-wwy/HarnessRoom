/** F3.3: grouped receipts, drafts, per-reply labels and declared task controls. */
import { click, doubleClick, run } from './harness.js'
import test from 'node:test'
import { uuidV4, withoutRandomUUID } from './request-id.js'
import assert from 'node:assert/strict'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import type { TaskControls } from '../../browser/src/types.js'
import { delivery, member, message, recordingControls, scripted, type ScriptedV2 } from './fakes.js'
import { mount } from './mount.js'


function command(call: { input: unknown } | undefined) {
  const requestId = (call?.input as { requestId: string }).requestId
  assert.match(requestId, uuidV4)
  return { requestId, streamId: 's1', expectedRevision: 1 }
}

const from = (id: string, handle: string, name: string, role: string, modelInfo?: { model: string; reasoningEffort: string | null; source: 'reported' | 'configured' }) =>
  ({ kind: 'member' as const, id, handle, name, role, ...(modelInfo === undefined ? {} : { modelInfo }) })

const source = (taskId: string, executionId: string, groupId = 'msg-1-g1') => ({
  messageId: 'msg-1', groupId, segmentIds: [groupId === 'msg-1-g1' ? 'msg-1-s1' : 'msg-1-s2'],
  taskId, executionId, returnAudienceIds: ['m1', 'm2'],
})

async function open(script: ScriptedV2, controls?: TaskControls) {
  const { page } = await mount({
    directory: createStaticDirectory([{ id: script.roomId, name: 'Compiler', protocol: 2, contextMode: 'group' }]),
    stream: script.host,
    ...(controls === undefined ? {} : { controls }),
  })
  const c = page.container
  return {
    page,
    groups: () => Array.from(c.querySelectorAll('.sqr-group-head')).map(node => node.textContent),
    receipts: () => Array.from(c.querySelectorAll<HTMLElement>('.sqr-receipt')).map(node => ({
      task: node.dataset.task, text: node.textContent, state: node.className,
    })),
    receipt: (task: string) => c.querySelector<HTMLElement>(`.sqr-receipt[data-task="${task}"]`)!,
    drafts: () => Array.from(c.querySelectorAll('.sqr-stream .sqr-message-text')).map(node => node.textContent),
    draftTags: () => Array.from(c.querySelectorAll('.sqr-stream .sqr-model, .sqr-stream .sqr-effort')).map(node => node.textContent),
    messages: () => Array.from(c.querySelectorAll<HTMLElement>('[data-message]')).map(node => node.dataset.message),
    tags: (id: string) => Array.from(c.querySelector(`[data-message="${id}"]`)!.querySelectorAll('.sqr-model, .sqr-effort')).map(node => node.textContent),
    chip: (id: string) => c.querySelector<HTMLElement>(`.sqr-chip[data-member="${id}"]`)!,
    chipTags: (id: string) => Array.from(c.querySelectorAll(`.sqr-chip[data-member="${id}"] .sqr-model, .sqr-chip[data-member="${id}"] .sqr-effort`)).map(node => node.textContent),
    actions: () => Array.from(c.querySelectorAll<HTMLElement>('[data-action]')).map(node => node.dataset.action),
    replyLinks: () => Array.from(c.querySelectorAll('.sqr-reply')).map(node => node.textContent),
    banner: () => c.querySelector('.sqr-banner')?.textContent ?? null,
  }
}

test('one member in two groups keeps two receipts with their own task and execution', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const user = message('msg-1', 1, {
    text: '@kimi@codex 查日志\n@codex@tester 补测试',
    segments: [
      { id: 'msg-1-s1', groupId: 'msg-1-g1', to: ['m1', 'm2'], recipients: ['m1', 'm2'], labels: ['@kimi', '@codex'], text: '查日志' },
      { id: 'msg-1-s2', groupId: 'msg-1-g2', to: ['m2', 'm3'], recipients: ['m2', 'm3'], labels: ['@codex', '@tester'], text: '补测试' },
    ],
  })
  const group1 = { groupId: 'msg-1-g1', segmentIds: ['msg-1-s1'], returnAudienceIds: ['m1', 'm2'] }
  const group2 = { groupId: 'msg-1-g2', segmentIds: ['msg-1-s2'], returnAudienceIds: ['m2', 'm3'] }
  await run(() => {
    script.emit({ type: 'message', message: user })
    script.emit({ type: 'delivery', delivery: delivery('d1', { memberId: 'm1', handle: 'kimi', ...group1, state: 'running', executionId: 'exec-a1' }) })
    script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', ...group1, state: 'running', executionId: 'exec-b1' }) })
    script.emit({ type: 'delivery', delivery: delivery('d3', { memberId: 'm2', handle: 'codex', ...group2, state: 'running', executionId: 'exec-b2' }) })
    script.emit({ type: 'delivery', delivery: delivery('d4', { memberId: 'm3', handle: 'tester', ...group2, state: 'running', executionId: 'exec-c1' }) })
  })
  assert.deepEqual(ui.groups(), ['G1 · S1', 'G2 · S2'], 'the host grouping is shown as returned')
  const codex = ui.receipts().filter(entry => entry.text?.startsWith('@codex'))
  assert.equal(codex.length, 2)
  assert.notEqual(codex[0]?.task, codex[1]?.task)
  assert.ok(codex[0]?.text?.includes('exec-b1'))
  assert.ok(codex[1]?.text?.includes('exec-b2'))

  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', ...group1, state: 'replied', executionId: 'exec-b1', replyMessageId: 'msg-2' }) })
    script.emit({ type: 'message', message: message('msg-2', 2, { from: from('m2', 'codex', 'Codex', '开发者'), text: '日志已查', hop: 1, source: source('d2', 'exec-b1') }) })
    script.emit({ type: 'delivery', delivery: delivery('d3', { memberId: 'm2', handle: 'codex', ...group2, state: 'replied', executionId: 'exec-b2', replyMessageId: 'msg-3' }) })
    script.emit({ type: 'message', message: message('msg-3', 3, { from: from('m2', 'codex', 'Codex', '开发者'), text: '测试已补', hop: 1, source: source('d3', 'exec-b2', 'msg-1-g2') }) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { memberId: 'm1', handle: 'kimi', ...group1, state: 'replied', executionId: 'exec-a1' }) })
    script.emit({ type: 'delivery', delivery: delivery('d4', { memberId: 'm3', handle: 'tester', ...group2, state: 'replied', executionId: 'exec-c1' }) })
  })
  assert.deepEqual(ui.replyLinks(), ['回复 #1 · G1', '回复 #1 · G2'])
  assert.deepEqual(ui.drafts(), [])
})

test('system messages and streaming drafts stay literal until the member reply arrives', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const text = '**确认** @codex'
  await run(() => {
    script.emit({ type: 'message', message: message('notice', 1, { kind: 'system', from: { kind: 'system' }, text }) })
    script.emit({ type: 'message', message: message('msg-1', 2) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text })
  })
  const root = ui.page.container
  assert.equal(root.querySelector('.sqr-system .sqr-message-text')?.textContent, text)
  assert.deepEqual(ui.drafts(), [text])
  assert.equal(root.querySelector('.sqr-markdown'), null)
  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'replied', executionId: 'exec-1', replyMessageId: 'msg-2' }) })
    script.emit({ type: 'message', message: message('msg-2', 3, {
      from: from('m1', 'kimi', 'Kimi', '评审员'), text, hop: 1, source: source('d1', 'exec-1'),
    }) })
  })
  assert.deepEqual(ui.drafts(), [])
  assert.equal(root.querySelector('[data-message="msg-2"] strong')?.textContent, '确认')
  assert.deepEqual(script.sent, [])
})

test('a retry keeps the task id, changes the execution, and old text never enters the new draft', async t => {
  const script = scripted()
  const controls = recordingControls(['retry'])
  const ui = await open(script, controls.controls)
  t.after(() => ui.page.unmount())
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'old text' })
  })
  assert.deepEqual(ui.drafts(), ['old text'])
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'failed', executionId: 'exec-1', error: 'backend_failure' }) }))
  assert.deepEqual(ui.drafts(), [])

  await click(ui.receipt('d1').querySelector('[data-action="retry"]')!)
  assert.deepEqual(controls.calls, [{ action: 'retry', input: { ...command(controls.calls[0]), room: 'room-1', taskId: 'd1', executionId: 'exec-1' } }])

  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-2' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'OLD' })
  })
  assert.deepEqual(ui.drafts(), ['正在回复…'], 'the old execution adds nothing')
  await run(() => script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-2', text: 'new text' }))
  assert.deepEqual(ui.drafts(), ['new text'])
  assert.deepEqual(ui.receipts().map(entry => entry.task), ['d1'])
  assert.ok(ui.receipts()[0]?.text?.includes('exec-2'))
})

test('no draft remains after a rollback, failure or cancellation, and a draft that mentions a peer sends nothing', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'hello @kimi' })
  })
  assert.deepEqual(ui.drafts(), ['hello @kimi'])
  assert.deepEqual(ui.messages(), ['msg-1'], 'a draft is never a message')
  assert.equal(script.sent.length, 0, 'a draft mention never addresses anyone')

  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1', partial: '' }) }))
  assert.deepEqual(ui.drafts(), ['正在回复…'], 'a replaced draft shows no old text')
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'cancelled', executionId: 'exec-1' }) }))
  assert.deepEqual(ui.drafts(), [])

  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', state: 'running', executionId: 'exec-2' }) })
    script.emit({ type: 'delta', deliveryId: 'd2', executionId: 'exec-2', text: 'partial' })
  })
  assert.deepEqual(ui.drafts(), ['partial'])
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', state: 'failed', executionId: 'exec-2', error: 'backend_failure' }) }))
  assert.deepEqual(ui.drafts(), [])
  assert.equal(script.sent.length, 0)
})

test('the formal reply appears once whatever the order of completion and message events', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const reply = message('msg-2', 2, { from: from('m1', 'kimi', 'Kimi', '评审员'), text: 'done', hop: 1, source: source('d1', 'exec-1') })
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'replied', executionId: 'exec-1', replyMessageId: 'msg-2' }) })
  })
  assert.deepEqual(ui.messages(), ['msg-1'], 'a receipt never fabricates its reply')
  await run(() => script.emit({ type: 'message', message: reply }))
  assert.deepEqual(ui.messages(), ['msg-1', 'msg-2'])
  await run(() => {
    script.emit({ type: 'message', message: reply })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'replied', executionId: 'exec-1', replyMessageId: 'msg-2' }) })
  })
  assert.deepEqual(ui.messages(), ['msg-1', 'msg-2'])
})

test('coordinator cards use the saved name, model and effort without labelling ordinary system notices', async t => {
  const script = scripted()
  const ui = await open(script)
  const from = { kind: 'system' as const, name: '排期员' }
  const actual = { model: 'routed-model', reasoningEffort: 'high', source: 'reported' as const }
  const configured = { model: 'configured-model', reasoningEffort: 'off', source: 'configured' as const }
  await run(() => {
    script.emit({ type: 'message', message: message('first', 1, { coordinator: true, from: { ...from, modelInfo: actual } }) })
    script.emit({ type: 'message', message: message('next', 2, { coordinator: true,
      from: { ...from, name: '调度', modelInfo: configured } }) })
    script.emit({ type: 'message', message: message('old', 3, { coordinator: true, from: { ...from, name: 'Coordinator' } }) })
    script.emit({ type: 'message', message: message('notice', 4, { kind: 'system', from: { ...from, modelInfo: actual } }) })
  })
  const verify = (view: typeof ui) => {
    const cards = view.page.container.querySelectorAll('.sqr-coordinator .sqr-message-from')
    assert.deepEqual(Array.from(cards, element => element.textContent), ['排期员', '调度', '管理员'])
    assert.deepEqual(view.tags('first'), ['routed-model', 'high'])
    assert.deepEqual(view.tags('next'), ['configured-model', 'off'])
    assert.ok(view.page.container.querySelector('[data-message="next"] .sqr-configured'))
    assert.deepEqual(view.tags('old'), [])
    assert.deepEqual(view.tags('notice'), [])
  }
  verify(ui)
  await ui.page.unmount()
  const reopened = await open(script)
  t.after(() => reopened.page.unmount())
  verify(reopened)
})

test('labels follow the member for drafts and stay per reply in history, also after a reload', async t => {
  const script = scripted()
  const ui = await open(script)
  const A = { model: 'model-A', reasoningEffort: 'high', source: 'reported' } as const
  const B = { model: 'model-B', reasoningEffort: null, source: 'reported' } as const
  const C = { model: 'model-C', reasoningEffort: 'off', source: 'reported' } as const
  const kimi = (modelInfo: typeof A | typeof B, status: 'idle' | 'running' = 'running') =>
    member('m1', { handle: 'kimi', name: 'Kimi', role: '评审员', status, modelInfo })
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'member', member: kimi(A) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'draft' })
  })
  assert.deepEqual(ui.draftTags(), ['model-A', 'high'])

  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'replied', executionId: 'exec-1', replyMessageId: 'msg-2' }) })
    script.emit({ type: 'message', message: message('msg-2', 2, { from: from('m1', 'kimi', 'Kimi', '评审员', A), text: 'first', hop: 1, source: source('d1', 'exec-1') }) })
    script.emit({ type: 'member', member: kimi(B) })
    script.emit({ type: 'delivery', delivery: delivery('d2', { state: 'running', executionId: 'exec-2' }) })
  })
  assert.deepEqual(ui.draftTags(), ['model-B'], 'an unknown effort is hidden')
  assert.deepEqual(ui.tags('msg-2'), ['model-A', 'high'], 'the first round keeps its own model')

  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('d2', { state: 'replied', executionId: 'exec-2', replyMessageId: 'msg-3' }) })
    script.emit({ type: 'message', message: message('msg-3', 3, { from: from('m1', 'kimi', 'Kimi', '评审员', B), text: 'second', hop: 1, source: source('d2', 'exec-2') }) })
    // A rerouted turn reports its own model without changing the member's default.
    script.emit({ type: 'delivery', delivery: delivery('d3', { state: 'replied', executionId: 'exec-3', replyMessageId: 'msg-4' }) })
    script.emit({ type: 'message', message: message('msg-4', 4, { from: from('m1', 'kimi', 'Kimi', '评审员', C), text: 'third', hop: 1, source: source('d3', 'exec-3') }) })
    script.emit({ type: 'member', member: member('m2', { handle: 'codex', name: 'Codex', role: '开发者', modelInfo: { model: 'alias-B', reasoningEffort: null, source: 'configured' } }) })
    script.emit({ type: 'message', message: message('msg-5', 5, { from: from('m2', 'codex', 'Codex', '开发者'), text: 'legacy', hop: 1 }) })
  })
  assert.deepEqual(ui.tags('msg-3'), ['model-B'])
  assert.deepEqual(ui.tags('msg-4'), ['model-C', 'off'], 'a native off is still shown')
  assert.deepEqual(ui.chipTags('m1'), ['model-B'])
  assert.equal(ui.chip('m2').querySelector('.sqr-model')?.classList.contains('sqr-configured'), true)
  assert.deepEqual(ui.tags('msg-5'), [], 'an old reply without a label stays empty')

  await ui.page.unmount()
  const again = await open(script)
  t.after(() => again.page.unmount())
  assert.deepEqual(again.tags('msg-2'), ['model-A', 'high'])
  assert.deepEqual(again.tags('msg-4'), ['model-C', 'off'])
  assert.deepEqual(again.chipTags('m1'), ['model-B'])
})

test('task controls appear only when the host declares them and allows them', async t => {
  const script = scripted()
  const seed = async (controls?: TaskControls) => {
    const ui = await open(script, controls)
    await run(() => {
      script.emit({ type: 'message', message: message('msg-1', 1) })
      script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
      script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', state: 'failed', executionId: 'exec-2', error: 'backend_failure' }) })
    })
    return ui
  }
  const none = await seed()
  t.after(() => none.page.unmount())
  assert.deepEqual(none.actions(), [])
  await none.page.unmount()

  // A declared method the user is not allowed to use stays hidden.
  let called = 0
  const denied = await seed({ allowed: [], cancel: async () => { called += 1 } })
  t.after(() => denied.page.unmount())
  assert.deepEqual(denied.actions(), [])
  await denied.page.unmount()

  const cancelOnly = await seed(recordingControls(['cancel']).controls)
  t.after(() => cancelOnly.page.unmount())
  assert.deepEqual(cancelOnly.actions(), ['cancel'])
  assert.equal(cancelOnly.receipt('d1').querySelector('[data-action="cancel"]') !== null, true)
  assert.equal(cancelOnly.receipt('d2').querySelector('[data-action]'), null, 'no retry without the capability')
})

test('a repeated click submits once, an accepted cancel waits for the event, and a refusal keeps the real state', async t => {
  withoutRandomUUID(t)
  const script = scripted()
  const controls = recordingControls(['cancel', 'retry'])
  const ui = await open(script, controls.controls)
  t.after(() => ui.page.unmount())
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
  })
  controls.hold()
  await doubleClick(ui.receipt('d1').querySelector('[data-action="cancel"]')!)
  assert.deepEqual(controls.calls, [{ action: 'cancel', input: { ...command(controls.calls[0]), room: 'room-1', taskId: 'd1', executionId: 'exec-1' } }])
  assert.ok(ui.receipt('d1').textContent?.includes('正在取消'))
  assert.ok(ui.receipt('d1').className.includes('sqr-receipt-running'), 'acceptance is not success')

  controls.release()
  await ui.page.settle()
  assert.ok(ui.receipt('d1').textContent?.includes('正在取消'), 'the receipt waits for the host event')
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'cancelled', executionId: 'exec-1' }) }))
  assert.ok(ui.receipt('d1').textContent?.includes('已取消'))

  // A refusal leaves the task as it was and adds no chat message.
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d2', { memberId: 'm2', handle: 'codex', state: 'running', executionId: 'exec-2' }) }))
  controls.hold()
  await click(ui.receipt('d2').querySelector('[data-action="cancel"]')!)
  controls.release(new Error('cancel refused'))
  await ui.page.settle()
  assert.equal(ui.banner()?.includes('cancel refused'), true)
  assert.ok(ui.receipt('d2').textContent?.includes('运行中'))
  assert.deepEqual(ui.messages(), ['msg-1'])
  assert.equal(script.sent.length, 0)

  // An unknown outcome cannot be retried with one click.
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d3', { memberId: 'm3', handle: 'tester', state: 'failed', executionId: 'exec-3', error: 'interrupted' }) }))
  assert.equal(ui.receipt('d3').querySelector('[data-action="retry"]'), null)
  assert.ok(ui.receipt('d3').textContent?.includes('结果不明'))
  await run(() => script.emit({ type: 'delivery', delivery: delivery('d4', { memberId: 'm3', handle: 'tester', state: 'failed', executionId: 'exec-4', error: 'backend_failure' }) }))
  await click(ui.receipt('d4').querySelector('[data-action="retry"]')!)
  assert.deepEqual(controls.calls.at(-1), { action: 'retry', input: { ...command(controls.calls.at(-1)), room: 'room-1', taskId: 'd4', executionId: 'exec-4' } })
})

test('reset explains the abandoned binding and asks first; recover is offered for an interrupted member', async t => {
  withoutRandomUUID(t)
  const script = scripted()
  const controls = recordingControls(['recover', 'reset'])
  const ui = await open(script, controls.controls)
  t.after(() => ui.page.unmount())
  await click(ui.chip('m1').querySelector('[data-action="reset"]')!)
  assert.equal(ui.chip('m1').querySelector('.sqr-confirm')?.textContent?.includes('重置会放弃旧对话绑定'), true)
  await click(ui.chip('m1').querySelector('[data-action="cancel-reset"]')!)
  assert.deepEqual(controls.calls, [])

  await click(ui.chip('m1').querySelector('[data-action="reset"]')!)
  await click(ui.chip('m1').querySelector('[data-action="confirm-reset"]')!)
  assert.deepEqual(controls.calls, [{ action: 'reset', input: { ...command(controls.calls[0]), room: 'room-1', memberId: 'm1', interruptedTaskId: null } }])

  assert.equal(ui.chip('m1').querySelector('[data-action="recover"]'), null)
  await run(() => script.emit({ type: 'member', member: member('m1', { handle: 'kimi', name: 'Kimi', role: '评审员', status: 'error', lastError: 'interrupted' }) }))
  await click(ui.chip('m1').querySelector('[data-action="recover"]')!)
  assert.deepEqual(controls.calls.at(-1), { action: 'recover', input: { ...command(controls.calls.at(-1)), room: 'room-1', memberId: 'm1', interruptedTaskId: 'lost' } })
  assert.equal(script.sent.length, 0, 'controls never travel through the chat')
})

test('CLI has running and terminal receipts without a draft or a fabricated reply', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const products = ['kimi', 'codex', 'mcode'] as const
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    for (const kind of products) {
      script.emit({ type: 'member', member: member(kind, { handle: kind, adapter: { kind, transport: 'cli' } }) })
      script.emit({ type: 'delivery', delivery: delivery(kind, { memberId: kind, handle: kind, state: 'running',
        executionId: kind, partial: 'incomplete output' }) })
      script.emit({ type: 'delta', deliveryId: kind, executionId: kind, text: 'late chunk' })
    }
  })
  for (const kind of products) {
    assert.match(ui.chip(kind).textContent ?? '', /CLI/)
    assert.match(ui.receipt(kind).textContent ?? '', /运行中/)
  }
  assert.deepEqual(ui.drafts(), [])
  await run(() => {
    script.emit({ type: 'delivery', delivery: delivery('kimi', { memberId: 'kimi', state: 'cancelled', executionId: 'kimi' }) })
    script.emit({ type: 'delivery', delivery: delivery('codex', { memberId: 'codex', state: 'failed', executionId: 'codex', error: 'backend_failure' }) })
    script.emit({ type: 'delivery', delivery: delivery('mcode', { memberId: 'mcode', state: 'replied', executionId: 'mcode', replyMessageId: 'final' }) })
    script.emit({ type: 'message', message: message('final', 2, { from: from('mcode', 'mini', 'Mini', ''), text: 'Done', source: source('mcode', 'mcode') }) })
  })
  assert.match(ui.receipt('kimi').textContent ?? '', /已取消/)
  assert.match(ui.receipt('codex').textContent ?? '', /失败/)
  assert.deepEqual(ui.messages(), ['msg-1', 'final'])
  assert.doesNotMatch(ui.page.container.textContent ?? '', /incomplete output|late chunk/)
  assert.equal(script.sent.length, 0)
})

test('MiniMax ACP shows a live draft, its model and sign-in or session errors on the affected receipt', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const mini = member('m1', { handle: 'mini', name: 'Mini', adapter: { kind: 'mcode', transport: 'acp' },
    modelInfo: { model: 'MiniMax-Mock', reasoningEffort: null, source: 'reported' } })
  const active = delivery('mini', { memberId: mini.id, handle: 'mini', state: 'running', executionId: 'acp' })
  await run(() => {
    script.emit({ type: 'member', member: mini })
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: active })
    script.emit({ type: 'delta', deliveryId: active.id, executionId: 'acp', text: 'progress' })
  })
  assert.deepEqual(ui.drafts(), ['progress'])
  assert.deepEqual(ui.draftTags(), ['MiniMax-Mock'])
  for (const [error, hint] of [['authentication_required', '需要登录'], ['resume_failed', '无法恢复原会话'], ['unavailable', '无法连接'],
    ['unsupported', '模型 ID'], ['input_too_large', '任务未发送'],
    ['tool_permission_denied', '工具请求未获批准'], ['tool_approval_unavailable', '未能生成审批卡'],
    ['empty_response', '没有返回正文']] as const) {
    await run(() => script.emit({ type: 'delivery', delivery: { ...active, state: 'failed', error } }))
    assert.ok(ui.receipt(active.id).textContent?.includes(hint))
    assert.equal(ui.receipt(active.id).title, error)
    assert.deepEqual(ui.drafts(), [])
  }
  assert.deepEqual(ui.messages(), ['msg-1'])
  assert.equal(script.sent.length, 0)
})

test('recovery shows a side-effect warning and a changed member invalidates an open reset confirmation', async t => {
  const script = scripted()
  const controls = recordingControls(['retry','reset'])
  const ui = await open(script, controls.controls)
  t.after(() => ui.page.unmount())
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('recovered', {
      state: 'failed', error: 'interrupted', executionId: 'original',
      control: { revision: 4, phase: 'interrupted', retryWarning: 'check-side-effects', allowedActions: ['retry'] },
    }) })
    script.emit({ type: 'delivery', delivery: delivery('retired', {
      state: 'failed', error: 'backend_failure', control: { revision: 2, phase: 'failed', allowedActions: [] },
    }) })
  })
  assert.equal(ui.receipt('retired').querySelector('button'), null)
  await click(ui.receipt('recovered').querySelector('[data-action=retry]')!)
  assert.equal(controls.calls.length, 0)
  await click(ui.receipt('recovered').querySelector('[data-action=confirm-retry]')!)
  assert.equal(controls.calls.length, 1)
  assert.equal((controls.calls[0]!.input as { expectedRevision: number }).expectedRevision, 4)
  await click(ui.chip('m1').querySelector('[data-action=reset]')!)
  assert.ok(ui.chip('m1').querySelector('[data-action=confirm-reset]'))
  await run(() => script.emit({ type: 'member', member: member('m1', {
    control: { revision: 2, queued: 1, allowedActions: ['reset'], inProgress: null, interruptedTaskId: null },
  }) }))
  assert.equal(ui.chip('m1').querySelector('[data-action=confirm-reset]'), null)
})

test('the member chip only reports a confirmed or unavailable Web import on the matching ACP member', async t => {
  const script = scripted()
  const ui = await open(script)
  t.after(() => ui.page.unmount())
  const k = member('m1', { adapter: { kind: 'kimi', transport: 'acp' } })
  const badge = () => ui.page.container.querySelector<HTMLElement>('[data-member=m1] [data-kimi-web]')
  await run(() => script.emit({ type: 'member', member: k }))
  assert(!badge())
  await run(() => script.emit({ type: 'member', member: { ...k, kimiWebShared: true } }))
  assert.equal(badge()?.textContent, 'Kimi Web')
  await run(() => script.emit({ type: 'member', member: { ...k, kimiWebShared: false } }))
  assert.match(badge()?.textContent ?? '', /Web 未确认/)
  await run(() => script.emit({ type: 'member', member: { ...k, adapter: {kind: 'kimi',transport: 'cli'}, kimiWebShared: true } }))
  assert(!badge())
})
