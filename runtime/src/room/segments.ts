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

/** Terminal and model text only. Never reinterpret a UI segment's literal body. */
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
