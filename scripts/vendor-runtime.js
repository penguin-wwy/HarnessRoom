// Copies the compiled Runtime into vendor/ (for type checks) and dist/vendor/ (for the package).
// The published plugin must not depend on a sibling checkout or an unpublished path.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const source = join(root, 'runtime', 'dist', 'src')
if (!existsSync(join(source, 'index.js'))) {
  console.error('The Runtime is not built. Run: npm --prefix runtime ci && npm --prefix runtime run build')
  process.exit(1)
}

/** @param {string} target */
function copy(target) {
  rmSync(target, { recursive: true, force: true })
  mkdirSync(dirname(target), { recursive: true })
  cpSync(source, target, { recursive: true })
}

const vendor = join(root, 'vendor', 'agent-room-runtime')
copy(vendor)
if (process.argv.includes('--dist')) {
  const packaged = join(root, 'dist', 'vendor', 'agent-room-runtime')
  copy(packaged)
  console.error(packaged)
} else {
  console.error(vendor)
}
