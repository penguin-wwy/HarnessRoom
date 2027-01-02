/** F3.4: room and member management. Only declared operations are offered, and a refusal keeps the form. */
import { byText, click, keyDown, run, setValue, typeInto } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { todayBackends } from '../../contracts/room-ui/m4-catalog.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import type { Backend, PanelHost } from '../../browser/src/types.js'
import { mount } from './mount.js'

function recording(host: PanelHost) {
  const inputs: Array<Record<string, unknown>> = []
  const created: Array<Record<string, unknown>> = []
  const removed: unknown[] = []
  const backendCalls: Array<{ room: string }> = []
  let failure: Error | null = null
  let backendFailure: Error | null = null
  const admin: PanelHost = {
    ...host,
    async listBackends(input) {
      backendCalls.push({ ...input })
      if (backendFailure !== null) throw backendFailure
      return host.listBackends(input)
    },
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
  return {
    admin, inputs, created, removed, backendCalls,
    fail(error: Error | null) { failure = error },
    failBackends(error: Error | null) { backendFailure = error },
  }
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

test('the member form auto-selects a single available transport and sends native permission values', async t => {
  const host = createMockPanelHost({ empty: true, backends: todayBackends.filter(row => row.mode !== 'oneshot') })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('R')
  const room = (await host.listRooms()).rooms[0]!.id

  await ui.openForm()
  await setValue(ui.field('名字'), 'Codex')
  await setValue(ui.field('后端'), 'codex')
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, o => o.value), ['dsh', 'kimi', 'codex', 'mcode', 'agy'])
  assert.equal(ui.hasField('连接方式'), false)
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.value), ['', 'read-only', 'workspace-write', 'danger-full-access'])
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.textContent),
    ['默认 · 只读', '只读', '工作区写入', '完整访问（高风险）'])
  await setValue(ui.field('权限'), 'workspace-write')
  await click(page.container.querySelector('[data-action=toggle-custom-model]')!)
  await setValue(ui.field('模型 ID（可自定义）'), 'private/alias')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, expectedCwd: '/example', name: 'Codex', kind: 'codex', model: 'private/alias', transport: 'app-server', permission: 'workspace-write' })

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
  await click(page.container.querySelector('[data-action=toggle-custom-model]')!)
  await setValue(ui.field('模型 ID（可自定义）'), 'x')
  await setValue(ui.field('后端'), 'kimi')
  assert.equal(ui.field('模型').value, '')
  assert.equal(ui.hasField('连接方式'), false)
  assert.equal(ui.field('权限').value, '')
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.value), ['', 'reject', 'read-only', 'allow', 'ask'])
  assert.deepEqual(Array.from((ui.field('权限') as HTMLSelectElement).options, o => o.textContent),
    ['默认 · 拒绝工具', '拒绝工具', '只读', '自动允许工具', '收到请求时询问'])
  await setValue(ui.field('权限'), 'read-only')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, expectedCwd: '/example', name: 'Kimi', kind: 'kimi', transport: 'acp', permission: 'read-only' })

  await ui.openForm()
  await setValue(ui.field('名字'), 'Mini')
  await setValue(ui.field('后端'), 'mcode')
  assert.match(ui.field('权限').closest('label')?.textContent ?? '', /permissionMode/)
  await setValue(ui.field('权限'), 'bypassPermissions')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, expectedCwd: '/example', name: 'Mini', kind: 'mcode', transport: 'acp', permission: 'bypassPermissions' })

  // DSH members take a preset and a provider instead of a transport.
  await ui.openForm()
  await setValue(ui.field('名字'), 'Native')
  assert.equal(ui.hasField('权限'), false)
  assert.equal(ui.hasField('连接方式'), false)
  await setValue(ui.field('预设'), 'reviewer')
  await click(page.container.querySelector('[data-action=custom-provider]')!)
  await setValue(ui.field('Provider'), 'prov')
  await setValue(ui.field('模型（provider/model）'), 'prov/model')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, expectedCwd: '/example', name: 'Native', kind: 'dsh', model: 'prov/model', preset: 'reviewer', provider: 'prov' })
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

test('a room supplies the default workspace and only cross-directory members send an override', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, created, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const c = page.container
  const ui = controls(c)
  await click(byText(c, '＋ 新建房间'))
  await setValue(c.querySelector('.sqr-create input')!, 'Project')
  const path = c.querySelector<HTMLInputElement>('[data-field=room-cwd]')!
  await setValue(path, './project')
  await keyDown(path, 'Enter')
  assert.equal(created.length, 0)
  assert.equal(path.getAttribute('aria-invalid'), 'true')
  await setValue(path, '  /tmp/项目 A  ')
  await keyDown(path, 'Enter')
  assert.deepEqual(created, [{ name: 'Project', contextMode: 'group', cwd: '/tmp/项目 A' }])
  assert.equal(c.querySelector('.sqr-room-cwd bdi')?.textContent, '/tmp/项目 A')
  await ui.openForm()
  const cwd = () => ui.field('工作目录') as HTMLInputElement
  assert.equal(cwd().value, '')
  assert.equal(cwd().placeholder, '/tmp/项目 A')
  await setValue(ui.field('名字'), 'dev')
  await setValue(cwd(), '   ')
  await ui.submit()
  assert.ok(!Object.hasOwn(inputs[0]!, 'cwd'))
  await ui.openForm()
  await setValue(ui.field('名字'), 'docs')
  await setValue(cwd(), 'docs')
  assert.equal(c.querySelector<HTMLButtonElement>('.sqr-add .sqr-button')!.disabled, true)
  await setValue(cwd(), '  /tmp/手册  ')
  await ui.submit()
  assert.equal(inputs[1]?.cwd, '/tmp/手册')
  await ui.create('Default')
  assert.deepEqual(created[1], { name: 'Default', contextMode: 'group' })
  await ui.openForm()
  assert.equal(cwd().value, '')
  assert.equal(cwd().placeholder, '/example')
  await click(ui.room('Project'))
  await ui.openForm()
  assert.equal(cwd().placeholder, '/tmp/项目 A')
  assert.equal(cwd().value, '')
})

test('a refused room keeps its directory for correction and cancel clears it', async t => {
  const host = createMockPanelHost({ empty: true })
  const { page } = await mount(defaultSources({
    ...host, async createRoom() { throw new Error('creation refused') },
  }))
  t.after(() => page.unmount())
  const c = page.container
  const path = () => c.querySelector<HTMLInputElement>('[data-field=room-cwd]')!
  await click(byText(c, '＋ 新建房间'))
  await setValue(c.querySelector('.sqr-create input')!, 'Project')
  await setValue(path(), 'C:\\work\\project')
  await click(byText(c, '创建'))
  assert.equal(path().value, 'C:\\work\\project')
  assert.match(c.querySelector('.sqr-banner')!.textContent!, /creation refused/)
  await click(byText(c, '取消'))
  await click(byText(c, '＋ 新建房间'))
  assert.equal(path().value, '')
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

test('a failed capability query keeps the room readable and retries in place', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs, backendCalls, failBackends } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('Readable')
  failBackends(new Error('capability query failed'))

  await ui.openForm()
  await page.settle()
  assert.equal(ui.formError(), '无法读取后端能力。')
  assert.equal(page.container.querySelector('.sqr-title')?.textContent, 'Readable')
  assert.equal(ui.hasField('名字'), false)
  assert.equal(backendCalls.length, 1)
  assert.equal(inputs.length, 0, 'opening the form never adds a member')

  failBackends(null)
  await click(byText(page.container, '重新加载'))
  await page.settle()
  assert.equal(backendCalls.length, 2)
  assert.equal(ui.hasField('名字'), true)
  assert.equal(ui.field('后端').value, 'dsh')
  assert.equal(ui.hasField('权限'), false)
  assert.equal(inputs.length, 0)
})

test('the host catalog supplies connection choices, and route switches clear route-specific settings', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('Transports')
  const room = (await host.listRooms()).rooms[0]!.id
  await ui.openForm()
  await page.settle()
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, o => o.value),
    ['dsh', 'kimi', 'codex', 'mcode', 'agy'])
  assert.equal(ui.hasField('连接方式'), false)

  await setValue(ui.field('后端'), 'codex')
  assert.deepEqual(Array.from((ui.field('连接方式') as HTMLSelectElement).options, o => o.value), ['', 'app-server', 'cli'])
  assert.equal(ui.field('连接方式').value, '')
  assert.equal(ui.hasField('权限'), false)
  await setValue(ui.field('连接方式'), 'app-server')
  const codexPermission = ui.field('权限')
  assert.deepEqual(Array.from((codexPermission as HTMLSelectElement).options, o => o.value),
    ['', 'read-only', 'workspace-write', 'danger-full-access'])
  assert.match(codexPermission.closest('label')?.textContent ?? '', /sandbox/)
  assert.match(codexPermission.closest('label')?.textContent ?? '', /后端原生权限/)
  await setValue(codexPermission, 'workspace-write')
  await click(page.container.querySelector('[data-action=toggle-custom-model]')!)
  await setValue(ui.field('模型 ID（可自定义）'), 'private/alias')
  await setValue(ui.field('连接方式'), 'cli')
  const codexCli = ui.field('权限') as HTMLSelectElement
  assert.deepEqual(Array.from(codexCli.options, o => o.value),
    ['', 'read-only', 'workspace-write', 'danger-full-access'])
  assert.equal(codexCli.options[0]?.textContent, '未设置')
  assert.equal(codexCli.value, '')
  assert.equal(ui.field('模型').value, '')

  await setValue(ui.field('后端'), 'kimi')
  assert.deepEqual(Array.from((ui.field('连接方式') as HTMLSelectElement).options, o => o.value), ['', 'acp', 'cli'])
  assert.equal(ui.field('连接方式').value, '')
  assert.equal(ui.hasField('权限'), false)
  await setValue(ui.field('连接方式'), 'acp')
  const kimiPermission = ui.field('权限')
  assert.match(kimiPermission.closest('label')?.textContent ?? '', /permission/)
  assert.match(kimiPermission.closest('label')?.textContent ?? '', /插件本地审批策略/)
  assert.equal(ui.field('模型').value, '')
  await setValue(ui.field('连接方式'), 'cli')
  assert.equal(ui.hasField('权限'), false)

  await setValue(ui.field('后端'), 'mcode')
  assert.deepEqual(Array.from((ui.field('连接方式') as HTMLSelectElement).options, o => o.value), ['', 'acp', 'cli'])
  assert.equal(ui.field('连接方式').value, '')
  assert.equal(ui.hasField('权限'), false)
  assert.equal(ui.field('模型').value, '')
  await setValue(ui.field('连接方式'), 'acp')
  const mcodeMode = ui.field('权限') as HTMLSelectElement
  assert.deepEqual(Array.from(mcodeMode.options, o => o.value), ['', 'default', 'auto', 'bypassPermissions'])
  assert.equal(mcodeMode.options[0]?.textContent, '未设置')
  assert.match(mcodeMode.closest('label')?.textContent ?? '', /permissionMode/)
  await setValue(ui.field('连接方式'), 'cli')
  const mcodeCli = ui.field('权限') as HTMLSelectElement
  assert.deepEqual(Array.from(mcodeCli.options, o => o.value), ['', 'smart', 'full', 'off'])
  assert.equal(mcodeCli.options[0]?.textContent, '默认 · smart')
  assert.match(mcodeCli.closest('label')?.textContent ?? '', /permission/)
  await setValue(ui.field('名字'), 'Mini')
  await ui.submit()
  assert.deepEqual(inputs.at(-1), { room, expectedCwd: '/example', name: 'Mini', kind: 'mcode', transport: 'cli' })
})

test('the form preserves a native permission value and uses the host-provided local label', async t => {
  const custom: Backend = {
    kind: 'codex', mode: 'persistent', transport: 'app-server', streaming: true,
    permissionFields: [{
      name: 'ExampleSetting', source: 'native', onCreate: true, updateAt: null, defaultValue: 'READ-ONLY',
      options: [{ value: 'READ-ONLY', label: '自定义只读' }, { value: 'ALLOW', label: '自定义允许' }],
    }],
  }
  const host = createMockPanelHost({ empty: true, backends: [custom] })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('Labels')
  const room = (await host.listRooms()).rooms[0]!.id
  await ui.openForm()
  await page.settle()
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, o => o.value), ['codex'])
  assert.equal(ui.hasField('连接方式'), false)
  const permission = ui.field('权限') as HTMLSelectElement
  assert.deepEqual(Array.from(permission.options, o => o.value), ['', 'READ-ONLY', 'ALLOW'])
  assert.deepEqual(Array.from(permission.options, o => o.textContent),
    ['默认 · 自定义只读', '自定义只读', '自定义允许'])
  assert.match(permission.closest('label')?.textContent ?? '', /ExampleSetting/)
  assert.match(permission.closest('label')?.textContent ?? '', /后端原生权限/)
  await setValue(ui.field('名字'), 'NativeValue')
  await setValue(permission, 'READ-ONLY')
  await ui.submit()
  assert.deepEqual(inputs.at(-1),
    { room, expectedCwd: '/example', name: 'NativeValue', kind: 'codex', transport: 'app-server', permission: 'READ-ONLY' })
})

test('a late capability answer for another room never replaces the open room catalog', async t => {
  const host = createMockPanelHost({ empty: true })
  await host.createRoom({ name: 'A' })
  const roomB = (await host.createRoom({ name: 'B' })).room.id
  const roomA = (await host.listRooms()).rooms.find(room => room.name === 'A')!.id
  let release: (() => void) | undefined
  const wrapped: PanelHost = {
    ...host,
    async listBackends(input) {
      if (input.room === roomA) {
        await new Promise<void>(resolve => { release = resolve })
        return { version: 2, ok: true, backends: todayBackends.filter(row => row.kind === 'dsh') }
      }
      assert.equal(input.room, roomB)
      return host.listBackends(input)
    },
  }
  const { page } = await mount(defaultSources(wrapped))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await click(ui.room('A'))
  await ui.openForm()
  await page.settle()
  assert.equal(ui.hasField('名字'), false, 'the held catalog keeps the form in its loading state')
  assert.ok(release !== undefined)
  await click(ui.room('B'))
  await ui.openForm()
  await page.settle()
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, option => option.value),
    ['dsh', 'kimi', 'codex', 'mcode', 'agy'])
  release?.()
  await page.settle()
  assert.deepEqual(Array.from((ui.field('后端') as HTMLSelectElement).options, option => option.value),
    ['dsh', 'kimi', 'codex', 'mcode', 'agy'], 'the stale room A answer is ignored')
})

test('Codex creation can opt into structured questions and choose two independent native fields',async t=>{
  const host=createMockPanelHost({empty:true})
  const {admin,inputs}=recording(host)
  const {page}=await mount(defaultSources(admin))
  t.after(()=>page.unmount())
  const ui=controls(page.container)
  await ui.create('Codex')
  await ui.openForm()
  await setValue(ui.field('名字'),'Dev')
  await setValue(ui.field('后端'),'codex')
  await setValue(ui.field('连接方式'),'app-server')
  await setValue(ui.field('权限'),'read-only')
  await setValue(ui.field('审批策略'),'on-request')
  await click(page.container.querySelector('.sqr-add input[type=checkbox]')!)
  await ui.submit()
  const room=(await host.listRooms()).rooms[0]!.id
  assert.deepEqual(inputs[0],{room,expectedCwd:'/example',name:'Dev',kind:'codex',transport:'app-server',
    permissionValues:{sandbox:'read-only',approvalPolicy:'on-request'},interactions:{input:true}})
  const member=(await host.getState(room)).members[0]!
  await click(page.container.querySelector('[data-action=permissions]')!)
  assert.equal(page.container.querySelectorAll('.sqr-permissions select').length,2)
  const selector=page.container.querySelector<HTMLSelectElement>('.sqr-permissions [data-permission=approvalPolicy]')!
  await setValue(selector,'0')
  await click(page.container.querySelector('[data-action=save-permissions]')!)
  assert.deepEqual((await host.getState(room)).members.find(row=>row.id===member.id)!.permissions?.desired,
    {sandbox:'read-only',approvalPolicy:'never'})
})

for (const transport of ['acp', 'cli'] as const) test('Antigravity ' + transport + ' separates tool consent from the terminal sandbox', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('Agy')
  await ui.openForm()
  await setValue(ui.field('名字'), 'Dev')
  await setValue(ui.field('后端'), 'agy')
  await setValue(ui.field('连接方式'), transport)
  const options = (label: string) => Array.from((ui.field(label) as HTMLSelectElement).options, o => o.value)
  assert.deepEqual(options('权限'), transport === 'acp'
    ? ['', 'reject', 'ask', 'bypassPermissions'] : ['', 'default', 'bypassPermissions'])
  assert.deepEqual(options('执行模式'), ['', 'default', 'accept-edits', 'auto', 'plan'])
  assert.deepEqual(options('终端沙箱'), ['', 'default', 'enabled'])
  const consent = () => page.container.querySelector<HTMLInputElement>('[data-action=confirm-agy-bypass]')
  const submit = () => page.container.querySelector<HTMLButtonElement>('.sqr-add .sqr-button')!
  assert.equal(consent(), null)
  await setValue(ui.field('权限'), 'bypassPermissions')
  assert.match(page.container.querySelector('.sqr-full-access')!.textContent!, /自动批准.*--dangerously-skip-permissions/)
  assert.equal(submit().disabled, true)
  await click(consent()!)
  assert.equal(submit().disabled, false)
  await setValue(ui.field('连接方式'), transport === 'acp' ? 'cli' : 'acp')
  assert.equal(ui.field('权限').value, '')
  assert.equal(consent(), null)
  await setValue(ui.field('连接方式'), transport)
  await setValue(ui.field('权限'), 'bypassPermissions')
  await click(consent()!)
  await setValue(ui.field('执行模式'), 'auto')
  assert.equal(consent()!.checked, false)
  await setValue(ui.field('终端沙箱'), 'enabled')
  assert.equal(consent()!.checked, false)
  assert.equal(submit().disabled, true)
  await ui.submit()
  assert.equal(inputs.length, 0)
  await click(consent()!)
  await ui.submit()
  assert.deepEqual(inputs, [{ room: 'room-1', expectedCwd: '/example', name: 'Dev', kind: 'agy', transport,
    permissionValues: { permission: 'bypassPermissions', mode: 'auto', terminalSandbox: 'enabled' } }])
})

test('Codex full access requires fresh consent for the member and approval policy', async t => {
  const host = createMockPanelHost({ empty: true })
  const { admin, inputs } = recording(host)
  const { page } = await mount(defaultSources(admin))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.create('Sandbox')
  await ui.openForm()
  await setValue(ui.field('名字'), 'Dev')
  await setValue(ui.field('后端'), 'codex')
  await setValue(ui.field('连接方式'), 'app-server')
  const consent = () => page.container.querySelector<HTMLInputElement>('[data-action=confirm-full-access]')
  const submit = () => page.container.querySelector<HTMLButtonElement>('.sqr-add .sqr-button')!
  assert.equal(consent(), null)
  await setValue(ui.field('权限'), 'danger-full-access')
  assert.match(page.container.querySelector('.sqr-full-access')!.textContent!, /工作区外.*never.*禁用审批/)
  assert.equal(submit().disabled, true)
  await ui.submit()
  assert.equal(inputs.length, 0)
  await click(consent()!)
  assert.equal(submit().disabled, false)
  await setValue(ui.field('审批策略'), 'on-request')
  assert.equal(consent()!.checked, false)
  assert.equal(submit().disabled, true)
  await click(consent()!)
  await setValue(ui.field('连接方式'), 'cli')
  assert.equal(consent(), null)
  await setValue(ui.field('连接方式'), 'app-server')
  assert.equal(ui.field('权限').value, '')
  await setValue(ui.field('权限'), 'danger-full-access')
  assert.equal(consent()!.checked, false)
  await click(consent()!)
  await setValue(ui.field('名字'), 'Developer')
  assert.equal(submit().disabled, true)
  await click(consent()!)
  await run(() => { void host.setRoomCwd!({ room: 'room-1', expectedCwd: '/example', cwd: '/new' }) })
  assert.equal(consent()!.checked, false)
  assert.equal(submit().disabled, true)
  assert.equal(ui.field('名字').value, 'Developer')
  await click(consent()!)
  await ui.submit()
  assert.deepEqual(inputs, [{ room: 'room-1', expectedCwd: '/new', name: 'Developer', kind: 'codex', transport: 'app-server',
    permissionValues: { sandbox: 'danger-full-access', approvalPolicy: 'never' } }])
})
