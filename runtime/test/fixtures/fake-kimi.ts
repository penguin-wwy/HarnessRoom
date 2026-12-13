import { createInterface } from 'node:readline'
import { appendFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

let sessionId: string = randomUUID()
let stubborn = false
const lines = createInterface({ input: process.stdin })
const send = (frame: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n')
function chunk(text: string, session = sessionId) {
  send({ method: 'session/update', params: { sessionId: session,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })
}

lines.on('line', raw => {
  const { method, params, id, result } = JSON.parse(raw)
  const reply = (result: object) => send({ id, result })
  const deny = () => send({ id, error: { code: -32001, message: 'PRIVATE_RPC @other' } })
  appendFileSync('trace', JSON.stringify({ method, params, id, result, pid: process.pid }) + '\n')
  if (id === 800) return
  switch (method) {
    case 'initialize':
      reply({ protocolVersion: 1, agentCapabilities: { loadSession: true } })
      return
    case 'session/new':
      if (existsSync('unauthenticated')) send({ id, error: { code: -32000, message: 'PRIVATE_AUTH' } })
      else if (existsSync('report-model')) reply({ sessionId, configOptions: [
        { id: 'model', currentValue: 'native-model', meta: 'PRIVATE' },
        { id: 'thinking', currentValue: 'off' },
      ] })
      else reply({ sessionId })
      return
    case 'session/load':
      if (existsSync('reject-load')) return void deny()
      sessionId = params.sessionId
      chunk('replayed history')
      if (existsSync('report-model')) reply({ models: { currentModelId: 'resumed-model' },
        configOptions: [{ category: 'thought_level', currentValue: 'medium' }] })
      else reply({})
      return
    case 'session/prompt': {
      const command = params.prompt[0].text.split('\n').at(-1)
      if (command === 'change-model') {
        for (const target of ['foreign', sessionId]) {
          send({ method: 'session/update', params: { sessionId: target, update: {
            sessionUpdate: 'config_option_update', configOptions: [
              { id: 'model', currentValue: target === sessionId ? 'routed' : 'PRIVATE' },
              { id: 'thinkingEffort', currentValue: 'high', token: 'PRIVATE' },
            ],
          } } })
        }
        chunk('selected')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (command === 'tree') {
        stubborn = true
        process.on('SIGTERM', () => {})
        const script = fileURLToPath(new URL('./stubborn-descendant.js', import.meta.url))
        spawn(process.execPath, [script], { stdio: 'ignore' })
        chunk('started')
        break
      }
      if (command === 'delegate') {
        chunk('Private notes. @codex ')
        chunk('verify the handoff')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (command === 'fail') {
        process.stderr.write('PRIVATE_STDERR')
        deny()
        break
      }
      if (command === 'hang') {
        chunk('partial @other')
        break
      }
      if (command === 'die') {
        process.stdout.end()
        break
      }
      chunk('wrong session', 'other')
      send({ id: 800, method: 'session/request_permission', params: { sessionId,
        options: [{ kind: 'allow_once', optionId: 'grant' }] } })
      chunk('hello ')
      chunk('world')
      if (command === 'delayed') {
        setTimeout(() => reply({ stopReason: 'end_turn' }), 100)
        break
      }
      if (command === 'late') {
        reply({ stopReason: 'cancelled' })
        setTimeout(() => chunk('LATE @other'), 25)
        break
      }
      if (command === 'idle-close') {
        reply({stopReason: 'end_turn'})
        setTimeout(() => process.stdout.end(), 15)
        break
      }
      reply(command === 'missing' ? {} : { stopReason: command })
      break
    }
    default: if (id != null) reply({})
  }
})
lines.on('close', () => {
  if (stubborn) return
  if (!existsSync('ignore-eof')) process.exit(0)
  setTimeout(() => process.exit(0), 1800)
})
