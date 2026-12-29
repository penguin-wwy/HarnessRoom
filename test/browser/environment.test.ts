import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import { click, run } from './harness.js'
import { mount } from './mount.js'

test('the host check is explicit, refreshable and leaves the room open', async t => {
  const host = createMockPanelHost()
  const original = host.checkEnvironment!.bind(host)
  let checks = 0
  host.checkEnvironment = async () => { checks++; return original() }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const action = (id: string) => root.querySelector<HTMLButtonElement>('[data-action="' + id + '"]')!
  assert.equal(checks, 0)
  assert(!root.querySelector('dialog'))
  const editor = root.querySelector('.sqr-editor')
  await click(action('environment'))
  const details = root.querySelector('dialog')!
  assert.match(details.textContent!, /0.3.0-rc.3/)
  assert.match(details.textContent!, /Kimi Code.*未确认/)
  assert.match(details.textContent!, /MiniMax Code.*未找到/)
  assert.match(details.textContent!, /Antigravity CLI.*1\.6\.5/)
  assert.equal(checks, 1)
  await click(action('environment-refresh'))
  assert.equal(checks, 2)
  await click(action('environment-close'))
  assert(!root.querySelector('dialog'))
  assert.equal(root.querySelector('.sqr-editor'), editor)
  assert.equal(page.network(), 0)
})

test('closing a check ignores its late response and revocation clears visible data', async t => {
  const host = createMockPanelHost()
  const initial = await host.checkEnvironment!()
  let complete!: () => void
  let count = 0
  host.checkEnvironment = async () => {
    if (count++ === 0) return new Promise(r => { complete = () => r(initial) })
    throw Object.assign(new Error('PRIVATE_ERROR'), { code: 'forbidden' })
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const action = (id: string) => root.querySelector<HTMLButtonElement>('[data-action="' + id + '"]')!
  await click(action('environment'))
  assert(action('environment-refresh').disabled)
  await click(action('environment-close'))
  await run(complete)
  assert(!root.querySelector('dialog'))
  await click(action('environment'))
  assert(!root.querySelector('dialog,.sqr-editor,[data-action=environment]'))
  assert.doesNotMatch(root.textContent!, /Compiler|PRIVATE_ERROR|0.3.0-rc.3/)
})

test('a host without a diagnostics capability never gets probed', async t => {
  const host = createMockPanelHost()
  host.listRooms = async () => ({ version: 2, ok: true, rooms: [] })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  assert(!page.container.querySelector('[data-action=environment]'))
})

test('an occupied data directory gives a remediation without including native error details', async t => {
  const host = createMockPanelHost()
  host.listRooms = async () => { throw Object.assign(new Error('PRIVATE_PATH'), { code: 'writer-busy' }) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const text = page.container.textContent!
  assert.match(text, /关闭该宿主/)
  assert.doesNotMatch(text, /PRIVATE_PATH/)
})
