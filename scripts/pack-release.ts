/** Local release files only. The npm release:pack script builds the bundle first. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const { npm_execpath: npm, npm_package_name: name, npm_package_version: version } = process.env
if (!npm || !name || !version) throw new Error('Run npm run release:pack from the plugin root.')

const changelog = readFileSync('CHANGELOG.md', 'utf8')
const section = changelog.split(/^## /m)[1]?.trim()
if (!section?.startsWith(version + ' ')) {
  throw new Error(`The first CHANGELOG.md release must match package version ${version}.`)
}

const output = join('.local', 'releases', 'v' + version)
mkdirSync(output, { recursive: true })
// Do not run prepack twice. Use the same npm and Node that built the bundle.
const result = execFileSync(process.execPath, [
  npm, 'pack', '--ignore-scripts', '--json', '--pack-destination', output,
], { encoding: 'utf8' })
const [archive] = JSON.parse(result) as { filename: string; name: string; version: string }[]
if (!archive || archive.name !== name || archive.version !== version || archive.filename !== `${name}-${version}.tgz`) {
  throw new Error('Unexpected npm pack result.')
}
const bytes = readFileSync(join(output, archive.filename))
const checksum = createHash('sha256').update(bytes).digest('hex')
writeFileSync(join(output, 'SHA256SUMS'), `${checksum}  ${archive.filename}\n`)
writeFileSync(join(output, 'RELEASE_NOTES.md'), `# ${name} v${section}\n`)
console.log(`Prepared ${output}/${archive.filename}, SHA256SUMS and RELEASE_NOTES.md`)
