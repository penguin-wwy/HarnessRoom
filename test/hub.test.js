import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { createHub } from '../src/hub.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

/**
 * Build one room with two members and a fake adapter registry.
 * @param {(member: object) => { text: string }} replyFor - reply per member.
 * @param {number} [runDelayMs] - simulated backend latency.
 */
function setup(replyFor, runDelayMs = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const calls = []
  const disposed = []
  let concurrent = 0
  let maxConcurrent = 0
  const adapters = {
    async run({ member }) {
      concurrent += 1
      maxConcurrent = Math.max(maxConcurrent, concurrent)
      calls.push(member.handle)
      if (runDelayMs > 0) await delay(runDelayMs)
      concurrent -= 1
      return { text: replyFor(member), sessionId: `session-${member.handle}` }
    },
    disposeMember(id) {
      disposed.push(id)
    },
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'hub', cwd: '/tmp', policy: 'mention-only' })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const beta = store.addMember(room.id, { name: 'Beta', kind: 'mcode', transport: 'acp' })
  return {
    room,
    store,
    hub,
    calls,
    disposed,
    maxConcurrent: () => maxConcurrent,
    cleanup() {
      hub.dispose()
      rmSync(dir, { recursive: true, force: true })
    },
    alpha,
    beta,
  }
}

test('routes a mention to the named member only', async () => {
  const fixture = setup(member => `reply-${member.handle}`)
  try {
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hello' })
    await waitUntil(() => fixture.store.messages(fixture.room.id).length === 2)
    const [, reply] = fixture.store.messages(fixture.room.id)
    assert.equal(reply.from.handle, 'alpha')
    assert.equal(reply.text, 'reply-alpha')
    assert.deepEqual(fixture.calls, ['alpha'])
  } finally {
    fixture.cleanup()
  }
})

test('keeps a message with no mention out of every backend', async () => {
  const fixture = setup(member => `reply-${member.handle}`)
  try {
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: 'hello room' })
    await delay(120)
    assert.equal(fixture.store.messages(fixture.room.id).length, 1)
    assert.deepEqual(fixture.calls, [])
  } finally {
    fixture.cleanup()
  }
})

test('routes a member mention to the other member', async () => {
  const fixture = setup(member => member.handle === 'alpha' ? '@beta from alpha' : 'done')
  try {
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: '@alpha start' })
    await waitUntil(() => fixture.store.messages(fixture.room.id).length === 3)
    const handles = fixture.store.messages(fixture.room.id).map(message => message.from.handle ?? 'user')
    assert.deepEqual(handles, ['user', 'alpha', 'beta'])
    assert.deepEqual(fixture.calls, ['alpha', 'beta'])
  } finally {
    fixture.cleanup()
  }
})

test('stops a member-to-member chain at the hop limit', async () => {
  const fixture = setup(member => member.handle === 'alpha' ? '@beta again' : '@alpha again')
  try {
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: '@alpha start' })
    await waitUntil(() => fixture.store.messages(fixture.room.id).length >= 8, 4000)
    await delay(120)
    const messages = fixture.store.messages(fixture.room.id)
    assert.equal(messages.filter(message => message.from.kind === 'member').length, 7)
    assert.equal(fixture.calls.length, 7)
  } finally {
    fixture.cleanup()
  }
})

test('runs one signal turn per member at a time', async () => {
  const fixture = setup(member => `reply-${member.handle}`, 30)
  try {
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: '@alpha one' })
    fixture.hub.post({ roomId: fixture.room.id, from: { kind: 'human', name: 'user' }, text: '@alpha two' })
    await waitUntil(() => fixture.store.messages(fixture.room.id).length === 3)
    assert.equal(fixture.maxConcurrent(), 1)
  } finally {
    fixture.cleanup()
  }
})

test('retires member sessions when a member or room is removed', () => {
  const fixture = setup(member => `reply-${member.handle}`)
  try {
    assert.equal(fixture.hub.removeMember(fixture.room.id, fixture.alpha.handle), true)
    assert.deepEqual(fixture.disposed, [fixture.alpha.id])
    assert.equal(fixture.store.findMember(fixture.room.id, fixture.alpha.handle), undefined)
    assert.equal(fixture.hub.removeRoom(fixture.room.id), true)
    assert.deepEqual(fixture.disposed, [fixture.alpha.id, fixture.beta.id])
    assert.equal(fixture.store.getRoom(fixture.room.id), undefined)
  } finally {
    fixture.cleanup()
  }
})

test('parses mentions by handle, name or role', () => {
  const fixture = setup(member => `reply-${member.handle}`)
  try {
    const byHandle = fixture.hub.parseMentions(fixture.room.id, 'hi @alpha')
    assert.deepEqual(byHandle, [fixture.alpha.id])
    const byName = fixture.hub.parseMentions(fixture.room.id, 'hi @Alpha')
    assert.deepEqual(byName, [fixture.alpha.id])
  } finally {
    fixture.cleanup()
  }
})

test('publishes delivery receipts and live events', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run({ member, onDelta }) {
      onDelta?.('partial-')
      await gate
      return { text: `final-${member.handle}`, sessionId: 'session-1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'receipts', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const events = []
  const unsubscribe = hub.subscribe(room.id, event => events.push(event))
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'running'))
    const running = hub.state(room.id).deliveries[0]
    assert.equal(running.partial, 'partial-')
    assert.ok(events.some(event => event.type === 'delta' && event.text === 'partial-'))
    release()
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'replied'))
    assert.ok(events.some(event => event.type === 'message' && event.message.text === 'final-alpha'))
    assert.ok(events.some(event => event.type === 'member' && event.status === 'running'))
    assert.ok(events.some(event => event.type === 'member' && event.status === 'idle'))
  } finally {
    unsubscribe()
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
