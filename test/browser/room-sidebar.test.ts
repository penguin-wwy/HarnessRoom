import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultSources } from '../../browser/src/host/sources.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { byText, click, run, setValue, typeInto } from './harness.js'
import { mount } from './mount.js'

const key = 'dsh.harness-room.sidebar.collapsed'

function controls(root: HTMLElement) {
  const sidebar = root.querySelector<HTMLElement>('.sqr-sidebar')!
  const action = (name: string) => root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')!
  const toggle = () => root.querySelector<HTMLButtonElement>('.sqr-sidebar-toggle')!
  const check = (collapsed: boolean) => {
    assert.equal(root.querySelectorAll('.sqr-sidebar-toggle').length, 1)
    assert.equal(sidebar.hidden, collapsed)
    assert.equal(window.getComputedStyle(sidebar).display === 'none', collapsed)
    assert.equal(sidebar.contains(toggle()), !collapsed)
    assert.equal(toggle().getAttribute('aria-expanded'), String(!collapsed))
    assert.equal(toggle().getAttribute('aria-controls'), sidebar.id)
    assert.equal(toggle().getAttribute('aria-label'), collapsed ? '展开房间管理栏' : '收起房间管理栏')
  }
  return { sidebar, toggle, check, action }
}

test('collapsing the room sidebar preserves the live feed, both drafts and keyboard focus', async t => {
  const host = createMockPanelHost()
  const subscribe = host.subscribe.bind(host)
  let opened = 0
  host.subscribe = (...args) => { opened++; return subscribe(...args) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  t.after(() => window.localStorage.removeItem(key))
  const root = page.container
  const { check, toggle, sidebar, action } = controls(root)
  check(false)
  const editor = root.querySelector<HTMLElement>('.sqr-editor')!
  const list = root.querySelector<HTMLElement>('.sqr-messages')!
  const selected = sidebar.querySelector('.sqr-room-active')
  await typeInto(editor, 'draft message')
  await click(byText(sidebar, '＋ 新建房间'))
  const name = sidebar.querySelector<HTMLInputElement>('.sqr-create input')!
  await setValue(name, 'draft room')
  await run(() => toggle().focus())
  for (const collapsed of [true, false, true, false]) {
    await click(toggle())
    check(collapsed)
    assert.equal(document.activeElement, toggle())
    assert.equal(root.querySelector('.sqr-editor'), editor)
    assert.equal(editor.textContent, 'draft message')
    assert.equal(root.querySelector('.sqr-messages'), list)
    assert.equal(sidebar.querySelector('.sqr-room-active'), selected)
    assert.equal(sidebar.querySelector('.sqr-create input'), name)
    assert.equal(name.value, 'draft room')
  }
  assert.equal(opened, 1)
  await click(action('environment'))
  assert.ok(sidebar.querySelector('dialog[open]'))
  await click(action('environment-close'))
})

test('history, archives and an empty directory always offer a way to reopen the room sidebar', async t => {
  window.localStorage.setItem(key, 'true')
  t.after(() => window.localStorage.removeItem(key))
  const { page } = await mount(defaultSources(createMockPanelHost({ empty: true })))
  t.after(() => page.unmount())
  const { check, toggle, action, sidebar } = controls(page.container)
  check(true)
  assert.ok(page.container.querySelector('.sqr-center'))
  await click(toggle())
  check(false)
  await click(action('archives'))
  await click(toggle())
  check(true)
  assert.ok(toggle().closest('.sqr-history'))
  await click(action('history-back'))
  check(true)
  await click(toggle())
  await click(byText(sidebar, '＋ 新建房间'))
  await setValue(sidebar.querySelector('.sqr-create input')!, 'First')
  await click(sidebar.querySelector('.sqr-create .sqr-button')!)
  await click(toggle())
  await click(action('room-history'))
  check(true)
  assert.ok(toggle().closest('.sqr-history'))
  await click(toggle())
  check(false)
  assert.ok(page.container.querySelector('.sqr-history'))
  assert.equal(window.localStorage.getItem(key), 'false')
})

test('the room sidebar works even when browser storage is blocked', async t => {
  const storage = Object.getOwnPropertyDescriptor(window, 'localStorage')!
  Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('disabled') } })
  t.after(() => { Object.defineProperty(window, 'localStorage', storage) })
  const { page } = await mount(defaultSources(createMockPanelHost()))
  t.after(() => page.unmount())
  const { check, toggle } = controls(page.container)
  check(false)
  await click(toggle())
  check(true)
  await click(toggle())
  check(false)
})
