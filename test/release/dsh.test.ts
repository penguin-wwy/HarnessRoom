/** Opt-in installation test. Requires DSH Web, pnpm and npm registry access. */
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { Member, Room, Snapshot } from '../../contracts/room-ui/v2.js'

const run = promisify(execFile)
type Call = <T>(path: string, input?: unknown) => Promise<T>

async function waitFor<T>(read: () => Promise<T | undefined>, description: string): Promise<T> {
  const deadline = Date.now() + 30_000
  do {
    const result = await read()
    if (result !== undefined) return result
    await delay(100)
  } while (Date.now() < deadline)
  throw new Error(`Timed out waiting for ${description}`)
}

/** Each boot gets its own loopback port and owner session. Never print the sign-in link. */
async function withWeb<T>(cwd: string, env: NodeJS.ProcessEnv, patch: string, use: (call: Call) => Promise<T>): Promise<T> {
  const child = spawn('dsh', ['web', '--patch', patch, '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    cwd, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  let error: Error | undefined
  const collect = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-16_384) }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  child.on('error', err => { error = err })
  const closed = new Promise<void>(done => child.once('close', () => done()))
  try {
    const url = await waitFor(async () => {
      if (error) throw error
      if (child.exitCode !== null || child.signalCode) throw new Error('DSH stopped before opening its Web interface')
      return output.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\S*)/)?.[1]
    }, 'DSH Web')
    const login = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) })
    const cookie = login.headers.getSetCookie()[0]?.split(';')[0]
    await login.body?.cancel()
    assert.ok(cookie, 'DSH did not establish an owner session')
    const base = new URL(url).origin + '/dsh-harness-room/api/v2/'
    return await use(async <R>(path: string, input?: unknown) => {
      const response = await fetch(base + path, {
        method: input === undefined ? 'GET' : 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input), signal: AbortSignal.timeout(8_000),
      })
      assert.ok(response.ok, `Room API returned ${response.status} for ${path.split('?')[0]}`)
      return await response.json() as R
    })
  } finally {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
    try { await closed } finally { clearTimeout(timer) }
  }
}

test('install the release, send a Native turn, restart and remove it from an empty DSH profile', async t => {
  const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  const folder = resolve('.local', 'releases', 'v' + version)
  const filename = `${name}-${version}.tgz`
  const archive = join(folder, filename)
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
  assert.equal(readFileSync(join(folder, 'SHA256SUMS'), 'utf8').trim(), digest + '  ' + filename)

  const dir = mkdtempSync(join(tmpdir(), 'room-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cwd = join(dir, 'workspace')
  mkdirSync(cwd)
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH, HOME: dir, DSH_HOME: join(dir, 'dsh'), PNPM_HOME: join(dir, 'pnpm'),
    XDG_DATA_HOME: join(dir, 'data'), XDG_CACHE_HOME: join(dir, 'cache'), XDG_CONFIG_HOME: join(dir, 'config'),
    DSH_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', CI: 'true', NO_COLOR: '1',
  }
  const cli = async (...args: string[]) => (await run('dsh', args, {
    cwd, timeout: 120_000, env: { ...env, HTTPS_PROXY: process.env.HTTPS_PROXY, HTTP_PROXY: process.env.HTTP_PROXY },
  })).stdout
  const config = () => cli('web', '--dump-config')
  const before = await config()
  assert.ok(!before.includes(name))
  await cli('plugin', '--profile', 'web', 'add', archive)
  assert.ok((await config()).includes(name), 'DSH did not load the release bundle')

  let turns = 0
  const answer = 'Local release check complete.'
  const model = createServer((req, res) => {
    req.resume()
    if (req.url !== '/v1/chat/completions') return res.writeHead(404).end()
    turns++
    const chunk = { id: randomUUID(), model: 'fixture', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000) }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: ' + JSON.stringify({ ...chunk, choices: [{ index: 0, delta: { role: 'assistant', content: answer }, finish_reason: null }] }) + '\n\n')
    res.write('data: ' + JSON.stringify({ ...chunk, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n')
    res.end('data: [DONE]\n\n')
  })
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  t.after(() => { model.close(); model.closeAllConnections() })
  const address = model.address()
  assert.ok(address && typeof address === 'object')
  const patch = join(dir, 'fixture.yml')
  env.ROOM_TEST_MODEL_KEY = 'local-fixture'
  writeFileSync(patch, JSON.stringify([
    { id: 'session-title-llm', disabled: true },
    { id: 'llm-pi-ai', config: { providers: { localtest: {
      api: 'openai-completions', apiKeyEnv: 'ROOM_TEST_MODEL_KEY', baseURL: `http://127.0.0.1:${address.port}/v1`,
      models: [{ id: 'fixture', contextWindow: 128000, maxTokens: 4096 }],
    } } } },
  ]))

  const saved = await withWeb(cwd, env, patch, async call => {
    assert.equal((await call<{ rooms: Room[] }>('rooms')).rooms.length, 0)
    const { room } = await call<{ room: Room }>('room', { name: 'Release', cwd, contextMode: 'full' })
    const { member } = await call<{ member: Member }>('member', {
      room: room.id, name: 'dev', kind: 'dsh', provider: 'localtest', model: 'fixture',
    })
    await call('say', { room: room.id, requestId: randomUUID(), segments: [{ to: [member.id], text: 'Check the release.' }] })
    return waitFor(async () => {
      const state = await call<Snapshot>('state?room=' + room.id)
      const task = state.deliveries[0]
      assert.notEqual(task?.state, 'failed', task?.error ?? 'Native turn failed')
      return task?.state === 'replied' ? state : undefined
    }, 'the simulated reply')
  })
  assert.equal(saved.messages.at(-1)?.text, answer)
  const reopened = await withWeb(cwd, env, patch, call => call<Snapshot>('state?room=' + saved.room.id))
  assert.deepEqual(reopened.messages, saved.messages)
  assert.deepEqual(reopened.deliveries.map(d => d.state), ['replied'])
  assert.equal(turns, 1, 'restarting DSH must not replay the turn')
  await cli('plugin', '--profile', 'web', 'remove', name)
  assert.ok(await config() === before, 'the original DSH configuration should be restored')
})
