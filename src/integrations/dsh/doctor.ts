#!/usr/bin/env node
/** Pre-install check from a terminal. Does not require a running DSH or a registered plugin. */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectEnvironment } from '../../../vendor/agent-room-runtime/index.js'
import { compatibleNode, dshVersion } from './environment.js'

async function version() {
  try {
    const { stdout } = await promisify(execFile)('dsh', ['--version'], {
      timeout: 6000, maxBuffer: 8192, windowsHide: true, killSignal: 'SIGKILL',
    })
    const reported = dshVersion(stdout.trim())
    return reported ? { status: 'available', version: reported } : { status: 'unknown' }
  } catch (error) {
    return { status: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'failed' }
  }
}

if (process.argv.length > 2) {
  console.error('Usage: dsh-harness-room-doctor')
  process.exitCode = 1
} else {
  const [host, report] = await Promise.all([version(), inspectEnvironment()])
  const nodeCompatible = compatibleNode(host.version, report.node)
  console.log(JSON.stringify({ ...report, dsh: { ...host, nodeCompatible } }))
  if (host.status !== 'available' || nodeCompatible === false) process.exitCode = 1
}
