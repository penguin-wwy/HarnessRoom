import { kimiProvider } from '../protocol/kimi.js'
import { kind } from '../../contracts/ipc.js'
import { serve } from '../transport/node-ipc.js'
import { SessionError, type OpenSession } from './session.js'

const backend = kind.parse(process.argv[2])
const generation = process.argv[3]
if (!generation) throw new Error('Missing server generation')

// Providers are selected locally. A command received over IPC cannot load code.
const open: OpenSession = backend === 'kimi' ? kimiProvider() : async () => { throw new SessionError('unsupported') }
serve(backend, generation, open)
