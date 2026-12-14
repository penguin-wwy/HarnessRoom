/** F3.4: room and member management. Only declared operations are offered, and a refusal keeps the form. */
import { allByText, byText, click, run, setValue } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockRoomHost } from '../../contracts/room-ui/mock.js'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import type {
  AdminCapabilities, PanelSources, RoomAdmin, RoomHostV1, RoomHostV2, RoomRef,
} from '../../browser/src/types.js'
import { mount } from './mount.js'

type MockV1 = RoomHostV1 & { advance(): boolean }

/** A v1 host whose management calls are recorded and can be made to fail. */
function recording(host: MockV1) {
  const inputs: Array<Record<string, unknown>> = []
  const created: Array<Record<string, unknown>> = []
  const removed: unknown[] = []
  let failure: Error | null = null
  const admin: RoomAdmin = {
    ...host,
    async addMember(input) {
      inputs.push(structuredClone(input as Record<string, unknown>))
      if (failure !== null) throw failure
      return host.addMember(input)
    },
    async createRoom(input) {
      created.push(structuredClone(input as Record<string, unknown>))
      return host.createRoom({ name: input.name, policy: input.policy })
    },
    async removeRoom(input) {
      removed.push(structuredClone(input))
      return host.removeRoom(input)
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
    composer: () => container.querySelector<HTMLTextAreaElement>('.sqr-composer textarea')!,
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
  const host = createMockRoomHost({ empty: true }) as MockV1
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)

  await ui.create('A')
  const roomA = (await host.getState(null)).room!
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await ui.submit()
  await ui.create('B')
  const roomB = (await host.getState(null)).room!
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await ui.submit()
  const kimiA = (await host.getState(roomA.id)).members[0]!
  const kimiB = (await host.getState(roomB.id)).members[0]!
  assert.notEqual(kimiA.id, kimiB.id)

  // Drafts belong to their room.
  await setValue(ui.composer(), 'B draft')
  await click(ui.room('A'))
  assert.equal(ui.composer().value, '')
  await setValue(ui.composer(), 'A draft')
  await click(ui.room('B'))
  assert.equal(ui.composer().value, 'B draft')
  await click(ui.room('A'))
  assert.equal(ui.composer().value, 'A draft')

  await setValue(ui.composer(), '@kimi hello')
  await click(ui.send())
  await run(() => { while (host.advance()) { /* play every frame */ } })
  const inA = await host.getState(roomA.id)
  assert.equal(inA.messages.length, 2)
  assert.equal(inA.messages[1]?.from.kind === 'member' ? inA.messages[1].from.id : null, kimiA.id)

  await click(ui.room('B'))
  assert.deepEqual(ui.messageTexts(), [], 'room B never sees room A')
  await setValue(ui.composer(), '@kimi hi')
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
  assert.deepEqual(reloaded.messageTexts(), ['@kimi hello', 'Kimi completed the review.'])
  assert.equal(again.page.container.querySelectorAll('.sqr-chip').length, 1)
})

test('the member form drops incompatible values and sends backend-native permission names', async t => {
  const host = createMockRoomHost({ empty: true }) as MockV1
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('R')
  const room = (await host.getState(null)).room!.id

  await ui.openForm()
  await setValue(ui.field('名字'), 'Codex')
  await setValue(ui.field('后端'), 'codex')
  await setValue(ui.field('连接方式'), 'app-server')
  await setValue(ui.field('权限'), 'approve-for-me')
  await setValue(ui.field('模型 ID（可自定义）'), 'private/alias')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, name: 'Codex', kind: 'codex', model: 'private/alias', transport: 'app-server', permission: 'approve-for-me' })

  // A blank model keeps the backend default.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Blank')
  await setValue(ui.field('后端'), 'codex')
  await ui.submit()
  assert.equal('model' in inputs.at(-1)!, false)

  // Switching product or transport clears what the new backend cannot take.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Kimi')
  await setValue(ui.field('后端'), 'codex')
  await setValue(ui.field('连接方式'), 'app-server')
  await setValue(ui.field('权限'), 'approve-for-me')
  await setValue(ui.field('模型 ID（可自定义）'), 'x')
  await setValue(ui.field('后端'), 'kimi')
  assert.equal(ui.field('模型').value, '')
  assert.equal(ui.field('连接方式').value, 'cli')
  assert.equal(ui.hasField('权限'), false)
  await setValue(ui.field('连接方式'), 'acp')
  await setValue(ui.field('权限'), 'read-only')
  await setValue(ui.field('连接方式'), 'cli')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, name: 'Kimi', kind: 'kimi', transport: 'cli' })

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
  const host = createMockRoomHost({ empty: true }) as MockV1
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
  assert.equal((await host.getState((await host.getState(null)).room!.id)).members.length, 1)

  fail(Object.assign(new Error('something odd'), { code: 'rejected' }))
  await ui.submit()
  assert.equal(ui.formError(), 'something odd', 'an unknown refusal keeps the host sentence')
})

test('creation, context mode and removal follow the declared capabilities', async t => {
  const host = createMockRoomHost({ empty: true }) as MockV1
  const v2Rooms = new Set<string>()
  const v2 = createMockRoomHostV2() as RoomHostV2 & { roomId: string }
  const v2Sent: unknown[] = []
  const v2Stream: RoomHostV2 = {
    getState: room => v2.getState(v2.roomId).then(state => ({ ...state, room: { ...state.room, id: room, name: 'V2 room' } })),
    getHistory: () => v2.getHistory(v2.roomId),
    subscribe: (_room, onEvent, onConnection) => v2.subscribe(v2.roomId, onEvent, onConnection),
    say: input => {
      v2Sent.push(structuredClone(input))
      return Promise.reject(Object.assign(new Error('refused'), { code: 'rejected' }))
    },
  }
  const modes: unknown[] = []
  const removed: unknown[] = []
  const created: Array<Record<string, unknown>> = []
  const capabilities: AdminCapabilities = {
    create: { protocols: [1, 2], contextModes: ['full', 'group', 'direct'] },
    manage: [1, 2], contextMode: true, removeRoom: 'archive',
  }
  const admin: RoomAdmin = {
    ...host,
    capabilities,
    async createRoom(input) {
      created.push(structuredClone(input as Record<string, unknown>))
      const room = await host.createRoom({ name: input.name, policy: input.policy })
      if (input.protocol === 2) v2Rooms.add(room.room.id)
      return room
    },
    async setContextMode(input) { modes.push(structuredClone(input)) },
    async removeRoom(input) {
      removed.push(structuredClone(input))
      return host.removeRoom(input)
    },
  }
  const directory = {
    async list(): Promise<RoomRef[]> {
      const state = await host.getState(null)
      return state.rooms.map(room => ({ id: room.id, name: room.name, protocol: v2Rooms.has(room.id) ? 2 : 1 }))
    },
  }
  const sources: PanelSources = { directory, admin, stream: { v1: host, v2: v2Stream } }

  // A legacy host offers no protocol, mode or archive choices.
  const legacy = await mount(defaultSources(host))
  t.after(() => legacy.page.unmount())
  await click(byText(legacy.page.container, '＋ 新建房间'))
  assert.equal(legacy.page.container.querySelectorAll('.sqr-create select').length, 1, 'only the v1 policy')
  await click(byText(legacy.page.container, '取消'))

  const { page } = await mount(sources)
  t.after(() => page.unmount())
  const c = page.container
  await click(byText(c, '＋ 新建房间'))
  const selects = c.querySelectorAll<HTMLSelectElement>('.sqr-create select')
  assert.equal(selects.length, 2, 'protocol and v1 policy')
  await setValue(selects[0]!, '2')
  assert.equal(c.querySelectorAll('.sqr-create select').length, 2, 'protocol and context mode')
  assert.equal(c.querySelectorAll<HTMLSelectElement>('.sqr-create select')[1]?.value, 'group')
  await setValue(c.querySelector('.sqr-create input')!, 'V2 room')
  await click(byText(c, '创建'))
  assert.deepEqual(created.at(-1), { name: 'V2 room', protocol: 2, contextMode: 'group' })

  // The new room speaks v2: its mode can be changed, and unaddressed text is never sent.
  assert.equal(c.querySelector('.sqr-title')?.textContent, 'V2 room')
  const mode = c.querySelector<HTMLSelectElement>('.sqr-mode select')!
  await setValue(mode, 'direct')
  assert.deepEqual(modes, [{ room: (await host.getState(null)).room!.id, contextMode: 'direct' }])
  assert.equal(c.querySelectorAll('[data-action="permission"], [data-action="approve"]').length, 0, 'no undeclared operations')
  if (c.querySelector('.sqr-add') === null) await click(byText(c, '＋ 添加成员'))
  assert.equal(c.querySelector('.sqr-add') !== null, true, 'declared management applies to v2 rooms')

  // Archiving says what it does before it runs.
  await click(byText(c, '归档房间'))
  assert.equal(c.querySelector('.sqr-confirm')?.textContent?.includes('归档该房间：历史保留，仅供只读查询'), true)
  await click(c.querySelector('[data-action="cancel-remove-room"]')!)
  assert.deepEqual(removed, [])
  await click(byText(c, '归档房间'))
  await click(c.querySelector('[data-action="confirm-remove-room"]')!)
  assert.equal(removed.length, 1)

  // Broadcast stays inside v1.
  await click(byText(c, '＋ 新建房间'))
  const v1Selects = c.querySelectorAll<HTMLSelectElement>('.sqr-create select')
  await setValue(v1Selects[0]!, '1')
  await setValue(c.querySelectorAll<HTMLSelectElement>('.sqr-create select')[1]!, 'broadcast')
  await setValue(c.querySelector('.sqr-create input')!, 'Old room')
  await click(byText(c, '创建'))
  assert.deepEqual(created.at(-1), { name: 'Old room', protocol: 1, policy: 'broadcast' })
  await addMembers(c)
  await setValue(c.querySelector('.sqr-composer textarea')!, 'hello everyone')
  await click(c.querySelector('.sqr-composer .sqr-button')!)
  const old = await host.getState((await host.getState(null)).room!.id)
  assert.equal(old.room?.policy, 'broadcast')
  assert.equal(old.deliveries.length, old.members.length, 'the legacy room broadcasts')
  assert.deepEqual(v2Sent, [], 'the v2 room received nothing')
})

async function addMembers(container: HTMLElement): Promise<void> {
  for (const name of ['Kimi', 'Codex']) {
    if (container.querySelector('.sqr-add') === null) await click(byText(container, '＋ 添加成员'))
    const input = container.querySelector<HTMLInputElement>('.sqr-add input')!
    await setValue(input, name)
    await click(byText(container, '加入房间'))
  }
}

test('the legacy removal states that it deletes, and asks before it runs', async t => {
  const host = createMockRoomHost({ empty: true }) as MockV1
  const { admin, removed } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('R')
  await click(byText(page.container, '删除房间'))
  assert.equal(page.container.querySelector('.sqr-confirm')?.textContent?.includes('永久删除该房间及其消息'), true)
  await click(page.container.querySelector('[data-action="cancel-remove-room"]')!)
  assert.deepEqual(removed, [])
  await click(byText(page.container, '删除房间'))
  await click(page.container.querySelector('[data-action="confirm-remove-room"]')!)
  assert.equal(removed.length, 1)
  assert.equal((await host.getState(null)).room, null)
})

test('the host directory declares protocol, removal and management capabilities', async t => {
  const host = createMockRoomHost({ empty: true }) as MockV1
  await host.createRoom({ name: 'Legacy' })
  const modern = { id: 'room-v2', name: 'Modern', protocol: 2, removal: 'archive', policy: 'mention-only', cwd: '/x', nextSeq: 1, createdAt: '' }
  const capabilities: AdminCapabilities = {
    create: { protocols: [1, 2], contextModes: ['full', 'group', 'direct'] },
    manage: [1, 2], contextMode: false,
  }
  const declared: RoomHostV1 = {
    ...host,
    async getState(room) {
      const state = await host.getState(room)
      return { ...state, rooms: [...state.rooms, modern], capabilities } as unknown as Awaited<ReturnType<RoomHostV1['getState']>>
    },
  }
  const v2: RoomHostV2 = {
    async getState() {
      return { version: 2, ok: true, cursor: 0, room: { ...modern, contextMode: 'group' }, members: [], messages: [], deliveries: [] }
    },
    async getHistory() { return { version: 2, ok: true, messages: [] } },
    async say() { throw new Error('not used') },
    subscribe(_room, _onEvent, onConnection) { onConnection(true); return () => {} },
  }
  const { page } = await mount(defaultSources(declared, v2))
  t.after(() => page.unmount())
  const c = page.container
  const room = (name: string) => Array.from(c.querySelectorAll<HTMLElement>('.sqr-room')).find(node => node.textContent === name)!

  assert.equal(c.querySelector('.sqr-title')?.textContent, 'Legacy')
  assert.equal(byText(c, '删除房间').textContent, '删除房间')
  await click(room('Modern'))
  assert.equal(c.querySelector('.sqr-title')?.textContent, 'Modern')
  assert.equal(byText(c, '归档房间').textContent, '归档房间', 'the room declares that removal archives it')
  assert.equal(allByText(c, '＋ 添加成员').length, 1, 'the host manages members of this room')
  await click(byText(c, '归档房间'))
  assert.equal(c.querySelector('.sqr-confirm')?.textContent?.includes('归档该房间'), true)

  await click(byText(c, '＋ 新建房间'))
  const selects = c.querySelectorAll<HTMLSelectElement>('.sqr-create select')
  assert.equal(selects.length, 2, 'protocol and legacy policy')
  await setValue(selects[0]!, '2')
  assert.equal(c.querySelectorAll('.sqr-create select').length, 2, 'protocol and context mode')
})
