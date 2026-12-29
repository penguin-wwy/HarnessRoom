import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))

test('an offline tarball runs all six routes outside the checkout and reopens the same conversations',
  { timeout: 90_000, skip: process.platform === 'win32' }, t => {
    // Keep the path within the system limit for Unix domain sockets.
    const dir = mkdtempSync(join(process.platform === 'darwin' ? '/tmp' : tmpdir(), 'room-pkg-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const consumer = join(dir, 'consumer')
    const bin = join(dir, 'bin')
    mkdirSync(consumer)
    mkdirSync(bin)
    writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
    const environment = { ...process.env, npm_config_cache: join(dir, 'cache'), npm_config_offline: 'true',
      npm_config_audit: 'false', npm_config_fund: 'false', npm_config_ignore_scripts: 'true' }
    const npm = (cwd: string, ...args: string[]) => execFileSync('npm', args, {
      cwd, encoding: 'utf8', env: environment, timeout: 40_000, stdio: ['ignore', 'pipe', 'pipe'],
    })
    function pack(source: string) {
      const out = npm(root, 'pack', source, '--ignore-scripts', '--pack-destination', dir, '--json')
      const [archive] = JSON.parse(out) as Array<{ filename: string; files: Array<{ path: string }> }>
      assert.ok(archive)
      return { path: join(dir, archive.filename), files: archive.files.map(f => f.path) }
    }
    const runtime = pack('.')
    for (const file of ['index.js', 'index.d.ts', 'agent/server/entry.js', 'standalone/main.js']) {
      assert.ok(runtime.files.includes('dist/src/' + file), 'Missing ' + file)
    }
    assert.ok(runtime.files.every(f => f.startsWith('dist/src/') || ['package.json', 'README.md', 'LICENSE'].includes(f)))
    assert.ok(runtime.files.includes('LICENSE'))
    assert.ok(!runtime.files.some(path => path.includes('storage/legacy.')))
    const modules = ['ws', 'zod'].map(name => pack('./node_modules/' + name).path)
    npm(consumer, 'install', '--offline', '--no-audit', '--ignore-scripts', '--legacy-peer-deps', runtime.path, ...modules)
    const installed = join(consumer, 'node_modules', 'agent-room-runtime')
    assert.equal(JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')).license, 'SEE LICENSE IN LICENSE')
    assert.equal(readFileSync(join(installed, 'LICENSE'), 'utf8'), readFileSync(join(root, 'LICENSE'), 'utf8'))

    const fake = readFileSync(new URL('./fixtures/fake-cli.js', import.meta.url), 'utf8')
    writeFileSync(join(bin, 'package.json'), '{"type":"module"}')
    for (const product of ['codex', 'kimi', 'mcode', 'agy']) {
      writeFileSync(join(bin, product), '#!/usr/bin/env node\n' + fake, { mode: 0o700 })
    }
    copyFileSync(new URL('./fixtures/fake-kimi.js', import.meta.url), join(bin, 'fake-kimi.js'))
    const env = { PATH: bin + ':' + dirname(process.execPath), HOME: dir,
      CODEX_HOME: join(dir, 'c'), KIMI_CODE_HOME: join(dir, 'k') }
    const fixture = join(consumer, 'host.js')
    copyFileSync(new URL('./fixtures/package-host.js', import.meta.url), fixture)
    const id = execFileSync(process.execPath, [fixture], { cwd: consumer, env, encoding: 'utf8', timeout: 30_000 }).trim()
    assert.match(id, /^[a-f0-9-]{36}$/)
    const executable = resolve(consumer, 'node_modules/.bin/agent-room')
    const cli = (input: string, ...args: string[]) => execFileSync(executable, args, {
      cwd: consumer, env, input, encoding: 'utf8', timeout: 10_000, stdio: ['pipe','pipe','pipe'],
    })
    assert.match(cli('', '--help'), /--data-dir/)
    const check = JSON.parse(execFileSync(executable, ['--doctor'], {
      cwd: consumer, env: { ...env, PATH: dirname(process.execPath) }, encoding: 'utf8', timeout: 10_000,
    }))
    assert.equal(check.node, process.versions.node)
    assert.equal(check.sqlite.supported, true)
    assert.equal(check.commands.kimi.status, 'missing')
    assert.equal(check.daemon.status, 'missing')
    assert.throws(() => cli('', '--doctor', '--data-dir', 'diagnostic'), /Use --doctor alone/)
    assert(!existsSync(join(consumer, 'diagnostic')))
    const catalog = JSON.parse(cli('', '--backends'))
    assert.equal(catalog.length, 8)
    const config = ['--member', 'dev=codex:app-server', '--questions', 'dev']
    const ready = cli('/status\n/requests\n/servers\n', ...config, '--max-running', '4', '--max-running-per-room', '2')
    assert.match(ready, /"capacity":\{"running":0,"waiting":0,"uncertain":0\}/)
    assert.match(ready, /\n\[\]\n\[\]\n$/)
    for (const args of [
      ['--questions', 'kimi'], ['--questions', 'absent'], ['--member', 'dev=codex:cli', '--questions', 'dev'],
      ['--max-running', '0'], ['--max-running-per-room', '2.5'],
      ['--data-dir', 'saved', '--room', id, '--questions', 'codex'],
    ]) {
      assert.throws(() => cli('', ...args), /questions|invalid-scheduling/)
    }
    const mix = cli('@all end_turn\n', '--member', 'quick=kimi:cli', '--member', 'review=mcode:acp')
    assert.match(mix, /final-kimi/)
    assert.match(mix, /hello world/)
    const roster = ['--member', 'dev=kimi:cli', '--member', 'peer=mcode:cli']
    const once = cli('/once @dev delegate\n', ...roster)
    assert.match(once, /\[one round\]/)
    assert.doesNotMatch(once, /final-mcode/)
    assert.match(cli('@dev delegate\n', ...roster), /final-mcode/)
    const listing = JSON.parse(cli('', '--data-dir', 'saved', '--list'))
    assert.equal(listing.length, 1)
    assert.equal(listing[0].id, id)
    const output = cli('/servers\n/history\n/servers\n', '--data-dir', 'saved', '--room', id)
    assert.equal(output.split('\n').filter(line => line === '[]').length, 2)
    assert.match(output, /fixture-backend · off/)
    assert.doesNotMatch(output, /fixture-thread/)
    if (process.allowedNodeEnvironmentFlags.has('--no-experimental-sqlite')) {
      const noSqlite = (...args: string[]) => execFileSync(process.execPath, ['--no-experimental-sqlite', executable, ...args], {
        cwd: consumer, env, input: '/status\n', encoding: 'utf8', timeout: 10_000, stdio: ['pipe', 'pipe', 'pipe'],
      })
      assert.match(noSqlite(), /"tasks":0/)
      assert.deepEqual(JSON.parse(noSqlite('--data-dir', 'saved', '--list')), listing)
      assert.throws(() => noSqlite('--storage', 'sqlite', '--data-dir', 'blocked', '--list'), /unsupported-sqlite/)
      assert.throws(() => noSqlite('--data-dir', 'blocked', '--list'), /unsupported-sqlite/)
      assert.equal(existsSync(join(consumer, 'blocked')), false)
      assert.equal(JSON.parse(noSqlite('--data-dir', 'saved', '--backup', 'json-copy')).format, 'json')
      assert.equal(JSON.parse(noSqlite('--verify-backup', 'json-copy')).status, 'verified')
    }
    const piped = cli('/status\n/servers\n', '--data-dir', 'fresh', '--member', 'dev=codex:app-server')
    assert.match(piped, /"tasks":0/)
    assert.equal(piped.trim().split('\n').at(-1), '[]')
    assert.ok(existsSync(join(consumer, 'fresh/runtime-v3.sqlite')))
    assert(!existsSync(join(consumer, 'fresh/runtime-v2.json')))
    const saved = ['--data-dir', 'saved']
    const report = JSON.parse(cli('', ...saved, '--preflight'))
    assert.equal(report.rooms, 1)
    assert.equal(report.members, 8)
    assert.equal(JSON.parse(cli('', ...saved, '--migrate')).status, 'imported')
    assert.equal(JSON.parse(cli('', ...saved, '--migrate')).status, 'unchanged')
    assert.deepEqual(JSON.parse(cli('', ...saved, '--list')), listing)
    const after = cli('/servers\n/history\n/servers\n', ...saved, '--room', id)
    assert.equal(after, output)
    const backup = JSON.parse(cli('', ...saved, '--backup', 'backup'))
    assert.equal(backup.format, 'sqlite')
    assert.equal(backup.members, 8)
    assert.deepEqual(JSON.parse(cli('', '--verify-backup', 'backup')), { ...backup, status: 'verified' })
    const target = ['--data-dir', 'restored']
    assert.deepEqual(JSON.parse(cli('', '--restore', 'backup', ...target)), { ...backup, status: 'restored' })
    assert.deepEqual(JSON.parse(cli('', ...target, '--list')), listing)
    assert.equal(cli('/servers\n/history\n/servers\n', ...target, '--room', id), output)
    assert.throws(() => cli('', '--restore', 'backup', ...saved), /destination-exists/)
    assert.throws(() => cli('', '--verify-backup', 'backup', '--list'), /Use --backup/)
    assert.throws(() => cli('', '--restore', 'backup'), /Use --backup/)
    assert.throws(() => cli('', '--backup', 'x', '--migrate', ...target), /Use --backup/)
    assert(!existsSync(join(consumer, 'x')))
    assert.throws(() => cli('', ...saved, '--storage', 'json', '--list'), /migration-conflict/)
  })
