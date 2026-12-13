/** Two real IPC workers with simulated model backends. No DSH context or login. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../../src/store.js'
import { createHub } from '../../src/hub.js'
import { waitUntil } from '../helpers.js'

function startServer(kind, cwd) {
  const child = fork(new URL('./server.js', import.meta.url), [kind], {
    cwd, env: { HOME: cwd, PATH: process.env.PATH }, execArgv: ['--unhandled-rejections=strict'],
  })
  const pending = new Map()
  const members = new Map()
  function fail() {
    for (const request of pending.values()) request.reject(new Error('server disconnected'))
    pending.clear()
  }
  child.on('error', fail)
  child.on('disconnect', fail)
  child.on('message', event => {
    if (event.type === 'session.updated') {
      members.get(event.memberId).adapter.sessionId = event.id
      return
    }
    const request = pending.get(event.executionId)
    if (!request) return
    if (event.type === 'text.delta') return request.onDelta(event.text)
    pending.delete(event.executionId)
    if (event.type === 'task.result') request.resolve({ text: event.text })
    else request.reject(new Error('backend failed'))
  })
  return {
    child,
    run({ member, context, onDelta }) {
      assert.equal(member.adapter.kind, kind)
      members.set(member.id, member)
      const executionId = randomUUID()
      return new Promise((resolve, reject) => {
        pending.set(executionId, { resolve, reject, onDelta })
        child.send({ memberId: member.id, executionId, sessionId: member.adapter.sessionId,
          prompt: context.request })
      })
    },
  }
}

test('standalone Hub routes Kimi → Codex and survives a Codex worker crash', { timeout: 15000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'room-dual-'))
  const servers = new Map()
  const store = createStore(dir)
  const hub = createHub({ store, adapters: {
    run(spec) {
      const kind = spec.member.adapter.kind
      if (!servers.has(kind)) {
        const server = startServer(kind, dir)
        servers.set(kind, server)
        server.child.once('exit', () => {
          if (servers.get(kind) === server) servers.delete(kind)
        })
      }
      return servers.get(kind).run(spec)
    },
  } })
  t.after(async () => {
    hub.dispose()
    await Promise.all([...servers.values()].map(async ({ child }) => {
      if (child.exitCode !== null || child.signalCode !== null) return
      const closed = once(child, 'exit')
      if (child.connected) child.disconnect()
      const timer = setTimeout(() => child.kill('SIGKILL'), 2000)
      try { await closed } finally { clearTimeout(timer) }
    }))
    rmSync(dir, { recursive: true, force: true })
  })
  const roomId = store.createRoom({ name: 'standalone', cwd: dir }).id
  const kimi = store.addMember(roomId, { name: 'Kimi', kind: 'kimi', transport: 'acp' })
  const codex = store.addMember(roomId, { name: 'Codex', kind: 'codex', transport: 'app-server' })
  const chunks = []
  hub.subscribe(roomId, event => {
    if (event.type === 'delta') chunks.push(event.text)
  })
  async function round(count) {
    hub.post({ roomId, from: { kind: 'human' }, text: '@kimi investigate' })
    await waitUntil(() => hub.state(roomId).deliveries.filter(d => d.state === 'replied').length === count * 2)
    assert.deepEqual(store.messages(roomId).slice(-2).map(m => m.from.handle), ['kimi', 'codex'])
    assert.equal(chunks.at(-1), '@codex review')
  }
  await round(1)
  const a = servers.get('kimi').child
  const b = servers.get('codex').child
  assert.equal(new Set([a.pid, b.pid, process.pid]).size, 3)
  assert.ok(kimi.adapter.sessionId && codex.adapter.sessionId)
  assert.match(store.messages(roomId).at(-1).text, /resumed:false/)
  const exited = once(b, 'exit')
  b.kill('SIGKILL')
  await exited
  assert.equal(servers.has('codex'), false)
  await round(2)
  assert.equal(servers.get('kimi').child, a)
  assert.equal(a.exitCode, null)
  assert.equal(a.connected, true)
  assert.notEqual(servers.get('codex').child, b)
  assert.match(store.messages(roomId).at(-1).text, /resumed:true/)
  assert.equal(store.messages(roomId).length, 6)
  t.diagnostic('Host ' + process.pid + ' | Kimi ' + a.pid + ' | Codex ' + b.pid + ' → ' + servers.get('codex').child.pid)
})
