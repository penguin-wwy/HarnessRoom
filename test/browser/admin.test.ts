/** F3.4: room and member management. Only declared operations are offered, and a refusal keeps the form. */
import { byText, click, run, setValue, typeInto } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import type { PanelHost } from '../../browser/src/types.js'
import { mount } from './mount.js'

function recording(host: PanelHost) {
  const inputs: Array<Record<string, unknown>> = []
  const created: Array<Record<string, unknown>> = []
  const removed: unknown[] = []
  let failure: Error | null = null
  const admin: PanelHost = {
    ...host,
    async addMember(input) {
      inputs.push(structuredClone(input as Record<string, unknown>))
      if (failure !== null) throw failure
      return host.addMember(input)
    },
    async createRoom(input) {
      created.push(structuredClone(input as Record<string, unknown>))
      return host.createRoom(input)
    },
    async archiveRoom(input) {
      removed.push(structuredClone(input))
      return host.archiveRoom(input)
    },
  }
  return { admin, inputs, created, removed, fail(error: Error | null) { failure = error } }
}

function controls(container: HTMLElement) {
  const field = (label: string): HTMLInputElement | HTMLSelectElement => {
    const found = Array.from(container.querySelectorAll('.sqr-add label.sqr-field'))
      .find(node => node.querySelector('.sqr-field-label')?.textContent === label)
      ?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')
    if (found === null || found === undefined) throw new Error('no field ' + label)
    return found
  }
  const hasField = (label: string): boolean => Array.from(container.querySelectorAll('.sqr-add label.sqr-field'))
    .some(node => node.querySelector('.sqr-field-label')?.textContent === label)
  return {
    field,
    hasField,
    room: (name: string): HTMLElement => Array.from(container.querySelectorAll<HTMLElement>('.sqr-room'))
      .find(node => node.textContent === name)!,
    composer: () => container.querySelector<HTMLElement>('.sqr-editor')!,
    send: () => container.querySelector<HTMLButtonElement>('.sqr-composer .sqr-button')!,
    formError: () => container.querySelector('.sqr-form-error')?.textContent ?? null,
    messageTexts: () => Array.from(container.querySelectorAll('.sqr-message-text')).map(node => node.textContent),
    openForm: () => click(byText(container, '＋ 添加成员')),
    // A refused submission keeps the form open; only open it when it is closed.
    ensureForm: async () => {
      if (container.querySelector('.sqr-add') === null) await click(byText(container, '＋ 添加成员'))
    },
    submit: () => click(byText(container, '加入房间')),
    create: async (name: string) => {
      await click(byText(container, '＋ 新建房间'))
      await setValue(container.querySelector('.sqr-create input')!, name)
      await click(byText(container, '创建'))
    },
  }
}

test('two rooms with the same handle stay separate, keep their own drafts, and management never replays history', async t => {
  const host = createMockPanelHost({ empty: true })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)

  await ui.create('A')
  const roomA = (await host.listRooms()).rooms[0]!
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await ui.submit()
  await ui.create('B')
  const roomB = (await host.listRooms()).rooms[0]!
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await ui.submit()
  const kimiA = (await host.getState(roomA.id)).members[0]!
  const kimiB = (await host.getState(roomB.id)).members[0]!
  assert.notEqual(kimiA.id, kimiB.id)

  // Drafts belong to their room.
  await typeInto(ui.composer(), 'B draft')
  await click(ui.room('A'))
  assert.equal(ui.composer().textContent, '')
  await typeInto(ui.composer(), 'A draft')
  await click(ui.room('B'))
  assert.equal(ui.composer().textContent, 'B draft')
  await click(ui.room('A'))
  assert.equal(ui.composer().textContent, 'A draft')

  await click(page.container.querySelector('.sqr-chip-name')!)
  await typeInto(ui.composer(), 'hello')
  await click(ui.send())
  await run(() => { while (host.advance()) { /* play every frame */ } })
  const inA = await host.getState(roomA.id)
  assert.equal(inA.messages.length, 2)
  assert.equal(inA.messages[1]?.from.kind === 'member' ? inA.messages[1].from.id : null, kimiA.id)

  await click(ui.room('B'))
  assert.deepEqual(ui.messageTexts(), [], 'room B never sees room A')
  await click(page.container.querySelector('.sqr-chip-name')!)
  await typeInto(ui.composer(), 'hi')
  await click(ui.send())
  await run(() => { while (host.advance()) { /* play every frame */ } })
  const inB = await host.getState(roomB.id)
  assert.equal(inB.messages[1]?.from.kind === 'member' ? inB.messages[1].from.id : null, kimiB.id)

  // Adding, removing and reloading leave the log and its sources untouched.
  const before = (await host.getState(roomA.id)).messages
  await click(ui.room('A'))
  await ui.openForm()
  await setValue(ui.field('名字'), 'Codex')
  await ui.submit()
  assert.deepEqual((await host.getState(roomA.id)).messages, before)
  await click(page.container.querySelector('[aria-label="移除 @codex"]')!)
  assert.deepEqual((await host.getState(roomA.id)).messages, before)

  await page.unmount()
  const again = await mount(defaultSources(host))
  t.after(() => again.page.unmount())
  const reloaded = controls(again.page.container)
  await click(reloaded.room('A'))
  assert.deepEqual(reloaded.messageTexts(), ['@kimi hello', '任务已完成'])
  assert.equal(again.page.container.querySelectorAll('.sqr-chip').length, 1)
})

test('the member form drops incompatible values and sends backend-native permission names', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('R')
  const room = (await host.listRooms()).rooms[0]!.id

  await ui.openForm()
  await setValue(ui.field('名字'), 'Codex')
  await setValue(ui.field('后端'), 'codex')
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, o => o.value), ['dsh', 'codex', 'kimi'])
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.value), ['', 'read-only', 'workspace-write'])
  await setValue(ui.field('权限'), 'workspace-write')
  await setValue(ui.field('模型 ID（可自定义）'), 'private/alias')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, name: 'Codex', kind: 'codex', model: 'private/alias', transport: 'app-server', permission: 'workspace-write' })

  // A blank model keeps the backend default.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Blank')
  await setValue(ui.field('后端'), 'codex')
  await ui.submit()
  assert.equal('model' in inputs.at(-1)!, false)

  // Switching product clears what the new backend cannot take.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await setValue(ui.field('后端'), 'codex')
  await setValue(ui.field('权限'), 'workspace-write')
  await setValue(ui.field('模型 ID（可自定义）'), 'x')
  await setValue(ui.field('后端'), 'kimi')
  assert.equal(ui.field('模型').value, '')
  assert.equal(ui.hasField('连接方式'), false)
  assert.equal(ui.field('权限').value, '')
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.value), ['', 'allow', 'read-only', 'reject'])
  await setValue(ui.field('权限'), 'read-only')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, name: 'Kimi', kind: 'kimi', transport: 'acp', permission: 'read-only' })

  // DSH members take a preset and a provider instead of a transport.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Native')
  await setValue(ui.field('预设'), 'reviewer')
  await setValue(ui.field('Provider'), 'prov')
  await setValue(ui.field('模型（provider/model）'), 'prov/model')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, name: 'Native', kind: 'dsh', model: 'prov/model', preset: 'reviewer', provider: 'prov' })
})

test('an invalid member is refused with an actionable hint and the form is kept', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs, fail } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('R')
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await ui.submit()
  assert.equal(inputs.length, 1)

  const attempt = async (name: string, handle: string): Promise<string | null> => {
    await ui.ensureForm()
    await setValue(ui.field('名字'), name)
    await setValue(ui.field('Handle'), handle)
    await ui.submit()
    return ui.formError()
  }
  assert.equal(await attempt('', ''), '请填写成员名字。')
  assert.equal(await attempt('X', 'Bad Handle!'), 'handle 只能包含 a-z、0-9、- 和 _，最长 32 个字符。')
  assert.equal(await attempt('X', 'all'), 'all 是保留字，不能用作 handle。')
  assert.equal(await attempt('X', 'kimi'), '该 handle 在本房间已被占用，请换一个。')
  assert.equal(inputs.length, 1, 'local checks send no request')

  // A host refusal keeps the form open with its values.
  await ui.ensureForm()
  await setValue(ui.field('名字'), 'Other')
  await setValue(ui.field('Handle'), '')
  fail(Object.assign(new Error('Handle already taken'), { code: 'rejected' }))
  await ui.submit()
  assert.equal(ui.formError(), '该 handle 在本房间已被占用，请换一个。')
  assert.equal(ui.field('名字').value, 'Other')

  fail(new Error('backend unavailable: kimi acp'))
  await ui.submit()
  assert.equal(ui.formError(), '后端不可用：确认产品已安装并已登录后重试。')
  assert.equal((await host.getState((await host.listRooms()).rooms[0]!.id)).members.length, 1)

  fail(Object.assign(new Error('something odd'), { code: 'rejected' }))
  await ui.submit()
  assert.equal(ui.formError(), 'something odd', 'an unknown refusal keeps the host sentence')
})


test('creation defaults to group, offers only context modes and always confirms archival', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, created, removed } = recording(host)
  const { page, entries, dispose } = await mount(defaultSources(admin))
  t.after(async () => {
    await page.unmount()
    dispose()
    assert.equal(entries.length, 0)
    assert.equal(page.listeners(), 0)
    assert.equal(page.intervals(), 0)
  })
  const c = page.container
  const ui = controls(c)
  await ui.create('First')
  assert.deepEqual(created, [{ name: 'First', contextMode: 'group' }])
  await click(byText(c, '＋ 新建房间'))
  const modes = c.querySelectorAll<HTMLSelectElement>('.sqr-create select')
  assert.equal(modes.length, 1)
  assert.deepEqual(Array.from(modes[0]!.options, o => o.value), ['full', 'group', 'direct'])
  await setValue(modes[0]!, 'direct')
  await setValue(c.querySelector('.sqr-create input')!, 'Second')
  await click(byText(c, '创建'))
  assert.deepEqual(created.at(-1), { name: 'Second', contextMode: 'direct' })
  const second = (await host.listRooms()).rooms[0]!
  assert.equal(second.contextMode, 'direct')
  assert.equal(c.querySelector('.sqr-mode select'), null)
  assert.equal(c.querySelector('.sqr-composer textarea'), null)
  await click(byText(c, '归档房间'))
  await click(c.querySelector('[data-action="cancel-remove-room"]')!)
  assert.deepEqual(removed, [])
  await click(byText(c, '归档房间'))
  await click(c.querySelector('[data-action="confirm-remove-room"]')!)
  assert.deepEqual(removed, [{ room: second.id }])
  assert.equal(c.querySelector('.sqr-title')?.textContent, 'First')
  assert.equal(page.network(), 0)
})

test('a slow send only clears the draft in the room that sent it', async t => {
  const host = createMockPanelHost({ empty: true })
  await host.createRoom({ name: 'B' })
  const a = (await host.createRoom({ name: 'A' })).room
  await host.addMember({ room: a.id, kind: 'kimi', name: 'Kimi' })
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  const { page } = await mount(defaultSources({
    ...host,
    async say(input) {
      await ready
      return host.say(input)
    },
  }))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await click(ui.room('B'))
  await typeInto(ui.composer(), 'do not clear')
  await click(ui.room('A'))
  await click(page.container.querySelector('.sqr-chip-name')!)
  await typeInto(ui.composer(), 'send')
  await click(ui.send())
  await click(ui.room('B'))
  await run(release)
  assert.equal(ui.composer().textContent, 'do not clear')
  await click(ui.room('A'))
  assert.equal(ui.composer().textContent, '')
  assert.equal((await host.getState(a.id)).messages.length, 1)
})
