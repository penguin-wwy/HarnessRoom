/**
 * Fake `codex exec` for CLI adapter tests: records argv and stdin, writes the
 * requested last-message file, and prints a thread.started event.
 */
import { writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
let input = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) input += chunk

const outputIndex = args.indexOf('-o')
if (outputIndex >= 0) writeFileSync(args[outputIndex + 1], process.env.FAKE_CODEX_TEXT ?? 'fake answer')
if (process.env.CAPTURE_FILE) {
  writeFileSync(process.env.CAPTURE_FILE, JSON.stringify({ args, input }))
}
process.stdout.write(`${JSON.stringify({ type: 'thread.started', thread_id: 'thread-1' })}\n`)

const mode = process.env.FAKE_CODEX_MODE ?? 'success'
if (mode === 'timeout') setTimeout(() => {}, 5000)
else if (mode === 'fail') process.exit(3)
else if (mode === 'signal') process.kill(process.pid, 'SIGKILL')
