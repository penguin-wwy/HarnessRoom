import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { createLineRpc } from '../src/jsonrpc.js'
import { waitUntil } from './helpers.js'

/**
 * Wire one client to in-memory streams and record every frame it writes.
 * @param {object} [handlers] - server request and notification handlers.
 */
function harness(handlers = {}) {
  const input = new PassThrough()
  const output = new PassThrough()
  const frames = []
  let buffer = ''
  output.setEncoding('utf8')
  output.on('data', (chunk) => {
    buffer += chunk
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line !== '') frames.push(JSON.parse(line))
    }
  })
  const rpc = createLineRpc({ input, output, label: 'test', ...handlers })
  return {
    rpc,
    frames,
    send(message) {
      input.write(`${JSON.stringify(message)}\n`)
    },
  }
}

test('resolves a request by its JSON-RPC id', async () => {
  const client = harness()
  try {
    const pending = client.rpc.request('ping', { value: 1 }, { timeoutMs: 1000 })
    await waitUntil(() => client.frames.length === 1)
    assert.equal(client.frames[0].method, 'ping')
    client.send({ jsonrpc: '2.0', id: client.frames[0].id, result: { pong: true } })
    assert.deepEqual(await pending, { pong: true })
  } finally {
    client.rpc.close()
  }
})

test('rejects a request answered with a JSON-RPC error', async () => {
  const client = harness()
  try {
    const pending = client.rpc.request('fail', {}, { timeoutMs: 1000 })
    await waitUntil(() => client.frames.length === 1)
    client.send({ jsonrpc: '2.0', id: client.frames[0].id, error: { code: -32000, message: 'nope' } })
    await assert.rejects(pending, /nope/)
  } finally {
    client.rpc.close()
  }
})

test('delivers notifications and answers server requests', async () => {
  const notifications = []
  const client = harness({
    onNotification: (method, params) => { notifications.push({ method, params }) },
    onRequest: async (method) => method === 'ask' ? 'yes' : undefined,
  })
  try {
    client.send({ jsonrpc: '2.0', method: 'note', params: { value: 2 } })
    await waitUntil(() => notifications.length === 1)
    assert.deepEqual(notifications[0], { method: 'note', params: { value: 2 } })

    client.send({ jsonrpc: '2.0', id: 9, method: 'ask', params: {} })
    await waitUntil(() => client.frames.some(frame => frame.id === 9))
    const answer = client.frames.find(frame => frame.id === 9)
    assert.equal(answer.result, 'yes')
  } finally {
    client.rpc.close()
  }
})

test('fails a waiting request when the connection closes', async () => {
  const client = harness()
  const pending = client.rpc.request('slow', {}, { timeoutMs: 5000 })
  client.rpc.close(new Error('bye'))
  await assert.rejects(pending, /bye/)
})

test('times out and aborts requests', async () => {
  const client = harness()
  try {
    await assert.rejects(client.rpc.request('silent', {}, { timeoutMs: 20 }), /timed out/)
    const controller = new AbortController()
    const pending = client.rpc.request('abortable', {}, { timeoutMs: 5000, signal: controller.signal })
    controller.abort()
    await assert.rejects(pending, /aborted/)
  } finally {
    client.rpc.close()
  }
})
