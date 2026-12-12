import { fileURLToPath } from 'node:url'
import { serve } from '../../src/agent/transport/node-ipc.js'
import { stdio } from '../../src/agent/transport/stdio.js'
import { kimiProvider } from '../../src/agent/protocol/kimi.js'

const script = fileURLToPath(new URL('./fake-kimi.js', import.meta.url))
serve('kimi', process.argv[3]!, kimiProvider(spec => stdio(process.execPath, [script], spec.cwd)))
