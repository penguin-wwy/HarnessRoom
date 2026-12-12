/**
 * The room hub: append a message, route it by @mention, run each target's
 * adapter serially, and append each member reply back to the same room log.
 * Replies are routed again (bounded by a hop limit), which is what lets
 * members talk to each other with @handles.
 * @module dsh-harness-room/hub
 */

/** Maximum mention hops one human message may trigger. */
const MAX_HOPS = 6

/** Messages of room context one member receives per turn. */
const CONTEXT_MESSAGES = 16

/** Characters of room context one member receives per turn. */
const CONTEXT_CHARS = 14000

/** One mention token in a message body, including CJK characters. */
const MENTION = /@([A-Za-z0-9_\-\u4e00-\u9fa5.]+)/g

/** Delivery receipts kept per room. */
const MAX_DELIVERIES = 200

/** Partial text kept for one running delivery. */
const DELTA_CAP = 4000

/** Cap one reply so one runaway member cannot flood the room. */
function bounded(text, limit) {
  const value = String(text ?? '')
  return value.length <= limit ? value : `${value.slice(0, limit)}\n…（截断）`
}

/**
 * Create the room hub.
 * @param {{ ctx: object, store: object, adapters: object, logger: object }} deps - room dependencies.
 * @returns {object} the hub API.
 */
export function createHub({ ctx, store, adapters, logger }) {
  /** Per-member delivery queues; a member runs one turn at a time. */
  const queues = new Map()
  /** Member ids with a running drain loop. */
  const draining = new Set()
  /** Delivery receipts by delivery id. */
  const deliveries = new Map()
  /** Live SSE subscribers by room id. */
  const listeners = new Map()

  /**
   * Broadcast one event to the live subscribers of a room.
   * @param {string} roomId - the room.
   * @param {object} event - the event payload.
   */
  function emit(roomId, event) {
    const set = listeners.get(roomId)
    if (set === undefined) return
    for (const listener of set) {
      try {
        listener(event)
      } catch (error) {
        logger?.warn('harness-room: event listener failed: %s', String(error?.message ?? error))
      }
    }
  }

  /**
   * Subscribe one live listener to a room.
   * @param {string} roomId - the room.
   * @param {(event: object) => void} listener - the listener.
   * @returns {() => void} unsubscribe.
   */
  function subscribe(roomId, listener) {
    const set = listeners.get(roomId) ?? new Set()
    set.add(listener)
    listeners.set(roomId, set)
    return () => {
      set.delete(listener)
      if (set.size === 0) listeners.delete(roomId)
    }
  }

  /** Bound the receipts kept for one room. */
  function trimDeliveries(roomId) {
    const roomDeliveries = [...deliveries.values()].filter(entry => entry.roomId === roomId)
    if (roomDeliveries.length <= MAX_DELIVERIES) return
    let excess = roomDeliveries.length - MAX_DELIVERIES
    for (const [id, entry] of deliveries) {
      if (excess <= 0) break
      if (entry.roomId !== roomId) continue
      deliveries.delete(id)
      excess -= 1
    }
  }

  /**
   * Create the receipt for one (message, member) delivery.
   * @param {object} room - the room.
   * @param {object} member - the target member.
   * @param {object} message - the triggering message.
   * @returns {object} the receipt record.
   */
  function createDelivery(room, member, message) {
    const id = `dlv_${message.id}_${member.id}`
    const existing = deliveries.get(id)
    if (existing !== undefined) return existing
    const delivery = {
      id,
      roomId: room.id,
      messageId: message.id,
      seq: message.seq,
      memberId: member.id,
      handle: member.handle,
      name: member.name,
      role: member.role,
      state: 'accepted',
      partial: '',
      error: null,
      startedAt: null,
      completedAt: null,
      replyMessageId: null,
    }
    deliveries.set(id, delivery)
    trimDeliveries(room.id)
    emit(room.id, { type: 'delivery', delivery: { ...delivery } })
    return delivery
  }

  /**
   * Merge fields into one receipt and publish the new value.
   * @param {object} delivery - the receipt.
   * @param {object} patch - the changed fields.
   */
  function updateDelivery(delivery, patch) {
    Object.assign(delivery, patch)
    emit(delivery.roomId, { type: 'delivery', delivery: { ...delivery } })
  }

  /** Publish one member status change. */
  function emitMember(roomId, member) {
    emit(roomId, {
      type: 'member',
      memberId: member.id,
      status: member.status,
      lastError: member.lastError ?? null,
    })
  }

  /**
   * Resolve the @handles in one message against the room roster.
   * @param {string} roomId - room id.
   * @param {string} text - message body.
   * @returns {string[]} mentioned member ids.
   */
  function parseMentions(roomId, text) {
    const members = store.members(roomId)
    const found = []
    const source = String(text ?? '')
    MENTION.lastIndex = 0
    let match
    while ((match = MENTION.exec(source)) !== null) {
      const token = match[1].toLowerCase()
      const member = members.find(entry => entry.handle === token
        || entry.name.toLowerCase() === token
        || (entry.role !== '' && entry.role.toLowerCase() === token))
      if (member !== undefined && !found.includes(member.id)) found.push(member.id)
    }
    return found
  }

  /**
   * Post one message into a room and start routing it.
   * @param {{ roomId: string, from: object, text: string }} spec - message input.
   * @returns {object} the appended message.
   */
  function post({ roomId, from, text }) {
    const room = store.getRoom(roomId)
    if (room === undefined) throw new Error(`unknown room ${roomId}`)
    const body = String(text ?? '').trim()
    if (body === '') throw new Error('message must contain non-whitespace text')
    const message = store.appendMessage(room.id, {
      from,
      text: bounded(body, 8000),
      mentions: parseMentions(room.id, body),
      hop: 0,
    })
    emit(room.id, { type: 'message', message })
    void dispatch(room, message, 0)
    return message
  }

  /**
   * Deliver one message to every member its mentions name.
   * @param {object} room - the room.
   * @param {object} message - the appended message.
   * @param {number} hop - mention hop count.
   */
  async function dispatch(room, message, hop) {
    if (hop > MAX_HOPS) return
    const members = store.members(room.id)
    let targets = []
    if (message.mentions.length > 0) {
      targets = members.filter(member => message.mentions.includes(member.id))
    } else if (room.policy === 'broadcast') {
      targets = members.slice()
    }
    if (message.from?.kind === 'member') {
      targets = targets.filter(member => member.id !== message.from.id)
    }
    for (const member of targets) enqueue(room, member, message, hop)
  }

  /**
   * Queue one delivery for one member.
   * @param {object} room - the room.
   * @param {object} member - target member.
   * @param {object} message - triggering message.
   * @param {number} hop - mention hop count.
   */
  function enqueue(room, member, message, hop) {
    createDelivery(room, member, message)
    const list = queues.get(member.id) ?? []
    list.push({ roomId: room.id, message, hop })
    queues.set(member.id, list)
    void drain(member.id)
  }

  /**
   * Run the member's queued deliveries in order, one turn at a time.
   * @param {string} memberId - member id.
   */
  async function drain(memberId) {
    if (draining.has(memberId)) return
    draining.add(memberId)
    try {
      while (true) {
        const list = queues.get(memberId) ?? []
        const next = list.shift()
        if (next === undefined) break
        const room = store.getRoom(next.roomId)
        const member = store.findMember(next.roomId, memberId)
        if (room === undefined || member === undefined) continue
        if (next.hop > MAX_HOPS) continue
        await deliver(room, member, next.message, next.hop)
      }
    } finally {
      draining.delete(memberId)
    }
  }

  /**
   * Run one member turn and append its reply to the room.
   * @param {object} room - the room.
   * @param {object} member - the target member.
   * @param {object} message - triggering message.
   * @param {number} hop - mention hop count.
   */
  async function deliver(room, member, message, hop) {
    const delivery = createDelivery(room, member, message)
    member.status = 'running'
    member.lastError = null
    store.touch()
    emitMember(room.id, member)
    updateDelivery(delivery, { state: 'running', startedAt: Date.now() })
    const startedAt = Date.now()
    try {
      const context = buildContext(room, member)
      const reply = await adapters.run({
        room,
        member,
        context,
        message,
        onDelta(text) {
          const chunk = String(text ?? '')
          if (chunk === '') return
          delivery.partial = `${delivery.partial}${chunk}`.slice(-DELTA_CAP)
          emit(room.id, { type: 'delta', deliveryId: delivery.id, text: chunk })
        },
      })
      member.status = 'idle'
      member.lastSeq = message.seq
      member.lastElapsedMs = Date.now() - startedAt
      if (typeof reply?.sessionId === 'string' && reply.sessionId !== '') {
        member.adapter.sessionId = reply.sessionId
      }
      store.touch()
      emitMember(room.id, member)
      const text = bounded(String(reply?.text ?? '').trim(), 8000)
      let replyMessage
      if (text !== '') {
        replyMessage = store.appendMessage(room.id, {
          from: { kind: 'member', id: member.id, handle: member.handle, name: member.name, role: member.role },
          text,
          mentions: parseMentions(room.id, text),
          hop: hop + 1,
        })
        emit(room.id, { type: 'message', message: replyMessage })
        void dispatch(room, replyMessage, hop + 1)
      }
      updateDelivery(delivery, {
        state: 'replied',
        completedAt: Date.now(),
        replyMessageId: replyMessage?.id ?? null,
      })
    } catch (error) {
      member.status = 'error'
      member.lastError = bounded(String(error?.message ?? error), 300)
      store.touch()
      emitMember(room.id, member)
      const systemMessage = store.appendMessage(room.id, {
        from: { kind: 'system', name: 'system' },
        text: `@${member.handle} 运行失败：${member.lastError}`,
        mentions: [],
        hop: hop + 1,
        kind: 'system',
      })
      emit(room.id, { type: 'message', message: systemMessage })
      updateDelivery(delivery, {
        state: 'failed',
        completedAt: Date.now(),
        error: member.lastError,
      })
      logger?.warn('harness-room: member @%s failed: %s', member.handle, member.lastError)
    }
  }

  /**
   * Build one member's delivery context: its role card, the roster, and the
   * bounded tail of room messages it has not seen yet.
   * @param {object} room - the room.
   * @param {object} member - the target member.
   * @returns {{ head: string, transcript: string, room: object, unread: number }} the context.
   */
  function buildContext(room, member) {
    const roster = store.members(room.id).filter(entry => entry.id !== member.id)
    const head = [
      `你是 @${member.handle}（${member.name}${member.role === '' ? '' : `，角色：${member.role}`}）。`,
      member.brief,
      roster.length === 0
        ? '当前没有其他队友。'
        : `队友：${roster.map(entry => `@${entry.handle}${entry.role === '' ? '' : `（${entry.role}）`}`).join('、')}`,
      '规则：只回复与你相关的内容；要通知队友时写 @handle；回复保持简短；不要回复自己。',
    ].filter(line => line !== '').join('\n')
    const unread = store.messages(room.id).filter(entry => entry.seq > (member.lastSeq ?? 0))
    const recent = unread.slice(-CONTEXT_MESSAGES)
    let transcript = ''
    for (const entry of recent) {
      const who = entry.from.kind === 'human'
        ? 'you'
        : entry.from.kind === 'system' ? 'system' : `@${entry.from.handle}`
      const role = entry.from.role === undefined || entry.from.role === '' ? '' : ` role="${entry.from.role}"`
      const line = `<room seq="${entry.seq}" from="${who}"${role}>${entry.text}</room>`
      if (transcript.length + line.length > CONTEXT_CHARS) break
      transcript += `${line}\n`
    }
    return { head, transcript: transcript.trimEnd(), room: { id: room.id, name: room.name }, unread: unread.length }
  }

  /**
   * Wait for a room message after one sequence, for a model tool or the UI.
   * @param {string} roomId - room id.
   * @param {number} sinceSeq - the last sequence already seen.
   * @param {number} [timeoutMs] - bound for the wait.
   * @returns {Promise<object[]>} messages that arrived, possibly empty on timeout.
   */
  async function waitFor(roomId, sinceSeq, timeoutMs = 60000) {
    const deadline = Date.now() + Math.min(Math.max(Number(timeoutMs) || 60000, 1000), 300000)
    while (Date.now() < deadline) {
      const next = store.messages(roomId, sinceSeq)
      if (next.length > 0) return next
      await new Promise(resolve => setTimeout(resolve, 400))
    }
    return []
  }

  /**
   * Current panel state for one room.
   * @param {string | undefined} roomId - the selected room.
   * @returns {object} rooms, selected room, members and messages.
   */
  function state(roomId) {
    const rooms = store.listRooms()
    const selected = roomId === undefined ? rooms[0] : store.getRoom(roomId)
    const receipts = selected === undefined
      ? []
      : [...deliveries.values()]
        .filter(delivery => delivery.roomId === selected.id)
        .slice(-100)
        .map(delivery => ({ ...delivery }))
    return {
      rooms,
      room: selected ?? null,
      members: selected === undefined ? [] : store.members(selected.id),
      messages: selected === undefined ? [] : store.messages(selected.id),
      deliveries: receipts,
    }
  }

  /**
   * Remove one member and retire its long-lived backend session.
   * @param {string} roomId - room id.
   * @param {string} reference - member id, handle or display name.
   * @returns {boolean} whether a member was removed.
   */
  function removeMember(roomId, reference) {
    const member = store.findMember(roomId, reference)
    if (member === undefined) return false
    adapters.disposeMember?.(member.id)
    return store.removeMember(roomId, reference)
  }

  /**
   * Remove a room and retire every backend session it owns.
   * @param {string} roomId - room id.
   * @returns {boolean} whether the room existed.
   */
  function removeRoom(roomId) {
    for (const member of store.members(roomId)) adapters.disposeMember?.(member.id)
    const removed = store.removeRoom(roomId)
    for (const [id, delivery] of deliveries) {
      if (delivery.roomId === roomId) deliveries.delete(id)
    }
    return removed
  }

  return {
    post,
    parseMentions,
    subscribe,
    waitFor,
    state,
    removeMember,
    removeRoom,
    dispose() {
      queues.clear()
      draining.clear()
      deliveries.clear()
      listeners.clear()
    },
  }
}
