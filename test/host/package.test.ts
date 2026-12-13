/** F3.6e: the installable package and three mount, reload and unload cycles. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import type { V2Room, V2Rooms } from '../../src/integrations/dsh/http.js'
import { waitUntil } from '../helpers.js'
import { fakeContext, fakeRuntime } from './fakes.js'

const run = promisify(execFile)
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function temp(t: { after(fn: () => void): void }, prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function tree(dir: string, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? tree(join(dir, entry.name), prefix + entry.name + '/') : [prefix + entry.name])
}

test('the tarball installs outside the repository and resolves its entries', async t => {
  const dir = temp(t, 'room-pack-')
  // The cache lives in the temp directory, so packing needs no network and no home directory.
  const { stdout } = await run('npm', ['pack', '--pack-destination', dir, '--ignore-scripts', '--cache', join(dir, 'npm-cache')], { cwd: root })
  const tarball = join(dir, stdout.trim().split('\n').at(-1)!)
  await run('tar', ['-xzf', tarball, '-C', dir])
  const installed = join(dir, 'package')
  const files = tree(installed)

  for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/zh.json', 'locale/en.json',
    'contracts/room-ui/v1.d.ts', 'contracts/room-ui/v2.d.ts', 'dist/src/integrations/dsh/plugin.js', 'dist/src/store.js']) {
    assert.ok(files.includes(entry), `the package ships ${entry}`)
  }
  // No fixtures, mocks, design notes, local configuration or dependencies travel with it.
  for (const file of files) {
    assert.doesNotMatch(file, /^(test|scripts|browser|runtime|node_modules|\.local)\//, file)
    assert.doesNotMatch(file, /mock|scenarios|\.test\.|\.spec\.|DESIGN|REVIEW|ARCHITECTURE/, file)
  }
  assert.equal(readFileSync(join(installed, 'client.js'), 'utf8'), readFileSync(join(root, 'client.js'), 'utf8'))

  // From outside the repository the entry loads and exposes the plugin contract.
  const entry = await import(pathToFileURL(join(installed, 'index.js')).href) as {
    name: string; inject: string[]; apply(ctx: unknown, config?: unknown): () => Promise<void>
  }
  assert.equal(entry.name, 'harness-room')
  assert.deepEqual([...entry.inject], ['webServer', 'tools'])
  assert.equal(typeof entry.apply, 'function')

  // The route, tools and stores of the installed copy mount against a fake host.
  const fake = fakeContext()
  const runtime = fakeRuntime()
  const dispose = entry.apply(fake.ctx, { dataDir: join(dir, 'data') })
  assert.equal(fake.routes.length, 1)
  assert.equal(fake.tools.length, 7)
  await dispose()
  assert.equal(fake.routes.length, 0)
  assert.equal(fake.tools.length, 0)
  assert.equal(runtime.disposed(), 0, 'the stand-in Runtime of this test was never handed to the entry')
})

test('three mount, reload and unload cycles leave nothing behind', async t => {
  const dir = temp(t, 'room-cycles-')
  let subscriptions = 0
  const room: V2Room = {
    id: 'room-v2',
    async getState() { return { room: { id: 'room-v2', name: 'V2', contextMode: 'group', cwd: '/x', nextSeq: 1, createdAt: '' }, members: [], messages: [], deliveries: [], cursor: 0 } },
    async getHistory() { return { messages: [] } },
    async say() { return { message: { id: 'msg-1', seq: 1 } } },
    subscribe() { subscriptions += 1; return () => { subscriptions -= 1 } },
  }
  const rooms: V2Rooms = { protocolOf: id => (id === 'room-v2' ? 2 : undefined), get: id => (id === 'room-v2' ? room : undefined) }
  const runtime = fakeRuntime()
  const tool = (tools: ReturnType<typeof fakeContext>['tools'], name: string) => tools.find(entry => entry.name === name)!
  let waiting: unknown
  const roomIds: string[] = []

  for (let cycle = 1; cycle <= 3; cycle += 1) {
    const fake = fakeContext()
    const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime, rooms })
    try {
      assert.equal(fake.routes.length, 1, `cycle ${cycle}: one route`)
      assert.equal(fake.tools.length, 7, `cycle ${cycle}: seven tools`)
      assert.equal(new Set(fake.tools.map(entry => entry.name)).size, 7)

      // Work of every kind: a room, a native member, a turn, a stream and a wait.
      const created = await tool(fake.tools, 'harness_room_create').execute({ name: `Native room ${cycle}` }) as { room: { id: string } }
      roomIds.push(created.room.id)
      await tool(fake.tools, 'harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
      await tool(fake.tools, 'harness_room_say').execute({ room: created.room.id, text: '@native hi' })
      // The last cycle unloads while the turn is still in flight; the others let it finish.
      if (cycle < 3) {
        await waitUntil(async () => (await tool(fake.tools, 'harness_room_history').execute({ room: created.room.id }) as { messages: unknown[] }).messages.length === 2)
      }
      waiting = tool(fake.tools, 'harness_room_wait').execute({ room: created.room.id, timeoutMs: 60_000 })
      const req = Object.assign(new EventEmitter(), { url: '/dsh-harness-room/api/v2/events?room=room-v2', method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } })
      const res = Object.assign(new EventEmitter(), { writeHead() {}, write() { return true }, end() {} })
      await fake.routes[0]!.handler(req, res)
      assert.equal(subscriptions, 1, `cycle ${cycle}: the stream is subscribed`)
      // The first cycle creates the agent; a later cycle resumes the saved binding.
      assert.equal(fake.dsh.creates + fake.dsh.resumes, 1, `cycle ${cycle}: one native agent`)
    } finally {
      await plugin.dispose()
    }
    assert.equal(fake.routes.length, 0, `cycle ${cycle}: the route is gone`)
    assert.equal(fake.tools.length, 0, `cycle ${cycle}: the tools are gone`)
    assert.equal(subscriptions, 0, `cycle ${cycle}: the stream is closed`)
    assert.deepEqual((await waiting as { messages: unknown[] }).messages, [], `cycle ${cycle}: the wait ends`)
    assert.equal(fake.dsh.disposes, 1, `cycle ${cycle}: the native handle is released`)
    assert.equal(runtime.disposed(), cycle, `cycle ${cycle}: the Runtime is released once`)
    assert.equal(existsSync(join(dir, 'state.json')), true)
  }

  // The rooms written earlier are still readable after the last unload.
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir }, runtime: runtime.runtime, rooms })
  const read = async (roomId: string) => (await tool(fake.tools, 'harness_room_history').execute({ room: roomId })) as { ok: boolean; messages: Array<{ text: string; kind: string }> }
  const first = await read(roomIds[0]!)
  assert.equal(first.ok, true)
  assert.deepEqual(first.messages.map(message => message.text), ['@native hi', 'native reply'])
  const last = await read(roomIds[2]!)
  assert.equal(last.messages[0]?.text, '@native hi')
  assert.equal(last.messages[1]?.kind, 'system', 'the in-flight turn of the last cycle was isolated, not published')
  await plugin.dispose()
})
