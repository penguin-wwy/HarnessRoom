/**
 * Fake ACP agent for tests: initialize, session/new, session/load,
 * session/prompt with one permission request, and session/close. It streams
 * two text chunks per prompt and never talks to a model. Environment switches
 * inject RPC errors, a hanging prompt, exit-on-prompt and stderr.
 */
import { createInterface } from 'node:readline'
import { writeFileSync } from 'node:fs'

const rl = createInterface({ input: process.stdin })
let sessionId
let loaded = false
let counter = 0
const prompts = new Map()
const rpcError = process.env.FAKE_ACP_RPC_ERROR ?? ''
const rpcMessage = process.env.FAKE_ACP_ERROR_MESSAGE ?? 'fake acp failure'
const promptNever = process.env.FAKE_ACP_PROMPT_NEVER === '1'
const exitOnPrompt = process.env.FAKE_ACP_EXIT_ON_PROMPT === '1'
const stopReason = process.env.FAKE_ACP_STOP_REASON ?? 'end_turn'
const cancelOnce = process.env.FAKE_ACP_CANCEL_ONCE === '1'
const lateUpdate = process.env.FAKE_ACP_LATE_UPDATE
let promptCount = 0

if (process.env.FAKE_ACP_STARTED_FILE) writeFileSync(process.env.FAKE_ACP_STARTED_FILE, 'started')
if (process.env.FAKE_ACP_STDERR) process.stderr.write(process.env.FAKE_ACP_STDERR)

const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const reply = (id, result) => write({ jsonrpc: '2.0', id, result })
const rejectRpc = (id) => write({ jsonrpc: '2.0', id, error: { code: -32001, message: rpcMessage } })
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
  promptCount += 1
  const outcome = result?.outcome?.outcome === 'selected' ? 'allowed' : 'denied'
  const prefix = loaded ? 'loaded ' : ''
  const customText = process.env.FAKE_ACP_REPLY_TEXT
  const useCustom = customText !== undefined && (!cancelOnce || promptCount === 1)
  const first = useCustom ? customText : `hello ${prefix}${outcome}`
  note('session/update', {
    sessionId,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: first } },
  })
  if (!useCustom) {
    note('session/update', {
      sessionId,
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: ' world' } },
    })
  }
  const actualStop = cancelOnce
    ? promptCount === 1 ? 'cancelled' : 'end_turn'
    : stopReason
  reply(promptId, { stopReason: actualStop })
  if (actualStop === 'cancelled' && lateUpdate !== undefined) {
    setTimeout(() => {
      note('session/update', {
        sessionId,
        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: lateUpdate } },
      })
    }, 20)
  }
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
        if (rpcError === 'initialize') rejectRpc(message.id)
        else reply(message.id, { protocolVersion: 1, agentCapabilities: { loadSession: true } })
        break
      case 'session/new':
        if (rpcError === 'session-new') {
          rejectRpc(message.id)
          break
        }
        counter += 1
        sessionId = `sess-${counter}`
        reply(message.id, { sessionId, configOptions: [
          { id: 'model', category: 'model', currentValue: 'fixture-kimi' },
          { id: 'thinking', category: 'thought_level', currentValue: 'medium' },
        ] })
        break
      case 'session/load':
        if (rpcError === 'session-load') {
          rejectRpc(message.id)
          break
        }
        sessionId = message.params.sessionId
        loaded = true
        reply(message.id, { models: { currentModelId: 'provider/fixture-resumed' },
          configOptions: [{ id: 'thinkingEffort', category: 'thought_level', currentValue: 'high' }] })
        break
      case 'session/prompt':
        if (rpcError === 'session-prompt') {
          rejectRpc(message.id)
          break
        }
        if (exitOnPrompt) {
          process.exit(1)
          break
        }
        if (promptNever) break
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
