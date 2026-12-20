import test from 'node:test'
import assert from 'node:assert/strict'
import type { ModelCatalog, ModelQuery, MemberInput } from '../../contracts/room-ui/v2.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import { click, run, setValue, byText } from './harness.js'
import { mount } from './mount.js'

function controls(root: HTMLElement) {
  return {
    field(name: string) {
      return root.querySelector<HTMLSelectElement>('[data-field="' + name + '"]')!
    },
    byLabel(label: string) {
      return Array.from(root.querySelectorAll('.sqr-add label.sqr-field')).find(
        node => node.querySelector('.sqr-field-label')?.textContent === label,
      )!.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!
    },
    action(key: string) { return root.querySelector<HTMLButtonElement>('[data-action="' + key + '"]')! },
    open: () => click(byText(root, '＋ 添加成员')),
  }
}

test('the picker sends real model IDs and dependent effort, clearing stale choices on provider and transport changes', async t => {
  const host = createMockPanelHost()
  const requests: ModelQuery[] = []
  const list = host.listModels!.bind(host)
  host.listModels = input => { requests.push(input); return list(input) }
  const add = host.addMember.bind(host)
  const payloads: MemberInput[] = []
  host.addMember = input => { payloads.push(structuredClone(input)); return add(input) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  assert.equal(requests.length, 0)
  await ui.open()
  await setValue(ui.byLabel('名字'), 'dev')
  await setValue(ui.byLabel('后端'), 'codex')
  await setValue(ui.byLabel('连接方式'), 'app-server')
  assert.match(ui.field('model').textContent!, /GPT-6.3-Astra/)
  await setValue(ui.field('model'), 'gpt-6.3-astra')
  assert.deepEqual(Array.from(ui.field('effort').options, o => o.value),
    ['', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'])
  await setValue(ui.field('effort'), 'ultra')
  await setValue(ui.field('model'), 'small')
  assert.equal(ui.field('effort').value, '')
  assert.equal(ui.field('effort').options.length, 3)
  await setValue(ui.field('provider'), 'alternate')
  assert.equal(ui.field('model').value, '')
  assert.match(ui.field('model').textContent!, /Team Fast/)
  await setValue(ui.field('model'), 'team/fast')
  await setValue(ui.field('effort'), 'off')
  await setValue(ui.byLabel('连接方式'), 'cli')
  assert.equal(ui.field('provider').value, '')
  assert.equal(ui.field('effort').value, '')
  await setValue(ui.byLabel('连接方式'), 'app-server')
  await setValue(ui.field('model'), 'gpt-6.3-astra')
  await setValue(ui.field('effort'), 'high')
  await click(byText(page.container, '加入房间'))
  assert.deepEqual(payloads, [{ room: 'room-1', name: 'dev', kind: 'codex', transport: 'app-server',
    model: 'gpt-6.3-astra', provider: 'openai', reasoningEffort: 'high' }])
  assert.equal(page.network(), 0)
})

test('ACP discovery is explicit and a Kimi CLI cannot inherit a thinking value', async t => {
  const host = createMockPanelHost()
  const requests: ModelQuery[] = []
  const list = host.listModels!.bind(host)
  host.listModels = input => { requests.push(input); return list(input) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.open()
  await setValue(ui.byLabel('后端'), 'kimi')
  await setValue(ui.byLabel('连接方式'), 'acp')
  assert(ui.field('model').disabled)
  assert(ui.field('effort').disabled)
  await click(ui.action('toggle-custom-model'))
  assert(ui.field('model-id'))
  await click(ui.action('toggle-custom-model'))
  assert(!requests.some(req => req.discover))
  await click(ui.action('load-models'))
  assert.equal(requests.at(-1)?.discover, true)
  await setValue(ui.field('model'), 'kimi-chat')
  await setValue(ui.field('effort'), 'on')
  await setValue(ui.field('model'), 'custom/quick')
  assert(ui.field('effort').disabled)
  await setValue(ui.byLabel('连接方式'), 'cli')
  assert(!ui.field('effort'))
  assert(!requests.at(-1)?.discover)
  await click(ui.action('load-models'))
  assert(ui.field('model').options.length > 1)
  assert(!ui.field('effort'))
})

test('stale provider responses cannot replace the latest menu and an unavailable catalog allows custom IDs', async t => {
  const host = createMockPanelHost()
  let late!: (catalog: ModelCatalog) => void
  const original = host.listModels!.bind(host)
  let first = true
  host.listModels = async input => {
    if (first) {
      first = false
      return new Promise(resolve => { late = catalog => resolve({ version: 2, ok: true, catalog }) })
    }
    if (input.kind === 'codex' && input.provider === 'alternate') throw new Error('PRIVATE failure')
    return original(input)
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.open()
  await setValue(ui.byLabel('后端'), 'codex')
  await setValue(ui.byLabel('连接方式'), 'app-server')
  await run(() => late({ source: 'dsh', status: 'ready', providers: [],
    models: [{ id: 'STALE', label: 'STALE', efforts: [] }] }))
  assert.doesNotMatch(page.container.textContent!, /STALE/)
  await setValue(ui.field('provider'), 'alternate')
  assert(ui.field('model-id'))
  assert.doesNotMatch(page.container.textContent!, /PRIVATE/)
})

test('existing members can change model settings without sending a message or leaking a stale revision', async t => {
  const host = createMockPanelHost()
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const ui = controls(root)
  const editing = () => click(root.querySelector('[data-member=m2] [data-action=edit-model]')!)
  await editing()
  await setValue(ui.field('model'), 'gpt-6.3-astra')
  await setValue(ui.field('effort'), 'max')
  await click(ui.action('save-model'))
  const saved = await host.getState('room-1')
  assert.equal(saved.members[1]?.modelSettings?.reasoningEffort, 'max')
  assert.equal(saved.messages.length, 0)
  await editing()
  await run(async () => { await host.setModel!({ room: 'room-1', memberId: 'm2', expectedRevision: 1, model: 'small' }) })
  assert(ui.action('save-model').disabled)
  assert.match(root.textContent!, /模型设置已更新/)
})

test('a host registry change refreshes an open native menu only and releases its listener when leaving Native', async t => {
  const host = createMockPanelHost()
  let invalidated: (() => void) | undefined
  let reads = 0
  const list = host.listModels!.bind(host)
  host.onModelsChanged = fn => { invalidated = fn; return () => { invalidated = undefined } }
  host.listModels = async query => {
    const result = await list(query)
    if (query.kind === 'dsh' && ++reads > 1) {
      assert.equal(query.provider, 'demo', 'refresh must stay on the route selected before the default changed')
      result.catalog.models.push({ id: 'new', label: 'New', efforts: [] })
    }
    return result
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.open()
  assert.equal(reads, 1)
  await setValue(ui.field('model'), 'demo-chat')
  await setValue(ui.field('effort'), 'high')
  assert.equal(reads, 1)
  await run(() => invalidated!())
  assert.match(ui.field('model').textContent!, /New/)
  assert.equal(ui.field('model').value, 'demo-chat')
  assert.equal(ui.field('effort').value, 'high')
  await setValue(ui.byLabel('后端'), 'codex')
  assert.equal(invalidated, undefined)
})

test('the host opt-in notice follows the Kimi ACP route and never becomes a member setting', async t => {
  const host = createMockPanelHost()
  const catalog = host.listBackends.bind(host)
  host.listBackends = async input => {
    const result = await catalog(input)
    return { ...result, backends: result.backends.map(row => row.kind === 'kimi' && row.transport === 'acp'
      ? { ...row, shareKimiWithWeb: true as const } : row) }
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const ui = controls(page.container)
  await ui.open()
  await setValue(ui.byLabel('后端'), 'kimi')
  await setValue(ui.byLabel('连接方式'), 'acp')
  assert.match(page.container.textContent!, /Kimi CLI 和 Kimi Web/)
  await setValue(ui.byLabel('连接方式'), 'cli')
  assert.doesNotMatch(page.container.textContent!, /Kimi CLI 和 Kimi Web/)
})
