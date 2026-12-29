import type { TestContext } from 'node:test'
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRuntime } from '../../src/index.js'

export type Call = { kind: string; args: string[]; input: string; sessionId: string; resume?: string; pid: number }

export function cliWorld(t: TestContext, shareKimiWithWeb?: boolean) {
  const cwd = mkdtempSync(join(tmpdir(), 'room-command-'))
  const bin = join(cwd, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'package.json'), '{"type":"module"}')
  for (const file of ['stubborn-descendant.js', 'fake-kimi.js', 'fake-kimi-web.js']) {
    copyFileSync(new URL(file, import.meta.url), join(bin, file))
  }
  const cli = readFileSync(new URL('./fake-cli.js', import.meta.url), 'utf8')
  for (const product of ['kimi', 'codex', 'mcode', 'agy']) {
    writeFileSync(join(bin, product), '#!/usr/bin/env node\n' + cli, { mode: 0o700 })
  }
  const previous = process.env.PATH
  process.env.PATH = bin + ':' + dirname(process.execPath)
  const runtime = createRuntime({ dataDir: cwd, storage: 'json', shareKimiWithWeb })
  t.after(async () => {
    try { await runtime.dispose() } finally {
      if (previous === undefined) delete process.env.PATH
      else process.env.PATH = previous
      rmSync(cwd, { recursive: true, force: true })
    }
  })
  const calls = (): Call[] => {
    const trace = join(cwd, 'calls')
    if (!existsSync(trace)) return []
    return readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line) as Call)
  }
  return { runtime, cwd, bin, calls }
}
