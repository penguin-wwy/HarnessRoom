import { lstatSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { MAX_APPROVAL_SCOPE } from '../../contracts/interactions.js'
import { fields, type Fields } from '../transport/json-rpc.js'

export type ApprovalReview = { scope: string; verify?: () => boolean }

// Do not render terminal escapes, direction overrides or embedded credentials
// as part of an apparently ordinary command. Never approve a truncated command.
const controls = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/
const credentials = /(?:\bbearer\s+\S|:\/\/[^/\s:@]+:[^/\s@]+@|-----BEGIN [\w ]*PRIVATE KEY-----|(?:password|passwd|api[_-]?key|secret|token|authorization|cookie|credential|密码|密钥|口令|令牌)["']?\s*[:=]\s*\S|--(?:password|token|api-key)\s+\S)/i
const privateKey = /password|passwd|authorization|cookie|secret|credential|token|api[_-]?key|private[_-]?key|密码|密钥|口令|令牌/i

function plain(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !controls.test(value) && !credentials.test(value)
}

function pathText(value: unknown): value is string {
  return plain(value) && value.length <= 4096 && !/[\n\t→]/.test(value)
}

function inputs(value: unknown): Fields {
  if (typeof value === 'string' && value.trimStart().startsWith('{')) {
    try { return fields(JSON.parse(value)) } catch { return {} }
  }
  return fields(value)
}

function displayPath(path: string, cwd: string): string {
  const home = homedir()
  for (const [base, prefix] of [[cwd, ''], [home, '~/'], [realpathSync(home), '~/']] as const) {
    const name = relative(base, path)
    if (name && !isAbsolute(name) && name.split(sep)[0] !== '..') return prefix + name.split(sep).join('/')
  }
  return path
}

// Resolve the existing prefix of a new file as well as existing files.
// A replacement or a retargeted link during review invalidates the grant.
function target(cwd: string, raw: string) {
  if (!pathText(raw) || raw.split(sep).includes('..')) return
  const path = resolve(cwd, raw)
  try {
    const entry = lstatSync(path, { throwIfNoEntry: false })
    const actual = entry ? realpathSync(path) : resolve(realpathSync(dirname(path)), basename(path))
    if (!pathText(actual)) return
    const file = entry && statSync(path, { bigint: true })
    const identity = file ? [file.dev, file.ino, file.ctimeNs].join('/') : 'new'
    const linked = actual !== resolve(realpathSync(cwd), relative(cwd, path))
    const name = displayPath(path, cwd)
    const description = linked ? name + ' → ' + displayPath(actual, cwd) : name
    return { path, actual, identity, description, linked, fileLink: entry?.isSymbolicLink(), isFile: file?.isFile() }
  } catch { return }
}

function fileReview(cwd: string, verb: string, path: unknown, locations: unknown[], readFile: boolean): ApprovalReview | undefined {
  if (path !== undefined && !pathText(path)) return
  const paths = path ? [path, ...locations] : locations
  const targets = new Map<string, NonNullable<ReturnType<typeof target>>>()
  for (const raw of paths) {
    if (!pathText(raw)) return
    const item = target(cwd, raw)
    if (!item || (readFile && !item.isFile)) return
    // Live AGY requests can name the resolved destination in locations and
    // the workspace spelling in Path. A different destination is ambiguous.
    if (path && targets.size && !targets.has(item.actual)) return
    if (!targets.has(item.actual)) targets.set(item.actual, item)
  }
  const files = [...targets.values()]
  if (!files.length) return
  const link = files.length === 1 && files[0]!.linked
    ? files[0]!.fileLink ? ' via file link' : ' via directory link' : ''
  return {
    scope: verb + link + ' · ' + files.map(file => file.description).join(', '),
    verify: () => files.every(file => {
      const now = target(cwd, file.path)
      return now?.actual === file.actual && now.identity === file.identity
    }),
  }
}

// Project tool arguments only. Transport identifiers, generated summaries,
// file bodies and authentication data do not belong in the room.
function argumentView(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return plain(value) || !value ? value : '[redacted]'
  if (value === null || typeof value !== 'object') return value
  if (depth >= 8) return '[nested data]'
  if (Array.isArray(value)) return value.map(item => argumentView(item, depth + 1))
  const entries = Object.entries(value).filter(([key]) => !/^(_.*|toolSummary|sessionId|toolCallId|requestId|optionId)$/i.test(key))
  return Object.fromEntries(entries.map(([key, v]) => [
    plain(key) ? key : '[redacted]',
    privateKey.test(key) || /^(headers|env|content|edits|patch|body|replacement)$/i.test(key) ? '[redacted]' : argumentView(v, depth + 1),
  ]))
}

/** AGY uses both standard ACP tool kinds and native names. Display the
 * actual invocation while keeping the original RPC exclusively in the worker. */
export function agyReview(call: Fields, cwd: string): ApprovalReview | undefined {
  const raw = inputs(call.rawInput)
  const args = inputs(call.args)
  const input = { ...args, ...raw }
  const name = call.name ?? call.toolName
  const values = (...keys: string[]) => keys.flatMap(key => [raw[key], args[key]]).filter(v => v !== undefined)
  const commands = values('CommandLine', 'commandLine', 'command')
  if (name === 'run_command' || (!name && call.kind === 'execute') || commands.length) {
    if (call.kind === 'read' || call.kind === 'edit' || call.kind === 'delete') return
    if (!commands.length && typeof call.rawInput === 'string' && !call.rawInput.trimStart().startsWith('{')) {
      commands.push(call.rawInput)
    }
    const command = commands[0]
    if (!plain(command) || commands.some(value => value !== command)) return
    const dirs = values('Cwd', 'cwd', 'WorkingDirectory', 'workingDirectory', 'working_directory').filter(v => v !== '')
    const dir = dirs[0] ?? cwd
    if (!pathText(dir) || dirs.some(value => value !== dir) || !pathText(cwd)) return
    const scope = 'Run command · ' + resolve(cwd, dir) + '\n' + command
    return scope.length <= MAX_APPROVAL_SCOPE ? { scope } : undefined
  }

  const locations = Array.isArray(call.locations) ? call.locations.map(item => fields(item).path) : []
  const paths = values('Path', 'path')
  const path = paths[0]
  if (paths.some(v => v !== path)) return
  const nativeKind = name === 'read_file' ? 'read' : name === 'edit_file' || name === 'write_file' ? 'edit' :
    name === 'delete_file' ? 'delete' : undefined
  if (nativeKind && call.kind && call.kind !== 'other' && call.kind !== nativeKind) return
  const kind = nativeKind ?? call.kind
  if (nativeKind && !locations.length && !path) return
  if ((kind === 'read' || kind === 'edit' || kind === 'delete') && (locations.length || path)) {
    return fileReview(cwd, kind === 'read' ? 'Read' : kind === 'edit' ? 'Edit' : 'Delete', path, locations, name === 'read_file')
  }

  const tool = name ?? kind ?? call.title
  if (!plain(tool) || tool.length > 256 || /[\n\t]/.test(tool)) return
  const data = Object.keys(input).length ? input : call.rawInput ?? call.args
  const detail = data === undefined ? undefined : JSON.stringify(argumentView(data), null, 2)
  const lines = ['Tool · ' + tool, 'Working directory · ' + cwd]
  if (locations.length) {
    if (!locations.every(pathText)) return
    lines.push(...locations)
  }
  if (detail && detail !== '{}') lines.push(detail)
  else if (plain(call.title) && call.title !== tool) lines.push(call.title)
  const scope = lines.join('\n')
  return scope.length <= MAX_APPROVAL_SCOPE && pathText(cwd) ? { scope } : undefined
}
