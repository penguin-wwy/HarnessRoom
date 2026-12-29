/** Installed by the tests under each product name. Never runs a real model. */
import { appendFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const kind = basename(process.argv[1]!)
const args = process.argv.slice(2)
const option = (flag: string) => args.find(arg => arg.startsWith(flag + '='))?.slice(flag.length + 1)
  ?? (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
const print = (event: object) => process.stdout.write(JSON.stringify(event) + '\n')

async function run() {
  let input = option('--prompt') ?? ''
  for await (const chunk of process.stdin) input += chunk.toString()
  if (kind === 'agy') {
    if (option('--input-format') !== 'stream-json' || option('--output-format') !== 'stream-json') throw new Error('format')
    input = JSON.parse(input).message.content
  }
  const flag = input.split('\n').at(-1)
  const resume = option('--session') ?? option('--conversation') ?? option('resume')
  const sessionId = flag === 'mismatch' ? 'other' : resume ?? randomUUID()
  appendFileSync('calls', JSON.stringify({ kind, args, input, resume, sessionId, pid: process.pid }) + '\n')
  const text = flag === 'delegate' ? '/delegate @peer ok' : flag === 'nonzero' || flag === 'hang'
    ? 'PRIVATE_PARTIAL\n/delegate @peer run' : 'final-' + kind
  if (flag === 'garbage') { process.stdout.write('PRIVATE_RAW'); return }
  if (flag === 'overflow') { process.stdout.write('x'.repeat(9 * 1024 * 1024)); return }
  if (kind === 'codex') {
    print({ type: 'thread.started', thread_id: sessionId })
    print({ type: 'item.completed', item: { type: 'agent_message', text: 'old' } })
    print({ type: 'item.completed', item: { type: 'agent_message', text } })
    if (flag !== 'incomplete') print({ type: 'turn.completed' })
  } else if (kind === 'kimi') {
    print({ role: 'assistant', content: 'ignored', tool_calls: [{ id: 'test' }] })
    print({ role: 'assistant', content: text })
    if (flag !== 'incomplete') print({ type: 'session.resume_hint', session_id: sessionId })
  } else if (kind === 'agy') {
    print({ event: 'init', conversation_id: sessionId, init: {} })
    print({ event: 'step_update', step_update: { text_delta: 'PRIVATE_PARTIAL' } })
    print({ event: 'result', result: { status: flag === 'incomplete' ? 'ERROR' : 'SUCCESS', conversation_id: sessionId, response: text } })
  } else if (kind === 'mcode') {
    print({ status: flag === 'incomplete' ? 'failed' : 'succeeded', output: text, sessionId,
      model: { providerId: 'test', modelId: 'selected' } })
  }
  if (flag === 'nonzero') { process.stderr.write('PRIVATE_RAW'); process.exitCode = 3 }
  if (flag === 'signal') process.kill(process.pid, 'SIGKILL')
  if (flag === 'tree' || flag === 'orphan') {
    const script = fileURLToPath(new URL('./stubborn-descendant.js', import.meta.url))
    const child = spawn(process.execPath, [script], { stdio: ['ignore', 'inherit', 'ignore'] })
    child.unref()
    for (let i = 0; !existsSync('child.pid') && i < 200; i++) await wait(10)
  }
  if (flag === 'hang' || flag === 'tree') await wait(30_000)
}

if (args[0] === 'web') await import('./fake-kimi-web.js')
else if (args[0] === 'acp') await import('./fake-kimi.js')
else await run()
