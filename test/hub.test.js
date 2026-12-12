import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdapters } from '../src/adapters.js'
import { createStore } from '../src/store.js'
import { createHub } from '../src/hub.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

const failureFixture = fileURLToPath(new URL('./fixtures/fake-cli-failure.js', import.meta.url))
const codexFixture = fileURLToPath(new URL('./fixtures/fake-codex-cli.js', import.meta.url))
const acpFixture = fileURLToPath(new URL('./fixtures/fake-acp-agent.js', import.meta.url))
const codexAppFixture = fileURLToPath(new URL('./fixtures/fake-codex-app-server.js', import.meta.url))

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

test('publishes a preview replacement that rolls back a failed attempt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const adapters = {
    async run({ onDelta, onReplace }) {
      onDelta?.('OLD')
      onReplace?.('')
      onDelta?.('NEW')
      return { text: 'NEW', sessionId: 'session-1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'preview', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const events = []
  const unsubscribe = hub.subscribe(room.id, event => events.push(event))
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'replied'))
    const oldDelta = events.findIndex(event => event.type === 'delta' && event.text === 'OLD')
    const replacement = events.findIndex((event, index) => index > oldDelta
      && event.type === 'delivery' && event.delivery.partial === '')
    assert.ok(oldDelta >= 0)
    assert.ok(replacement > oldDelta)
    assert.equal(hub.state(room.id).deliveries[0].partial, 'NEW')
  } finally {
    unsubscribe()
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keeps the receipt snapshot in sync with preview replacements and deltas', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run({ onReplace, onDelta }) {
      onReplace?.('thinking')
      onReplace?.('fi')
      onDelta?.('nal')
      await gate
      return { text: 'final', sessionId: 'session-1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'preview-snapshot', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const events = []
  const unsubscribe = hub.subscribe(room.id, event => events.push(event))
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries[0]?.partial === 'final')
    const live = hub.state(room.id).deliveries[0]
    assert.equal(live.state, 'running')
    assert.equal(live.partial, 'final')
    let streamed = ''
    for (const event of events) {
      if (event.type === 'delivery') streamed = event.delivery.partial
      else if (event.type === 'delta') streamed += event.text
    }
    assert.equal(streamed, 'final')
    release()
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'replied'))
    assert.equal(hub.state(room.id).deliveries[0].partial, 'final')
  } finally {
    unsubscribe()
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('does not route a mention from a rolled-back attempt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const calls = []
  const adapters = {
    async run({ member, onDelta, onReplace }) {
      calls.push(member.handle)
      if (member.handle === 'alpha') {
        onDelta?.('@beta OLD')
        onReplace?.('')
        return { text: 'NEW', sessionId: 'session-1' }
      }
      return { text: 'beta replied', sessionId: 'session-1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'rollback-route', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'acp' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => fixtureMessages(store, room.id) === 2)
    await delay(150)
    assert.deepEqual(calls, ['alpha'])
    assert.ok(store.messages(room.id).every(message => !message.text.includes('@beta OLD')))
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('broadcasts a human message once and stops member replies without mentions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const calls = []
  const adapters = {
    async run({ member }) {
      calls.push(member.handle)
      return { text: 'ok', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'broadcast', cwd: '/tmp', policy: 'broadcast' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'acp', permission: 'allow' })
  store.addMember(room.id, { name: 'Gamma', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: 'hello room' })
    await waitUntil(() => fixtureMessages(store, room.id) === 4)
    await delay(150)
    assert.equal(fixtureMessages(store, room.id), 4)
    assert.equal(calls.length, 3)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('bounds one reply tree with the per-root call budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const calls = []
  const adapters = {
    async run({ member }) {
      calls.push(member.handle)
      const others = ['alpha', 'beta', 'gamma'].filter(handle => handle !== member.handle)
      return { text: others.map(handle => `@${handle}`).join(' '), sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'budget', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'acp', permission: 'allow' })
  store.addMember(room.id, { name: 'Gamma', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha start' })
    await waitUntil(() => calls.length >= 25, 5000)
    await delay(250)
    assert.equal(calls.length, 25)
    assert.equal(fixtureMessages(store, room.id), 26)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('delivers a broadcast to every member beyond the reply budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const calls = []
  const adapters = {
    async run({ member }) {
      calls.push(member.handle)
      return { text: 'ok', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'wide-broadcast', cwd: '/tmp', policy: 'broadcast' })
  for (let index = 0; index < 30; index += 1) {
    store.addMember(room.id, { name: `Member${index}`, kind: 'kimi', transport: 'acp', permission: 'allow' })
  }
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: 'hello' })
    await waitUntil(() => fixtureMessages(store, room.id) === 31, 5000)
    assert.equal(calls.length, 30)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cancels a running delivery and discards its reply when the room is removed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run() {
      await gate
      return { text: 'late reply', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'removed', cwd: '/tmp' })
  const member = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'running'))
    assert.equal(hub.removeRoom(room.id), true)
    release()
    await delay(120)
    assert.equal(store.getRoom(room.id), undefined)
    assert.deepEqual(hub.state(room.id).deliveries, [])
    assert.equal(store.messages(room.id).length, 0)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('discards a late reply when its member is removed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run() {
      await gate
      return { text: 'late reply', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'member-removed', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'running'))
    assert.equal(hub.removeMember(room.id, 'alpha'), true)
    release()
    await delay(120)
    assert.equal(store.messages(room.id).length, 1)
    assert.equal(hub.state(room.id).deliveries[0].state, 'cancelled')
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('does not surface a backend failure that arrives after room removal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run() {
      await gate
      throw new Error('late failure')
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'late-failure', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries.some(delivery => delivery.state === 'running'))
    assert.equal(hub.removeRoom(room.id), true)
    release()
    await delay(120)
    assert.equal(store.getRoom(room.id), undefined)
    assert.deepEqual(hub.state(room.id).deliveries, [])
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('always includes the triggering message in a long context', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const contexts = []
  const adapters = {
    async run({ context }) {
      contexts.push(context)
      return { text: 'ok', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'context', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    for (let index = 0; index < 10; index += 1) {
      store.appendMessage(room.id, {
        from: { kind: 'human', name: 'user' },
        text: `${'history '.repeat(250)}#${index}`,
      })
    }
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha TRIGGER' })
    await waitUntil(() => contexts.length === 1)
    assert.match(contexts[0].request, /TRIGGER/)
    assert.doesNotMatch(contexts[0].history, /TRIGGER/)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('does not expose messages queued after the triggering message', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const contexts = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run({ context }) {
      contexts.push(context)
      if (contexts.length === 1) await gate
      return { text: 'ok', sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'queued', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha FIRST' })
    await waitUntil(() => contexts.length === 1)
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha SECOND' })
    release()
    await waitUntil(() => fixtureMessages(store, room.id) === 4)
    assert.doesNotMatch(`${contexts[0].history}\n${contexts[0].request}`, /SECOND/)
    assert.match(contexts[1].request, /SECOND/)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('prefers a handle over a name or role and tolerates punctuation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const hub = createHub({ ctx: {}, store, adapters: { run: async () => ({ text: '' }) }, logger: silentLogger })
  const room = store.createRoom({ name: 'mentions', cwd: '/tmp' })
  const alpha = store.addMember(room.id, { name: 'Alpha', role: 'beta', kind: 'kimi', transport: 'acp', permission: 'allow' })
  const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'acp', permission: 'allow' })
  try {
    assert.deepEqual(hub.parseMentions(room.id, '@beta'), [beta.id])
    assert.deepEqual(hub.parseMentions(room.id, '@beta.'), [beta.id])
    assert.deepEqual(hub.parseMentions(room.id, '@beta请看'), [beta.id])
    assert.deepEqual(hub.parseMentions(room.id, '@Alpha'), [alpha.id])
    assert.deepEqual(hub.parseMentions(room.id, '@beta2'), [])
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('does not publish or route partial CLI output after a timeout', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'cli-timeout', cwd: dir })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'cli' })
  const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
  const betaMarker = join(dir, 'beta-called.txt')
  alpha.adapter.command = process.execPath
  alpha.adapter.args = [failureFixture]
  alpha.adapter.timeoutMs = 300
  alpha.adapter.env = {
    FAKE_OUTPUT: '{"role":"assistant","content":"partial @beta"}\n',
    FAKE_CLI_MODE: 'timeout',
  }
  beta.adapter.command = process.execPath
  beta.adapter.args = [failureFixture]
  beta.adapter.env = {
    FAKE_OUTPUT: '{"role":"assistant","content":"beta ok"}\n',
    MARKER_FILE: betaMarker,
  }
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries
      .some(delivery => delivery.memberId === alpha.id && delivery.state === 'failed'), 5000)
    await delay(200)
    const messages = store.messages(room.id)
    assert.equal(messages.some(message => message.from.kind === 'member'), false)
    assert.equal(existsSync(betaMarker), false)
    const deliveries = hub.state(room.id).deliveries
    assert.equal(deliveries.filter(delivery => delivery.memberId === beta.id).length, 0)
    assert.equal(deliveries.find(delivery => delivery.memberId === alpha.id).state, 'failed')
  } finally {
    hub.dispose()
    adapters.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('routes a valid mention from a successful CLI reply', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'cli-success', cwd: dir })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'cli' })
  const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
  const betaMarker = join(dir, 'beta-called.txt')
  alpha.adapter.command = process.execPath
  alpha.adapter.args = [failureFixture]
  alpha.adapter.env = { FAKE_OUTPUT: '{"role":"assistant","content":"@beta go"}\n' }
  beta.adapter.command = process.execPath
  beta.adapter.args = [failureFixture]
  beta.adapter.env = {
    FAKE_OUTPUT: '{"role":"assistant","content":"beta reply"}\n',
    MARKER_FILE: betaMarker,
  }
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha go' })
    await waitUntil(() => fixtureMessages(store, room.id) === 3, 5000)
    assert.equal(existsSync(betaMarker), true)
    const deliveries = hub.state(room.id).deliveries
    assert.equal(deliveries.find(delivery => delivery.memberId === alpha.id).state, 'replied')
    assert.equal(deliveries.find(delivery => delivery.memberId === beta.id).state, 'replied')
  } finally {
    hub.dispose()
    adapters.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keeps CLI failure output out of history, status, receipts and prompts', async () => {
  for (const mode of ['timeout', 'fail', 'signal']) {
    const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: `cli-output-${mode}`, cwd: dir })
    const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'cli' })
    const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
    const gamma = store.addMember(room.id, { name: 'Gamma', kind: 'codex', transport: 'cli' })
    const betaMarker = join(dir, 'beta-called.txt')
    const gammaCapture = join(dir, 'gamma-capture.json')
    const stdoutMarker = `STDOUT_${mode}_MARKER`
    const stderrMarker = `STDERR_${mode}_MARKER`
    const legacyMarker = `LEGACY_${mode}_MARKER`
    alpha.adapter.command = process.execPath
    alpha.adapter.args = [failureFixture]
    alpha.adapter.timeoutMs = 300
    alpha.adapter.env = {
      FAKE_CLI_MODE: mode,
      FAKE_OUTPUT: `{"role":"assistant","content":"partial @beta ${stdoutMarker}"}\n`,
      FAKE_STDERR: `stderr ${stderrMarker}\n`,
    }
    beta.adapter.command = process.execPath
    beta.adapter.args = [failureFixture]
    beta.adapter.env = {
      FAKE_OUTPUT: '{"role":"assistant","content":"beta ok"}\n',
      MARKER_FILE: betaMarker,
    }
    gamma.adapter.command = process.execPath
    gamma.adapter.args = [codexFixture]
    gamma.adapter.env = { CAPTURE_FILE: gammaCapture }
    const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
    const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
    store.appendMessage(room.id, {
      from: { kind: 'system', name: 'system' },
      text: `@${alpha.handle} 运行失败：kimi 超时：${legacyMarker}`,
      mentions: [],
      hop: 0,
      kind: 'system',
    })
    const events = []
    const unsubscribe = hub.subscribe(room.id, event => events.push(event))
    try {
      hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha go' })
      await waitUntil(() => hub.state(room.id).deliveries
        .some(delivery => delivery.memberId === alpha.id && delivery.state === 'failed'), 5000)
      await delay(100)
      const failureNotice = store.messages(room.id).find(message => message.from.kind === 'system'
        && message.text.startsWith(`@${alpha.handle} 运行失败：`)
        && !message.text.includes(legacyMarker))
      assert.ok(failureNotice !== undefined)
      assert.match(failureNotice.text, /超时|失败/)
      for (const marker of [stdoutMarker, stderrMarker]) {
        assert.equal(failureNotice.text.includes(marker), false)
        assert.equal(JSON.stringify(events).includes(marker), false)
      }
      const alphaState = hub.state(room.id).members.find(member => member.id === alpha.id)
      const alphaDelivery = hub.state(room.id).deliveries.find(delivery => delivery.memberId === alpha.id)
      assert.match(alphaState.lastError, /超时|失败/)
      assert.match(alphaDelivery.error, /超时|失败/)
      assert.equal(alphaState.lastError.includes(stdoutMarker), false)
      assert.equal(alphaDelivery.error.includes(stderrMarker), false)
      assert.equal(existsSync(betaMarker), false)
      assert.equal(hub.state(room.id).deliveries.some(delivery => delivery.memberId === beta.id), false)

      hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@gamma check' })
      await waitUntil(() => hub.state(room.id).deliveries
        .some(delivery => delivery.memberId === gamma.id && delivery.state === 'replied'), 5000)
      const prompt = JSON.parse(readFileSync(gammaCapture, 'utf8')).input
      for (const marker of [stdoutMarker, stderrMarker, legacyMarker]) {
        assert.equal(prompt.includes(marker), false)
      }
      assert.equal(prompt.includes('partial @beta'), false)
      assert.match(prompt, /运行失败（错误详情已省略）/)
      assert.match(prompt, /@gamma check/)
    } finally {
      unsubscribe()
      hub.dispose()
      adapters.dispose()
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('keeps long-lived backend failure markers out of room state and prompts', async () => {
  for (const backend of ['acp', 'codex']) {
    const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: `long-lived-${backend}`, cwd: dir })
    const alpha = store.addMember(room.id, {
      name: 'Alpha',
      kind: backend === 'acp' ? 'kimi' : 'codex',
      transport: backend === 'acp' ? 'acp' : 'app-server',
    })
    const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
    const gamma = store.addMember(room.id, { name: 'Gamma', kind: 'codex', transport: 'cli' })
    const betaMarker = join(dir, 'beta-called.txt')
    const gammaCapture = join(dir, 'gamma-capture.json')
    const rpcMarker = `${backend.toUpperCase()}_RPC_MARKER`
    const stderrMarker = `${backend.toUpperCase()}_STDERR_MARKER`
    const legacyMarker = `${backend.toUpperCase()}_LEGACY_MARKER`
    const expected = backend === 'acp'
      ? /kimi ACP 执行失败：请求被拒绝/
      : /codex app-server 执行失败/
    alpha.adapter.command = process.execPath
    alpha.adapter.args = [backend === 'acp' ? acpFixture : codexAppFixture]
    alpha.adapter.env = backend === 'acp'
      ? {
        FAKE_ACP_STDERR: `stderr ${stderrMarker}`,
        FAKE_ACP_RPC_ERROR: 'session-prompt',
        FAKE_ACP_ERROR_MESSAGE: `@beta ${rpcMarker}`,
      }
      : {
        FAKE_CODEX_STDERR: `stderr ${stderrMarker}`,
        FAKE_CODEX_FAIL: '1',
        FAKE_CODEX_FAIL_MESSAGE: `@beta ${rpcMarker}`,
      }
    beta.adapter.command = process.execPath
    beta.adapter.args = [failureFixture]
    beta.adapter.env = {
      FAKE_OUTPUT: '{"role":"assistant","content":"beta ok"}\n',
      MARKER_FILE: betaMarker,
    }
    gamma.adapter.command = process.execPath
    gamma.adapter.args = [codexFixture]
    gamma.adapter.env = { CAPTURE_FILE: gammaCapture }
    const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
    const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
    store.appendMessage(room.id, {
      from: { kind: 'system', name: 'system' },
      text: `@${alpha.handle} 运行失败：${backend} 超时：${legacyMarker}`,
      mentions: [],
      hop: 0,
      kind: 'system',
    })
    const events = []
    const unsubscribe = hub.subscribe(room.id, event => events.push(event))
    try {
      hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha go' })
      await waitUntil(() => hub.state(room.id).deliveries
        .some(delivery => delivery.memberId === alpha.id && delivery.state === 'failed'), 5000)
      await delay(100)
      const failureNotice = store.messages(room.id).find(message => message.from.kind === 'system'
        && message.text.startsWith(`@${alpha.handle} 运行失败：`)
        && !message.text.includes(legacyMarker))
      assert.ok(failureNotice !== undefined)
      assert.match(failureNotice.text, expected)
      const alphaState = hub.state(room.id).members.find(member => member.id === alpha.id)
      const alphaDelivery = hub.state(room.id).deliveries.find(delivery => delivery.memberId === alpha.id)
      assert.match(alphaState.lastError, expected)
      assert.match(alphaDelivery.error, expected)
      for (const marker of [rpcMarker, stderrMarker]) {
        assert.equal(JSON.stringify(events).includes(marker), false)
        assert.equal(alphaState.lastError.includes(marker), false)
        assert.equal(alphaDelivery.error.includes(marker), false)
      }
      assert.equal(existsSync(betaMarker), false)
      assert.equal(hub.state(room.id).deliveries.some(delivery => delivery.memberId === beta.id), false)

      await delay(150)
      const persisted = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))
      const persistedAlpha = persisted.members[room.id].find(member => member.id === alpha.id)
      assert.equal(String(persistedAlpha.lastError).includes(rpcMarker), false)
      assert.equal(String(persistedAlpha.lastError).includes(stderrMarker), false)
      const persistedNotice = persisted.messages[room.id].find(message => message.from.kind === 'system'
        && message.text.startsWith(`@${alpha.handle} 运行失败：`)
        && !message.text.includes(legacyMarker))
      assert.ok(persistedNotice !== undefined)
      assert.equal(persistedNotice.text.includes(rpcMarker), false)
      assert.equal(persistedNotice.text.includes(stderrMarker), false)

      hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@gamma check' })
      await waitUntil(() => hub.state(room.id).deliveries
        .some(delivery => delivery.memberId === gamma.id && delivery.state === 'replied'), 5000)
      const prompt = JSON.parse(readFileSync(gammaCapture, 'utf8')).input
      for (const marker of [rpcMarker, stderrMarker, legacyMarker]) {
        assert.equal(prompt.includes(marker), false)
      }
      assert.match(prompt, /运行失败（错误详情已省略）/)
      assert.match(prompt, /@gamma check/)
    } finally {
      unsubscribe()
      hub.dispose()
      adapters.dispose()
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('publishes one cancelled receipt without leaking an ACP draft', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const room = store.createRoom({ name: 'acp-cancel', cwd: dir })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
  const betaMarker = join(dir, 'beta-called.txt')
  alpha.adapter.command = process.execPath
  alpha.adapter.args = [acpFixture]
  alpha.adapter.env = {
    FAKE_ACP_STOP_REASON: 'cancelled',
    FAKE_ACP_CANCEL_ONCE: '1',
    FAKE_ACP_REPLY_TEXT: 'partial @beta',
    FAKE_ACP_LATE_UPDATE: 'LATE_MARKER',
  }
  beta.adapter.command = process.execPath
  beta.adapter.args = [failureFixture]
  beta.adapter.env = {
    FAKE_OUTPUT: '{"role":"assistant","content":"beta ok"}\n',
    MARKER_FILE: betaMarker,
  }
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const events = []
  const unsubscribe = hub.subscribe(room.id, event => events.push(event))
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries
      .some(delivery => delivery.memberId === alpha.id && delivery.state === 'cancelled'))
    await delay(80)
    const cancelled = hub.state(room.id).deliveries.find(delivery => delivery.memberId === alpha.id)
    assert.equal(cancelled.partial, '')
    assert.equal(cancelled.replyMessageId, null)
    assert.equal(typeof cancelled.completedAt, 'number')
    assert.equal(store.messages(room.id).filter(message => message.from.kind === 'member').length, 0)
    assert.equal(store.messages(room.id).some(message => message.text.includes('LATE_MARKER')), false)
    assert.equal(events.filter(event => event.type === 'delivery'
      && event.delivery.id === cancelled.id
      && event.delivery.state === 'cancelled').length, 1)
    assert.equal(existsSync(betaMarker), false)
    assert.equal(hub.state(room.id).deliveries.some(delivery => delivery.memberId === beta.id), false)
    assert.equal(hub.state(room.id).members.find(member => member.id === alpha.id).status, 'idle')

    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha next' })
    await waitUntil(() => hub.state(room.id).deliveries
      .some(delivery => delivery.memberId === alpha.id && delivery.state === 'replied'))
    const replies = store.messages(room.id).filter(message => message.from.kind === 'member')
    assert.equal(replies.length, 1)
    assert.match(replies[0].text, /hello (allowed|denied) world/)
    assert.equal(existsSync(betaMarker), false)
  } finally {
    unsubscribe()
    hub.dispose()
    adapters.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('does not republish cancellation when a member is removed mid-turn', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const room = store.createRoom({ name: 'cancel-remove', cwd: dir })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const adapters = {
    async run({ onDelta }) {
      onDelta?.('partial @beta')
      await gate
      return { status: 'cancelled', text: '' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const events = []
  const unsubscribe = hub.subscribe(room.id, event => events.push(event))
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries
      .some(delivery => delivery.memberId === alpha.id && delivery.state === 'running'))
    hub.removeMember(room.id, alpha.handle)
    release()
    await delay(100)
    assert.equal(events.filter(event => event.type === 'delivery'
      && event.delivery.state === 'cancelled').length, 1)
    assert.equal(store.messages(room.id).length, 1)
  } finally {
    unsubscribe()
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cancels an ACP turn that produced no text', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
  const store = createStore(dir, silentLogger)
  const room = store.createRoom({ name: 'acp-cancel-empty', cwd: dir })
  const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  alpha.adapter.command = process.execPath
  alpha.adapter.args = [acpFixture]
  alpha.adapter.env = {
    FAKE_ACP_STOP_REASON: 'cancelled',
    FAKE_ACP_REPLY_TEXT: '',
  }
  const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  try {
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => hub.state(room.id).deliveries
      .some(delivery => delivery.memberId === alpha.id && delivery.state === 'cancelled'))
    await delay(50)
    const delivery = hub.state(room.id).deliveries.find(entry => entry.memberId === alpha.id)
    assert.equal(delivery.partial, '')
    assert.equal(store.messages(room.id).length, 1)
  } finally {
    hub.dispose()
    adapters.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('routes only end_turn and marks other ACP stop reasons without routing', async () => {
  const cases = [
    { reason: 'end_turn', calls: 1, note: undefined },
    { reason: 'max_tokens', calls: 0, note: /长度上限/ },
    { reason: 'max_turn_requests', calls: 0, note: /回合请求上限/ },
    { reason: 'refusal', calls: 0, note: /拒绝/ },
  ]
  for (const entry of cases) {
    const dir = mkdtempSync(join(tmpdir(), 'harness-room-hub-'))
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: `acp-${entry.reason}`, cwd: dir })
    const alpha = store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
    const beta = store.addMember(room.id, { name: 'Beta', kind: 'kimi', transport: 'cli' })
    const betaMarker = join(dir, 'beta-called.txt')
    alpha.adapter.command = process.execPath
    alpha.adapter.args = [acpFixture]
    alpha.adapter.env = {
      FAKE_ACP_STOP_REASON: entry.reason,
      FAKE_ACP_REPLY_TEXT: 'partial @beta',
    }
    beta.adapter.command = process.execPath
    beta.adapter.args = [failureFixture]
    beta.adapter.env = {
      FAKE_OUTPUT: '{"role":"assistant","content":"beta ok"}\n',
      MARKER_FILE: betaMarker,
    }
    const adapters = createAdapters({ ctx: { on() {}, get() {} }, logger: silentLogger })
    const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
    const events = []
    const unsubscribe = hub.subscribe(room.id, event => events.push(event))
    try {
      hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha go' })
      await waitUntil(() => hub.state(room.id).deliveries
        .some(delivery => delivery.memberId === alpha.id && delivery.state === 'replied'))
      const reply = store.messages(room.id).find(message => message.from.id === alpha.id)
      assert.ok(reply !== undefined)
      if (entry.note === undefined) {
        assert.equal(reply.text, 'partial @beta')
        await waitUntil(() => hub.state(room.id).deliveries
          .some(delivery => delivery.memberId === beta.id && delivery.state === 'replied'), 5000)
        assert.equal(existsSync(betaMarker), true)
        assert.equal(hub.state(room.id).deliveries
          .filter(delivery => delivery.memberId === beta.id).length, 1)
      } else {
        assert.match(reply.text, entry.note)
        await delay(200)
        assert.equal(existsSync(betaMarker), false)
        assert.equal(hub.state(room.id).deliveries.some(delivery => delivery.memberId === beta.id), false)
      }
      assert.equal(hub.state(room.id).messages.find(message => message.id === reply.id).text, reply.text)
      const emitted = events.filter(event => event.type === 'message' && event.message.id === reply.id)
      assert.equal(emitted.length, 1)
      assert.equal(emitted[0].message.text, reply.text)
    } finally {
      unsubscribe()
      hub.dispose()
      adapters.dispose()
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

/** Number of messages currently stored in one room. */
function fixtureMessages(store, roomId) {
  return store.messages(roomId).length
}
