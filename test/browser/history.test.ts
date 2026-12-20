import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { createHttpHostV2 } from '../../browser/src/host/http.js'
import { defaultSources } from '../../browser/src/host/sources.js'
import type { HistoryPage } from '../../browser/src/types.js'
import { click, run } from './harness.js'
import { mount } from './mount.js'

async function fixture() {
  const host = createMockPanelHost()
  const id = (await host.listRooms()).rooms[0]!.id
  const member = (await host.getState(id)).members[0]!
  await host.say({ room: id, segments: [{ to: [member.id], text: '@all literal' }], singleRound: true })
  while (host.advance()) { /* flush */ }
  return { host, id }
}

test('history replaces the live session, supports task and root filters, and never sends a command', async t => {
  const { host, id } = await fixture()
  const original = host.subscribe.bind(host)
  let streams = 0
  let sends = 0
  host.subscribe = (...args) => {
    streams++
    const close = original(...args)
    return () => { streams--; close() }
  }
  const say = host.say.bind(host)
  host.say = input => { sends++; return say(input) }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const button = (action: string) => root.querySelector<HTMLButtonElement>('[data-action="' + action + '"]')!
  assert.equal(streams, 1)
  await click(button('room-history'))
  assert.equal(streams, 0)
  assert.equal(root.querySelectorAll('.sqr-history-message').length, 2)
  assert.match(root.querySelector('[data-kind="message.user"]')!.textContent!, /仅本轮回复/)
  assert(!root.querySelector('.sqr-editor,.sqr-interaction,[data-action=cancel]'))
  await click(button('filter-task'))
  assert.ok(root.querySelector('[data-kind="execution.accepted"]'))
  assert(!root.querySelector('[data-kind="message.user"]'))
  await click(button('filter-thread'))
  assert(root.querySelector('[data-kind="message.user"]'))
  await click(button('history-clear'))
  await click(button('history-back'))
  assert.equal(streams, 1)
  await click(button('archives'))
  assert.equal(streams, 0)
  await host.archiveRoom({ room: id })
  await click(button('history-refresh'))
  await click(button('view-archive'))
  assert.equal(root.querySelectorAll('.sqr-history-message').length, 2)
  await click(button('history-events'))
  assert(root.querySelector('[data-kind="room.archived"]'))
  assert(!root.querySelector('.sqr-editor,.sqr-interaction,[data-action=reset]'))
  assert.equal(streams + sends, 0)
  assert.equal(page.network(), 0)
})

test('unmounted, stale and unauthorized history pages never keep a private transcript visible', async t => {
  const { host } = await fixture()
  let resolve!: (value: HistoryPage) => void
  const saved = host.getTimeline!.bind(host)
  let reads = 0
  host.getTimeline = async input => {
    reads++
    if (reads === 1) return new Promise(r => { resolve = r })
    if (reads === 3) throw Object.assign(new Error('RAW_SECRET'), { code: 'forbidden' })
    return saved(input)
  }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const button = (key: string) => root.querySelector<HTMLButtonElement>('[data-action="' + key + '"]')!
  await click(button('room-history'))
  await click(button('history-events'))
  const real = root.textContent!
  assert.match(real, /@all literal/)
  await run(() => resolve({ version: 2, ok: true, room: 'room-1', through: 1,
    items: [{ roomEventSeq: 1, recordedAt: '2026-02-02', kind: 'message.user', message: { seq: 1, sender: 'User', text: 'PRIVATE_OLD', createdAt: '2026-02-02' } }] }))
  assert.equal(root.textContent, real)
  await click(button('history-refresh'))
  assert.match(root.textContent!, /无权访问/)
  assert.doesNotMatch(root.textContent!, /PRIVATE_OLD|RAW_SECRET|@all literal/)
  assert(!root.querySelector('.sqr-history,[data-action=archives]'))
})

test('legacy directories omit all history actions even when methods are present', async t => {
  const { host } = await fixture()
  const list = host.listRooms.bind(host)
  host.listRooms = async () => ({ ok: true, version: 2, rooms: (await list()).rooms })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  assert(!page.container.querySelector('[data-action=archives],[data-action=room-history]'))
  assert(page.container.querySelector('.sqr-editor'))
})

for (const status of [401, 403]) {
  test('history clears the previous page on a host HTTP ' + status + ' without a RoomHost code', async t => {
    const { host } = await fixture()
    const http = createHttpHostV2({
      fetch: async () => new Response(JSON.stringify({ error: 'PRIVATE_DENIAL' }), { status }),
    })
    const saved = host.getTimeline!.bind(host)
    host.getTimeline = async input => input.page ? http.getTimeline!(input) : { ...await saved(input), next: 'second' }
    const { page } = await mount(defaultSources(host))
    t.after(() => page.unmount())
    const root = page.container
    const button = (key: string) => root.querySelector<HTMLButtonElement>('[data-action="' + key + '"]')!
    await click(button('room-history'))
    assert.match(root.textContent!, /@all literal/)
    await click(button('history-more'))
    assert.match(root.textContent!, /无权访问/)
    assert.doesNotMatch(root.textContent!, /PRIVATE_DENIAL|@all literal/)
    assert(!root.querySelector('.sqr-history,[data-action=archives],.sqr-editor'))
  })
}
