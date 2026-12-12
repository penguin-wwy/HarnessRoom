/**
 * Strict-mode probe for the Codex turn/start timeout. Run with
 * `node --unhandled-rejections=strict`; it must exit 0 after receiving the
 * timeout before the fake turn/start response is released.
 */
import { fileURLToPath } from 'node:url'
import { CodexSession } from '../../src/codex-session.js'
import { delay } from '../helpers.js'

const fixture = fileURLToPath(new URL('./fake-codex-app-server.js', import.meta.url))
const member = {
  id: 'strict-member',
  roomId: 'room-1',
  handle: 'strict',
  name: 'Strict',
  role: '',
  adapter: {
    kind: 'codex',
    cwd: process.cwd(),
    transport: 'app-server',
    command: process.execPath,
    args: [fixture],
    timeoutMs: 20,
  },
}
const session = new CodexSession({
  member,
  logger: { info() {}, warn() {} },
  onSessionId() {},
})

let message = ''
try {
  await session.prompt('hi', 20)
} catch (error) {
  message = String(error?.message ?? error)
}
const child = session.child
session.dispose()
if (child !== undefined) {
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    delay(1500),
  ])
}
if (!message.includes('codex app-server 执行超时')) {
  console.error(`unexpected result: ${message}`)
  process.exit(2)
}
console.log(message)
process.exit(0)
