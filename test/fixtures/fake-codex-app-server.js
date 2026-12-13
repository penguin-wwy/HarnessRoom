/**
 * Fake Codex app-server for tests: initialize, thread/start, thread/resume,
 * turn/start with one approval request, item/completed and turn/completed.
 * It never talks to a model. Environment switches inject delayed or missing
 * start responses, RPC errors, failed turns, stderr and exit-on-turn behavior.
 */
import { createInterface } from 'node:readline'
import { appendFileSync, writeFileSync } from 'node:fs'

const rl = createInterface({ input: process.stdin })
let threadId = 'thread-1'
let resumed = false
let turns = 0
let approvalId = 700
const approvals = new Map()
const fail = process.env.FAKE_CODEX_FAIL === '1'
const failMessage = process.env.FAKE_CODEX_FAIL_MESSAGE ?? 'fake failure'
const rpcError = process.env.FAKE_CODEX_RPC_ERROR ?? ''
const rpcMessage = process.env.FAKE_CODEX_RPC_ERROR_MESSAGE ?? 'fake rpc failure'
const turnStartDelay = Number(process.env.FAKE_CODEX_TURN_START_DELAY_MS ?? '0')
const turnStartNever = process.env.FAKE_CODEX_TURN_START_NEVER === '1'
const turnNever = process.env.FAKE_CODEX_TURN_NEVER === '1'
const exitOnTurn = process.env.FAKE_CODEX_EXIT_ON_TURN === '1'
const closeStdoutOnTurn = process.env.FAKE_CODEX_CLOSE_STDOUT_ON_TURN === '1'
const bothApprovals = process.env.FAKE_CODEX_APPROVALS === 'both'

if (process.env.FAKE_CODEX_STARTED_FILE) writeFileSync(process.env.FAKE_CODEX_STARTED_FILE, 'started')
if (process.env.FAKE_CODEX_STDERR) process.stderr.write(process.env.FAKE_CODEX_STDERR)

const selection = params => ({
  model: process.env.FAKE_RESOLVED_MODEL ?? params.model ?? 'fixture-default',
  reasoningEffort: 'high',
})
const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const reply = (id, result) => write({ jsonrpc: '2.0', id, result })
const rejectRpc = (id) => write({ jsonrpc: '2.0', id, error: { code: -32001, message: rpcMessage } })
const note = (method, params) => write({ jsonrpc: '2.0', method, params })
const capture = (method, params) => {
  if (process.env.CAPTURE_FILE) appendFileSync(process.env.CAPTURE_FILE, `${JSON.stringify({ method, params })}\n`)
}

/** Finish one turn after its approval decisions arrived. */
function finishTurn(pending, decisions) {
  if (fail) {
    note('turn/completed', {
      threadId,
      turn: { id: pending.turnId, status: 'failed', error: { message: failMessage } },
    })
    return
  }
  const decisionText = decisions.length === 1
    ? `decision:${decisions[0]}`
    : `command:${decisions[0]} file:${decisions[1]}`
  note('item/completed', {
    threadId,
    turnId: pending.turnId,
    item: {
      id: 'item-1',
      type: 'agentMessage',
      phase: 'final_answer',
      text: `${decisionText} resumed:${resumed}`,
    },
  })
  note('turn/completed', { threadId, turn: { id: pending.turnId, status: 'completed' } })
}

/** Start one turn after the configured delay. */
function startTurn(message) {
  turns += 1
  const turnId = `turn-${turns}`
  reply(message.id, { turn: { id: turnId } })
  if (closeStdoutOnTurn) {
    process.stdout.end()
    setInterval(() => {}, 1000)
    return
  }
  if (exitOnTurn) {
    setTimeout(() => process.exit(1), 20)
    return
  }
  if (turnNever) return
  const methods = bothApprovals
    ? ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval']
    : ['item/commandExecution/requestApproval']
  const pending = { turnId, decisions: [], expected: methods.length }
  for (const method of methods) {
    const id = approvalId++
    approvals.set(id, pending)
    write({
      jsonrpc: '2.0',
      id,
      method,
      params: { threadId, availableDecisions: ['accept', 'decline'] },
    })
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
        else reply(message.id, {})
        break
      case 'thread/start':
        if (rpcError === 'thread-start') {
          rejectRpc(message.id)
          break
        }
        capture('thread/start', message.params)
        threadId = `thread-${turns + 1}`
        reply(message.id, { thread: { id: threadId, ephemeral: false }, ...selection(message.params) })
        break
      case 'thread/resume':
        if (rpcError === 'thread-resume') {
          rejectRpc(message.id)
          break
        }
        capture('thread/resume', message.params)
        threadId = message.params.threadId
        resumed = true
        reply(message.id, { thread: { id: threadId }, ...selection(message.params) })
        break
      case 'turn/start':
        if (rpcError === 'turn-start') {
          rejectRpc(message.id)
          break
        }
        if (turnStartNever) break
        if (Number.isFinite(turnStartDelay) && turnStartDelay > 0) {
          setTimeout(() => startTurn(message), turnStartDelay)
        } else {
          startTurn(message)
        }
        break
      case 'turn/interrupt':
        reply(message.id, {})
        break
      default:
        reply(message.id, {})
    }
    return
  }
  if (message.id === undefined) return
  const pending = approvals.get(message.id)
  if (pending === undefined) return
  approvals.delete(message.id)
  pending.decisions.push(message.result?.decision ?? 'none')
  if (pending.decisions.length < pending.expected) return
  finishTurn(pending, pending.decisions)
})

rl.on('close', () => process.exit(0))
