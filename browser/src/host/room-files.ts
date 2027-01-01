/** A local Markdown target. Only DSH's session-scoped preview may open it. */
export interface RoomFile {
  path: string
  line?: number
}

export interface FileLinks {
  cwd: string
  open(file: RoomFile): void
}

/** Resolve local links against the room, never against the browser's URL or another session. */
export function resolveRoomFile(cwd: string, href: string): RoomFile | undefined {
  const [destination, fragment] = href.split('#', 2)
  if (!destination || destination.includes('?')) return
  let path: string
  try {
    path = decodeURIComponent(destination).replace(/\\/g, '/')
  } catch { return }
  if (path.trim() !== path || /[\u0000-\u001f\u007f]/.test(path) || path.startsWith('//')) return
  const drive = /^[a-z]:\//i
  // Reject schemes before stripping a line suffix. A bare filename like main.ts:12
  // also resembles a URL, so only allow that form with an extension and a numeric location.
  const scheme = /^[a-z][a-z\d+.-]*:/i.exec(path)?.[0]
  const suffix = fragment === undefined ? /:(\d+)(?::\d+|-(\d+))?$/.exec(destination) : null
  if (scheme && !drive.test(path) && !(scheme.includes('.') && suffix && path === scheme.slice(0, -1) + suffix[0])) return
  // Use the original spelling for suffixes so an encoded %23 or %3A stays in the filename.
  if (suffix) path = path.slice(0, -suffix[0].length)

  const directory = cwd.replace(/\\/g, '/')
  if (!directory.startsWith('/') && !drive.test(directory)) return
  const root = directory.replace(/\/+$/, '') + '/'
  if (path.startsWith('/') || drive.test(path)) {
    const prefix = path.slice(0, root.length)
    if (drive.test(root) ? prefix.toLowerCase() !== root.toLowerCase() : prefix !== root) return
    path = path.slice(root.length)
  }
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!parts.length) return
      parts.pop()
    } else parts.push(part)
  }
  if (!parts.length) return
  const file: RoomFile = { path: root + parts.join('/') }
  const location = suffix ?? /^L(\d+)(?:-L(\d+))?$/.exec(fragment ?? '')
  if (location) {
    const line = Number(location[1])
    const end = Number(location[2] ?? line)
    if (Number.isSafeInteger(line) && line > 0 && Number.isSafeInteger(end) && end >= line) file.line = line
  }
  return file
}

/** Native DSH session file addresses encode each segment and retain the absolute path's leading slash. */
export function fileAddress(sessionId: string, file: RoomFile): string {
  const path = file.path.split('/').map(part => encodeURIComponent(part).replace(/%3A/g, ':')).join('/')
  return 'dsh-resource://file/session/' + encodeURIComponent(sessionId) + '/' + path
}
