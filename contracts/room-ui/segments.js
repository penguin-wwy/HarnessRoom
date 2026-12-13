/** @typedef {import('./v2.js').SegmentInput} SegmentInput */

/**
 * Only explicit recipient tokens create an address. Plain text before the
 * first token, empty trailing groups and duplicate addresses have no effect.
 * @param {Array<{id:string} | {text:string}>} tokens
 * @returns {SegmentInput[]}
 */
export function composeSegments(tokens) {
  /** @type {SegmentInput[]} */
  const result = []
  /** @type {SegmentInput | undefined} */
  let current
  for (const token of tokens) {
    if ('id' in token) {
      if (!current || current.text.trim()) {
        current = { to: [], text: '' }
        result.push(current)
      }
      if (!current.to.includes(token.id)) current.to.push(token.id)
    } else if (current) {
      current.text += token.text
    }
  }
  return result.filter(s => s.text.trim()).map(s => ({
    to: s.to.includes('all') ? ['all'] : s.to,
    text: s.text.trim(),
  }))
}

/** @param {string} code @returns {never} */
function invalid(code) {
  throw Object.assign(new Error(code), { code })
}

/**
 * Plan one message only. Audience and origin are derived by the host, never
 * accepted from the composer. Map insertion order is the scheduling order.
 * @param {Array<{recipients: string[], visibleTo: string[], returnTo: string[], origin: string | null}>} scopes
 */
export function groupIndices(scopes) {
  /** @type {Map<string,number[]>} */
  const groups = new Map()
  for (const [index, scope] of scopes.entries()) {
    const sets = [scope.recipients, scope.visibleTo, scope.returnTo].map(ids => [...new Set(ids)].sort())
    const key = JSON.stringify([scope.origin, ...sets])
    const group = groups.get(key) ?? []
    group.push(index)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/**
 * @param {SegmentInput[]} inputs
 * @param {import('./v2.js').Member[]} members
 * @param {import('./v2.js').ContextMode} mode
 * @param {import('./v2.js').ReplySource | null} source
 * @param {string} messageId
 * @param {string} [sender]
 */
export function planMessage(inputs, members, mode, source, messageId, sender) {
  if (!Array.isArray(inputs) || (!source && !inputs.length)) invalid('missing-address')
  const roster = new Map(members.map(m => [m.id, m.handle]))
  const all = [...roster.keys()]
  const segments = inputs.map((input, index) => {
    if (!Array.isArray(input?.to) || !input.to.length || typeof input.text !== 'string' || !input.text.trim()) {
      invalid('invalid-segment')
    }
    const to = [...new Set(input.to)]
    if (to.some(id => id !== 'all' && !roster.has(id))) invalid('unknown-recipient')
    if (to.includes('all') && to.length !== 1) invalid('ambiguous-all')
    const recipients = (to[0] === 'all' ? all : to).filter(id => id !== sender)
    if (!recipients.length) invalid('missing-recipient')
    const labels = to.map(id => id === 'all' ? '@all' : '@' + roster.get(id))
    return { id: messageId + '-s' + (index + 1), groupId: '', to, labels, recipients, text: input.text.trim() }
  })
  const scopes = segments.map(({ recipients }) => {
    // A delegate can read its assignment without joining the original audience.
    const parent = source?.returnAudienceIds ?? []
    const visibleTo = mode === 'full' ? all : [...new Set([...parent, ...recipients])]
    const returnTo = mode === 'full' ? all : mode === 'direct' ? [] : source ? parent : recipients
    return { recipients, returnTo, visibleTo, origin: source?.groupId ?? null }
  })
  const groups = groupIndices(scopes).map((indices, i) => {
    const groupId = messageId + '-g' + (i + 1)
    for (const index of indices) segments[index].groupId = groupId
    const { recipients, returnTo } = scopes[indices[0]]
    return { groupId, recipients, returnAudienceIds: returnTo, segmentIds: indices.map(j => segments[j].id) }
  })
  return { segments, groups }
}
