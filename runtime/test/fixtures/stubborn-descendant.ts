import { writeFileSync } from 'node:fs'

process.on('SIGTERM', () => {})
writeFileSync('child.pid', String(process.pid))
// Limit the lifetime even if the test host is killed mid-test.
setTimeout(() => process.exit(0), 30_000)
