import { readFile, realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { inspectEnvironment } from '../../../vendor/agent-room-runtime/index.js'
import type { EnvironmentReport } from '../../../contracts/room-ui/v2.js'
import type { PluginContext } from './plugin.js'
import type { Runtime } from './runtime.js'

// Only report a Node requirement for releases whose CLI manifests declare this range.
const known = new Set([
  '0.2.3-alpha.4',
  '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5',
  '0.4.0-alpha.1', '0.4.0-alpha.2', '0.4.0-alpha.3',
  '0.4.0-rc.1', '0.4.0-rc.2', '0.4.1-alpha.1',
])

export function dshVersion(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-(?:alpha|beta|rc)\.\d{1,5})?$/.test(value)
    ? value : undefined
}

export function compatibleNode(dsh: string | undefined, node: string): boolean | null {
  if (!dsh || !known.has(dsh)) return null
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(node)
  if (!match) return null
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])]
  return major === 24 && (minor > 22 || minor === 22 && patch >= 3) ||
    major === 26 && (minor > 13 || minor === 13 && patch >= 1) || major > 26
}

/** Older profile contexts omit runtimeVersion. Inspect only the running CLI, which can differ from PATH. */
export async function launcherVersion(entry = process.argv[1]) {
  if (!entry) return
  try {
    const target = await realpath(entry)
    if (basename(target) !== 'bin.js' || basename(dirname(target)) !== 'lib') return
    const data: unknown = JSON.parse(await readFile(join(dirname(dirname(target)), 'package.json'), 'utf8'))
    if (data && typeof data === 'object' && 'name' in data && data.name === '@deepseek-ai/dsh' && 'version' in data) {
      return dshVersion(data.version)
    }
  } catch { /* Embedded launchers may not have a local manifest. */ }
}

/** Shared work is scoped to one mounted instance. Unloading cancels its probes. */
export function environmentChecks(ctx: PluginContext, runtime: Runtime) {
  const lifetime = new AbortController()
  let pending: Promise<EnvironmentReport> | undefined
  const run = async (): Promise<EnvironmentReport> => {
    const profile = ctx.get('profileContext') as { runtimeVersion?: unknown } | undefined
    const version = dshVersion(profile?.runtimeVersion) ?? await launcherVersion()
    const native = !!ctx.get('agents')
    const report = await inspectEnvironment(lifetime.signal)
    lifetime.signal.throwIfAborted()
    return { ...report, storage: runtime.storage, dsh: {
      version, nodeCompatible: compatibleNode(version, report.node), native,
    } }
  }
  return {
    check() {
      lifetime.signal.throwIfAborted()
      return pending ??= run().finally(() => { pending = undefined })
    },
    close() {
      lifetime.abort()
      // A failed mount with no probes must release subsequent resources synchronously.
      return pending?.then(() => {}, () => {})
    },
  }
}
