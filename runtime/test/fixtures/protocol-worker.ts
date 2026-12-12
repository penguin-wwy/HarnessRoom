import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { serve } from '../../src/agent/transport/node-ipc.js'
import { stdio } from '../../src/agent/transport/stdio.js'
import { kimiProvider } from '../../src/agent/protocol/kimi.js'
import { kind } from '../../src/contracts/ipc.js'
import { codexProvider } from '../../src/agent/protocol/codex.js'

const backend = kind.parse(process.argv[2])
const script = fileURLToPath(new URL('./fake-kimi.js', import.meta.url))
serve(backend, process.argv[3]!, backend === 'kimi'
  ? kimiProvider(spec => stdio(process.execPath, [script], spec.cwd))
  : (spec, resume, signal) => codexProvider(join(spec.cwd, 'mock.sock'))(spec, resume, signal))
