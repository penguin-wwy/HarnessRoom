// Bundles browser/src into the published client entry. React stays in the host module table.
import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The repository root, found from either the source script or its compiled copy. */
function packageRoot() {
  let dir = dirname(fileURLToPath(import.meta.url))
  while (!existsSync(join(dir, 'browser', 'src', 'entry.ts'))) {
    const parent = dirname(dir)
    if (parent === dir) throw new Error('browser/src/entry.ts not found')
    dir = parent
  }
  return dir
}

export const clientEntry = join(packageRoot(), 'browser', 'src', 'entry.ts')
export const clientOutput = join(packageRoot(), 'client.js')

/** @param {string} [outfile] @returns {Promise<void>} */
export async function buildClient(outfile = clientOutput) {
  await build({
    entryPoints: [clientEntry],
    outfile,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    charset: 'utf8',
    legalComments: 'none',
    banner: { js: '// Generated from browser/src by scripts/build-client.js. Do not edit.' },
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildClient()
  console.log(clientOutput)
}
