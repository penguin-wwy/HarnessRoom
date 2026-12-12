import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { createHub } from '../src/hub.js'
import { createRoomRoute } from '../src/routes.js'
import { delay, silentLogger, waitUntil } from './helpers.js'

function request(path) {
  const req = new EventEmitter()
  req.url = path
  req.method = 'GET'
  req.headers = { host: '127.0.0.1:3080' }
  req.socket = { remoteAddress: '127.0.0.1' }
  return req
}

function response() {
  const res = new EventEmitter()
  res.chunks = []
  res.writeHead = (status, headers) => {
    res.status = status
    res.headers = headers ?? {}
  }
  res.write = (chunk) => {
    res.chunks.push(String(chunk))
    return true
  }
  res.end = (chunk) => {
    if (chunk !== undefined) res.chunks.push(String(chunk))
  }
  return res
}

test('streams room events over the SSE route and stops on close', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-room-routes-'))
  const store = createStore(dir, silentLogger)
  const adapters = {
    async run({ member }) {
      return { text: `reply-${member.handle}`, sessionId: 's1' }
    },
    disposeMember() {},
    dispose() {},
  }
  const hub = createHub({ ctx: {}, store, adapters, logger: silentLogger })
  const room = store.createRoom({ name: 'sse', cwd: '/tmp' })
  store.addMember(room.id, { name: 'Alpha', kind: 'kimi', transport: 'acp' })
  const route = createRoomRoute(hub, store)
  const req = request(`/dsh-harness-room/api/events?room=${room.id}`)
  const res = response()
  try {
    await route.handler(req, res)
    assert.equal(res.status, 200)
    assert.match(res.headers['content-type'], /text\/event-stream/)
    assert.match(res.chunks.join(''), /retry: 2000/)

    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: '@alpha hi' })
    await waitUntil(() => res.chunks.join('').includes('reply-alpha'))
    const payloads = res.chunks
      .join('')
      .split('\n\n')
      .filter(part => part.startsWith('data:'))
      .map(part => JSON.parse(part.slice('data:'.length).trim()))
    assert.ok(payloads.some(payload => payload.type === 'message' && payload.message.from.handle === 'alpha'))
    assert.ok(payloads.some(payload => payload.type === 'delivery' && payload.delivery.state === 'replied'))

    req.emit('close')
    const before = res.chunks.length
    hub.post({ roomId: room.id, from: { kind: 'human', name: 'user' }, text: 'quiet' })
    await delay(60)
    assert.equal(res.chunks.length, before)
  } finally {
    hub.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})
