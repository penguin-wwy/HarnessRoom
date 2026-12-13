// Keep optional preview dependencies out of the plugin installation.
import { createRequire } from 'node:module'
import { copyFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const output = new URL('../../.local/mock/', import.meta.url)
const require = createRequire(output)
try {
  for (const name of ['esbuild', 'react', 'react-dom']) require.resolve(name)
} catch {
  console.error('Install the optional preview dependencies with npm run setup:ui')
  process.exit(1)
}
const esbuild = require('esbuild')
await mkdir(output, { recursive: true })
await esbuild.build({
  entryPoints: { panel: fileURLToPath(new URL('entry.js', import.meta.url)),
    v2: fileURLToPath(new URL('v2.js', import.meta.url)) },
  outdir: fileURLToPath(output),
  bundle: true,
  nodePaths: [fileURLToPath(new URL('node_modules/', output))],
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const name of ['panel.html', 'v2.html', 'narrow.html']) {
  await copyFile(new URL(name, import.meta.url), new URL(name, output))
  console.log(fileURLToPath(new URL(name, output)))
}
