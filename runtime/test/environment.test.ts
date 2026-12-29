import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, symlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocketServer } from 'ws'
import { inspectEnvironment } from '../src/index.js'

const bounds = { timeout: 12_000, skip: process.platform === 'win32' }

function setup(t: TestContext) {
  const dir = mkdtempSync(join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'probe-'))
  const original = process.env
  process.env = { HOME: dir, PATH: dir, CODEX_HOME: dir, KIMI_CODE_HOME: dir, MINIMAX_DATA_DIR: dir }
  t.after(() => {
    process.env = original
    rmSync(dir, { force: true, recursive: true })
  })
  const install = (name: string, body: string) => {
    writeFileSync(join(dir, name), '#!/bin/sh\necho "' + name + ' $*" >> "$HOME/trace"\n' + body + '\n', { mode: 0o700 })
  }
  return { dir, install }
}

test('diagnostics never use a session to check login or return raw command output', bounds, async t => {
  const { dir, install } = setup(t)
  install('codex', `if [ "$1" = --version ]; then
    echo "PRIVATE_WARNING" >&2
    echo "codex-cli 0.178.0"
  else
    echo "Logged in using PRIVATE_ACCOUNT" >&2
  fi`)
  install('agy', 'if [ "$1" = --version ]; then echo 1.6.5; else echo PRIVATE_ACCOUNT; fi')
  install('kimi', 'echo 2.9.0')
  install('mcode', 'echo PRIVATE_FAILURE >&2; exit 1')
  const result = await inspectEnvironment()
  assert.equal(result.sqlite.supported, true)
  assert.deepEqual(result.commands.codex, { status: 'available', version: '0.178.0', login: 'authenticated' })
  assert.deepEqual(result.commands.kimi, { status: 'available', version: '2.9.0', login: 'unknown' })
  assert.deepEqual(result.commands.agy, { status: 'available', version: '1.6.5', login: 'authenticated' })
  assert.deepEqual(result.commands.mcode, { status: 'failed', login: 'unknown' })
  assert.equal(result.daemon.status, 'missing')
  assert.deepEqual(readFileSync(join(dir, 'trace'), 'utf8').trim().split('\n').sort(),
    ['agy --version', 'agy login --status', 'codex --version', 'codex login status', 'kimi --version', 'mcode --version'])
  assert.deepEqual(readdirSync(dir).sort(), ['agy', 'codex', 'kimi', 'mcode', 'trace'])
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|\/tmp|commandLine|sessionId/)
})

test('a daemon can be available without the CLI, accepts only read-only requests and keeps its account private', bounds, async t => {
  const { dir } = setup(t)
  const socket = join(dir, 'app-server-control')
  mkdirSync(socket)
  const server = createServer()
  const daemon = new WebSocketServer({ server, path: '/rpc' })
  const methods: string[] = []
  let account: object | null = { type: 'chatgpt', email: 'PRIVATE_ACCOUNT' }
  let requiresOpenaiAuth = true
  daemon.on('connection', client => {
    client.on('message', data => {
      const { method, params, id } = JSON.parse(data.toString())
      methods.push(method)
      if (method === 'account/read') assert.deepEqual(params, { refreshToken: false })
      if (id !== undefined) client.send(JSON.stringify({
        id, result: method === 'initialize' ? { userAgent: 'PRIVATE_AGENT' } : { account, requiresOpenaiAuth },
      }))
    })
  })
  const target = join(dir, 'published.sock')
  server.listen(target)
  await once(server, 'listening')
  symlinkSync(target, join(socket, 'app-server-control.sock'))
  try {
    const result = await inspectEnvironment()
    assert.equal(result.commands.codex.status, 'missing')
    assert.deepEqual(result.daemon, { status: 'available', login: 'authenticated' })
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
    account = null
    assert.equal((await inspectEnvironment()).daemon.login, 'not-logged-in')
    requiresOpenaiAuth = false
    assert.equal((await inspectEnvironment()).daemon.login, 'not-required')
    assert.deepEqual(methods, Array(3).fill(['initialize', 'initialized', 'account/read']).flat())
    assert.equal(server.listening, true)
    for (let i = 0; daemon.clients.size && i < 50; i++) await wait(10)
    assert.equal(daemon.clients.size, 0)
  } finally {
    for (const client of daemon.clients) client.terminate()
    daemon.close()
    server.close()
  }
})

test('probe cancellation and excessive or ambiguous output fail safely', bounds, async t => {
  const { dir, install } = setup(t)
  install('codex', 'if [ "$1" = --version ]; then echo 0.1.0; else echo "PRIVATE auth failure" >&2; exit 1; fi')
  install('mcode', 'i=0; while [ "$i" -lt 1000 ]; do echo PRIVATE_SECRET; i=$((i+1)); done')
  // An abort affects all three probes. Verify overflow and ambiguous output
  // independently, so cancelling a slow process cannot mask those results.
  const check = await inspectEnvironment()
  assert.equal(check.commands.codex.login, 'unknown')
  assert.equal(check.commands.mcode.status, 'failed')
  assert.doesNotMatch(JSON.stringify(check), /PRIVATE/)

  install('kimi', 'echo "$$" > "$HOME/pid"; exec /bin/sleep 20')
  const controller = new AbortController()
  const checking = inspectEnvironment(controller.signal)
  // A fixed timeout can expire before the process has actually started on CI.
  let pid = 0
  try {
    for (let n = 0; n < 400 && !pid; n++) {
      await wait(10)
      if (readdirSync(dir).includes('pid')) pid = Number(readFileSync(join(dir, 'pid'), 'utf8'))
    }
    assert.ok(pid > 0, 'the synthetic probe did not start')
    assert.doesNotThrow(() => process.kill(pid, 0))
  } finally { controller.abort() }
  const aborted = await checking
  assert.equal(aborted.commands.kimi.status, 'timeout')
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  assert.doesNotMatch(JSON.stringify(aborted), /PRIVATE/)
})
