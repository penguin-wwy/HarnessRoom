import { stat } from 'node:fs/promises'
import type { EnvironmentReport, LoginStatus } from '../contracts/environment.js'
import { defaultCodexSocket, initializeCodex } from '../agent/protocol/codex.js'
import { fields, RpcPeer } from '../agent/transport/json-rpc.js'
import { unixWebSocket } from '../agent/transport/unix-websocket.js'
import { StorageConnection } from '../storage/transport.js'
import { checkCommand } from './checks.js'

async function sqlite(): Promise<EnvironmentReport['sqlite']> {
  let conn: StorageConnection | undefined
  try {
    conn = new StorageConnection()
    return await conn.request('support', null)
  } catch {
    return { supported: false }
  } finally { await conn?.close().catch(() => {}) }
}

async function account(rpc: RpcPeer, signal: AbortSignal): Promise<LoginStatus> {
  try {
    const reply = await rpc.request('account/read', { refreshToken: false }, { signal })
    if (typeof fields(reply.account).type === 'string') return 'authenticated'
    if (reply.account === null) {
      if (reply.requiresOpenaiAuth === true) return 'not-logged-in'
      if (reply.requiresOpenaiAuth === false) return 'not-required'
    }
  } catch { /* An older server can be reachable without supporting this method. */ }
  return 'unknown'
}

/** Detach our own connection. No session, thread, model turn or approval is created. */
async function daemon(signal: AbortSignal): Promise<EnvironmentReport['daemon']> {
  let rpc: RpcPeer | undefined
  try {
    const path = defaultCodexSocket()
    // Codex can publish its public socket as a symlink. Check the socket it actually connects to.
    const endpoint = await stat(path)
    if (!endpoint.isSocket() || (process.getuid && endpoint.uid !== process.getuid())) {
      return { status: 'unavailable', login: 'unknown' }
    }
    rpc = new RpcPeer(await unixWebSocket(path, signal), false)
    await initializeCodex(rpc, signal)
    return { status: 'available', login: await account(rpc, signal) }
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { status: signal.aborted ? 'timeout' : missing ? 'missing' : 'unavailable', login: 'unknown' }
  } finally { await rpc?.close().catch(() => {}) }
}

/** Explicit, bounded check of the current process environment. No room or adapter is mounted. */
export async function inspectEnvironment(signal?: AbortSignal): Promise<EnvironmentReport> {
  const deadline = AbortSignal.timeout(6000)
  const abort = signal ? AbortSignal.any([signal, deadline]) : deadline
  const [store, external, codex, kimi, mcode, agy] = await Promise.all([
    sqlite(), daemon(abort), checkCommand('codex', abort), checkCommand('kimi', abort), checkCommand('mcode', abort), checkCommand('agy', abort),
  ])
  return { node: process.versions.node, sqlite: store, commands: { codex, kimi, mcode, agy }, daemon: external }
}
