import { request, type IncomingMessage } from 'node:http'
import type { Readable } from 'node:stream'
import type { RemoteAgentSpec } from '../../contracts/agent.js'
import type { ProcessManager } from '../transport/process-manager.js'
import { fields, type Fields } from '../transport/json-rpc.js'

/** This importer only handles an ID returned by a new, owned Kimi ACP session. */
export type KimiImporter = (spec: RemoteAgentSpec, sessionId: string, signal: AbortSignal) => Promise<boolean>

export function canShareKimiSession(init: Fields, id: string) {
  const info = fields(init.agentInfo)
  const capabilities = fields(init.agentCapabilities)
  const close = fields(capabilities.sessionCapabilities).close
  const version = typeof info.version === 'string' && /^2\.(\d+)\.(\d+)$/.exec(info.version)
  return info.name === 'Kimi Code CLI' && !!version &&
    (Number(version[1]) > 10 || (Number(version[1]) === 10 && Number(version[2]) >= 1)) &&
    capabilities.loadSession === true && !!close && typeof close === 'object' &&
    /^session_[\w-]{1,128}$/.test(id)
}

/** --json announces a private loopback endpoint with an in-memory token.
 * Bound the line and never forward it, even on a malformed boot or an HTTP error. */
async function ready(stdout: Readable, signal: AbortSignal) {
  const abort = () => { stdout.destroy() }
  signal.throwIfAborted()
  signal.addEventListener('abort', abort, { once: true })
  let line = ''
  try {
    for await (const chunk of stdout.iterator({ destroyOnReturn: false })) {
      line += String(chunk)
      if (line.length > 8192) return
      const end = line.indexOf('\n')
      if (end < 0) continue
      const { origin, token } = fields(JSON.parse(line.slice(0, end)))
      const m = typeof origin === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin)
      if (!m || Number(m[1]) > 65535 || typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return
      return { port: Number(m[1]), token }
    }
  } finally {
    signal.removeEventListener('abort', abort)
    stdout.resume()
  }
}

async function addVisibility(port: number, token: string, id: string, signal: AbortSignal) {
  // Use a direct local request. Do not follow redirects or use a configured web proxy.
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, agent: false, method: 'POST', path: '/api/v1/sessions:import', signal,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', connection: 'close' },
    }, resolve)
    req.once('error', reject)
    req.end(JSON.stringify({ ids: [id], target: 'cli' }))
  })
  if (response.statusCode !== 200) { response.destroy(); return false }
  let body = ''
  for await (const chunk of response) {
    body += String(chunk)
    if (body.length > 16_384) return false
  }
  const envelope = fields(JSON.parse(body))
  if (envelope.code !== 0) return false
  const data = fields(envelope.data)
  if (data.succeeded !== 1 || data.failed !== 0 || !Array.isArray(data.results) || data.results.length !== 1) return false
  const result = fields(data.results[0])
  return result.id === id && result.ok === true
}

/** Kimi itself holds the session lock and updates its project visibility and index.
 * The helper belongs to this worker and inherits the exact same trusted profile as ACP. */
export function kimiImporter(processes: ProcessManager): KimiImporter {
  return async (spec, id, signal) => {
    signal.throwIfAborted()
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)])
    let owned: ReturnType<ProcessManager['launch']> | undefined
    try {
      owned = processes.launch('kimi', ['web', '--json', '--no-open', '--host', '127.0.0.1', '--port', '0'],
        spec.cwd, spec.profileRef, { KIMI_DISABLE_CRON: '1', KIMI_DISABLE_TELEMETRY: '1' })
      const service = await ready(owned.stdout, deadline)
      if (!service || owned.child.exitCode !== null || owned.child.signalCode !== null) return false
      return await addVisibility(service.port, service.token, id, deadline)
    } catch {
      signal.throwIfAborted()
      return false
    } finally {
      await owned?.close()
    }
  }
}
