/**
 * Fake per-turn CLI that emits configurable output and then succeeds, hangs,
 * exits non-zero, or is killed by a signal. Used to prove that a failed Kimi or
 * mcode turn never becomes a room reply even when it produced partial text.
 */
import { writeFileSync } from 'node:fs'

if (process.env.MARKER_FILE) writeFileSync(process.env.MARKER_FILE, 'called')
if (process.env.FAKE_OUTPUT) process.stdout.write(process.env.FAKE_OUTPUT)
if (process.env.FAKE_STDERR) process.stderr.write(process.env.FAKE_STDERR)
if (process.env.FAKE_OUTPUT || process.env.FAKE_STDERR) {
  // Give the pipe a turn to flush before the process hangs or dies.
  await new Promise(resolve => setTimeout(resolve, 20))
}

const mode = process.env.FAKE_CLI_MODE ?? 'success'
if (mode === 'timeout') setTimeout(() => {}, 5000)
else if (mode === 'fail') process.exit(3)
else if (mode === 'signal') process.kill(process.pid, 'SIGKILL')
