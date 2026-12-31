import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import { click, keyDown, run } from './harness.js'
import { mount } from './mount.js'
import { delivery, message, scripted, type ScriptedV2 } from './fakes.js'

const reply = (id: string, seq: number, parent: string, handle: string, text: string) => message(id, seq, {
  text, from: { kind: 'member', id: handle, name: handle, handle, role: '' },
  source: { messageId: parent, taskId: id, executionId: 'e', groupId: 'g', segmentIds: [], returnAudienceIds: [] },
})

async function open(t: TestContext, script: ScriptedV2) {
  const { page } = await mount({
    directory: createStaticDirectory([{ id: script.roomId, name: 'Room', protocol: 2, contextMode: 'group' }]),
    stream: script.host,
  })
  t.after(() => page.unmount())
  const root = page.container
  const list = root.querySelector<HTMLElement>('.sqr-messages')!
  const marks = () => Array.from(root.querySelectorAll<HTMLButtonElement>('.sqr-nav-mark'))
  const tooltip = () => root.querySelector<HTMLElement>('.sqr-nav-preview')
  const bottom = () => root.querySelector<HTMLButtonElement>('.sqr-to-bottom')
  // Give jsdom the clamped scroll range and row geometry a browser normally supplies.
  let height = 1200
  let top = 900
  Object.defineProperties(list, {
    clientHeight: { value: 300 },
    scrollHeight: { get: () => height },
    scrollTop: { get: () => top, set: (value: number) => { top = Math.min(height - 300, Math.max(0, value)) } },
  })
  const positions = (offsets: number[]) => root.querySelectorAll('.sqr-mine').forEach((row, index) => {
    Object.defineProperty(row, 'offsetTop', { value: offsets[index], configurable: true })
  })
  const scroll = (value: number) => run(() => {
    list.scrollTop = value
    list.dispatchEvent(new window.Event('scroll'))
  })
  return { root, list, marks, tooltip, bottom, positions, scroll, resize: (value: number) => { height = value },
    active: () => marks().findIndex(mark => mark.getAttribute('aria-current') === 'true') }
}

test('only user messages get marks, with literal prompts and linked replies even when work overlaps', async t => {
  const script = scripted()
  script.messages.push(
    message('first', 1, { text: 'Check\n<img src=x>' }),
    message('notice', 2, { kind: 'system', from: { kind: 'system' } }),
    message('second', 3, { text: 'Next question' }),
    reply('a', 4, 'second', 'dev', 'Second answer'),
    reply('b', 5, 'first', 'review', 'Late answer'),
    reply('c', 6, 'first', 'qa', 'Tests passed'),
    message('plan', 7, { coordinator: true, from: { kind: 'system' } }),
  )
  script.deliveries.push(delivery('draft', { state: 'running', partial: 'Partial answer' }))
  const { root, marks, tooltip } = await open(t, script)
  assert.equal(marks().length, 2)
  assert.equal(root.querySelector('nav')?.getAttribute('aria-label'), '用户消息导航')
  const first = marks()[0]!
  await run(() => first.dispatchEvent(new window.MouseEvent('pointerover', { bubbles: true })))
  assert.equal(first.getAttribute('aria-describedby'), tooltip()!.id)
  assert.equal(tooltip()!.querySelector('strong')?.textContent, 'Check <img src=x>')
  assert.equal(tooltip()!.querySelector('img'), null)
  assert.match(tooltip()!.textContent!, /@review · Late answer\n@qa · Tests passed/)
  assert.doesNotMatch(tooltip()!.textContent!, /Second answer|Partial answer|notice/)
  await run(() => first.dispatchEvent(new window.MouseEvent('pointerout', { bubbles: true })))
  assert.equal(tooltip(), null)
  await run(() => first.focus())
  await keyDown(first, 'ArrowDown')
  assert.equal(document.activeElement, marks()[1])
  assert.match(tooltip()!.textContent!, /Next question.*Second answer/)
  await keyDown(marks()[1]!, 'Escape')
  assert.equal(tooltip(), null)
  await keyDown(marks()[1]!, 'Home')
  assert.equal(document.activeElement, first)
  assert.equal(script.sent.length, 0)
})

test('jumping pauses streaming follow, tracks the reading position and resumes at the latest message', async t => {
  const script = scripted()
  script.messages.push(message('msg-1', 1), message('msg-2', 2), message('msg-3', 3))
  script.deliveries.push(delivery('task', { executionId: 'e', state: 'running', partial: 'Draft' }))
  const ui = await open(t, script)
  ui.positions([14, 410, 770])
  assert.equal(ui.bottom(), null)
  await click(ui.marks()[1]!)
  assert.equal(ui.list.scrollTop, 386)
  assert.equal(ui.active(), 1)
  assert.equal(ui.bottom()?.getAttribute('aria-label'), '回到底部')
  ui.resize(1650)
  await run(() => script.emit({ type: 'delta', deliveryId: 'task', executionId: 'e', text: ' continued' }))
  assert.equal(ui.list.scrollTop, 386)
  await ui.scroll(120)
  assert.equal(ui.active(), 0)
  await ui.scroll(720)
  assert.equal(ui.active(), 2)
  await click(ui.bottom()!)
  assert.equal(ui.list.scrollTop, 1350)
  assert.equal(ui.bottom(), null)
  ui.resize(1880)
  await run(() => script.emit({ type: 'message', message: message('msg-4', 4) }))
  assert.equal(ui.list.scrollTop, 1580)
  assert.equal(ui.active(), 3)
  assert.equal(ui.marks().length, 4)
  ui.positions([14, 410, 1610, 1740])
  await click(ui.marks()[2]!)
  await ui.scroll(1580)
  assert.equal(ui.active(), 2, 'two short turns near the end share the same scroll position')
  assert.equal(ui.bottom(), null)
})

test('a single long reply still offers a bottom button and resizes follow only at the bottom', async t => {
  const script = scripted()
  script.messages.push(message('only', 1), reply('r', 2, 'only', 'qa', 'Answer'))
  let notify!: () => void
  const observed = new Set<Element>()
  const previous = window.ResizeObserver
  window.ResizeObserver = class {
    constructor(callback: () => void) { notify = callback }
    observe(target: Element) { observed.add(target) }
    disconnect() { observed.clear() }
  } as unknown as typeof ResizeObserver
  t.after(() => { window.ResizeObserver = previous })
  const ui = await open(t, script)
  assert.equal(ui.marks().length, 0)
  assert(observed.has(ui.list))
  assert(observed.has(ui.root.querySelector('.sqr-message-flow')!))
  let width = 800
  let replyTop = 120
  Object.defineProperty(ui.list, 'clientWidth', { get: () => width })
  Object.defineProperties(ui.root.querySelector('[data-message="r"]')!, {
    offsetTop: { get: () => replyTop },
    offsetHeight: { value: 1000 },
  })
  ui.resize(1400)
  await run(notify)
  assert.equal(ui.list.scrollTop, 1100)
  await ui.scroll(200)
  ui.resize(1800)
  await run(notify)
  assert.equal(ui.list.scrollTop, 200)
  width = 440
  replyTop = 260
  await run(notify)
  assert.equal(ui.list.scrollTop, 340, 'rewrapping the prompt keeps the same offset inside the reply')
  width = 800
  replyTop = 120
  await run(notify)
  assert.equal(ui.list.scrollTop, 200)
  await click(ui.bottom()!)
  assert.equal(ui.list.scrollTop, 1500)
  assert.equal(ui.bottom(), null)
  width = 440
  ui.resize(2100)
  await ui.scroll(1500)
  await run(notify)
  assert.equal(ui.list.scrollTop, 1800, 'a scroll event before resize notification keeps following the latest message')
  assert.equal(ui.bottom(), null)
  t.after(() => assert.equal(observed.size, 0))
})
