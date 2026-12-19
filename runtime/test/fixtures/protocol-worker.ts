import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { serve } from '../../src/agent/transport/node-ipc.js'
import { DedicatedProvider } from '../../src/agent/server/backend.js'
import { acpProvider } from '../../src/agent/protocol/acp.js'
import { kind } from '../../src/contracts/ipc.js'
import { codexProvider } from '../../src/agent/protocol/codex.js'

const backend = kind.parse(process.argv[2])
const script = fileURLToPath(new URL('./fake-kimi.js', import.meta.url))
serve(backend, process.argv[3]!, processes => backend !== 'codex'
  ? acpProvider(backend, new DedicatedProvider(processes, process.execPath, [script, backend]))
  : (spec, resume, signal, first, purpose) => codexProvider(join(spec.cwd, 'mock.sock'))(spec, resume, signal, first, purpose))
