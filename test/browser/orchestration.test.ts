import test from 'node:test'
import assert from 'node:assert/strict'
import { mount } from './mount.js'
import { click, keyDown, run, setValue, typeInto } from './harness.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { mockOrchestration, withOrchestration } from '../../contracts/room-ui/mock-orchestration.js'
import { applyEvent, applySnapshot, emptyFeed } from '../../browser/src/state/merge.js'
import type { CoordinatorInput, OrchestrationCommand, RoomEvent } from '../../contracts/room-ui/v2.js'
import { delivery } from './fakes.js'

function ui(root: HTMLElement) {
  return {
    action(name: string) { return root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')! },
    field(name: string) { return root.querySelector<HTMLSelectElement>('[data-field="' + name + '"]')! },
    editor: root.querySelector<HTMLElement>('[contenteditable="true"]')!,
  }
}

test('S15. unsupported or independent rooms do not expose coordination or forward bare drafts', async t => {
  const host = createMockPanelHost()
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  assert.equal(ui(page.container).action('toggle-plans'), null)
  const other = withOrchestration(createMockPanelHost({ empty: true }), 'fixing')
  await other.createRoom({ name: 'separate', contextMode: 'direct' })
  const { page: next } = await mount(defaultSources(other))
  t.after(() => next.unmount())
  const view = ui(next.container)
  assert.equal(view.action('toggle-plans'), null)
  await typeInto(view.editor, 'hello')
  const send = next.container.querySelector<HTMLButtonElement>('.sqr-send-actions button')!
  assert.equal(send.disabled, true)
})

test('S16. a manager chooses a persistent model, asks without addressing and disables explicitly', async t => {
  const host = withOrchestration(createMockPanelHost(), 'rules')
  const changes: OrchestrationCommand[] = []
  const commands = host.orchestrate!
  host.orchestrate = msg => { changes.push(msg); return commands(msg) }
  const questions: CoordinatorInput[] = []
  const ask = host.askCoordinator!
  host.askCoordinator = msg => { questions.push(msg); return ask(msg) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const view = ui(page.container)
  await click(view.action('toggle-plans'))
  assert.equal(view.field('coord-backend').options.length, 5)
  assert.equal(view.field('coord-backend').value, 'codex')
  const approval = view.field('coord-approval')
  assert.deepEqual(Array.from(approval.options).map(option => option.value), ['auto', 'review', 'strict'])
  assert.equal(approval.value, 'review')
  await setValue(approval, 'auto')
  assert.match(page.container.textContent!, /跳过计划校验/)
  await setValue(approval, 'strict')
  await setValue(view.field('coord-name'), '  排期员  ')
  await setValue(view.field('model'), 'gpt-6.3-astra')
  await setValue(view.field('effort'), 'high')
  await click(view.action('save-coordinator'))
  assert.equal(changes[0]!.action, 'configure')
  if (changes[0]!.action === 'configure') {
    assert.equal(changes[0]!.config.kind, 'codex')
    assert.equal(changes[0]!.config.name, '排期员')
    assert.equal(changes[0]!.config.planApproval, 'strict')
    assert.equal(changes[0]!.config.model, 'gpt-6.3-astra')
    assert.equal(changes[0]!.config.reasoningEffort, 'high')
  }
  assert.match(view.action('show-plans').textContent!, /排期员 · Codex App Server/)
  await click(view.action('close-plans'))
  await typeInto(view.editor, '当前进度如何？')
  await keyDown(view.editor, 'Enter')
  assert.equal(questions[0]?.text, '当前进度如何？')
  assert.equal(view.editor.textContent, '')
  await typeInto(view.editor, '@missing')
  await keyDown(view.editor, 'Enter')
  assert.equal(questions.length, 1)
  await click(view.action('toggle-plans'))
  await click(view.action('tab-settings'))
  assert.equal(view.field('coord-name').value, '排期员')
  await click(view.action('disable-coordinator'))
  assert.equal(changes.length, 1)
  await click(view.action('confirm-disable'))
  assert.equal(changes[1]?.action, 'disable')
  assert.equal(page.network(), 0)
})

test('copying a member selection preserves the coordinator name and clearing it restores the localized label', async t => {
  const host = withOrchestration(createMockPanelHost(), 'rules')
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const view = ui(page.container)
  await click(view.action('toggle-plans'))
  assert.equal(view.field('coord-name').getAttribute('placeholder'), '管理员')
  await setValue(view.field('coord-name'), '项目协调')
  await setValue(view.field('coord-copy'), view.field('coord-copy').options[1]!.value)
  assert.equal(view.field('coord-name').value, '项目协调')
  await click(view.action('save-coordinator'))
  assert.match(view.action('show-plans').textContent!, /项目协调/)
  await click(view.action('tab-settings'))
  await setValue(view.field('coord-name'), '  ')
  await click(view.action('save-coordinator'))
  assert.equal((await host.getState('room-1')).orchestration?.config?.name, undefined)
  assert.match(view.action('show-plans').textContent!, /^管理员 · /)
  assert.match(view.editor.dataset.placeholder!, /询问管理员/)
})

test('S16. issue a single versioned control for each pause, resume and confirmed cancel', async t => {
  const host = withOrchestration(createMockPanelHost(), 'inserted')
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const view = ui(page.container)
  await click(view.action('show-plans'))
  assert.equal(page.container.querySelectorAll('.sqr-plan-step').length, 4)
  assert.match(page.container.textContent!, /执行回归测试/)
  assert.match(page.container.textContent!, /版本 2/)
  await click(view.action('plan-pause'))
  assert.match(page.container.textContent!, /已暂停/)
  await click(view.action('plan-resume'))
  await click(view.action('plan-cancel'))
  assert.ok(view.action('plan-pause') === null)
  await click(view.action('confirm-plan-cancel'))
  assert.match(page.container.textContent!, /已取消/)
})

test('S16. a choice and a free answer carry a question reference, while stale clicks are inert', async t => {
  for (const typed of [false, true]) {
    const host = withOrchestration(createMockPanelHost(), 'question')
    const sent: CoordinatorInput[] = []
    const ask = host.askCoordinator!
    host.askCoordinator = msg => { sent.push(msg); return ask(msg) }
    const { page } = await mount(defaultSources(host))
    t.after(() => page.unmount())
    const view = ui(page.container)
    await click(view.action('show-plans'))
    if (typed) {
      await setValue(page.container.querySelector('.sqr-plan-answer input')!, '只修复第一项')
      await click(page.container.querySelector('.sqr-plan-answer button')!)
    } else {
      const option = view.action('coord-option')
      await run(() => { option.click(); option.click() })
    }
    assert.equal(sent.length, 1)
    assert.equal(sent[0]?.questionId, 'Q2')
    assert.equal(sent[0]?.text, typed ? '只修复第一项' : '再修一轮')
    assert.ok(!page.container.querySelector('.sqr-plan-question'))
  }
})

test('a pending amendment announces missing recipients and submits only the single chosen control', async t => {
  for (const action of ['approve', 'reject'] as const) {
    const host = withOrchestration(createMockPanelHost(), 'approval')
    const commands: OrchestrationCommand[] = []
    const apply = host.orchestrate!
    host.orchestrate = input => { commands.push(input); return apply(input) }
    host.askCoordinator = async () => { throw new Error('unexpected model request') }
    const { page } = await mount(defaultSources(host))
    t.after(() => page.unmount())
    const panel = ui(page.container)
    assert.match(panel.action('show-plans').textContent!, /计划待审批/)
    assert.match(panel.action('review-plan').textContent!, /未获派任务 @kimi/)
    await click(panel.action('review-plan'))
    const card = page.container.querySelector('.sqr-plan-review')!
    assert.match(card.textContent!, /计划变更待审批/)
    assert.match(card.textContent!, /原计划 · v1/)
    assert.match(card.textContent!, /#1 串行 · 从 #3 到末尾/)
    assert.match(card.textContent!, /@kimi 复审本次修复/)
    assert.match(card.textContent!, /@tester 执行回归测试/)
    const button = panel.action('coord-' + action)
    await run(() => { button.click(); button.click() })
    assert.equal(commands.length, 1)
    assert.ok(commands[0]?.requestId)
    assert.deepEqual({ ...commands[0] }, {
      action, coordinationId: 'Q2', room: 'room-1', expectedRevision: 3,
      streamId: 'stream-room-1', requestId: commands[0].requestId
    })
    assert.equal(page.container.querySelector('.sqr-plan-review'), null)
    assert.match(page.container.textContent!, action === 'approve' ? /已更新计划/ : /已拒绝/)
  }
})

test('the feed ignores stale coordination views and previews of a retired request', async () => {
  const host = withOrchestration(createMockPanelHost(), 'inserted')
  const snapshot = await host.getState('room-1')
  const state = applySnapshot(emptyFeed(), snapshot)
  const frame = { version: 2 as const, roomId: snapshot.room.id, cursor: state.cursor + 1 }
  const stale = applyEvent(state, { ...frame, type: 'orchestration', orchestration: mockOrchestration('rules') })
  assert.equal(stale.orchestration?.enabled, true)
  const next = applyEvent(stale, { ...frame, type: 'coordination-preview', requestId: 'Q1', text: 'late' })
  assert.equal(next.orchestration?.preview, undefined)
})

test('an open plan follows the handoff even if review starts before the refreshed snapshot arrives', async t => {
  const host = withOrchestration(createMockPanelHost(), 'fixing')
  const base = await host.getState('room-1')
  const initial = mockOrchestration('fixing')
  const first = initial.plans[0]!.nodes[1]!
  first.state = 'queued'
  first.task = { taskId: 'T1', executionId: null, phase: 'queued' }
  const frame = { version: 2 as const, roomId: base.room.id, streamId: base.streamId }
  const done = delivery('T1', { state: 'replied', outcome: 'completed', executionId: 'E1' })
  const waiting = delivery('T2', { memberId: 'm2', handle: 'review' })
  const running = { ...waiting, state: 'running' as const, executionId: 'E2' }
  let receive!: (event: RoomEvent) => void
  host.subscribe = (_room, onEvent, online) => {
    receive = onEvent
    online(true)
    return () => {}
  }
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let reads = 0
  host.getState = async () => {
    if (++reads === 1) return { ...base, cursor: 10, orchestration: initial, deliveries: [delivery('T1')] }
    await gate
    return { ...base, cursor: 14, orchestration: mockOrchestration('review'), deliveries: [done, waiting] }
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  await click(ui(page.container).action('show-plans'))
  const step = (id: string) => page.container.querySelector<HTMLElement>('[data-node="' + id + '"]')!
  assert.equal(step('N2').dataset.phase, 'queued')
  assert.equal(step('N3').dataset.phase, 'pending')
  await run(() => {
    receive({ ...frame, cursor: 11, type: 'delivery', delivery: delivery('T1', { state: 'running', executionId: 'E1' }) })
    receive({ ...frame, cursor: 12, type: 'delivery', delivery: done })
    receive({ ...frame, cursor: 13, type: 'delivery', delivery: waiting })
    receive({ ...frame, cursor: 14, type: 'invalidate', reason: 'actions' })
  })
  assert.equal(reads, 2)
  const beforeRefresh = step('N2').dataset.phase
  await run(() => {
    receive({ ...frame, cursor: 15, type: 'delivery', delivery: running })
    receive({ ...frame, cursor: 16, type: 'delta', deliveryId: 'T2', executionId: 'E2', text: 'progress' })
  })
  await run(release)
  assert.deepEqual([step('N2').dataset.phase, step('N3').dataset.phase], ['completed', 'running'])
  assert.equal(beforeRefresh, 'completed')
  assert.match(step('N3').textContent!, /Execution E2/)
  assert.equal(reads, 2, 'the concurrent updates were replayed without another request')
  const completed = mockOrchestration('question')
  await run(() => {
    receive({ ...frame, cursor: 17, type: 'delivery', delivery: { ...running, state: 'replied', outcome: 'completed' } })
    receive({ ...frame, cursor: 18, type: 'orchestration', orchestration: completed })
  })
  assert.equal(step('N1').dataset.phase, 'completed')
  assert.equal(step('N3').dataset.phase, 'completed')
  assert.equal(ui(page.container).action('plan-pause'), null)
})

test('a reply cannot turn a refused, truncated or undecided task into a successful step', async t => {
  const host = withOrchestration(createMockPanelHost(), 'fixing')
  const base = await host.getState('room-1')
  const orchestration = mockOrchestration('fixing')
  const plan = orchestration.plans[0]!
  const call = plan.nodes[1]!
  plan.nodes = [
    { ...call, id: 'refused', task: { taskId: 'R', executionId: 'ER', phase: 'running' } },
    { ...call, id: 'truncated', task: { taskId: 'T', executionId: 'ET', phase: 'running' } },
    { ...call, id: 'test', slot: 'if', state: 'blocked', reason: 'judgment-missing',
      task: { taskId: 'J', executionId: 'EJ', phase: 'completed' } },
    { ...call, id: 'next', state: 'pending', task: undefined },
  ]
  host.getState = async () => ({ ...base, orchestration, deliveries: [
    delivery('R', { state: 'replied', outcome: 'refused', executionId: 'ER' }),
    delivery('T', { state: 'replied', outcome: 'truncated', executionId: 'ET' }),
    delivery('J', { state: 'replied', outcome: 'completed', executionId: 'EJ' }),
  ] })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  await click(ui(page.container).action('show-plans'))
  const phases = Array.from(page.container.querySelectorAll<HTMLElement>('.sqr-plan-step'), el => el.dataset.phase)
  assert.deepEqual(phases, ['blocked', 'blocked', 'blocked', 'pending'])
})
