import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { kind } from '../../src/contracts/ipc.js'
import { serve } from '../../src/agent/transport/node-ipc.js'

serve(kind.parse(process.argv[2]), process.argv[3]!, () => async (spec, resume, signal) => {
  if (spec.model === 'slow-open') await wait(10_000, undefined, { signal })
  let calls = 0
  return {
    id: resume ?? randomUUID(),
    closed: false,
    async execute({ input }, abort, emit) {
      if (spec.model === 'stress') {
        const turn = ++calls
        const token = input.split('\n').at(-1)
        emit({ name: 'activity.changed', activity: 'generating' })
        emit({ name: 'text.delta', text: 'turn-' + turn })
        return { status: 'completed', text: 'turn-' + turn + ' ' + token }
      }
      if (spec.model === 'delegate') return { status: 'completed', text: '/delegate @b task' }
      if (spec.model === 'receiver') return { status: 'completed', text: 'received' }
      if (input === 'crash') process.exit(23)
      if (input === 'gap') {
        emit({ name: 'text.delta', text: 'missed-' })
        emit({ name: 'model.reported', model: 'restored', reasoningEffort: 'off', scope: 'turn' })
        emit({ name: 'activity.changed', activity: 'retrying' })
      }
      emit({ name: 'text.delta', text: input })
      if (input === 'hold' || input === 'gap' || (spec.model === 'hold-room' && input.endsWith('pause'))) {
        await wait(10_000, undefined, { signal: abort })
      }
      return { status: 'completed', text: input }
    },
    async dispose() {},
  }
})
