/**
 * The room hub: append a message, route it by @mention, run each target's
 * adapter serially, and append each member reply back to the same room log.
 * Replies are routed again (bounded by a hop limit and a per-thread call
 * budget), which is what lets members talk to each other with @handles.
 * @module dsh-harness-room/hub
 */
import { randomUUID } from 'node:crypto'

/** Maximum mention hops one message may trigger. */
const MAX_HOPS = 6

/** Deliveries one human message may trigger, across its whole reply tree. */
const MAX_CALLS_PER_ROOT = 24

/** Messages of room context one member receives per turn. */
const CONTEXT_MESSAGES = 16

/** Characters of room context one member receives per turn. */
const CONTEXT_CHARS = 14000

/** Delivery receipts kept per room. */
const MAX_DELIVERIES = 200

/** Partial text kept for one running delivery. */
const DELTA_CAP = 4000

/** Cap one reply so one runaway member cannot flood the room. */
function bounded(text, limit) {
  const value = String(text ?? '')
  return value.length <= limit ? value : `${value.slice(0, limit)}\n…（截断）`
}

// Only the two display values cross the room boundary. Do not substitute the
// requested model for an ACP selection the backend never confirmed.
function modelInfo(member, selection) {
  const value = field => typeof field === 'string' ? field.trim() : ''
  const reported = value(selection?.model)
  const configured = member.adapter.transport === 'acp' ? '' : value(member.adapter.model)
  if (!reported && !configured) return null
  return {
    model: reported || configured,
    reasoningEffort: reported ? value(selection.reasoningEffort) || null : null,
    source: reported ? 'reported' : 'configured',
  }
}

/** Whether a character can continue a handle or a Latin word. */
function wordChar(value) {
  return value !== undefined && /[a-z0-9_-]/i.test(value)
}

/** Render one room message as model-facing context. */
function formatMessage(entry) {
  const who = entry.from.kind === 'human'
    ? 'you'
    : entry.from.kind === 'system' ? 'system' : `@${entry.from.handle}`
  const role = entry.from.role === undefined || entry.from.role === ''
    ? ''
    : ` role="${entry.from.role}"`
  return `<room seq="${entry.seq}" from="${who}"${role}>${entry.text}</room>`
}

/**
 * Render one history entry. Older versions stored raw CLI output inside the
 * system failure notice, so failure notices become a status-only summary for
 * prompting while the stored history itself stays untouched.
 * @param {object} entry - one stored room message.
 * @returns {string} the model-facing line.
 */
function formatHistoryMessage(entry) {
  if (entry.from.kind === 'system') {
    const failure = /^(@\S+) 运行失败：/.exec(entry.text)
    if (failure !== null) {
      return `<room seq="${entry.seq}" from="system">${failure[1]} 运行失败（错误详情已省略）</room>`
    }
  }
  return formatMessage(entry)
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

  /** Bound the receipts kept for one room, keeping active deliveries. */
  function trimDeliveries(roomId) {
    const entries = [...deliveries.values()].filter(delivery => delivery.roomId === roomId)
    if (entries.length <= MAX_DELIVERIES) return
    let excess = entries.length - MAX_DELIVERIES
    for (const delivery of entries) {
      if (excess <= 0) break
      if (delivery.state === 'accepted' || delivery.state === 'running') continue
      deliveries.delete(delivery.id)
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
   * A receipt removed with its room is never republished.
   * @param {object} delivery - the receipt.
   * @param {object} patch - the changed fields.
   */
  function updateDelivery(delivery, patch) {
    if (!deliveries.has(delivery.id)) return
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
      modelInfo: member.modelInfo ?? null,
    })
  }

  /** Invoke a private settlement confirmation once the Hub has committed. */
  function confirmReply(confirm) {
    if (typeof confirm !== 'function') return
    try {
      confirm()
    } catch (error) {
      logger?.warn('harness-room: result confirmation failed: %s', String(error?.message ?? error))
    }
  }

  /**
   * Settle a failed turn: member state, system notice and delivery receipt.
   * Returns whether the Store write completed; a failed write must not confirm.
   */
  function failDelivery(roomId, member, delivery, hop, error, liveMember) {
    const message = bounded(String(error ?? ''), 300)
    liveMember.status = 'error'
    liveMember.lastError = message
    store.touch()
    emitMember(roomId, liveMember)
    let written = true
    try {
      const systemMessage = store.appendMessage(roomId, {
        from: { kind: 'system', name: 'system' },
        text: `@${member.handle} 运行失败：${message}`,
        mentions: [],
        hop: hop + 1,
        kind: 'system',
      })
      emit(roomId, { type: 'message', message: systemMessage })
    } catch {
      // The room disappeared between the check and the write; the receipt is enough.
      written = false
    }
    updateDelivery(delivery, { state: 'failed', completedAt: Date.now(), error: message })
    logger?.warn('harness-room: member @%s failed: %s', member.handle, message)
    return written
  }

  /**
   * Resolve the @mentions in one message against the room roster.
   *
   * A handle match wins over a name or role match, and the longest handle wins
   * among handles. A mention may be followed by punctuation or CJK text, but a
   * handle cannot end inside a longer ASCII word.
   * @param {string} roomId - room id.
   * @param {string} text - message body.
   * @returns {string[]} mentioned member ids.
   */
  function parseMentions(roomId, text) {
    const members = store.members(roomId)
    const found = []
    const source = String(text ?? '')
    const lower = source.toLowerCase()
    let index = 0
    while (true) {
      const at = source.indexOf('@', index)
      if (at < 0) break
      index = at + 1
      if (at > 0 && /[a-z0-9_]/i.test(source[at - 1])) continue
      const rest = lower.slice(index)
      if (rest === '') break

      let member
      let bestHandle
      for (const entry of members) {
        const handle = entry.handle
        if (handle === '' || !rest.startsWith(handle)) continue
        if (wordChar(rest[handle.length])) continue
        if (bestHandle === undefined || handle.length > bestHandle.handle.length) bestHandle = entry
      }
      member = bestHandle

      if (member === undefined) {
        let best
        for (const entry of members) {
          for (const token of [entry.name, entry.role]) {
            if (token === '') continue
            const normalized = token.toLowerCase()
            if (!rest.startsWith(normalized)) continue
            if (wordChar(rest[normalized.length])) continue
            if (best === undefined || normalized.length > best.length) best = { entry, length: normalized.length }
          }
        }
        member = best?.entry
      }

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
    void dispatch(room, message, 0, { remaining: MAX_CALLS_PER_ROOT })
    return message
  }

  /**
   * Deliver one message to every member its mentions name.
   *
   * Only a human message is broadcast by a broadcast room; a member reply must
   * name its next recipients explicitly. Every delivery spends from the same
   * per-thread budget, so one human message cannot fan out without bound.
   * @param {object} room - the room.
   * @param {object} message - the appended message.
   * @param {number} hop - mention hop count.
   * @param {{ remaining: number }} budget - calls left in this reply tree.
   */
  async function dispatch(room, message, hop, budget) {
    if (hop > MAX_HOPS || budget.remaining <= 0) return
    if (store.getRoom(room.id) === undefined) return
    const members = store.members(room.id)
    let targets = []
    if (message.mentions.length > 0) {
      targets = members.filter(member => message.mentions.includes(member.id))
    } else if (room.policy === 'broadcast' && message.from?.kind === 'human') {
      targets = members.slice()
    }
    if (message.from?.kind === 'member') {
      targets = targets.filter(member => member.id !== message.from.id)
    }
    // Direct addressees of a human message are delivered without spending the
    // reply-tree budget; the budget bounds what those replies may trigger.
    const rootFanout = hop === 0 && message.from?.kind === 'human'
    for (const member of targets) {
      if (!rootFanout) {
        if (budget.remaining <= 0) break
        budget.remaining -= 1
      }
      enqueue(room, member, message, hop, budget)
    }
  }

  /**
   * Queue one delivery for one member.
   * @param {object} room - the room.
   * @param {object} member - target member.
   * @param {object} message - triggering message.
   * @param {number} hop - mention hop count.
   * @param {{ remaining: number }} budget - calls left in this reply tree.
   */
  function enqueue(room, member, message, hop, budget) {
    createDelivery(room, member, message)
    const list = queues.get(member.id) ?? []
    list.push({ roomId: room.id, message, hop, budget })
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
        try {
          await deliver(room, member, next.message, next.hop, next.budget)
        } catch (error) {
          logger?.warn('harness-room: delivery for @%s failed: %s', member.handle, String(error?.message ?? error))
        }
      }
    } finally {
      draining.delete(memberId)
    }
  }

  /**
   * Run one member turn and append its reply to the room.
   *
   * The result is discarded when the room or member disappeared while the
   * backend was running; a late reply never writes into a removed room and a
   * late failure never throws out of the queue.
   * @param {object} room - the room.
   * @param {object} member - the target member.
   * @param {object} message - triggering message.
   * @param {number} hop - mention hop count.
   * @param {{ remaining: number }} budget - calls left in this reply tree.
   */
  async function deliver(room, member, message, hop, budget) {
    const delivery = createDelivery(room, member, message)
    if (store.getRoom(room.id) === undefined || store.findMember(room.id, member.id) === undefined) {
      updateDelivery(delivery, { state: 'cancelled', completedAt: Date.now() })
      return
    }
    member.status = 'running'
    member.modelInfo = modelInfo(member)
    member.lastError = null
    store.touch()
    emitMember(room.id, member)
    updateDelivery(delivery, { state: 'running', startedAt: Date.now() })
    const startedAt = Date.now()
    const executionId = randomUUID()
    try {
      const context = buildContext(room, member, message)
      const reply = await adapters.run({
        room,
        member,
        context,
        message,
        executionId,
        onModel(selection) {
          if (delivery.state !== 'running' || !deliveries.has(delivery.id)) return
          member.modelInfo = modelInfo(member, selection)
          emitMember(room.id, member)
        },
        onDelta(text) {
          if (delivery.state !== 'running') return
          const chunk = String(text ?? '')
          if (chunk === '') return
          delivery.partial = `${delivery.partial}${chunk}`.slice(-DELTA_CAP)
          emit(room.id, { type: 'delta', deliveryId: delivery.id, text: chunk })
        },
        onReplace(text) {
          if (delivery.state !== 'running') return
          updateDelivery(delivery, { partial: String(text ?? '').slice(-DELTA_CAP) })
        },
      })
      const confirm = typeof reply?.confirm === 'function' ? reply.confirm : undefined
      const resultExecution = typeof reply?.executionId === 'string' ? reply.executionId : undefined
      if (resultExecution !== undefined && resultExecution !== executionId) {
        // A late terminal for another Hub turn must never be settled here.
        logger?.warn('harness-room: ignored a terminal result for another execution')
        return
      }
      if (delivery.state === 'cancelled') {
        // The execution was admitted before the delivery was cancelled. It
        // still needs its confirmation, but nothing may be published.
        confirmReply(confirm)
        return
      }
      const liveRoom = store.getRoom(room.id)
      const liveMember = store.findMember(room.id, member.id)
      if (liveRoom === undefined || liveMember === undefined) {
        updateDelivery(delivery, { state: 'cancelled', completedAt: Date.now() })
        confirmReply(confirm)
        return
      }
      const status = typeof reply?.status === 'string' ? reply.status : 'ok'
      if (status === 'failed' || status === 'interrupted') {
        const errorText = typeof reply?.error === 'string' && reply.error !== '' ? reply.error : '执行失败'
        if (failDelivery(room.id, member, delivery, hop, errorText, liveMember)) confirmReply(confirm)
        return
      }
      liveMember.status = 'idle'
      liveMember.lastSeq = message.seq
      liveMember.lastElapsedMs = Date.now() - startedAt
      if (typeof reply?.sessionId === 'string' && reply.sessionId !== '') {
        liveMember.adapter.sessionId = reply.sessionId
      }
      store.touch()
      emitMember(room.id, liveMember)
      if (status === 'cancelled') {
        // A backend-side cancellation is a valid terminal state, not a process
        // failure: clear the draft and never publish or route it.
        updateDelivery(delivery, {
          state: 'cancelled',
          completedAt: Date.now(),
          partial: '',
          replyMessageId: null,
        })
        confirmReply(confirm)
        return
      }
      const note = status === 'truncated'
        ? '…（回答达到长度上限，已截断）'
        : status === 'limited'
          ? '…（达到回合请求上限，回答已停止）'
          : status === 'refused'
            ? '…（成员拒绝了本次请求）'
            : ''
      const body = String(reply?.text ?? '').trim()
      let text
      if (note === '') {
        text = bounded(body, 8000)
      } else {
        const maxBody = Math.max(8000 - note.length - (body === '' ? 0 : 1), 0)
        const clipped = body.length <= maxBody ? body : body.slice(0, maxBody)
        text = `${clipped}${clipped === '' ? '' : '\n'}${note}`
      }
      let replyMessage
      if (text !== '') {
        try {
          replyMessage = store.appendMessage(room.id, {
            from: {
              kind: 'member', id: member.id, handle: member.handle, name: member.name, role: member.role,
              ...(member.modelInfo ? { modelInfo: member.modelInfo } : {}),
            },
            text,
            mentions: status === 'ok' ? parseMentions(room.id, text) : [],
            hop: hop + 1,
          })
        } catch {
          updateDelivery(delivery, { state: 'cancelled', completedAt: Date.now() })
          return
        }
        emit(room.id, { type: 'message', message: replyMessage })
      }
      updateDelivery(delivery, {
        state: 'replied',
        completedAt: Date.now(),
        replyMessageId: replyMessage?.id ?? null,
      })
      if (text !== '' && status === 'ok') {
        void dispatch(room, replyMessage, hop + 1, budget).catch(error => {
          logger?.warn('harness-room: could not route a member reply: %s', String(error?.message ?? error))
        })
      }
      confirmReply(confirm)
    } catch (error) {
      const liveRoom = store.getRoom(room.id)
      const liveMember = store.findMember(room.id, member.id)
      if (delivery.state === 'cancelled') return
      if (liveRoom === undefined || liveMember === undefined) {
        updateDelivery(delivery, { state: 'cancelled', completedAt: Date.now() })
        return
      }
      failDelivery(room.id, member, delivery, hop, String(error?.message ?? error), liveMember)
    }
  }

  /**
   * Build one member's delivery context: its identity, role card, roster, a
   * bounded window of earlier messages, and the triggering message kept apart.
   *
   * The trigger is always included and returned as its own request field; the
   * history window never reads messages after it, and history is chosen from
   * newest to oldest so a long backfill cannot crowd out the request.
   * @param {object} room - the room.
   * @param {object} member - the target member.
   * @param {object} [trigger] - the message that woke this member.
   * @returns {{ room: object, member: object, roster: object[], history: string,
   *   request: string, unread: number }} the context.
   */
  function buildContext(room, member, trigger) {
    const roster = store.members(room.id).filter(entry => entry.id !== member.id)

    const upper = trigger?.seq ?? Number.MAX_SAFE_INTEGER
    const unread = store.messages(room.id)
      .filter(entry => entry.seq > (member.lastSeq ?? 0) && entry.seq <= upper)
    const triggerEntry = unread.find(entry => entry.id === trigger?.id)
      ?? (trigger === undefined ? undefined : trigger)
    const selected = []
    let used = 0
    const others = unread.filter(entry => entry.id !== triggerEntry?.id)
    for (let index = others.length - 1; index >= 0; index -= 1) {
      if (selected.length >= CONTEXT_MESSAGES - 1) break
      const line = formatMessage(others[index])
      if (used + line.length > CONTEXT_CHARS) break
      selected.push(others[index])
      used += line.length
    }
    selected.sort((left, right) => left.seq - right.seq)
    return {
      room: { id: room.id, name: room.name },
      member: {
        handle: member.handle,
        name: member.name,
        role: member.role,
        brief: member.brief,
      },
      roster: roster.map(entry => ({ handle: entry.handle, role: entry.role })),
      history: selected.map(formatHistoryMessage).join('\n'),
      request: triggerEntry === undefined ? '' : formatMessage(triggerEntry),
      unread: unread.length,
    }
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
   * @returns {object} rooms, selected room, members, messages and receipts.
   */
  function state(roomId) {
    const rooms = store.listRooms()
    const selected = roomId === undefined ? rooms[0] : store.getRoom(roomId)
    let receipts = []
    if (selected !== undefined) {
      const all = [...deliveries.values()].filter(delivery => delivery.roomId === selected.id)
      const active = all.filter(delivery => delivery.state === 'accepted' || delivery.state === 'running')
      const activeIds = new Set(active.map(delivery => delivery.id))
      const recent = all.filter(delivery => !activeIds.has(delivery.id)).slice(-100)
      receipts = [...recent, ...active]
        .sort((left, right) => left.seq - right.seq || left.id.localeCompare(right.id))
        .map(delivery => ({ ...delivery }))
    }
    return {
      rooms,
      room: selected ?? null,
      members: selected === undefined ? [] : store.members(selected.id),
      messages: selected === undefined ? [] : store.messages(selected.id),
      deliveries: receipts,
    }
  }

  /** Cancel active and queued deliveries of one member (or one room). */
  function cancelDeliveries(roomId, memberId) {
    for (const delivery of deliveries.values()) {
      if (delivery.roomId !== roomId) continue
      if (memberId !== undefined && delivery.memberId !== memberId) continue
      if (delivery.state !== 'accepted' && delivery.state !== 'running') continue
      updateDelivery(delivery, { state: 'cancelled', completedAt: Date.now() })
    }
    if (memberId !== undefined) {
      queues.delete(memberId)
    } else {
      for (const member of store.members(roomId)) queues.delete(member.id)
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
    cancelDeliveries(roomId, member.id)
    adapters.disposeMember?.(member.id)
    return store.removeMember(roomId, reference)
  }

  /**
   * Remove a room and retire every backend session it owns.
   * @param {string} roomId - room id.
   * @returns {boolean} whether the room existed.
   */
  function removeRoom(roomId) {
    const members = store.members(roomId)
    cancelDeliveries(roomId)
    for (const member of members) adapters.disposeMember?.(member.id)
    const removed = store.removeRoom(roomId)
    emit(roomId, { type: 'room-removed', roomId })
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
