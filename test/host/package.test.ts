/** F3.6e: the installable package, its vendored Runtime, and three mount, reload and unload cycles. */
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { marked } from 'marked'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, owner } from './fakes.js'
import { clientFor } from './mount.js'
import type { Backend, Member, Snapshot } from '../../contracts/room-ui/v2.js'
import { waitUntil } from './helpers.js'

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

/** Follow the published Markdown, including DSH's locale-specific plugin pages. */
function checkDocumentation(installed: string, files: string[]): void {
  const read = (file: string) => readFileSync(join(installed, file), 'utf8')
  const documents = new Map<string, Set<string>>()
  const links: { from: string; href: string }[] = []
  const images = new Map<string, Set<string>>()
  for (const file of files) {
    if (!file.endsWith('.md') || file.startsWith('node_modules/')) continue
    const headings = new Set<string>()
    const pictures = new Set<string>()
    documents.set(file, headings)
    images.set(file, pictures)
    marked.walkTokens(marked.lexer(read(file)), token => {
      if (token.type === 'heading') {
        // The linked headings use plain text, with GitHub's lowercase, punctuation-free anchors.
        headings.add(token.text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replaceAll(' ', '-'))
      } else if (token.type === 'link' || token.type === 'image') {
        const href: string = token.href
        if (token.type === 'image') pictures.add(posix.join(posix.dirname(file), href))
        if (!/^(?:https?:|mailto:)/i.test(href)) links.push({ from: file, href })
      }
    })
  }
  for (const { from, href } of links) {
    const [path, anchor] = href.split('#')
    const target = path ? posix.join(posix.dirname(from), decodeURIComponent(path)) : from
    assert.ok(files.includes(target), `${from} links to missing package file ${target}`)
    if (anchor) assert.ok(documents.get(target)?.has(decodeURIComponent(anchor)), `${from} has a broken link to ${href}`)
  }
  for (const lang of ['en', 'zh']) {
    const { meta } = JSON.parse(read(`locale/${lang}.json`)) as { meta: { detail: string } }
    const readme = lang === 'zh' ? 'README.zh.md' : 'README.md'
    const image = `docs/assets/room.${lang}.png`
    assert.match(meta.detail, /^docs\/.+\.md$/)
    for (const page of [readme, meta.detail]) {
      assert.ok(images.get(page)?.has(image), `${page} should display ${image}`)
    }
  }
}

/** Pack the plugin and its two Runtime dependencies, then install them into a clean consumer. */
async function install(t: { after(fn: () => void): void }): Promise<{ dir: string; consumer: string }> {
  const dir = temp(t, 'room-pack-')
  const consumer = join(dir, 'consumer')
  mkdirSync(consumer)
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  const environment = { ...process.env, npm_config_cache: join(dir, 'cache'), npm_config_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_ignore_scripts: 'true' }
  const npm = (cwd: string, ...args: string[]) => run('npm', args, { cwd, env: environment, timeout: 120_000 })
  const pack = async (source: string): Promise<string> => {
    const { stdout } = await npm(root, 'pack', source, '--ignore-scripts', '--pack-destination', dir, '--json')
    const [archive] = JSON.parse(stdout) as Array<{ filename: string }>
    return join(dir, archive!.filename)
  }
  const plugin = await pack('.')
  const modules = await Promise.all(['ws', 'zod'].map(name => pack(`./node_modules/${name}`)))
  await npm(consumer, 'install', '--offline', '--no-audit', '--ignore-scripts', '--legacy-peer-deps', plugin, ...modules)
  return { dir, consumer }
}

test('the plugin and Runtime lockfiles use immutable npm registry tarballs', () => {
  for (const dir of [root, join(root, 'runtime')]) {
    const lock = JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'))
    for (const [key, pkg] of Object.entries<{ resolved: string; integrity: string }>(lock.packages)) {
      if (key === '') continue
      assert.equal(new URL(pkg.resolved).origin, 'https://registry.npmjs.org', key)
      assert.match(pkg.integrity, /^sha512-\S+$/, key)
    }
  }
})

function releaseFixture(t: TestContext) {
  const cwd = temp(t, 'room-release-files-')
  const env = { ...process.env, npm_config_offline: 'true', npm_config_cache: join(cwd, 'cache') }
  copyFileSync(join(root, 'dist/scripts/pack-release.js'), join(cwd, 'pack-release.js'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({
    name: 'release-fixture', version: '1.0.0', type: 'module', files: ['index.js', 'bin.js'],
    bin: { doctor: 'bin.js' }, scripts: { 'release:pack': 'node pack-release.js' },
  }))
  const entry = join(cwd, 'index.js')
  const bin = join(cwd, 'bin.js')
  writeFileSync(entry, 'export const name = "example"\n')
  writeFileSync(bin, '#!/usr/bin/env node\n')
  const release = join(cwd, '.local/releases/v1.0.0')
  const pack = (changelog: string) => {
    writeFileSync(join(cwd, 'CHANGELOG.md'), changelog)
    return run('npm', ['run', 'release:pack'], { cwd, env, timeout: 60_000 })
  }
  return { entry, bin, release, pack }
}

test('release notes skip Unreleased and validate the first published version', async t => {
  const { release, pack } = releaseFixture(t)
  const pending = '# Changes\n\n## Unreleased\n\n### Added\n\nPending changes.\n\n'
  const current = '## 1.0.0 (2026-01-01)\n\n### Fixed\n\nFirst release.\n\n'
  const mismatch = /The first CHANGELOG\.md release must match package version 1\.0\.0\./
  await assert.rejects(pack(pending), mismatch)
  await assert.rejects(pack(pending + '## 1.1.0 (2026-02-01)\n\n' + current), mismatch)
  assert.ok(!existsSync(release))

  await pack(pending + current + '## 0.9.0 (2025-12-01)\n\nOlder release.\n')
  assert.equal(readFileSync(join(release, 'RELEASE_NOTES.md'), 'utf8'),
    '# release-fixture v1.0.0 (2026-01-01)\n\n### Fixed\n\nFirst release.\n')
})

test('release archives ignore checkout permissions and preserve the source modes', { skip: process.platform === 'win32' }, async t => {
  const { entry, bin, release, pack } = releaseFixture(t)
  const build = async (entryMode: number, binMode: number) => {
    chmodSync(entry, entryMode)
    chmodSync(bin, binMode)
    await pack('# Changes\n\n## 1.0.0 (2026-01-01)\n\nFirst release.\n\n## 0.9.0 (2025-12-01)\n')
    assert.equal(statSync(entry).mode & 0o777, entryMode)
    assert.equal(statSync(bin).mode & 0o777, binMode)
    return readFileSync(join(release, 'release-fixture-1.0.0.tgz'))
  }
  const privateCopy = await build(0o600, 0o644)
  const linkedCopy = await build(0o644, 0o755)
  assert.ok(privateCopy.equals(linkedCopy), 'release tarballs should be byte-identical')
  assert.equal(readFileSync(join(release, 'RELEASE_NOTES.md'), 'utf8'), '# release-fixture v1.0.0 (2026-01-01)\n\nFirst release.\n')
})

test('strict TypeScript consumers can use the installed plugin and RoomHost v2', async t => {
  const { consumer } = await install(t)
  const installed = join(consumer, 'node_modules', 'dsh-harness-room')
  const manifest = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'))
  assert.equal(manifest.types, manifest.exports['.'].types)
  const declarations = tree(installed).filter(file => !file.startsWith('node_modules/') && file.endsWith('.d.ts'))
  assert.deepEqual(declarations.sort(), ['contracts/room-ui/v2.d.ts', 'dist/src/integrations/dsh/entry.d.ts'])
  copyFileSync(join(root, 'test/fixtures/package-consumer.mts'), join(consumer, 'consumer.mts'))
  writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      strict: true, module: 'NodeNext', target: 'ES2023', lib: ['ES2023'],
      types: [], skipLibCheck: false, verbatimModuleSyntax: true, noEmitOnError: true,
    },
    files: ['consumer.mts'],
  }))
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  const result = spawnSync(process.execPath, [tsc, '--project', '.', '--pretty', 'false'], {
    cwd: consumer, timeout: 60_000, encoding: 'utf8',
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stdout + result.stderr)
  await run(process.execPath, ['consumer.mjs'], { cwd: consumer, timeout: 15_000 })
})

test('the tarball installs outside the repository with its vendored Runtime', async t => {
  const { dir, consumer } = await install(t)
  const installed = join(consumer, 'node_modules', 'dsh-harness-room')
  const files = tree(installed)

  for (const entry of ['LICENSE', 'SECURITY.md', 'index.js', 'client.js', 'cordis.patch.yml', 'locale/zh.json', 'locale/en.json',
    'contracts/room-ui/v2.d.ts', 'dist/src/integrations/dsh/plugin.js',
    'dist/vendor/agent-room-runtime/index.js', 'dist/vendor/agent-room-runtime/agent/server/entry.js',
    'dist/vendor/agent-room-runtime/storage/worker.js']) {
    assert.ok(files.includes(entry), `the package ships ${entry}`)
  }
  // Only the Runtime manual and its license accompany the compiled implementation.
  assert.deepEqual(files.filter(file => file.startsWith('runtime/')).sort(), ['runtime/LICENSE', 'runtime/README.md'])
  checkDocumentation(installed, files)
  for (const file of files) {
    assert.doesNotMatch(file, /^(test|scripts|browser|vendor|node_modules\/(?!ws|zod)|\.local)\//, file)
    assert.doesNotMatch(file, /^(?:src\/|dist\/src\/[^/]+$)|room-ui\/v1|\/routing\.|storage\/legacy\./)
    assert.doesNotMatch(file, /mock|scenarios|\.test\.|\.spec\.|DESIGN|REVIEW|ARCHITECTURE/, file)
  }
  const manifest = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'))
  for (const page of ['docs/rooms.md', 'docs/rooms.zh.md', 'docs/backends.md', 'docs/backends.zh.md']) {
    assert.ok(readFileSync(join(installed, page), 'utf8').includes(manifest.engines.dsh), `stale DSH range in ${page}`)
  }
  assert.equal(manifest.license, 'SEE LICENSE IN LICENSE')
  const license = readFileSync(join(installed, 'LICENSE'), 'utf8')
  assert.match(license, /^SPDX-License-Identifier: LicenseRef-MITNC-1\.1$/m)
  assert.equal(license, readFileSync(join(root, 'LICENSE'), 'utf8'))
  assert.equal(license, readFileSync(join(root, 'runtime', 'LICENSE'), 'utf8'))
  assert.equal(license, readFileSync(join(installed, 'runtime', 'LICENSE'), 'utf8'))
  const client = readFileSync(join(installed, 'client.js'), 'utf8')
  assert.equal(client, readFileSync(join(root, 'client.js'), 'utf8'))
  for (const name of ['marked', 'entities']) {
    const notice = readFileSync(join(root, 'node_modules', name, 'LICENSE'), 'utf8').trim()
    assert.ok(client.includes(notice), `missing third-party notice for ${name}`)
  }

  const doctor = join(consumer, 'node_modules/.bin/dsh-harness-room-doctor')
  assert.ok(existsSync(doctor))
  if (process.platform !== 'win32') {
    const executables = join(dir, 'diagnostic-bin')
    mkdirSync(executables)
    writeFileSync(join(executables, 'dsh'), '#!/bin/sh\n[ "$*" = --version ] || exit 1\necho 0.3.0-rc.3\n', { mode: 0o700 })
    const result = spawnSync(doctor, [], { cwd: consumer, encoding: 'utf8', timeout: 10_000, env: {
      PATH: executables + ':' + dirname(process.execPath), HOME: dir, CODEX_HOME: dir,
    } })
    const report = JSON.parse(result.stdout)
    assert.equal(report.dsh.version, '0.3.0-rc.3')
    assert.equal(report.node, process.versions.node)
    assert.equal(result.status, report.dsh.nodeCompatible ? 0 : 1)
    assert.equal(report.daemon.status, 'missing')
    assert(!existsSync(join(dir, '.dsh')))
  }

  // From outside the repository the entry loads and exposes the plugin contract.
  const entry = await import(pathToFileURL(join(installed, 'index.js')).href) as {
    name: string; inject: string[]; apply(ctx: unknown, config?: unknown): () => Promise<void>
  }
  assert.equal(entry.name, 'harness-room')
  assert.deepEqual([...entry.inject], ['webServer', 'tools'])
  assert.equal(typeof entry.apply, 'function')

  // The route, tools, stores and Runtime of the installed copy mount against a fake host.
  const fake = fakeContext()
  const dispose = entry.apply(fake.ctx, { dataDir: join(dir, 'data') })
  assert.equal(fake.routes.length, 1)
  assert.equal(fake.tools.length, 7)
  const created = await fake.tool('harness_room_create').execute({ name: 'Installed', contextMode: 'group' }) as { room: { id: string } }
  const state = await fake.tool('harness_room_history').execute({ room: created.room.id }) as { ok: boolean }
  assert.equal(state.ok, true)
  const request = clientFor(fake)
  const room = created.room.id
  const unsigned = await request('GET', '/v2/rooms', undefined, '127.0.0.1', null)
  assert.equal(unsigned.status, 401, 'the installed route also requires a verified DSH owner')
  const catalog = (await request('GET', '/v2/backends?room=' + room)).payload.backends as Backend[]
  assert.deepEqual(catalog.map(row => [row.kind, row.transport]), [
    ['dsh', undefined], ['kimi', 'acp'], ['codex', 'app-server'], ['mcode', 'acp'], ['agy', 'acp'],
    ['codex', 'cli'], ['kimi', 'cli'], ['mcode', 'cli'], ['agy', 'cli'],
  ])
  const stream = await request('GET', '/v2/events?room=' + room)
  for (const { kind, transport, permissionFields } of catalog) {
    const input = { room, name: kind + (transport ?? ''), kind, transport }
    const response = transport === 'cli'
      ? await fake.tool('harness_room_add_member').execute(input) as { member: Member }
      : (await request('POST', '/v2/member', input)).payload as unknown as { member: Member }
    const { member } = response
    assert.equal(member.adapter.transport, transport)
    const field = permissionFields.find(field => field.updateAt !== null)
    if (!field) {
      assert.equal(member.permissions, undefined)
      continue
    }
    const updated = await request('POST', '/v2/member/permissions', {
      room, memberId: member.id, expectedRevision: 0, action: 'set', values: { [field.name]: field.options[0]!.value },
    })
    assert.equal(updated.status, 200)
    const event = stream.events.at(-1)
    assert.ok(event?.type === 'member')
    assert.equal(event.member.id, member.id)
    assert.deepEqual(event.member.permissions, updated.payload.permissions)
  }
  const snapshot = (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  assert.ok(snapshot.streamId)
  assert.deepEqual(snapshot.capabilities?.actions, ['cancel', 'retry', 'recover', 'reset', 'inspect', 'respond'])
  assert.equal(stream.events.every(event => event.streamId === snapshot.streamId), true)
  const before = snapshot.members
  stream.close()
  await dispose()
  const route = (member: Member) => member.adapter.kind + '/' + member.adapter.transport
  assert.deepEqual(before.filter(member => member.permissions?.configRevision === 1).map(route).sort(),
    ['agy/acp', 'agy/cli', 'codex/app-server', 'codex/cli', 'kimi/acp', 'mcode/acp', 'mcode/cli'])
  assert.deepEqual(before.filter(member => member.permissions?.applyState === 'pending').map(route).sort(),
    ['agy/cli', 'codex/app-server', 'codex/cli', 'mcode/acp', 'mcode/cli'])
  assert.equal(fake.routes.length, 0)
  assert.equal(fake.tools.length, 0)
  const unload = entry.apply(fake.ctx, { dataDir: join(dir, 'data') })
  try {
    const reopened = (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
    assert.notEqual(reopened.streamId, snapshot.streamId)
    const old = await request('POST', '/v2/member/reset', {
      room, streamId: snapshot.streamId, memberId: before[0]!.id, expectedRevision: before[0]!.control!.revision,
      interruptedTaskId: null, requestId: 'stale-reset',
    })
    assert.equal(old.status, 409)
    assert.equal(old.payload.code, 'stale-stream')
    const after = reopened.members
    assert.deepEqual(after.map(({ control: _transient, ...member }) => member),
      before.map(({ control: _transient, ...member }) => member), 'reload preserves routes and permission revisions')
    assert.ok(after.every(member => member.control?.revision === 0), 'control revisions restart with a new stream')
    assert.equal(fake.dsh.creates, 0)
  } finally {
    await unload()
  }

  const database = join(dir, 'sqlite')
  const disposeSqlite = entry.apply(fake.ctx, { dataDir: database, storage: 'sqlite' })
  const testRoom = await fake.tool('harness_room_create').execute({ name: 'SQLite' }) as { room: { id: string } }
  assert.ok(testRoom.room.id)
  await disposeSqlite()
  assert.ok(existsSync(join(database,'runtime-v3.sqlite')))
  assert.equal(existsSync(join(database,'runtime-v2.json')),false)
  const reopen = entry.apply(fake.ctx, { dataDir: database })
  try {
    const result = await request('GET', '/v2/state?room=' + testRoom.room.id)
    assert.equal(result.status,200)
    assert.equal((result.payload.room as {name:string}).name,'SQLite')
    assert.equal(fake.dsh.creates,0)
  } finally { await reopen() }

  // A Host row owns the cleanup through its Cordis fiber. Releasing that effect
  // must release the route and tools even though no apply return value is used.
  const effectFake = fakeContext()
  const effects: Array<() => void | Promise<void>> = []
  const effectHost = {
    ...effectFake.ctx,
    effect(setup: () => () => void | Promise<void>) {
      const cleanup = setup()
      effects.push(cleanup)
      return cleanup
    },
  }
  const returned = entry.apply(effectHost, { dataDir: join(dir, 'effect-data') })
  assert.equal(effectFake.routes.length, 1)
  assert.equal(effectFake.tools.length, 7)
  assert.equal(effects.length, 1, 'the Host owns one cleanup effect')
  assert.equal(typeof returned, 'function')
  await effects[0]!()
  assert.equal(effectFake.routes.length, 0)
  assert.equal(effectFake.tools.length, 0)
})

test('the installed package runs its worker and classifies stop reasons from outside the repository', { skip: process.platform === 'win32' }, async t => {
  // The worker claims its process group with /bin/ps; without it the backend cannot start.
  if (spawnSync('/bin/ps', ['-o', 'ppid=,pgid=', '-p', String(process.pid)]).error !== undefined) {
    t.skip('process ownership checks are unavailable in this environment')
    return
  }
  const { dir, consumer } = await install(t)
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  const fixture = readFileSync(join(root, 'runtime', 'dist', 'test', 'fixtures', 'fake-kimi.js'), 'utf8')
  writeFileSync(join(bin, 'kimi'), '#!/usr/bin/env node\n' + fixture, { mode: 0o700 })
  chmodSync(join(bin, 'kimi'), 0o700)
  const host = join(consumer, 'host.mjs')
  writeFileSync(host, `import { createRuntime } from './node_modules/dsh-harness-room/dist/vendor/agent-room-runtime/index.js'
const runtime = createRuntime({ dataDir: process.argv[2] })
await runtime.ready
const room = runtime.rooms.create({ name: 'installed', cwd: process.cwd(), members: [{ kind: 'kimi', handle: 'kimi' }] })
await room.send('@kimi end_turn')
await room.waitForIdle()
const success = await room.getState(room.id)
const servers = runtime.servers().map(server => server.key)
await room.send('@kimi unknown_reason')
await room.waitForIdle()
const failure = await room.getState(room.id)
await runtime.dispose()
console.log(JSON.stringify({
  servers, texts: success.messages.map(message => message.text), from: success.messages.at(-1)?.from,
  failed: failure.deliveries.at(-1)?.state, error: failure.deliveries.at(-1)?.error, afterFailure: failure.messages.length,
}))
`)
  const output = execFileSync(process.execPath, [host, join(dir, 'data')], {
    cwd: consumer, encoding: 'utf8', timeout: 60_000,
    env: { PATH: bin + ':' + dirname(process.execPath), HOME: dir, KIMI_CODE_HOME: join(dir, 'k'), CODEX_HOME: join(dir, 'c') },
  })
  const result = JSON.parse(output.trim()) as {
    texts: string[]; from: { kind: string; handle?: string }; servers: string[]
    failed: string; error: string; afterFailure: number
  }
  assert.deepEqual(result.servers, ['kimi:persistent'], 'the packaged worker entry started')
  assert.equal(result.texts[0], '@kimi end_turn')
  assert.equal(result.from.kind, 'member')
  assert.equal(result.from.handle, 'kimi')
  assert.equal(result.texts[1], 'hello world', 'the fake backend answered through the installed worker')
  // A stop reason the driver does not know is a failure, never a completion.
  assert.equal(result.failed, 'failed')
  assert.equal(result.error, 'backend_failure')
  assert.equal(result.afterFailure, 3, 'an unknown stop reason publishes no reply')
})

test('three mount, reload and unload cycles leave nothing behind', async t => {
  const dir = temp(t, 'room-cycles-')
  let waiting: unknown
  const roomIds: string[] = []
  for (let cycle = 1; cycle <= 3; cycle += 1) {
    const fake = fakeContext()
    const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
    let ended = false
    try {
      assert.equal(fake.routes.length, 1, `cycle ${cycle}: one route`)
      assert.equal(fake.tools.length, 7, `cycle ${cycle}: seven tools`)
      assert.equal(new Set(fake.tools.map(entry => entry.name)).size, 7)

      // Work of every kind: a v2 room, a native member, a turn, a stream and a wait.
      const created = await fake.tool('harness_room_create').execute({ name: `Native room ${cycle}`, contextMode: 'group' }) as { room: { id: string } }
      roomIds.push(created.room.id)
      await fake.tool('harness_room_add_member').execute({ room: created.room.id, name: 'Native', kind: 'dsh', provider: 'p', model: 'm' })
      await fake.tool('harness_room_say').execute({ room: created.room.id, text: '@native hi' })
      // The last cycle unloads while the turn is still in flight; the others let it finish.
      if (cycle < 3) {
        await waitUntil(async () => (await plugin.runtime.rooms.get(created.room.id)!.getState()).messages.length === 2)
      }
      const seen = (await plugin.runtime.rooms.get(created.room.id)!.getState()).messages.at(-1)?.seq ?? 0
      waiting = fake.tool('harness_room_wait').execute({ room: created.room.id, sinceSeq: seen, timeoutMs: 60_000 })
      const req = Object.assign(new EventEmitter(), { url: `/dsh-harness-room/api/v2/events?room=${created.room.id}`, method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' } })
      const res = Object.assign(new EventEmitter(), { writeHead() {}, write() { return true }, end() { ended = true } })
      await fake.routes[0]!.handler(req, res, owner())
      assert.equal(ended, false, `cycle ${cycle}: the stream is open`)
      // The first cycle creates the agent; a later cycle resumes the saved binding.
      assert.equal(fake.dsh.creates + fake.dsh.resumes, 1, `cycle ${cycle}: one native agent`)
    } finally {
      await plugin.dispose()
    }
    assert.equal(fake.routes.length, 0, `cycle ${cycle}: the route is gone`)
    assert.equal(fake.tools.length, 0, `cycle ${cycle}: the tools are gone`)
    assert.equal(ended, true, `cycle ${cycle}: the stream is closed`)
    assert.deepEqual((await waiting as { messages: unknown[] }).messages, [], `cycle ${cycle}: the wait ends`)
    assert.equal(fake.dsh.disposes, 1, `cycle ${cycle}: the native handle is released`)
    assert.throws(() => plugin.runtime.rooms.list(), /directory-closed/, `cycle ${cycle}: the Runtime is closed`)
    assert.equal(existsSync(join(dir, 'state.json')), false)
    assert.equal(existsSync(join(dir, 'runtime-v2.json')), false)
    assert.equal(existsSync(join(dir, 'runtime-v3.sqlite')), true)
  }

  // The rooms written earlier are still readable after the last unload.
  const fake = fakeContext()
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir } })
  const read = async (roomId: string) => (await fake.tool('harness_room_history').execute({ room: roomId })) as { ok: boolean; messages: Array<{ text: string; kind: string }> }
  const first = await read(roomIds[0]!)
  assert.equal(first.ok, true)
  assert.deepEqual(first.messages.map(message => message.text), ['@native hi', 'native reply'])
  const last = await read(roomIds[2]!)
  assert.equal(last.messages.length, 1, 'the in-flight turn of the last cycle was isolated, not published')
  await plugin.dispose()
})
