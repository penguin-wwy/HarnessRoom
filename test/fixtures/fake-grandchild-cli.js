/**
 * Grandchild for fake-slow-cli.js: marks that it started, then marks completion
 * after a delay. A cancelled CLI task must terminate this whole process group,
 * so the completion marker must never appear.
 */
import { writeFileSync } from 'node:fs'

// Installed before the start marker: the parent can now exit while this
// descendant ignores SIGTERM and keeps the process group alive.
if (process.env.IGNORE_SIGTERM === '1') process.on('SIGTERM', () => {})
if (process.env.GRANDCHILD_START_FILE) writeFileSync(process.env.GRANDCHILD_START_FILE, 'started')
if (process.env.GRANDCHILD_PID_FILE) writeFileSync(process.env.GRANDCHILD_PID_FILE, String(process.pid))
const doneDelay = Number(process.env.GRANDCHILD_DONE_MS ?? '900')
setTimeout(() => {
  if (process.env.DONE_FILE) writeFileSync(process.env.DONE_FILE, 'finished')
  process.exit(0)
}, Number.isFinite(doneDelay) ? doneDelay : 900)
