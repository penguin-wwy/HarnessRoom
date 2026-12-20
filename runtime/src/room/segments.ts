import { randomUUID } from 'node:crypto'
import type { ContextMode, Member, Segment, SegmentInput, Source } from '../contracts/room.js'

export interface Group {
  groupId: string
  recipients: string[]
  returnAudienceIds: string[]
  segmentIds: string[]
}

export function invalid(code: string): never {
  throw Object.assign(new Error(code), { code })
}

/** Human plain-text input only. Never reinterpret a UI segment's literal body. */
export function parseMentions(text: string, members: readonly Member[], strict = true): SegmentInput[] {
  const handles = new Map(members.map(m => [m.handle, m.id]))
  handles.set('all', 'all')
  // Retain offsets: ignore quoted code, escaped addresses and email addresses.
  const searchable = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*(?:`|$)/g, match => ' '.repeat(match.length))
  const segments: SegmentInput[] = []
  let to: string[] = []
  let end = -1
  function flush(until: number) {
    const body = text.slice(end, until).trim()
    if (!body || !to.length) return
    segments.push({ to: to.includes('all') ? ['all'] : to, text: body })
    to = []
  }
  for (const match of searchable.matchAll(/@([a-zA-Z0-9][a-zA-Z0-9_-]*)/g)) {
    const at = match.index
    if (end !== at && at > 0 && /[a-zA-Z0-9_.+%\\-]/.test(text[at - 1]!)) continue
    if (/^\.[a-zA-Z0-9]/.test(text.slice(at + match[0].length))) continue
    const handle = match[1]!.toLowerCase()
    const id = handles.get(handle)
    if (!id) {
      if (strict) invalid('unknown-recipient')
      continue
    }
    if (end >= 0) flush(at)
    if (!to.includes(id)) to.push(id)
    end = at + match[0].length
  }
  if (end >= 0) flush(text.length)
  if (strict && !segments.length) invalid('missing-address')
  return segments
}

/** A command owns one line. Only the leading address list may select recipients.
 * A malformed or unknown address invalidates the entire line, never just one target.
 */
function delegation(line: string, handles: ReadonlyMap<string, string>): SegmentInput | undefined {
  const command = /^\/delegate[ \t]+/.exec(line)
  if (!command) return
  const address = /@([a-zA-Z0-9][a-zA-Z0-9_-]*)(?:[ \t]+|(?=@))/y
  const to = new Set<string>()
  let offset = command[0].length
  while (line[offset] === '@') {
    address.lastIndex = offset
    const match = address.exec(line)
    if (!match) return
    const id = handles.get(match[1]!.toLowerCase())
    if (!id) return
    to.add(id)
    offset = address.lastIndex
  }
  const text = line.slice(offset).trim()
  if (!text || !to.size || (to.has('all') && to.size > 1)) return
  return { to: [...to], text }
}

/** Parse only complete Agent replies. Strip the control word on accepted lines
 * so that later room history contains the assignment without executable syntax.
 */
export function parseDelegations(text: string, members: readonly Member[], sender?: string) {
  const segments: SegmentInput[] = []
  if (!text.includes('/delegate')) return { text, segments }
  const handles = new Map(members.map(m => [m.handle, m.id]))
  handles.set('all', 'all')
  let fence: string | undefined
  const lines = text.split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker?.[1]?.startsWith(fence) && !marker[2]!.trim()) fence = undefined
      continue
    }
    if (marker) {
      fence = marker[1]
      continue
    }
    const part = delegation(line, handles)
    if (!part || (sender && part.to.every(id => id === sender || (id === 'all' && members.length === 1)))) continue
    segments.push(part)
    lines[i] = line.replace(/^\/delegate[ \t]+/, '')
  }
  return { text: segments.length ? lines.join('\n') : text, segments }
}

/** One invocation per message. No group is ever shared across sends.
 * A transfer returns to its source audience without permanently adding the delegate.
 */
export function planSegments(
  inputs: SegmentInput[], members: readonly Member[], mode: ContextMode,
  source: Source | null = null, sender?: string,
): { segments: Segment[]; groups: Group[] } {
  if (!Array.isArray(inputs) || (!source && !inputs.length)) invalid('missing-address')
  const roster = new Map(members.map(m => [m.id, '@' + m.handle]))
  const all = [...roster.keys()]
  const groups = new Map<string, Group>()
  const segments: Segment[] = []
  let length = 0
  for (const part of inputs) {
    if (!Array.isArray(part?.to) || !part.to.length || typeof part.text !== 'string' || !part.text.trim() ||
        Object.keys(part).some(key => key !== 'text' && key !== 'to')) {
      invalid('invalid-segment')
    }
    const to = [...new Set<string>(part.to)]
    if (to.some(id => id !== 'all' && !roster.has(id))) invalid('unknown-recipient')
    if (to.includes('all') && to.length !== 1) invalid('ambiguous-all')
    const labels = to.map(id => id === 'all' ? '@all' : roster.get(id)!)
    const recipients = (to[0] === 'all' ? all : to).filter(id => id !== sender).sort()
    if (!recipients.length) {
      if (source) continue
      invalid('missing-recipient')
    }
    length += part.text.length + labels.join('').length + 2
    if (length > 32_000) invalid('message-too-long')
    // The source, mode and return scope are fixed for the entire message.
    const key = JSON.stringify(recipients)
    let group = groups.get(key)
    if (!group) {
      const returnAudienceIds = mode === 'full' ? all : mode === 'direct' ? []
        : source?.returnAudienceIds ?? recipients
      group = { groupId: randomUUID(), recipients, returnAudienceIds, segmentIds: [] }
      groups.set(key, group)
    }
    const id = randomUUID()
    group.segmentIds.push(id)
    segments.push({ id, groupId: group.groupId, text: part.text.trim(), to, labels, recipients })
  }
  return { segments, groups: [...groups.values()] }
}
