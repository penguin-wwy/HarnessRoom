/** Local release files only. The npm release:pack script builds the bundle first. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const { npm_execpath: npm, npm_package_name: name, npm_package_version: version } = process.env
if (!npm || !name || !version) throw new Error('Run npm run release:pack from the plugin root.')

const changelog = readFileSync('CHANGELOG.md', 'utf8')
// Only a leading Unreleased section may precede the release we validate.
const [, first, second] = changelog.split(/^## /m, 3)
const firstHeading = first?.split('\n', 1)[0]?.trim()
const section = (firstHeading === 'Unreleased' ? second : first)?.trim()
if (!section?.startsWith(version + ' ')) {
  throw new Error(`The first CHANGELOG.md release must match package version ${version}.`)
}

interface Archive {
  filename: string
  name: string
  version: string
  files: { path: string }[]
}

const pack = (cwd: string, ...args: string[]): Archive => {
  const result = execFileSync(process.execPath, [npm, 'pack', '--ignore-scripts', '--json', ...args], { cwd, encoding: 'utf8' })
  const [archive] = JSON.parse(result) as Archive[]
  if (!archive || archive.name !== name || archive.version !== version || archive.filename !== `${name}-${version}.tgz`) {
    throw new Error('Unexpected npm pack result.')
  }
  return archive
}

// npm preserves checkout permissions, including 0600 on private checkouts
// and execute bits added to a linked bin by pnpm. Normalize copies only.
const { bin } = JSON.parse(readFileSync('package.json', 'utf8')) as { bin: Record<string, string> }
const executables = new Set(Object.values(bin).map(path => resolve(path)))
const output = join('.local', 'releases', 'v' + version)
const staging = mkdtempSync(join(tmpdir(), 'room-package-'))
try {
  const listing = pack(process.cwd(), '--dry-run')
  for (const { path } of listing.files) {
    const copy = join(staging, path)
    mkdirSync(dirname(copy), { recursive: true })
    copyFileSync(path, copy)
    chmodSync(copy, executables.has(resolve(path)) ? 0o755 : 0o644)
  }
  mkdirSync(output, { recursive: true })
  const archive = pack(staging, '--pack-destination', resolve(output))
  const paths = (pkg: Archive) => pkg.files.map(file => file.path).sort()
  assert.deepEqual(paths(archive), paths(listing), 'Staging changed the set of packaged files')
  const checksum = createHash('sha256').update(readFileSync(join(output, archive.filename))).digest('hex')
  writeFileSync(join(output, 'SHA256SUMS'), `${checksum}  ${archive.filename}\n`)
  writeFileSync(join(output, 'RELEASE_NOTES.md'), `# ${name} v${section}\n`)
  console.log(`Prepared ${output}/${archive.filename}, SHA256SUMS and RELEASE_NOTES.md`)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
