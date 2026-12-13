// Browser-safe RoomHost fixture. No DSH, React, filesystem, timers or network.
// Call advance() to step through a reply, so a test can pause at any frame.
/** @typedef {import('./v1.js').RoomHost} RoomHost */
/** @typedef {import('./v1.js').Room} Room */
/** @typedef {import('./v1.js').Member} Member */
/** @typedef {import('./v1.js').Message} Message */
/** @typedef {import('./v1.js').Delivery} Delivery */
/** @typedef {import('./v1.js').RoomEvent} RoomEvent */

/** @param {string} error */
function reject(error) {
  throw Object.assign(new Error(error), { code: 'rejected' })
}

/**
 * @param {{empty?: boolean}} [options]
 * @returns {RoomHost & { advance(): boolean }}
 */
export function createMockRoomHost({ empty = false } = {}) {
  let id = 0
  const nextId = () => 'mock-' + ++id
  let time = Date.UTC(2026, 0, 1)
  const now = () => new Date(++time).toISOString()
  /** @type {Map<string, {room: Room, members: Member[], messages: Message[], deliveries: Delivery[]}>} */
  const rooms = new Map()
  /** @type {Map<string, Set<(e: RoomEvent) => void>>} */
  const listeners = new Map()
  /** @type {Map<string, Array<() => void>>} */
  const lanes = new Map()
  /** @param {RoomEvent} event */
  function emit(event) {
    for (const notify of listeners.get(event.roomId) ?? []) notify(structuredClone(event))
  }
  /** @param {string} roomId */
  function requireRoom(roomId) {
    const entry = rooms.get(roomId)
    if (!entry) throw Object.assign(new Error('Unknown room'), { code: 'unknown-room' })
    return entry
  }
  /** @param {Parameters<RoomHost['createRoom']>[0]} input */
  function create({ name, policy = 'mention-only', cwd = '/example' }) {
    if (!name.trim()) reject('Room name is required')
    const room = { id: nextId(), name: name.trim(), policy, cwd, nextSeq: 1, createdAt: now() }
    rooms.set(room.id, { room, members: [], messages: [], deliveries: [] })
    return room
  }
  /** @param {import('./v1.js').MemberInput} input */
  function add(input) {
    const { members } = requireRoom(input.room)
    const name = input.name.trim()
    const handle = (input.handle?.trim() || name).replace(/^@+/, '').toLowerCase()
    if (!name || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(handle)) reject('Invalid name or handle')
    if (members.some(m => m.handle === handle)) reject('Handle already taken')
    /** @type {Member} */
    const member = {
      id: nextId(), roomId: input.room, name, handle, role: input.role ?? '', brief: input.brief ?? '',
      createdAt: now(), status: 'idle', lastError: null,
      adapter: { kind: input.kind },
    }
    if (input.transport) member.adapter.transport = input.transport
    for (const key of /** @type {const} */ (['permission', 'model', 'provider', 'preset'])) {
      if (input[key]) member.adapter[key] = input[key]
    }
    members.push(member)
    return member
  }
  /** @param {string} roomId @param {Message['from']} from @param {string} text @param {string[]} mentions */
  function append(roomId, from, text, mentions) {
    const { room, messages } = requireRoom(roomId)
    /** @type {Message} */
    const message = { id: nextId(), seq: room.nextSeq++, kind: from.kind === 'system' ? 'system' : 'chat',
      text, from, mentions, hop: from.kind === 'human' ? 0 : 1, createdAt: now() }
    messages.push(message)
    emit({ version: 1, roomId, type: 'message', message })
    return message
  }
  /** @param {Member} member @param {Message} message */
  function enqueue(member, message) {
    const { roomId, id: memberId, name, handle, role } = member
    /** @type {Delivery} */
    const delivery = {
      id: nextId(), roomId, memberId, name, handle, role, messageId: message.id, seq: message.seq,
      state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null, replyMessageId: null,
    }
    requireRoom(roomId).deliveries.push(delivery)
    const receipt = () => emit({ version: 1, roomId, type: 'delivery', delivery })
    const status = () => emit({ version: 1, roomId, type: 'member', memberId, status: member.status, lastError: member.lastError, modelInfo: member.modelInfo })
    receipt()
    const stream = member.adapter.transport === 'acp' || member.adapter.kind === 'dsh'
    const reply = name + ' completed the review.'
    const draft = 'Checking the changes…'
    const actions = [
      () => {
        delivery.state = 'running'
        delivery.startedAt = ++time
        member.status = 'running'
        const reports = member.adapter.transport === 'app-server' || stream
        member.modelInfo = reports ? {
          model: member.adapter.model || 'demo-' + member.adapter.kind,
          reasoningEffort: member.adapter.kind === 'codex' ? 'high' : 'medium',
          source: 'reported',
        } : member.adapter.model ? {
          model: member.adapter.model, reasoningEffort: null, source: 'configured',
        } : null
        member.lastError = null
        status()
        receipt()
      },
      ...(stream ? [
        () => {
          delivery.partial = draft
          emit({ version: 1, roomId, type: 'delta', deliveryId: delivery.id, text: draft })
        },
        () => { delivery.partial = reply; receipt() },
      ] : []),
      () => {
        delivery.completedAt = ++time
        member.status = 'idle'
        if (message.text.includes('/cancel')) {
          delivery.state = 'cancelled'
          delivery.partial = ''
        } else if (message.text.includes('/fail')) {
          delivery.state = 'failed'
          member.status = 'error'
          member.lastError = delivery.error = 'Mock connection closed'
          append(roomId, { kind: 'system', name: 'system' }, delivery.error, [])
        } else {
          delivery.state = 'replied'
          delivery.replyMessageId = append(roomId, { kind: 'member', id: memberId, handle, name, role, modelInfo: member.modelInfo ?? undefined }, reply, []).id
        }
        status()
        receipt()
      },
    ]
    // One frame per member per round, retaining FIFO for repeated mentions.
    let lane = lanes.get(memberId)
    if (!lane) {
      lane = []
      lanes.set(memberId, lane)
    }
    lane.push(...actions)
  }

  if (!empty) {
    create({ name: 'Empty room' })
    const { id: room } = create({ name: 'Release review' })
    add({ room, name: 'Kimi', role: 'Reviewer', kind: 'kimi', transport: 'acp' })
    add({ room, name: 'Codex', role: 'Developer', kind: 'codex', transport: 'app-server' })
  }

  return {
    async getState(roomId) {
      const list = [...rooms.values()].reverse()
      const entry = roomId == null ? list[0] : rooms.get(roomId)
      return structuredClone({ version: 1, ok: true, rooms: list.map(e => e.room),
        room: entry?.room ?? null, members: entry?.members ?? [],
        messages: entry?.messages ?? [], deliveries: entry?.deliveries ?? [] })
    },
    async getHistory(room, since = 0) {
      return { version: 1, ok: true, messages: structuredClone(requireRoom(room).messages.filter(m => m.seq > since)) }
    },
    async createRoom(input) { return { version: 1, ok: true, room: structuredClone(create(input)) } },
    async addMember(input) { return { version: 1, ok: true, member: structuredClone(add(input)) } },
    async removeMember({ room, member }) {
      const entry = requireRoom(room)
      const target = entry.members.find(m => m.id === member)
      if (target) {
        lanes.delete(target.id)
        entry.members = entry.members.filter(m => m !== target)
        for (const d of entry.deliveries) {
          if (d.memberId !== member || !['accepted', 'running'].includes(d.state)) continue
          d.state = 'cancelled'
          d.completedAt = ++time
          emit({ version: 1, roomId: room, type: 'delivery', delivery: d })
        }
      }
      return { version: 1, ok: true, removed: !!target }
    },
    async removeRoom({ room }) {
      for (const m of rooms.get(room)?.members ?? []) lanes.delete(m.id)
      const removed = rooms.delete(room)
      if (removed) emit({ version: 1, roomId: room, type: 'room-removed' })
      listeners.delete(room)
      return { version: 1, ok: true, removed }
    },
    async say({ room, text }) {
      const entry = requireRoom(room)
      if (!text.trim()) reject('Message is empty')
      const handles = [...text.toLowerCase().matchAll(/@([a-z0-9_-]+)/g)].map(m => m[1])
      const mentioned = entry.members.filter(m => handles.includes(m.handle))
      const targets = !mentioned.length && entry.room.policy === 'broadcast' ? entry.members : mentioned
      const message = append(room, { kind: 'human', name: 'User' }, text.trim(), mentioned.map(m => m.id))
      for (const target of targets) enqueue(target, message)
      return { version: 1, ok: true, message: structuredClone(message) }
    },
    subscribe(room, onEvent, onConnection) {
      const set = listeners.get(room) ?? new Set()
      listeners.set(room, set)
      set.add(onEvent)
      onConnection(true)
      return () => {
        set.delete(onEvent)
        if (!set.size && listeners.get(room) === set) listeners.delete(room)
      }
    },
    advance() {
      const next = lanes.entries().next()
      if (next.done) return false
      const [memberId, lane] = next.value
      lanes.delete(memberId)
      const frame = lane.shift()
      if (lane.length) lanes.set(memberId, lane)
      frame?.()
      return true
    },
  }
}
