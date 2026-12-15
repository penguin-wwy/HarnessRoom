import { acpProvider } from '../protocol/acp.js'
import { kind } from '../../contracts/ipc.js'
import { serve } from '../transport/node-ipc.js'
import { codexProvider } from '../protocol/codex.js'
import { DedicatedProvider } from './backend.js'

const backend = kind.parse(process.argv[2])
const generation = process.argv[3]
if (!generation) throw new Error('Missing server generation')

// Providers are selected locally. A command received over IPC cannot load code.
serve(backend, generation, processes => backend === 'codex'
  ? codexProvider()
  : acpProvider(backend, new DedicatedProvider(processes, backend, ['acp'])))
