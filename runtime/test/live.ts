/** Opt-in real account smoke test, never part of npm test. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createRuntime } from '../src/index.js'

const kind = process.argv[2]
if (kind !== 'kimi' && kind !== 'codex') throw new Error('Choose kimi or codex')
const cwd = await mkdtemp(join(tmpdir(), 'agent-room-live-'))
const host = createRuntime()
const adapter = host.adapters.register({ memberId: 'probe', kind, cwd })
const marker = randomUUID().slice(0, 8)
let chunks = 0
adapter.subscribe(event => {
  if (event.name === 'text.delta') chunks++
})

async function run(input: string, cancel = false) {
  const taskId = randomUUID()
  const executionId = randomUUID()
  // This is a time bound for the test harness only.
  const guard = setTimeout(() => { void adapter.cancel(taskId) }, 90_000)
  try {
    const pending = adapter.execute({ taskId, executionId, input: 'No tools. ' + input })
    if (cancel) {
      await delay(200)
      assert.ok(await adapter.cancel(taskId))
    }
    const result = await pending
    await adapter.ack(executionId)
    if (cancel) assert.equal(result.status, 'cancelled')
    else {
      if (result.status === 'failed') throw new Error(result.code)
      assert.equal(result.status, 'completed')
      assert.ok(result.text.includes(marker), 'Missing expected marker')
    }
    console.log(kind, result.status, 'chunks received', chunks)
  } finally {
    clearTimeout(guard)
  }
}

try {
  await adapter.connect()
  const sessionId = adapter.sessionId
  assert.ok(sessionId)
  console.log(kind, 'connected')
  if (process.argv.includes('--live')) {
    await run('Reply with only this marker: ' + marker)
    if (process.argv.includes('--cancel')) await run('Count slowly to ten.', true)
    if (process.argv.includes('--restart-worker')) {
      const worker = host.servers()[0]
      assert.ok(worker?.pid)
      process.kill(worker.pid, 'SIGKILL')
      for (let i = 0; i < 300 && host.servers().length; i++) await delay(10)
      assert.equal(adapter.status, 'disconnected')
      console.log('Stopped only the runtime worker')
    }
    await run('Repeat the marker from my first message. No additional text.')
    assert.ok(adapter.sessionId === sessionId, 'Session changed')
    assert.ok(chunks > 0, 'No streaming updates')
    console.log('Verified session continuity')
  }
} finally {
  await host.dispose()
  await rm(cwd, { recursive: true, force: true })
}
