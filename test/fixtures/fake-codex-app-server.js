/**
 * Fake Codex app-server for tests: initialize, thread/start, thread/resume,
 * turn/start with one approval request, item/completed and turn/completed.
 * It never talks to a model.
 */
import { createInterface } from 'node:readline'

const rl = createInterface({ input: process.stdin })
let threadId = 'thread-1'
let resumed = false
let turns = 0
let approvalId = 700
const approvals = new Map()
const fail = process.env.FAKE_CODEX_FAIL === '1'

const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)
const reply = (id, result) => write({ jsonrpc: '2.0', id, result })
const note = (method, params) => write({ jsonrpc: '2.0', method, params })

/** Finish one turn after its approval decision arrived. */
function finishTurn(pending, decision) {
  if (fail) {
    note('turn/completed', {
      threadId,
      turn: { id: pending.turnId, status: 'failed', error: { message: 'fake failure' } },
    })
    return
  }
  note('item/completed', {
    threadId,
    turnId: pending.turnId,
    item: {
      id: 'item-1',
      type: 'agentMessage',
      phase: 'final_answer',
      text: `decision:${decision} resumed:${resumed}`,
    },
  })
  note('turn/completed', { threadId, turn: { id: pending.turnId, status: 'completed' } })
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
        reply(message.id, {})
        break
      case 'thread/start':
        threadId = `thread-${turns + 1}`
        reply(message.id, { thread: { id: threadId, ephemeral: false } })
        break
      case 'thread/resume':
        threadId = message.params.threadId
        resumed = true
        reply(message.id, { thread: { id: threadId } })
        break
      case 'turn/start': {
        turns += 1
        const turnId = `turn-${turns}`
        reply(message.id, { turn: { id: turnId } })
        const id = approvalId++
        approvals.set(id, { turnId })
        write({
          jsonrpc: '2.0',
          id,
          method: 'item/commandExecution/requestApproval',
          params: { threadId, turnId, availableDecisions: ['accept', 'decline'] },
        })
        break
      }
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
  finishTurn(pending, message.result?.decision ?? 'none')
})

rl.on('close', () => process.exit(0))
