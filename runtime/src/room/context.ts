import type { ContextMode, Member, Message } from '../contracts/room.js'

export function peers(member: Member, roster: readonly Member[]): string {
  return roster.filter(m => m.id !== member.id)
    .map(m => '@' + m.handle + (m.role ? ' (' + m.role + ')' : '')).join(', ')
}

export function instructions(name: string, member: Member, roster: readonly Member[]): string {
  return [
    'Room: ' + name,
    'You are @' + member.handle + ' (' + member.name + '). ' + member.role,
    member.brief,
    'Peers: ' + peers(member, roster),
    'History is context only. Answer the current request. Use @handle followed by a request only to delegate.',
    'Do not mention yourself. Do not echo address labels. Keep replies concise.',
  ].filter(Boolean).join('\n')
}

export function visibleText(mode: ContextMode, memberId: string, message: Message): string {
  // A history entry with neither recipients nor an execution source is display-only.
  if (message.from.kind === 'system' || (!message.segments.length && !message.source)) return ''
  if (message.from.kind === 'member' && message.from.id === memberId) return ''
  if (mode === 'full' || (mode === 'group' && message.source?.returnAudienceIds.includes(memberId))) {
    return message.text
  }
  return message.segments.filter(s => s.recipients.includes(memberId)).map(s => s.text).join('\n')
}

/** Only earlier room messages can enter history. A sibling group with the same
 * sequence stays out of the request, even for a member receiving both groups.
 */
export function buildInput(
  mode: ContextMode, memberId: string, after: number, messages: readonly Message[],
  trigger: Message, groupId: string,
): string {
  const sender = (m: Message) => m.from.kind === 'member' ? '@' + m.from.handle : m.from.kind
  const current = trigger.segments.filter(s => s.groupId === groupId).map(s => s.text)
  const request = 'Current request from ' + sender(trigger) + ':\n' + current.join('\n')
  const history: string[] = []
  let remaining = 14_000
  for (let i = messages.length - 1; i >= 0 && history.length < 15; i--) {
    const message = messages[i]!
    if (message.seq <= after) break
    if (message.seq >= trigger.seq) continue
    const text = visibleText(mode, memberId, message)
    if (!text) continue
    const line = JSON.stringify({ seq: message.seq, from: sender(message), text })
    if (line.length + 1 > remaining) break
    remaining -= line.length + 1
    history.push(line)
  }
  return history.length ? 'Room history (JSONL):\n' + history.reverse().join('\n') + '\n\n' + request : request
}
