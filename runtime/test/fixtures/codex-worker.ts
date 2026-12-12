import { join } from 'node:path'
import { serve } from '../../src/agent/transport/node-ipc.js'
import { codexProvider } from '../../src/agent/protocol/codex.js'

serve('codex', process.argv[3]!, (spec, resume, signal) =>
  codexProvider(join(spec.cwd, 'mock.sock'))(spec, resume, signal))
