/** Browser sources stay browser-only: no Node built-ins, no mock instrumentation in the published entry. */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { clientOutput } from './harness.js'

async function sources(dir: string): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...await sources(path))
    else if (entry.name.endsWith('.ts')) found.push(path)
  }
  return found
}

test('browser sources import no Node module and use no Node global', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const files = await sources(join(root, 'browser', 'src'))
  assert.ok(files.length > 10)
  for (const file of files) {
    const code = await readFile(file, 'utf8')
    assert.doesNotMatch(code, /from '(node:|fs|path|child_process)/, file)
    assert.doesNotMatch(code, /\b(process\.|Buffer\b|__dirname|__filename)/, file)
    // Only the host's React and React DOM (workspace portals) may come from the module table.
    const calls = code.match(/require\([^)]*\)/g) ?? []
    assert.deepEqual(calls, file.endsWith('plugin.ts') ? ["require('react')", "require('react-dom')"] : [], file)
  }
})

test('the published entry carries no mock instrumentation', async () => {
  const code = await readFile(clientOutput, 'utf8')
  assert.doesNotMatch(code, /mockInputs|sessionKey|backendSessionId|\.inspect\(/)
  assert.match(code, /window\.__ModuleLoader__/)
})
