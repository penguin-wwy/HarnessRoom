import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { withOrchestration } from '../../contracts/room-ui/mock-orchestration.js'
import type { RoomCwdUpdate } from '../../contracts/room-ui/v2.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import { byText, click, doubleClick, keyDown, run, setValue } from './harness.js'
import { mount } from './mount.js'

function controls(c: HTMLElement) {
  return {
    edit: () => c.querySelector<HTMLButtonElement>('[data-action=edit-room-cwd]')!,
    save: () => c.querySelector<HTMLButtonElement>('[data-action=save-room-cwd]')!,
    path: () => c.querySelector<HTMLInputElement>('[data-field=edit-cwd]')!,
    current: () => c.querySelector('.sqr-room-cwd bdi')?.textContent,
  }
}

test('the room header edits its default once, keeps a refused draft and explains existing members stay put', async t => {
  const host = createMockPanelHost({ empty: true })
  const { room } = await host.createRoom({ name: 'Project', cwd: '/old' })
  await host.addMember({ room: room.id, name: 'docs', kind: 'dsh', cwd: '/custom' })
  await host.addMember({ room: room.id, name: 'dev', kind: 'dsh' })
  const changes: RoomCwdUpdate[] = []
  const save = host.setRoomCwd!.bind(host)
  host.setRoomCwd = async change => {
    changes.push(structuredClone(change))
    if (changes.length === 1) throw Object.assign(new Error('PRIVATE'), { code: 'workspace-unavailable' })
    return save(change)
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const c = page.container
  const ui = controls(c)
  await click(ui.edit())
  assert.equal(ui.path().value, '/old')
  assert(ui.save().disabled)
  assert.match(c.querySelector('.sqr-cwd-editor')!.textContent!, /已有成员和会话继续使用原目录/)
  assert.doesNotMatch(c.querySelector('.sqr-cwd-editor')!.textContent!, /\/custom/)
  for (const value of ['', '   ', './project']) {
    await setValue(ui.path(), value)
    assert.equal(ui.path().getAttribute('aria-invalid'), 'true')
    await keyDown(ui.path(), 'Enter')
    assert(ui.save().disabled)
  }
  assert.equal(changes.length, 0)
  await setValue(ui.path(), '/missing')
  await keyDown(ui.path(), 'Enter')
  assert.equal(ui.path().value, '/missing')
  assert.match(c.textContent!, /目录不存在/)
  assert.doesNotMatch(c.textContent!, /PRIVATE/)
  assert.equal(ui.current(), '/old')
  await setValue(ui.path(), '  /新目录 A  ')
  await doubleClick(ui.save())
  assert.deepEqual(changes, [
    { room: room.id, expectedCwd: '/old', cwd: '/missing' },
    { room: room.id, expectedCwd: '/old', cwd: '/新目录 A' },
  ])
  assert.equal(ui.current(), '/新目录 A')
  assert(!ui.path())
  await click(byText(c, '＋ 添加成员'))
  assert.equal(c.querySelector<HTMLInputElement>('[data-field=member-cwd]')?.placeholder, '/新目录 A')
  await click(ui.edit())
  assert(!c.querySelector('.sqr-add'))
  await setValue(ui.path(), '/discard')
  await keyDown(ui.path(), 'Escape')
  assert(!ui.path())
  assert.equal(changes.length, 2)
  assert.deepEqual((await host.getState(room.id)).messages, [])
})

for (const mode of ['rules', 'initial'] as const) {
  test('saving and reopening the directory leaves no disabled copies with orchestration in ' + mode, async t => {
    const host = withOrchestration(createMockPanelHost(), mode)
    const { page } = await mount(defaultSources(host))
    t.after(() => page.unmount())
    const c = page.container
    const ui = controls(c)
    const count = () => c.querySelectorAll('.sqr-cwd-editor').length
    assert.ok(c.querySelector('[data-action=toggle-plans]'))
    for (const cwd of ['/first', '/second']) {
      await click(ui.edit())
      assert.equal(count(), 1)
      await setValue(ui.path(), cwd)
      await click(ui.save())
      assert.equal(ui.current(), cwd)
      assert.equal(ui.edit().getAttribute('aria-expanded'), 'false')
      assert.equal(count(), 0)
      await click(ui.edit())
      assert.equal(count(), 1)
      assert.equal(ui.path().value, cwd)
      const cancel = c.querySelector<HTMLButtonElement>('.sqr-cwd-editor .sqr-ghost-button')!
      assert.equal(cancel.disabled, false)
      await click(cancel)
      assert.equal(count(), 0)
    }
    await click(c.querySelector('[data-action=toggle-plans]')!)
    assert.equal(c.querySelectorAll('[data-action=close-plans]').length, 1)
    assert.equal(count(), 0)
  })
}

test('another window cannot silently overwrite the working directory or reuse an old form', async t => {
  const host = createMockPanelHost({ empty: true })
  const { room } = await host.createRoom({ name: 'Project', cwd: '/old', contextMode: 'full' })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const c = page.container
  const ui = controls(c)
  await click(ui.edit())
  await setValue(ui.path(), '/discard')
  await run(() => { void host.setRoomCwd!({ room: room.id, expectedCwd: '/old', cwd: '/other' }) })
  assert.equal(ui.current(), '/other')
  assert.equal(ui.path().value, '/discard')
  assert(ui.save().disabled)
  assert.match(c.textContent!, /其他窗口已修改/)
  await click(ui.edit())
  await click(ui.edit())
  assert.equal(ui.path().value, '/other')
  await click(byText(c, '＋ 添加成员'))
  await run(() => { void host.setRoomCwd!({ room: room.id, expectedCwd: '/other', cwd: '/again' }) })
  assert.match(c.textContent!, /房间目录已更改/)
  assert.equal(c.querySelector<HTMLInputElement>('[data-field=member-cwd]')?.placeholder, '/again')
})

test('a host without directory editing support still shows the original working directory', async t => {
  const host = createMockPanelHost()
  const list = host.listRooms.bind(host)
  host.listRooms = async () => ({ ...await list(), capabilities: undefined })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  assert(!ui.edit())
  assert.equal(ui.current(), '/example')
})
