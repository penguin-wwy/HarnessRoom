/** F3.5 at the panel: gap reconciliation, room isolation, outage recovery and a restarted host. */
import { click, run, setValue } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockRoomHost } from '../../contracts/room-ui/mock.js'
import { createStaticDirectory, defaultSources } from '../../browser/src/host/sources.js'
import type { DeliveryV2, MessageV2, RoomEventV2, RoomHostV1, RoomHostV2 } from '../../browser/src/types.js'
import { delivery, member, message, scripted, type ScriptEvent } from './fakes.js'
import { mount } from './mount.js'

type MockV1 = RoomHostV1 & { advance(): boolean }

/** A v2 host whose snapshots and event cursors the test writes by hand. */
function cursorHost() {
  const members = [member('m1', { handle: 'kimi', name: 'Kimi', role: '评审员' })]
  let messages: MessageV2[] = []
  let deliveries: DeliveryV2[] = []
  let snapshotCursor = 0
  const listeners = new Set<(event: RoomEventV2) => void>()
  const states: number[] = []
  const sent: unknown[] = []
  let subscriptions = 0
  let online: ((connected: boolean) => void) | null = null
  const host: RoomHostV2 = {
    async getState(room) {
      states.push(snapshotCursor)
      return {
        version: 2, ok: true, cursor: snapshotCursor,
        room: { id: room, name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: messages.length + 1, createdAt: new Date(0).toISOString() },
        members: structuredClone(members), messages: structuredClone(messages), deliveries: structuredClone(deliveries),
      }
    },
    async getHistory() {
      return { version: 2, ok: true, messages: structuredClone(messages) }
    },
    subscribe(_room, onEvent, onConnection) {
      subscriptions += 1
      listeners.add(onEvent)
      online = onConnection
      onConnection(true)
      return () => {
        subscriptions -= 1
        listeners.delete(onEvent)
        online = null
      }
    },
    async say(input) {
      sent.push(structuredClone(input))
      throw Object.assign(new Error('scripted'), { code: 'scripted' })
    },
  }
  return {
    host, states, sent,
    subscriptions: () => subscriptions,
    setSnapshot(cursor: number, next: { messages?: MessageV2[]; deliveries?: DeliveryV2[] } = {}) {
      snapshotCursor = cursor
      if (next.messages !== undefined) messages = next.messages
      if (next.deliveries !== undefined) deliveries = next.deliveries
    },
    emit(body: ScriptEvent, cursor: number) {
      for (const listener of listeners) listener(structuredClone({ ...body, version: 2, roomId: 'room-1', cursor } as RoomEventV2))
    },
    connect(connected: boolean) { online?.(connected) },
  }
}

function view(container: HTMLElement) {
  return {
    texts: () => Array.from(container.querySelectorAll('.sqr-message-text')).map(node => node.textContent),
    ids: () => Array.from(container.querySelectorAll<HTMLElement>('[data-message]')).map(node => node.dataset.message),
    drafts: () => Array.from(container.querySelectorAll('.sqr-stream .sqr-message-text')).map(node => node.textContent),
    offline: () => container.querySelector('.sqr-offline')?.textContent ?? null,
  }
}

const v1Host = () => createMockRoomHost({ empty: true }) as MockV1

test('a gap triggers one recheck, and the late event is applied once', async t => {
  const feed = cursorHost()
  const running = delivery('d1', { state: 'running', executionId: 'exec-1' })
  feed.setSnapshot(10, { messages: [message('msg-1', 1)], deliveries: [running] })
  const { page } = await mount({
    directory: createStaticDirectory([{ id: 'room-1', name: 'Compiler', protocol: 2 }]),
    admin: v1Host(), stream: { v1: v1Host(), v2: feed.host },
  })
  t.after(() => page.unmount())
  const ui = view(page.container)
  assert.deepEqual(feed.states, [10])

  // The recheck will answer with cursor 12.
  feed.setSnapshot(12, { deliveries: [{ ...running, partial: 'a' }] })
  await run(() => {
    feed.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'a' }, 11)
    feed.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'a' }, 11)
    feed.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'b' }, 13)
  })
  assert.deepEqual(feed.states, [10, 12], 'exactly one recheck')
  assert.deepEqual(ui.drafts(), ['ab'])

  // A later snapshot at 13 does not apply the event a second time.
  feed.setSnapshot(13, { deliveries: [{ ...running, partial: 'ab' }] })
  await run(() => { feed.connect(false); feed.connect(true) })
  assert.deepEqual(feed.states, [10, 12, 13])
  assert.deepEqual(ui.drafts(), ['ab'])
  assert.equal(feed.sent.length, 0)
})

test('a slow answer for room A never touches room B', async t => {
  const host = createMockRoomHost() as MockV1
  const slowId = (await host.getState(null)).rooms[0]!.id
  let release: (() => void) | null = null
  let subscriptions = 0
  const wrapped: RoomHostV1 = {
    ...host,
    getState: room => room === slowId
      ? new Promise(resolve => { release = () => { resolve(host.getState(room)) } })
      : host.getState(room),
    subscribe: (room, onEvent, onConnection) => {
      subscriptions += 1
      const off = host.subscribe(room, onEvent, onConnection)
      return () => { subscriptions -= 1; off() }
    },
  }
  const { page } = await mount(defaultSources(wrapped))
  t.after(() => page.unmount())
  const c = page.container
  await click(Array.from(c.querySelectorAll<HTMLElement>('.sqr-room')).find(node => node.textContent === 'Empty room')!)
  assert.equal(c.querySelector('.sqr-title')?.textContent, 'Empty room')
  await setValue(c.querySelector('.sqr-composer textarea')!, 'B draft')

  await run(() => { release?.() })
  assert.equal(c.querySelector('.sqr-title')?.textContent, 'Empty room')
  assert.equal(c.querySelectorAll('.sqr-chip').length, 0)
  assert.deepEqual(view(c).texts(), [])
  assert.equal(c.querySelector<HTMLTextAreaElement>('.sqr-composer textarea')?.value, 'B draft')
  assert.equal(subscriptions, 1, 'only room B stays subscribed')
})

test('after an outage the panel matches the latest snapshot, without duplicates, extra subscriptions or resends', async t => {
  const script = scripted()
  let online: ((connected: boolean) => void) | null = null
  let subscriptions = 0
  const host: RoomHostV2 = {
    ...script.host,
    subscribe: (room, onEvent, onConnection) => {
      subscriptions += 1
      online = onConnection
      const off = script.host.subscribe(room, onEvent, onConnection)
      return () => { subscriptions -= 1; off() }
    },
  }
  const { page } = await mount({
    directory: createStaticDirectory([{ id: script.roomId, name: 'Compiler', protocol: 2 }]),
    admin: v1Host(), stream: { v1: v1Host(), v2: host },
  })
  t.after(() => page.unmount())
  const ui = view(page.container)
  await run(() => {
    script.emit({ type: 'message', message: message('msg-1', 1) })
    script.emit({ type: 'delivery', delivery: delivery('d1', { state: 'running', executionId: 'exec-1' }) })
    script.emit({ type: 'delta', deliveryId: 'd1', executionId: 'exec-1', text: 'partial' })
  })
  assert.deepEqual(ui.drafts(), ['partial'])

  await run(() => online?.(false))
  assert.equal(ui.offline(), '连接已断开，显示的是最近一次快照。')
  assert.doesNotMatch(page.container.querySelector('.sqr-main')?.textContent ?? '', /\d+\s*(秒|s\b)/, 'no invented retry countdown')

  // The task finishes while the panel is offline; no event reaches it.
  script.deliveries.splice(0, script.deliveries.length, delivery('d1', { state: 'replied', executionId: 'exec-1', replyMessageId: 'msg-2' }))
  script.messages.push(message('msg-2', 2, { from: { kind: 'member', id: 'm1', handle: 'kimi', name: 'Kimi', role: '评审员' }, text: 'done', hop: 1 }))
  await run(() => online?.(true))

  const snapshot = await script.host.getState(script.roomId)
  assert.deepEqual(ui.ids(), snapshot.messages.map(entry => entry.id))
  assert.deepEqual(ui.texts(), ['msg-1', 'done'])
  assert.deepEqual(ui.drafts(), [])
  assert.equal(ui.offline(), null)
  assert.equal(subscriptions, 1, 'reconnecting does not add a subscription')
  assert.equal(script.sent.length, 0, 'reconnecting resends nothing')
  assert.equal(page.network(), 0)
})

test('a restarted host resets the cursor and its snapshot becomes the baseline', async t => {
  const feed = cursorHost()
  feed.setSnapshot(10, { messages: [message('msg-1', 1, { text: 'before' })] })
  const { page } = await mount({
    directory: createStaticDirectory([{ id: 'room-1', name: 'Compiler', protocol: 2 }]),
    admin: v1Host(), stream: { v1: v1Host(), v2: feed.host },
  })
  t.after(() => page.unmount())
  const ui = view(page.container)
  await run(() => feed.emit({ type: 'message', message: message('msg-2', 2, { text: 'later' }) }, 11))
  assert.deepEqual(ui.texts(), ['before', 'later'])

  feed.setSnapshot(0, { messages: [message('msg-9', 1, { text: 'fresh' })], deliveries: [] })
  await run(() => { feed.connect(false); feed.connect(true) })
  assert.deepEqual(ui.texts(), ['fresh'], 'the new epoch replaces the old baseline')
  await run(() => feed.emit({ type: 'message', message: message('msg-10', 2, { text: 'after' }) }, 1))
  assert.deepEqual(ui.texts(), ['fresh', 'after'])
})
