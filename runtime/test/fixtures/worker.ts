import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { kind } from '../../src/contracts/ipc.js'
import { serve } from '../../src/agent/transport/node-ipc.js'

serve(kind.parse(process.argv[2]), process.argv[3]!, () => async (spec, resume, signal) => {
  if (spec.model === 'slow-open') await wait(10_000, undefined, { signal })
  return {
    id: resume ?? randomUUID(),
    closed: false,
    async execute({ input }, abort, emit) {
      if (input === 'crash') process.exit(23)
      if (input === 'gap') {
        emit({ name: 'text.delta', text: 'missed-' })
        emit({ name: 'activity.changed', activity: 'retrying' })
      }
      emit({ name: 'text.delta', text: input })
      if (input === 'hold' || input === 'gap') await wait(10_000, undefined, { signal: abort })
      return { status: 'completed', text: input }
    },
    async dispose() {},
  }
})
