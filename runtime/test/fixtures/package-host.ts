/** Copied next to an installed tarball. All value imports must resolve from that consumer. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { WebSocketServer } from 'ws'

const packageName = 'agent-room-runtime'
const api: typeof import('../../src/index.js') = await import(packageName)
const cwd = process.cwd()
const directory = join(process.env.CODEX_HOME!, 'app-server-control')
mkdirSync(directory, { recursive: true })
const http = createServer()
const sockets = new WebSocketServer({ server: http, path: '/rpc' })
const methods: string[] = []
let prompts = 0
sockets.on('connection', socket => {
  socket.on('message', payload => {
    const { id, method, params } = JSON.parse(payload.toString())
    const send = (message: object) => socket.send(JSON.stringify(message))
    const reply = (result: object) => send({ id, result })
    methods.push(method)
    if (method === 'initialize') return reply({})
    if (method === 'initialized') return
    if (method === 'thread/start' || method === 'thread/resume') {
      if (method === 'thread/resume') assert.equal(params.threadId, 'fixture-thread')
      assert.equal(params.model, 'custom/alias')
      return reply({ thread: { id: 'fixture-thread', status: { type: 'idle' } }, model: 'fixture-backend',
        reasoningEffort: 'off', sandbox: { type: 'readOnly' } })
    }
    assert.equal(method, 'turn/start')
    const threadId = params.threadId
    assert.equal(threadId, 'fixture-thread')
    const turnId = 'turn-' + ++prompts
    reply({ turn: { id: turnId } })
    send({ method: 'item/completed', params: { threadId, turnId, item: {
      type: 'agentMessage', phase: 'final_answer', text: 'checked',
    } } })
    send({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed' } } })
  })
})
http.listen(join(directory, 'app-server-control.sock'))
await once(http, 'listening')
const options = { dataDir: join(cwd, 'saved') }
const initial = api.createRuntime(options)
const pids: number[] = []
try {
  const room = initial.rooms.create({ name: 'package', cwd, members: [
    { kind: 'kimi', handle: 'kimi' }, { kind: 'codex', handle: 'codex', model: 'custom/alias' },
  ] })
  await room.send('@kimi delegate')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.deepEqual(state.deliveries.map(d => d.state), ['replied', 'replied'])
  assert.equal(state.messages.at(-1)?.text, 'checked')
  const workers = initial.servers()
  assert.equal(workers.length, 2)
  assert.equal(workers.find(s => s.key === 'kimi:persistent')?.ownedGroups, 1)
  for (const worker of workers) pids.push(worker.pid!)
  await initial.dispose()
  assert.equal(http.listening, true)
  const reopened = api.createRuntime(options)
  try {
    const restored = reopened.rooms.open(room.id)
    assert.equal(restored.getTasks().length, 0)
    assert.equal(reopened.servers().length, 0)
    assert.equal(prompts, 1)
    await restored.send('@codex one more')
    await restored.waitForIdle()
    assert.equal(restored.getTasks()[0]?.state, 'completed')
    assert.equal(prompts, 2)
    assert.equal(methods.filter(method => method === 'thread/start').length, 1)
    assert.equal(methods.filter(method => method === 'thread/resume').length, 1)
    pids.push(reopened.servers()[0]!.pid!)
  } finally { await reopened.dispose() }
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  console.log(room.id)
} finally {
  await initial.dispose()
  for (const socket of sockets.clients) socket.terminate()
  sockets.close()
  http.close()
}
