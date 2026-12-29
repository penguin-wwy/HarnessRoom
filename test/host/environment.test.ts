import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compatibleNode, dshVersion, launcherVersion } from '../../src/integrations/dsh/environment.js'
import { mountRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext } from './fakes.js'
import { clientFor } from './mount.js'
import type { EnvironmentReport } from '../../contracts/room-ui/v2.js'

test('the plugin and lockfile keep the DSH 0.2 and 0.3 floors alongside 0.4 prereleases', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
  const lock = JSON.parse(readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8'))
  assert.equal(lock.packages[''].engines.dsh, manifest.engines.dsh)
  // Standard semver tools can exclude 0.4.1 prereleases from a 0.4.0 range.
  assert.deepEqual(manifest.engines.dsh.split(' || '), [
    '^0.2.3-alpha.4', '^0.3.0-rc.3', '^0.4.0-alpha.1', '^0.4.1-alpha.1',
  ])
})

test('DSH diagnostics distinguish known Node ranges and unverified releases', () => {
  for (const version of [
    '0.2.3-alpha.4', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5',
    '0.4.0-alpha.1', '0.4.0-alpha.2', '0.4.0-alpha.3', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.1-alpha.1',
  ]) {
    for (const node of ['22.24.0', '24.22.2', '25.4.0', '26.5.0', '26.13.0']) {
      assert.equal(compatibleNode(version, node), false)
    }
    for (const node of ['24.22.3', '24.24.0', '26.13.1', '26.14.1', '27.0.0']) {
      assert.equal(compatibleNode(version, node), true)
    }
  }
  assert.equal(compatibleNode('0.4.0', '24.0.0'), null)
  assert.equal(compatibleNode('0.4.1-alpha.2', '24.0.0'), null)
  assert.equal(compatibleNode('0.5.0', '24.0.0'), null)
  assert.equal(dshVersion('0.3.0-rc.3 private'), undefined)
})

test('environment checks are owner-only, coalesced and independent of rooms', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'room-diagnostic-'))
  const original = process.env
  process.env = { PATH: dir, HOME: dir, CODEX_HOME: dir }
  t.after(() => {
    process.env = original
    rmSync(dir, { recursive: true, force: true })
  })
  const fake = fakeContext()
  const get = fake.ctx.get
  fake.ctx.get = key => key === 'profileContext' ? { runtimeVersion: '0.4.1-alpha.1', home: 'PRIVATE' } : get(key)
  const plugin = await mountRoomPlugin({ ctx: fake.ctx, config: { dataDir: join(dir, 'data'), storage: 'sqlite' } })
  t.after(() => plugin.dispose())
  const request = clientFor(fake)
  const path = '/v2/environment'
  const trace = join(dir, 'trace')
  writeFileSync(join(dir, 'kimi'), '#!/bin/sh\necho "$*" >> "$HOME/trace"\necho PRIVATE >&2\necho 2.9.0\n', { mode: 0o700 })
  const capabilities = (await request('GET', '/v2/rooms')).payload.capabilities as Record<string, unknown>
  assert.equal(capabilities.diagnostics, true)
  assert.equal((await request('GET', path)).status, 404)
  assert.equal((await request('POST', path, {}, '127.0.0.1', null)).status, 401)
  assert.equal((await request('POST', path, {}, '127.0.0.1', { principal: { kind: 'user' }, signal: new AbortController().signal })).status, 403)
  assert.equal((await request('POST', path, {}, '192.0.2.1')).status, 403)
  assert.equal((await request('POST', path + '?path=bad', {})).status, 400)
  for (const input of [{ dir }, { command: 'bad' }, [], null, 'x']) {
    assert.equal((await request('POST', path, input)).status, 400)
  }
  assert(!existsSync(trace))
  const [one, two] = await Promise.all([request('POST', path, {}), request('POST', path, {})])
  assert.deepEqual(one.payload, two.payload)
  assert.equal(one.status, 200)
  const report = one.payload.report as EnvironmentReport
  assert.equal(report.storage, 'sqlite')
  assert.equal(report.dsh.version, '0.4.1-alpha.1')
  assert.equal(report.dsh.nodeCompatible, compatibleNode('0.4.1-alpha.1', report.node))
  assert.equal(report.dsh.native, true)
  assert.equal(report.commands.kimi.version, '2.9.0')
  assert.doesNotMatch(JSON.stringify(one.payload), /PRIVATE|\/tmp|room-diagnostic/)
  assert.equal(readFileSync(trace, 'utf8'), '--version\n')
  assert.equal(fake.dsh.creates, 0)
  assert.deepEqual(plugin.runtime.rooms.list(), [])
  assert.deepEqual(plugin.runtime.servers(), [])
  assert.equal(fake.tools.length, 7)
})

test('an older DSH can report its own CLI version without invoking another launcher from PATH', async t => {
  const root = mkdtempSync(join(tmpdir(), 'old-launcher-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bin = join(root, 'lib/bin.js')
  mkdirSync(join(root, 'lib'))
  writeFileSync(bin, 'throw new Error("the launcher must not run")')
  const manifest = join(root, 'package.json')
  writeFileSync(manifest, JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.2.3-alpha.4' }))
  assert.equal(await launcherVersion(bin), '0.2.3-alpha.4')
  writeFileSync(manifest, JSON.stringify({ name: 'unrelated', version: '1.2.3' }))
  assert.equal(await launcherVersion(bin), undefined)
  writeFileSync(manifest, 'invalid')
  assert.equal(await launcherVersion(bin), undefined)
})
