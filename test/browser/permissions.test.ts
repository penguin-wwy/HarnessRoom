/** Exercise the generated browser client against RoomHost, including delayed writes. */
import { byText, click, doubleClick, run, setValue } from './harness.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultSources } from '../../browser/src/host/sources.js'
import type { Backend, PanelHost, RoomEventV2, Update } from '../../browser/src/types.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { permissionStates } from '../../contracts/room-ui/m4-catalog.js'
import { mount } from './mount.js'

type Context = { after(fn: () => Promise<void>): void }

async function open(t: Context, host: PanelHost) {
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const button = (action: string) => root.querySelector<HTMLButtonElement>(`[data-action="${action}-permissions"]`)!
  const panel = () => root.querySelector<HTMLElement>('.sqr-permissions')!
  const selector = () => panel().querySelector('select')!
  const entry = (id: string) => root.querySelector<HTMLButtonElement>(`[data-member="${id}"] [data-action="permissions"]`)!
  const choose = async (label: string) => {
    const option = Array.from(selector().options).find(row => row.textContent?.includes(label))
    assert.ok(option, 'missing option ' + label)
    await setValue(selector(), option.value)
  }
  const status = () => panel().querySelector<HTMLElement>('.sqr-permission-status')!.dataset.state
  const value = (key: string) => panel().querySelector(`[data-value="${key}"]`)!.textContent ?? ''
  const alert = () => panel().querySelector('[role="alert"]')?.textContent ?? ''
  return { page, root, entry, panel, choose, button, selector, status, value, alert }
}

test('member permissions use the original key, preserve option types and reset without values', async t => {
  const custom: Backend = {
    kind: 'mcode', transport: 'acp', mode: 'persistent', streaming: true,
    permissionFields: [{ name: 'ScopeName', source: 'native', updateAt: 'next-turn', onCreate: false,
      options: [{ value: false, label: 'Disable' }, { value: 0, label: 'Zero' },
        { value: { scope: ['Read'], Enabled: true }, label: 'Specific' }] }],
  }
  const host = createMockPanelHost({ empty: true, backends: [custom] })
  const room = (await host.createRoom({ name: 'Types' })).room.id
  const memberId = (await host.addMember({ room, name: 'Mini', kind: 'mcode', transport: 'acp' })).member.id
  const log: Update[] = []
  const ui = await open(t, { ...host, setPermissions: async input => { log.push(structuredClone(input)); return host.setPermissions(input) } })
  await click(ui.entry(memberId))
  assert.equal(ui.status(), 'unknown')
  assert.match(ui.panel().textContent ?? '', /ScopeName · 后端原生权限/)
  assert.match(ui.panel().textContent ?? '', /下一轮/)
  for (const [revision, option] of custom.permissionFields[0]!.options.entries()) {
    await ui.choose(option.label!)
    await doubleClick(ui.button('save'))
    assert.equal(log.length, revision + 1)
    assert.deepEqual(log.at(-1), { room, memberId, action: 'set', expectedRevision: revision, values: { ScopeName: option.value } })
    assert.equal(ui.status(), 'pending')
    assert.match(ui.value('effective'), /尚未确认/)
  }
  await click(ui.button('reset'))
  assert.deepEqual(log.at(-1), { action: 'reset', room, memberId, expectedRevision: 3 })
  assert.match(ui.value('desired'), /沿用默认/)
  assert.equal((await host.getState(room)).messages.length, 0)
})

test('only editable routes have controls and the local Kimi policy is distinct from a native permission', async t => {
  const host = createMockPanelHost()
  const room = (await host.listRooms()).rooms[0]!.id
  const kimi = (await host.getState(room)).members[0]!
  const once = (await host.addMember({ room, name: 'Once', kind: 'kimi', transport: 'cli' })).member
  const ui = await open(t, host)
  assert.equal(ui.root.querySelectorAll('[data-action="permissions"]').length, 2)
  assert.equal(ui.entry(once.id), null)
  assert.equal(ui.entry('m3'), null)
  await click(ui.entry(kimi.id))
  assert.match(ui.panel().textContent ?? '', /插件本地审批策略/)
  assert.match(ui.panel().textContent ?? '', /立即生效/)
  assert.equal(ui.button('save').disabled, true)
  await ui.choose('allow')
  await click(ui.button('save'))
  assert.equal(ui.status(), 'applied')
  assert.match(ui.value('effective'), /v1.*allow/)
  await click(ui.button('reset'))
  assert.match(ui.value('effective'), /v2.*reject/)
  assert.match(ui.value('desired'), /沿用默认/)
  await click(ui.button('close'))
  assert.equal(ui.panel(), null)
  await ui.page.unmount()
  const sources = defaultSources(host)
  delete sources.admin!.setPermissions
  const readOnly = await mount(sources)
  t.after(() => readOnly.page.unmount())
  assert.equal(readOnly.page.container.querySelector('[data-action="permissions"]'), null)
})

test('Antigravity edits keep pending and applied flags distinct and require fresh consent for bypass', async t => {
  const host = createMockPanelHost({ empty: true })
  const room = (await host.createRoom({ name: 'Antigravity' })).room.id
  const memberId = (await host.addMember({ room, name: 'Plan', kind: 'agy', transport: 'acp', permission: 'ask' })).member.id
  const updates: Update[] = []
  const ui = await open(t, { ...host, async setPermissions(input) {
    updates.push(structuredClone(input))
    return host.setPermissions(input)
  } })
  await click(ui.entry(memberId))
  const consent = () => ui.panel().querySelector<HTMLInputElement>('[data-action=confirm-agy-bypass]')!
  const badge = () => ui.root.querySelector(`[data-member="${memberId}"] .sqr-chip-bypass`)
  const mode = () => ui.panel().querySelector<HTMLSelectElement>('[data-permission=mode]')!
  const sandbox = () => ui.panel().querySelector<HTMLSelectElement>('[data-permission=terminalSandbox]')!
  assert.match(ui.value('effective'), /ask.*default.*default/)
  await setValue(mode(), '2')
  await click(ui.button('save'))
  assert.deepEqual(updates, [{ room, memberId, action: 'set', expectedRevision: 0,
    values: { permission: 'ask', mode: 'auto' } }])
  assert.equal(ui.status(), 'pending')
  await run(async () => {
    await host.say({ room, segments: [{ to: [memberId], text: 'normal' }] })
    while (host.advance()) { /* complete */ }
  })
  assert.match(ui.value('effective'), /ask.*auto.*default/)
  assert.equal(badge(), null)
  await ui.choose('bypassPermissions')
  assert.equal(ui.button('save').disabled, true)
  await click(consent())
  await setValue(sandbox(), '1')
  assert.equal(consent().checked, false)
  assert.equal(ui.button('save').disabled, true)
  await click(consent())
  await doubleClick(ui.button('save'))
  assert.deepEqual(updates.at(-1), { room, memberId, action: 'set', expectedRevision: 1,
    values: { permission: 'bypassPermissions', mode: 'auto', terminalSandbox: 'enabled' } })
  assert.equal(ui.status(), 'pending')
  assert.match(ui.value('desired'), /bypassPermissions.*auto.*enabled/)
  assert.match(ui.value('effective'), /ask.*auto.*default/)
  assert.equal(badge(), null)
  await run(async () => {
    await host.say({ room, segments: [{ to: [memberId], text: 'normal' }] })
    while (host.advance()) { /* complete */ }
  })
  assert.match(ui.value('effective'), /bypassPermissions.*auto.*enabled/)
  assert.equal(badge()?.textContent, '自动批准')
  await setValue(sandbox(), '0')
  assert.equal(consent().checked, false)
  await ui.choose('ask')
  assert.equal(consent(), null)
  await click(ui.button('reset'))
  assert.equal(ui.status(), 'pending')
  assert.match(ui.value('desired'), /reject.*default.*default/)
  assert.match(ui.value('effective'), /bypassPermissions.*auto.*enabled/)
  assert.ok(badge(), 'a pending reset keeps the last confirmed warning')
  await run(async () => {
    await host.say({ room, segments: [{ to: [memberId], text: 'normal' }] })
    while (host.advance()) { /* complete */ }
  })
  assert.equal(badge(), null)
})

test('Codex edits both fields atomically and shows the last confirmed pair until the next connection', async t => {
  const host = createMockPanelHost({ empty: true })
  const room = (await host.createRoom({ name: 'App Server' })).room.id
  const initial = { approvalPolicy: 'on-request', sandbox: 'workspace-write' }
  const memberId = (await host.addMember({ room, name: 'Dev', kind: 'codex', transport: 'app-server',
    permissionValues: initial })).member.id
  const send = async () => {
    await host.say({ room, segments: [{ to: [memberId], text: 'normal' }] })
    while (host.advance()) { /* complete */ }
  }
  await send()
  const updates: Update[] = []
  const ui = await open(t, { ...host, async setPermissions(input) {
    updates.push(structuredClone(input))
    return host.setPermissions(input)
  } })
  await click(ui.entry(memberId))
  const consent = () => ui.panel().querySelector<HTMLInputElement>('[data-action=confirm-full-access]')!
  const approval = () => ui.panel().querySelector<HTMLSelectElement>('[data-permission=approvalPolicy]')!
  assert.match(ui.value('effective'), /workspace-write.*on-request/)
  await ui.choose('danger-full-access')
  assert.match(ui.alert(), /on-request/)
  assert.equal(ui.button('save').disabled, true)
  await click(consent())
  assert.equal(ui.button('save').disabled, false)
  await setValue(approval(), '0')
  assert.equal(consent().checked, false, 'changing the policy invalidates consent')
  assert.match(ui.alert(), /never.*禁用审批/)
  await click(ui.button('save'))
  assert.equal(updates.length, 0)
  await click(consent())
  await doubleClick(ui.button('save'))
  assert.deepEqual(updates, [{ room, memberId, action: 'set', expectedRevision: 0,
    values: { sandbox: 'danger-full-access', approvalPolicy: 'never' } }])
  assert.equal(ui.status(), 'pending')
  assert.match(ui.value('desired'), /danger-full-access.*never/)
  assert.match(ui.value('effective'), /workspace-write.*on-request/)
  await run(() => { void send() })
  assert.match(ui.value('effective'), /danger-full-access.*never/)
  await ui.choose('read-only')
  assert.equal(consent(), null)
  await click(ui.button('reset'))
  assert.match(ui.value('desired'), /read-only.*never/)
  assert.doesNotMatch(ui.value('desired'), /danger-full-access/)
})

test('a loaded Codex thread conflict reports both settings and how to detach it', async t => {
  const host = createMockPanelHost()
  const mismatch = {
    expected: { sandbox: 'workspace-write', approvalPolicy: 'on-request' },
    actual: { sandbox: 'dangerFullAccess', approvalPolicy: 'never' },
  } as const
  await host.say({ room: 'room-1', segments: [{ to: ['m2'], text: 'test' }] })
  const ui = await open(t, { ...host, async getState(id) {
    const state = await host.getState(id)
    const member = state.members[1]!
    member.permissions = { ...member.permissions!, desired: mismatch.expected, error: 'permission-mismatch',
      applyState: 'rejected', mismatch }
    Object.assign(state.deliveries[0]!, { state: 'failed', error: 'permission_mismatch', permissionMismatch: mismatch })
    return state
  } })
  const receipt = ui.root.querySelector('.sqr-receipt')!.textContent!
  assert.match(receipt, /on-request.*workspace-write.*never.*dangerFullAccess/)
  assert.match(receipt, /断开.*卸载.*重试/)
  assert.doesNotMatch(receipt, /模型 ID/)
  await click(ui.entry('m2'))
  assert.match(ui.alert(), /on-request.*workspace-write.*never.*dangerFullAccess/)
  assert.match(ui.alert(), /队列已暂停/)
  assert.match(ui.value('effective'), /尚未确认/)
})

test('full access consent is scoped to the current member and configuration revision', async t => {
  const host = createMockPanelHost()
  const room = 'room-1'
  const other = (await host.addMember({ room, name: 'Other', kind: 'codex', transport: 'app-server' })).member
  const ui = await open(t, host)
  const consent = () => ui.panel().querySelector<HTMLInputElement>('[data-action=confirm-full-access]')
  await click(ui.entry('m2'))
  await ui.choose('danger-full-access')
  await click(consent()!)
  assert.equal(ui.button('save').disabled, false)
  await run(() => { void host.setPermissions({ room, memberId: 'm2', expectedRevision: 0,
    action: 'set', values: { sandbox: 'read-only' } }) })
  assert.equal(ui.button('save').disabled, true)
  assert.equal(consent(), null)
  await ui.choose('danger-full-access')
  assert.equal(consent()!.checked, false)
  await click(consent()!)
  await click(ui.entry(other.id))
  await ui.choose('danger-full-access')
  assert.equal(consent()!.checked, false)
  assert.equal(ui.button('save').disabled, true)
  assert.deepEqual((await host.getState(room)).members.at(-1)?.permissions?.desired, {})
})

test('an edit during a CLI turn cannot be confirmed by that turn or published as chat', async t => {
  const host = createMockPanelHost({ empty: true })
  const room = (await host.createRoom({ name: 'CLI' })).room.id
  const member = (await host.addMember({ room, name: 'Once', kind: 'codex', transport: 'cli' })).member
  const ui = await open(t, host)
  await click(ui.entry(member.id))
  const start = async () => {
    await run(() => { void host.say({ room, segments: [{ to: [member.id], text: 'hello' }] }) })
    await run(() => { assert.ok(host.advance()) })
  }
  await start()
  await ui.choose('workspace-write')
  await click(ui.button('save'))
  await run(() => { assert.ok(host.advance()) })
  assert.equal(ui.status(), 'pending')
  assert.match(ui.value('effective'), /尚未确认/)
  assert.match(ui.entry(member.id).textContent ?? '', /待生效/)
  await start()
  assert.equal(ui.status(), 'pending')
  await run(() => { assert.ok(host.advance()) })
  assert.equal(ui.status(), 'applied')
  assert.match(ui.value('effective'), /workspace-write/)
  assert.equal((await host.getState(room)).messages.length, 4)
})

test('a second manager changing a member invalidates a draft and a 409 reloads the confirmed state', async t => {
  const host = createMockPanelHost()
  const room = (await host.listRooms()).rooms[0]!.id
  const memberId = 'm1'
  const updates: Update[] = []
  const ui = await open(t, { ...host,
    async setPermissions(input) {
      updates.push(input)
      await host.setPermissions({ room, memberId, action: 'reset', expectedRevision: 1 })
      return host.setPermissions(input)
    },
  })
  await click(ui.entry(memberId))
  await ui.choose('allow')
  await run(() => { void host.setPermissions({ room, memberId, action: 'set', expectedRevision: 0, values: { permission: 'read-only' } }) })
  assert.match(ui.alert(), /重新选择/)
  assert.equal(ui.button('save').disabled, true)
  assert.match(ui.value('effective'), /read-only/)
  await ui.choose('allow')
  await click(ui.button('save'))
  assert.equal(updates.length, 1)
  assert.equal(updates[0]?.expectedRevision, 1)
  assert.match(ui.alert(), /重新选择/)
  assert.equal(ui.selector().value, '')
  assert.match(ui.value('effective'), /v2.*reject/)
})

test('a late command response cannot overwrite a newer SSE confirmation or another room', async t => {
  const host = createMockPanelHost({ empty: true })
  await host.createRoom({ name: 'Other' })
  const room = (await host.createRoom({ name: 'Current' })).room.id
  const memberId = (await host.addMember({ room, name: 'Dev', kind: 'codex', transport: 'app-server' })).member.id
  let release: (() => void) | undefined
  const ui = await open(t, { ...host,
    async setPermissions(input) {
      const response = await host.setPermissions(input)
      await new Promise<void>(resolve => { release = resolve })
      return response
    },
  })
  await click(ui.entry(memberId))
  assert.match(ui.panel().textContent ?? '', /下次建立会话/)
  await ui.choose('workspace-write')
  await click(ui.button('save'))
  assert.ok(release)
  assert.equal(ui.button('reset').disabled, true)
  await run(() => {
    void host.setPermissions({ room, memberId, expectedRevision: 1, action: 'set', values: { sandbox: 'read-only' } })
    void host.say({ room, segments: [{ to: [memberId], text: 'run' }] })
    while (host.advance()) { /* complete the next turn */ }
  })
  assert.match(ui.value('effective'), /v2.*read-only/)
  await run(() => release?.())
  assert.equal(ui.status(), 'applied')
  assert.match(ui.value('desired'), /v2.*read-only/)
  await click(ui.button('reset'))
  await click(byText(ui.root, 'Other'))
  await run(() => release?.())
  assert.equal(ui.panel(), null)
  assert.equal(ui.root.querySelectorAll('.sqr-chip').length, 0)
})

test('an accepted write waits for the feed and a rejected or unconfirmed revision retains its last known value', async t => {
  const host = createMockPanelHost()
  const memberId = 'm2'
  let emit: ((event: RoomEventV2) => void) | undefined
  const sender: PanelHost = {
    ...host,
    async getState(room) {
      const snapshot = await host.getState(room)
      snapshot.members[1]!.permissions = { ...permissionStates.initial, memberId }
      return snapshot
    },
    subscribe(room, fn, connected) {
      emit = fn
      return host.subscribe(room, fn, connected)
    },
    async setPermissions() { return { version: 2, ok: true, permissions: { ...permissionStates.pending, memberId } } },
  }
  const ui = await open(t, sender)
  const roomId = (await host.listRooms()).rooms[0]!.id
  const member = (await host.getState(roomId)).members[1]!
  await click(ui.entry(memberId))
  await ui.choose('read-only')
  await click(ui.button('save'))
  assert.match(ui.panel().textContent ?? '', /正在同步/)
  assert.match(ui.value('effective'), /v3.*workspace-write/)
  const send = (cursor: number, key: keyof typeof permissionStates) => run(() => emit?.({
    version: 2, type: 'member', roomId, streamId: 'stream-' + roomId, cursor, member: { ...member, permissions: { ...permissionStates[key], memberId } },
  }))
  await send(1, 'pending')
  assert.equal(ui.status(), 'pending')
  await send(2, 'rejected')
  assert.equal(ui.status(), 'rejected')
  assert.match(ui.alert(), /拒绝/)
  await send(1, 'applied')
  assert.equal(ui.status(), 'rejected')
  await send(3, 'unknown')
  assert.match(ui.alert(), /未能确认/)
  assert.match(ui.value('effective'), /v3.*workspace-write/)
  assert.match(ui.value('desired'), /v4.*read-only/)
})

test('confirmation requests supersede an earlier snapshot even without an event stream', async t => {
  const host = createMockPanelHost()
  let release: (() => void) | undefined
  let reads = 0
  const ui = await open(t, {
    ...host,
    subscribe(_room, _event, connected) { connected(true); return () => {} },
    async getState(id) {
      const snapshot = await host.getState(id)
      if (++reads === 2) await new Promise<void>(resolve => { release = resolve })
      return snapshot
    },
  })
  await click(ui.entry('m1'))
  await ui.choose('allow')
  await click(ui.button('save'))
  assert.ok(release)
  assert.match(ui.panel().textContent ?? '', /正在同步/)
  await click(byText(ui.panel(), '重新加载'))
  assert.match(ui.value('effective'), /v1.*allow/)
  await run(() => release?.())
  assert.match(ui.value('effective'), /v1.*allow/)
  assert.doesNotMatch(ui.panel().textContent ?? '', /正在同步/)
})

test('an unavailable capability query can retry and a read-only route cannot be edited', async t => {
  const host = createMockPanelHost()
  let calls = 0
  const ui = await open(t, {
    ...host,
    async listBackends(input) {
      if (++calls === 1) throw new Error('PRIVATE')
      const catalog = await host.listBackends(input)
      return { ...catalog, backends: catalog.backends.map(row => ({ ...row,
        permissionFields: row.permissionFields.map(field => ({ ...field, updateAt: null })) })) }
    },
  })
  assert.equal(calls, 0)
  await click(ui.entry('m1'))
  assert.equal(ui.selector(), null)
  assert.doesNotMatch(ui.alert(), /PRIVATE/)
  await click(byText(ui.panel(), '重新加载'))
  assert.equal(calls, 2)
  assert.match(ui.panel().textContent ?? '', /没有可编辑/)
  assert.equal(ui.button('save'), null)
  assert.equal(ui.button('reset'), null)
})
