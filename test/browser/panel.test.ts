/** F3.1: one panel, two protocols. Mounted through the published client entry. */
import { allByText, byText, click, createPage, loadClient, React, run, setValue, typeInto } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockRoomHost } from '../../contracts/room-ui/mock.js'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'
import { createStaticDirectory, defaultSources } from '../../browser/src/host/sources.js'
import type { PanelSources, RoomHostV1, RoomHostV2 } from '../../browser/src/types.js'

type MockV1 = RoomHostV1 & { advance(): boolean }
type MockV2 = RoomHostV2 & { roomId: string; advance(): boolean; inspect(): unknown[] }

/** Count live subscriptions and captures; a released panel must leave none. */
/** Count live subscriptions; a released panel must leave none. */
function instrument<T extends object>(host: T): { host: T; active(): number } {
  // The two protocols have different event types; the wrapper only counts calls.
  type Loose = (room: string, onEvent: (event: any) => void, onConnection: (connected: boolean) => void) => () => void
  const source = host as { subscribe: Loose }
  const subscribe = source.subscribe.bind(source)
  let active = 0
  source.subscribe = (room, onEvent, onConnection) => {
    active += 1
    const off = subscribe(room, onEvent, onConnection)
    return () => {
      active -= 1
      off()
    }
  }
  return { host, active: () => active }
}

async function mount(sources: PanelSources) {
  const registration = await loadClient()
  const plugin = registration.factory(id => {
    if (id === 'react') return React
    throw new Error('unexpected dependency ' + id)
  })
  const entries: Array<{ name: string; id?: string; key?: string; label?: () => string; component: unknown }> = []
  const slots = {
    inject(_name: string, mountSlot: () => () => void) {
      const dispose = mountSlot()
      return () => dispose()
    },
    register(options: { name: string; id?: string; key?: string; label?: () => string }, component: unknown) {
      const entry = { ...options, component }
      entries.push(entry)
      return () => { entries.splice(entries.indexOf(entry), 1) }
    },
  }
  const dispose = plugin.apply({ slots })
  const main = entries.find(entry => entry.name === 'main')
  if (main === undefined) throw new Error('main slot was not registered')
  const page = createPage()
  await page.render(React.createElement(main.component as React.FunctionComponent<{ sources: PanelSources }>, { sources }))
  return { page, entries, dispose, label: entries.find(entry => entry.name === 'sidebar.panellist')?.label }
}

test('v1 rooms: create, add a member, send text and read receipts without network access', async () => {
  const { host, active } = instrument(createMockRoomHost({ empty: true }) as MockV1)
  const { page, dispose, entries } = await mount(defaultSources(host))
  try {
    assert.equal(byText(page.container, '还没有房间').className, 'sqr-empty')
    assert.equal(page.intervals(), 0, 'an empty room list polls nothing')

    await click(byText(page.container, '＋ 新建房间'))
    await setValue(page.container.querySelector('.sqr-create input')!, '发布评审')
    await click(byText(page.container, '创建'))
    assert.equal(page.container.querySelector('.sqr-title')?.textContent, '发布评审')
    assert.equal(allByText(page.container, '还没有成员').length, 1)

    await click(byText(page.container, '＋ 添加成员'))
    await setValue(page.container.querySelector('.sqr-add input')!, 'Kimi')
    await setValue(page.container.querySelectorAll('.sqr-add select')[0]!, 'kimi')
    await setValue(page.container.querySelectorAll('.sqr-add select')[1]!, 'acp')
    await click(byText(page.container, '加入房间'))
    assert.equal(page.container.querySelectorAll('.sqr-chip').length, 1)
    assert.equal(page.container.querySelector('.sqr-chip-name')?.textContent?.includes('@kimi'), true)

    await setValue(page.container.querySelector('.sqr-composer textarea')!, '@kimi hello')
    await click(page.container.querySelector('.sqr-composer .sqr-button')!)
    assert.equal(page.container.querySelector('.sqr-mine .sqr-message-text')?.textContent, '@kimi hello')
    assert.equal(page.container.querySelector('.sqr-receipt')?.textContent, '@kimi 已受理')
    assert.equal(page.intervals(), 1, 'one poller while a v1 room is open')

    await run(() => { while ((host as MockV1).advance()) { /* play every frame */ } })
    assert.equal(page.container.querySelector('.sqr-receipt')?.textContent, '@kimi 已回复')
    const reply = page.container.querySelectorAll('.sqr-message')[1]
    assert.equal(reply?.querySelector('.sqr-message-text')?.textContent, 'Kimi completed the review.')
    assert.equal(reply?.querySelector('.sqr-model')?.textContent, 'demo-kimi')
    assert.equal(page.container.querySelector('.sqr-stream'), null, 'no draft remains after the reply')
    assert.equal(page.network(), 0)
  } finally {
    await page.unmount()
    dispose()
  }
  assert.equal(active(), 0, 'subscriptions are released on unmount')
  assert.equal(page.intervals(), 0, 'polling is released on unmount')
  assert.equal(page.listeners(), 0, 'window listeners are balanced')
  assert.equal(entries.length, 0, 'slots are released')
  assert.equal(page.network(), 0)
})

test('v2 rooms: explicit segments reach the declared room and never fall back to v1', async () => {
  const v2 = createMockRoomHostV2({ reply: scriptedReply }) as MockV2
  const v1 = createMockRoomHost({ empty: true }) as MockV1
  const sent: unknown[] = []
  const fallback: unknown[] = []
  const say = v2.say.bind(v2)
  v2.say = async input => {
    sent.push(structuredClone(input))
    return say(input)
  }
  const sayV1 = v1.say.bind(v1)
  v1.say = async input => {
    fallback.push(structuredClone(input))
    return sayV1(input)
  }
  const { host, active } = instrument(v2)
  const { page } = await mount({
    directory: createStaticDirectory([{ id: v2.roomId, name: 'Compiler', protocol: 2 }]),
    admin: v1,
    stream: { v1, v2: host },
  })
  try {
    assert.equal(page.container.querySelector('.sqr-title')?.textContent, 'Compiler')
    assert.equal(page.container.querySelector('.sqr-badge')?.textContent, '聚合')
    assert.equal(allByText(page.container, '＋ 添加成员').length, 0, 'v2 declares no member management')
    assert.equal(allByText(page.container, '删除房间').length, 0, 'v2 declares no room removal')
    assert.equal(page.container.querySelectorAll('.sqr-chip').length, 3)
    assert.equal(page.intervals(), 0, 'v2 uses its cursor instead of polling')

    const editor = page.container.querySelector<HTMLElement>('.sqr-editor')!
    const pick = (handle: string): Promise<void> => {
      const chip = Array.from(page.container.querySelectorAll<HTMLElement>('.sqr-chip-name'))
        .find(element => element.textContent?.includes('@' + handle))
      if (chip === undefined) throw new Error('no chip for ' + handle)
      return click(chip)
    }
    await typeInto(editor, '这句忽略')
    await pick('kimi')
    await pick('codex')
    await typeInto(editor, '查日志')
    assert.equal(page.container.querySelector('.sqr-hint')?.textContent, '首个收件人之前的文字不会发送。')
    await pick('codex')
    await typeInto(editor, '补测试')
    assert.deepEqual(Array.from(editor.querySelectorAll('.sqr-token')).map(token => token.textContent),
      ['@kimi', '@codex', '@codex'])

    await click(page.container.querySelector('.sqr-composer .sqr-button')!)
    assert.deepEqual(sent, [{ room: 'room-1', segments: [{ to: ['m1', 'm2'], text: '查日志' }, { to: ['m2'], text: '补测试' }] }])
    assert.deepEqual(fallback, [], 'v2 never resends through v1')
    assert.equal(editor.childNodes.length, 0, 'the editor is empty after a committed send')
    assert.equal(page.container.querySelector('.sqr-hint')?.textContent?.includes('点击成员名'), true)
    assert.equal(page.container.querySelector('.sqr-mine .sqr-message-text')?.textContent?.includes('查日志'), true)

    await run(() => { while (v2.advance()) { /* play every frame */ } })
    const receipts = Array.from(page.container.querySelectorAll('.sqr-receipt')).map(node => node.textContent)
    assert.deepEqual(receipts, ['@kimi 已回复', '@codex 已回复', '@codex 已回复'])
    assert.equal(page.container.querySelectorAll('.sqr-mine .sqr-receipt').length, 3)
    assert.equal(page.network(), 0)
  } finally {
    await page.unmount()
  }
  assert.equal(active(), 0)
  assert.equal(page.intervals(), 0)
  assert.equal(page.listeners(), 0)
})
