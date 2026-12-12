/**
 * Fake ACP agent for tests: initialize, session/new, session/load,
 * session/prompt with one permission request, and session/close. It streams
 * two text chunks per prompt and never talks to a model.
 */
import { createInterface } from 'node:readline'

const rl = createInterface({ input: process.stdin })
let sessionId
let loaded = false
let counter = 0
const prompts = new Map()

const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const reply = (id, result) => write({ jsonrpc: '2.0', id, result })
const note = (method, params) => write({ jsonrpc: '2.0', method, params })

/** Start one prompt: ask for permission first, finish when it is answered. */
function startPrompt(message) {
  const permissionId = 900 + prompts.size
  prompts.set(permissionId, message.id)
  write({
    jsonrpc: '2.0',
    id: permissionId,
    method: 'session/request_permission',
    params: {
      sessionId,
      toolCall: { kind: 'execute' },
      options: [
        { optionId: 'allow', kind: 'allow_once' },
        { optionId: 'deny', kind: 'reject_once' },
      ],
    },
  })
}

/** Answer a prompt after its permission decision arrived. */
function finishPrompt(promptId, result) {
  const outcome = result?.outcome?.outcome === 'selected' ? 'allowed' : 'denied'
  const prefix = loaded ? 'loaded ' : ''
  note('session/update', {
    sessionId,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `hello ${prefix}${outcome}` } },
  })
  note('session/update', {
    sessionId,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: ' world' } },
  })
  reply(promptId, { stopReason: 'end_turn' })
}

rl.on('line', (line) => {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (typeof message.method === 'string') {
    if (message.id === undefined) return
    switch (message.method) {
      case 'initialize':
        reply(message.id, { protocolVersion: 1, agentCapabilities: { loadSession: true } })
        break
      case 'session/new':
        counter += 1
        sessionId = `sess-${counter}`
        reply(message.id, { sessionId })
        break
      case 'session/load':
        sessionId = message.params.sessionId
        loaded = true
        reply(message.id, {})
        break
      case 'session/prompt':
        startPrompt(message)
        break
      case 'session/close':
        reply(message.id, {})
        break
      default:
        reply(message.id, {})
    }
    return
  }
  if (message.id === undefined) return
  const promptId = prompts.get(message.id)
  if (promptId === undefined) return
  prompts.delete(message.id)
  finishPrompt(promptId, message.result)
})

rl.on('close', () => process.exit(0))
