/**
 * Fake per-turn CLI with a descendant process. It marks that it started, spawns
 * a grandchild in the same process group, and stays alive briefly. Cancelling a
 * member must terminate the whole tree before the grandchild writes DONE_FILE.
 */
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

if (process.env.START_FILE) writeFileSync(process.env.START_FILE, 'started')
const grandchild = spawn(process.execPath, [fileURLToPath(new URL('./fake-grandchild-cli.js', import.meta.url))], {
  stdio: 'ignore',
  env: process.env,
})
grandchild.unref()
const lifetime = Number(process.env.PARENT_LIFETIME_MS ?? '1500')
setTimeout(() => process.exit(0), Number.isFinite(lifetime) ? lifetime : 1500)
