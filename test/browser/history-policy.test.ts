import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { withOrchestration } from '../../contracts/room-ui/mock-orchestration.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import type { CreateRoomInput, HistoryPolicyUpdate } from '../../contracts/room-ui/v2.js'
import { byText, click, doubleClick, run, setValue } from './harness.js'
import { mount } from './mount.js'

function controls(c: HTMLElement) {
  return {
    field: (name: string) => c.querySelector<HTMLInputElement>('[data-field="history-' + name + '"]')!,
    action: (name: string) => c.querySelector<HTMLButtonElement>('[data-action="' + name + '-history-policy"]')!,
    open: () => click(byText(c, '＋ 新建房间')),
    mode: (value: string) => setValue(c.querySelector('.sqr-create select')!, value),
    name: (value: string) => setValue(c.querySelector('.sqr-create input')!, value),
    create: () => byText(c, '创建') as HTMLButtonElement,
  }
}

test('the creation form offers history limits only for full rooms and does not leak a previous selection', async t => {
  const host = createMockPanelHost({ empty: true })
  const created: CreateRoomInput[] = []
  const add = host.createRoom.bind(host)
  host.createRoom = input => { created.push(structuredClone(input)); return add(input) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.open()
  await ui.name('Full')
  assert(!ui.field('kind'))
  await ui.mode('direct')
  assert(!ui.field('kind'))
  await ui.mode('full')
  assert.equal(ui.field('kind').value, 'unlimited')
  await setValue(ui.field('kind'), 'both')
  await setValue(ui.field('messages'), '19')
  for (const value of ['', '0', '2.5', '-1', '1e6', '9007199254740992']) {
    await setValue(ui.field('characters'), value)
    assert(ui.create().disabled)
  }
  await setValue(ui.field('characters'), '8000')
  await click(ui.create())
  assert.deepEqual(created[0], { name: 'Full', contextMode: 'full', historyPolicy: { maxMessages: 19, maxCharacters: 8000 } })
  assert.match(ui.action('edit').textContent!, /19 条.*8000 字/)
  await ui.open()
  await ui.name('Group')
  await ui.mode('full')
  await setValue(ui.field('kind'), 'messages')
  await ui.mode('group')
  await click(ui.create())
  assert.deepEqual(created[1], { name: 'Group', contextMode: 'group' })
  assert(!ui.action('edit'))
})

test('an existing full room switches history limits without a send, rejects double saves and notices another page', async t => {
  const host = withOrchestration(createMockPanelHost({ empty: true }), 'rules')
  const { room } = await host.createRoom({ name: 'Full', contextMode: 'full' })
  const changes: HistoryPolicyUpdate[] = []
  const edit = host.setHistoryPolicy!.bind(host)
  host.setHistoryPolicy = arg => { changes.push(structuredClone(arg)); return edit(arg) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  assert.match(ui.action('edit').textContent!, /不截断/)
  await click(ui.action('edit'))
  await setValue(ui.field('kind'), 'messages')
  assert(!ui.field('characters'))
  await setValue(ui.field('messages'), '27')
  await doubleClick(ui.action('save'))
  assert.deepEqual(changes, [{ room: room.id, expectedRevision: 0, historyPolicy: { maxMessages: 27 } }])
  assert.equal(page.container.querySelectorAll('.sqr-limit-editor').length, 0)
  assert.match(ui.action('edit').textContent!, /27 条/)
  await click(ui.action('edit'))
  assert.equal(ui.field('messages').value, '27')
  await setValue(ui.field('kind'), 'characters')
  assert(!ui.field('messages'))
  await setValue(ui.field('characters'), '1200')
  await click(ui.action('save'))
  assert.deepEqual(changes[1]?.historyPolicy, { maxCharacters: 1200 })
  assert.match(ui.action('edit').textContent!, /1200 字/)
  await click(ui.action('edit'))
  await setValue(ui.field('kind'), 'unlimited')
  await run(() => { void edit({ room: room.id, expectedRevision: 2, historyPolicy: { maxMessages: 2 } }) })
  assert(ui.action('save').disabled)
  assert.match(page.container.textContent!, /其他窗口已更新/)
  await click(ui.action('edit'))
  await click(ui.action('edit'))
  await setValue(ui.field('kind'), 'unlimited')
  await click(ui.action('save'))
  assert.deepEqual(changes[2], { room: room.id, expectedRevision: 3, historyPolicy: {} })
  const snapshot = await host.getState(room.id)
  assert.equal(snapshot.messages.length, 0)
  assert.deepEqual(snapshot.room.historyPolicy, {})
})

test('receipts flag actual history truncation, and older hosts accept the original room payload', async t => {
  const host = createMockPanelHost({ empty: true, reply: () => ({ text: 'a long response' }) })
  const { room } = await host.createRoom({ name: 'Full', contextMode: 'full', historyPolicy: { maxCharacters: 3 } })
  const ids: string[] = []
  for (const name of ['A', 'B']) {
    const added = await host.addMember({ room: room.id, name, kind: 'dsh' })
    ids.push(added.member.id)
  }
  for (const id of ids) {
    await host.say({ room: room.id, segments: [{ to: [id], text: 'Current' }] })
    while (host.advance()) { /* drain the mock response */ }
  }
  const list = host.listRooms.bind(host)
  host.listRooms = async () => ({ ...await list(), capabilities: undefined })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  assert.equal(page.container.querySelectorAll('.sqr-history-cut').length, 1)
  assert(!ui.action('edit'))
  await ui.open()
  await ui.mode('full')
  assert(!ui.field('kind'))
  await ui.name('Legacy')
  await click(ui.create())
  assert.equal((await host.listRooms()).rooms[0]?.name, 'Legacy')
})
