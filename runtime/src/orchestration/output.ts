import { coordinatorDecision, type CoordinatorDecision } from '../contracts/plan.js'

// JSON.parse accepts duplicate names and silently selects the last value.
// Reject ambiguous commands, including equivalent escaped spellings of a key.
function parseObject(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return
    const stack: Set<string>[] = []
    for (const match of text.matchAll(/"((?:[^"\\]|\\.)*)"(\s*:)?|[{}]/g)) {
      if (match[0] === '{') stack.push(new Set())
      else if (match[0] === '}') stack.pop()
      else if (match[2]) {
        const key = JSON.parse('"' + match[1] + '"') as string
        const object = stack.at(-1)!
        if (object.has(key)) return
        object.add(key)
      }
    }
    return value
  } catch { return }
}

function fenceEnd(line: string, fence: string): boolean {
  const marker = line.trimEnd()
  return marker.length >= fence.length && marker[0] === fence[0] &&
    (/^`+$/.test(marker) || /^~+$/.test(marker))
}

/** Streaming previews are display-only. Always rescan the accumulated text on
 * replacements. Never expose the first control fence or a split prefix of it. */
export function decisionPreview(raw: string): string {
  const marker = /(?:^|\n)[ \t]*```decision/i.exec(raw)
  if (marker) return raw.slice(0, marker.index).trimEnd()
  const offset = raw.lastIndexOf('\n') + 1
  const tail = raw.slice(offset).trimStart().toLowerCase()
  return tail && '```decision'.startsWith(tail) ? raw.slice(0, offset).trimEnd() : raw
}

/** Only call on a successful, authenticated Coordinator final. */
export function parseCoordinatorReply(raw: string): { text: string; decision: CoordinatorDecision } | undefined {
  if (raw.length > 128_000) return
  const lines = raw.trimEnd().split(/\r?\n/)
  if (lines.at(-1) !== '```') return
  let fence = ''
  let start = -1
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i]!
    if (fence) {
      if (fenceEnd(line, fence)) fence = ''
      continue
    }
    if (line === '```decision') {
      if (start >= 0) return
      start = i
    } else {
      if (/^\s*```decision/i.test(line)) return
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)
      if (marker) fence = marker[1]!
    }
  }
  if (start <= 0 || fence) return
  const text = lines.slice(0, start).join('\n').trim()
  if (!text) return
  const parsed = coordinatorDecision.safeParse(parseObject(lines.slice(start + 1, -1).join('\n')))
  return parsed.success ? { text, decision: parsed.data } : undefined
}

/** Interpret a boolean only at explicit if/until positions. Failure or an
 * absent decision must never select the false branch. */
export function parseJudgment(raw: string): { text: string; decision?: boolean } {
  const lines = raw.trimEnd().split(/\r?\n/)
  let fence = ''
  let decision: boolean | undefined
  let count = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (fence) {
      if (fenceEnd(line, fence)) fence = ''
      continue
    }
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (mark) {
      fence = mark[1]!
      continue
    }
    if (!line.trimStart().startsWith('{')) continue
    const obj = parseObject(line)
    if (!obj || typeof obj !== 'object' || !('decision' in obj)) continue
    count++
    if (i === lines.length - 1 && Object.keys(obj).length === 1 && typeof obj.decision === 'boolean') {
      decision = obj.decision
    }
  }
  if (decision === undefined || count !== 1) return { text: raw.trim() }
  return { text: lines.slice(0, -1).join('\n').trim(), decision }
}
