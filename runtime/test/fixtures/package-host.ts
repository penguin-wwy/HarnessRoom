/** Copied next to an installed tarball. All value imports must resolve from that consumer. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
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
  let loaded: object | undefined
  socket.on('message', payload => {
    const { id, method, params } = JSON.parse(payload.toString())
    const send = (message: object) => socket.send(JSON.stringify(message))
    const reply = (result: object) => send({ id, result })
    if (method === 'thread/resume' && params.sandbox === undefined) {
      assert.deepEqual(params, { threadId: 'fixture-thread', excludeTurns: true })
      assert.ok(loaded)
      return reply(loaded)
    }
    methods.push(method)
    if (method === 'initialize') return reply({})
    if (method === 'initialized') return
    if (method === 'thread/start' || method === 'thread/resume') {
      if (method === 'thread/resume') assert.equal(params.threadId, 'fixture-thread')
      assert.equal(params.model, 'custom/alias')
      const modes: Record<string, string> = {
        'read-only': 'readOnly', 'workspace-write': 'workspaceWrite', 'danger-full-access': 'dangerFullAccess',
      }
      loaded = { thread: { id: 'fixture-thread', status: { type: 'idle' } }, model: 'fixture-backend',
        reasoningEffort: 'off', approvalPolicy: params.approvalPolicy,
        sandbox: { type: modes[params.sandbox] } }
      return reply(loaded)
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
// Exercise the installed upgrade path from a pre-existing JSON directory.
const options = { dataDir: join(cwd, 'saved'), storage: 'json' as const }
const initial = api.createRuntime(options)
const pids: number[] = []
try {
  const room = initial.rooms.create({ name: 'package', cwd, members: [
    { kind: 'kimi', handle: 'kimi' }, { kind: 'codex', handle: 'codex', model: 'custom/alias' },
    { kind: 'mcode', handle: 'mini', transport: 'acp' },
    { kind: 'agy', handle: 'agy', transport: 'acp' },
    { kind: 'agy', handle: 'acli', transport: 'cli' },
    { kind: 'kimi', handle: 'kcli', transport: 'cli' },
    { kind: 'codex', handle: 'ccli', transport: 'cli' },
    { kind: 'mcode', handle: 'mcli', transport: 'cli' },
  ] })
  await room.send('@kimi delegate')
  await room.waitForIdle()
  const state = await room.getState(room.id)
  assert.deepEqual(state.deliveries.map(d => d.state), ['replied', 'replied'])
  assert.equal(state.messages.at(-1)?.text, 'checked')
  const routes = initial.listRemoteBackends()
  assert.equal(routes.length, 8)
  const bindings = (rt: typeof initial) => state.members.map(m => rt.adapters.get(m.id).sessionId)
  const countCalls = () => readFileSync('calls', 'utf8').trim().split('\n').length
  const changes: Record<string, Record<string, string>> = {
    kimi: { permission: 'read-only' }, codex: { sandbox: 'danger-full-access', approvalPolicy: 'never' },
    agy: { permission: 'ask', mode: 'accept-edits', terminalSandbox: 'enabled' }, acli: { permission: 'default', mode: 'auto', terminalSandbox: 'enabled' },
    mini: { permissionMode: 'auto' }, ccli: { sandbox: 'read-only' }, mcli: { permission: 'smart' },
  }
  await room.send('@all end_turn')
  await room.waitForIdle()
  const references = bindings(initial)
  assert(references.every(Boolean))
  assert.equal(new Set(references).size, 8)
  for (const member of state.members) {
    const values = changes[member.handle]
    if (!values) continue
    const { permissions } = await initial.application.setPermissions({ kind: 'human' }, {
      room: room.id, memberId: member.id, expectedRevision: 0, action: 'set', values,
    })
    assert.equal(permissions.configRevision, 1)
  }
  assert.equal(countCalls(), 4)
  await room.send('@all end_turn')
  await room.waitForIdle()
  const twoRounds = await room.getState(room.id)
  assert.equal(twoRounds.deliveries.length, 18)
  assert.ok(twoRounds.deliveries.every(d => d.state === 'replied' && !!d.replyMessageId))
  for (const member of twoRounds.members) {
    const changesForMember = changes[member.handle]
    if (!changesForMember) continue
    assert.equal(member.permissions?.applyState, 'applied')
    assert.deepEqual(member.permissions?.effective, changesForMember)
  }
  assert.deepEqual(bindings(initial), references)
  assert.equal(countCalls(), 8)
  const workers = await initial.inspect()
  assert.equal(workers.length, 8)
  for (const worker of workers) {
    assert.equal(worker.ownedGroups, ['kimi:persistent', 'mcode:persistent', 'agy:persistent'].includes(worker.key) ? 1 : 0)
    assert.equal(worker.worker?.awaitingAck, 0)
    assert.equal(worker.worker?.running, 0)
    pids.push(worker.pid!)
  }
  await initial.dispose()
  assert.equal(http.listening, true)
  const reopened = api.createRuntime(options)
  try {
    const restored = reopened.rooms.open(room.id)
    assert.equal(restored.getTasks().length, 0)
    assert.equal(reopened.servers().length, 0)
    assert.equal(prompts, 3)
    assert.equal(countCalls(), 8)
    assert.deepEqual(bindings(reopened), references)
    const snapshot = await restored.getState(room.id)
    assert.deepEqual(snapshot.messages, twoRounds.messages)
    assert.deepEqual(snapshot.members.map(m => m.permissions), twoRounds.members.map(m => m.permissions))
    await restored.send('@all end_turn')
    await restored.waitForIdle()
    assert.equal(restored.getTasks().length, 8)
    assert(restored.getTasks().every(task => task.state === 'completed'))
    assert.equal(prompts, 4)
    assert.equal(countCalls(), 12)
    assert.deepEqual(bindings(reopened), references)
    assert.equal(methods.filter(method => method === 'thread/start').length, 1)
    assert.equal(methods.filter(method => method === 'thread/resume').length, 2)
    for (const worker of reopened.servers()) pids.push(worker.pid!)
  } finally { await reopened.dispose() }
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  console.log(room.id)
} finally {
  await initial.dispose()
  for (const socket of sockets.clients) socket.terminate()
  sockets.close()
  http.close()
}
