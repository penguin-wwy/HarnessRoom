import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, isAbsolute, join } from 'node:path'
import { workerEnvironment } from '../agent/transport/launch-profiles.js'
import { terminateGroup } from '../agent/transport/process-manager.js'
import type { CommandCheck, LoginStatus } from '../contracts/environment.js'

type Product = 'codex' | 'kimi' | 'mcode' | 'agy'
type Output = { stdout: string; stderr: string; code: number | null }
const limit = 8192

/** Ignore relative PATH entries. Diagnostics never execute a file chosen by a room or a web request. */
async function executable(product: Product) {
  const name = product + (process.platform === 'win32' ? '.exe' : '')
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(dir)) continue
    const path = join(dir, name)
    try {
      await access(path, constants.X_OK)
      if ((await stat(path)).isFile()) return path
    } catch { /* Continue the PATH search. */ }
  }
}

/** Discard output on overflow, errors or expiry, including when a child keeps its parent's pipes open. */
async function read(path: string, args: string[], signal: AbortSignal): Promise<Output | undefined> {
  if (signal.aborted) return
  const posix = process.platform !== 'win32'
  const child = spawn(path, args, { shell: false, windowsHide: true, detached: posix,
    env: workerEnvironment(), stdio: ['ignore', 'pipe', 'pipe'] })
  let stop: Promise<void> | undefined
  const result = await new Promise<Output | undefined>(resolve => {
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let size = 0
    const cancel = () => {
      if (stop) return
      child.stdout.destroy()
      child.stderr.destroy()
      if (posix && child.pid) stop = terminateGroup(child.pid).catch(() => {})
      else {
        if (child.pid) child.kill('SIGKILL')
        stop = Promise.resolve()
      }
      resolve(undefined)
    }
    const collect = (chunks: Buffer[]) => (bytes: Buffer) => {
      size += bytes.length
      if (size > limit) cancel()
      else chunks.push(bytes)
    }
    child.stdout.on('data', collect(stdout)).on('error', cancel)
    child.stderr.on('data', collect(stderr)).on('error', cancel)
    signal.addEventListener('abort', cancel, { once: true })
    child.once('error', cancel)
    child.once('close', code => {
      signal.removeEventListener('abort', cancel)
      resolve({ stdout: Buffer.concat(stdout).toString('utf8').trim(), stderr: Buffer.concat(stderr).toString('utf8').trim(), code })
    })
    if (signal.aborted) cancel()
  })
  await stop
  return result
}

async function login(path: string, signal: AbortSignal): Promise<LoginStatus> {
  // A custom provider may work even when the default Codex account is signed out.
  const status = await read(path, ['login', 'status'], signal)
  const line = (status?.stderr || status?.stdout || '').split('\n').at(-1) ?? ''
  if (status?.code === 0 && /^logged in\b/i.test(line)) return 'authenticated'
  if (status?.code === 1 && /^not logged in[.!]?$/i.test(line)) return 'not-logged-in'
  return 'unknown'
}

export async function checkCommand(product: Product, signal: AbortSignal): Promise<CommandCheck> {
  const unknown = { login: 'unknown' } as const
  try {
    const path = await executable(product)
    if (!path) return { status: 'missing', ...unknown }
    const output = await read(path, ['--version'], signal)
    if (signal.aborted) return { status: 'timeout', ...unknown }
    // A numeric version is the only command output that can leave the probe.
    const version = output?.code === 0
      ? /^(?:(?:codex(?:-cli)?|kimi(?: code)?|agy|antigravity cli|mcode|minimax code)\s+)?v?(\d{1,5}\.\d{1,5}\.\d{1,5})(?:[-+][\w.-]+)?$/i.exec(output.stdout || output.stderr)?.[1]
      : undefined
    if (version && product === 'agy') {
      const status = await read(path, ['login', '--status'], signal)
      return { status: 'available', version, login: status?.code === 0 ? 'authenticated' :
        status?.code === 1 ? 'not-logged-in' : 'unknown' }
    }
    if (version) return { status: 'available', version, login: product === 'codex' ? await login(path, signal) : 'unknown' }
  } catch { /* Native error text can contain paths, account names or tool output. */ }
  return { status: 'failed', ...unknown }
}
