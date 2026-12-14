/** Worker fixture for v1 settlement tests: counts executions and answers by mode. */
import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { serve } from '../../../vendor/agent-room-runtime/agent/transport/node-ipc.js'
import { kind } from '../../../vendor/agent-room-runtime/contracts/ipc.js'

serve(kind.parse(process.argv[2]), process.argv[3]!, () => async (spec, resume) => {
  let executions = 0
  const id = resume ?? randomUUID()
  return {
    id,
    closed: false,
    async execute(_request, abort) {
      executions += 1
      if (process.env.ACK_TRACE) {
        appendFileSync(process.env.ACK_TRACE, JSON.stringify({
          memberId: spec.memberId, sessionId: id, executions, model: spec.model,
        }) + '\n')
      }
      if (spec.model === 'slow') {
        await wait(4000, undefined, { signal: abort }).catch(() => {})
        return abort.aborted ? { status: 'cancelled' as const } : { status: 'completed' as const, text: 'late' }
      }
      if (spec.model === 'delegate') return { status: 'completed' as const, text: '@b task' }
      if (spec.model === 'receiver') return { status: 'completed' as const, text: 'received' }
      if (spec.model === 'fail') return { status: 'failed' as const, code: 'backend_failure' as const }
      if (spec.model === 'cancel') return { status: 'cancelled' as const }
      if (spec.model === 'truncate') return { status: 'truncated' as const, text: '@b partial', reason: 'max_tokens' as const }
      if (spec.model === 'refuse') return { status: 'refused' as const, text: '@b no' }
      if (spec.model === 'interrupt') return { status: 'interrupted' as const }
      if (spec.model === 'empty') return { status: 'completed' as const, text: '' }
      return { status: 'completed' as const, text: 'reply' }
    },
    async dispose() {},
  }
})
