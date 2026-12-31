// @ts-check
/** In-memory, deterministic RoomHost v2. No transport or agent dependencies. */
import { planMessage } from './segments.js'

/** @typedef {import('./v2.js').Message} Message */
/** @typedef {import('./v2.js').HistoryPolicy} HistoryPolicy */

/** @param {HistoryPolicy} policy */
function checkedPolicy(policy) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy) || Object.entries(policy).some(([key, value]) =>
    !['maxMessages', 'maxCharacters'].includes(key) || !Number.isSafeInteger(value) || value < 1)) {
    throw Object.assign(new Error('invalid-history-policy'), { code: 'invalid-history-policy' })
  }
  return { ...policy }
}
/** @typedef {import('./v2.js').Delivery} Delivery */
/** @typedef {import('./v2.js').Member} Member */
/** @typedef {import('./v2.js').MockInput} MockInput */
/** @typedef {import('./v2.js').RoomEvent} RoomEvent */
/** @typedef {import('./v2.js').MockReply} MockReply */

/** One mock room per instance. Use a fresh instance when changing modes.
 * @param {{mode?:import('./v2.js').ContextMode, historyPolicy?:HistoryPolicy, roomId?:string, name?:string, cwd?:string, roster?:Member[],
 *   reply?:(input:MockInput) => MockReply, onTurn?:(member:Member, delivery:Delivery) => void}} [options]
 * @returns {import('./v2.js').RoomHost & {
 *   publishDelivery(delivery:Delivery):void,
 *   changeTask(action:'retry'|'cancel',input:import('./v2.js').TaskMutation):void,
 *   resetMember(memberId:string):void,
 *   setRoomCwd(cwd:string,expectedCwd:string):{cwd:string},
 *   setHistoryPolicy(policy:HistoryPolicy,revision:number):{historyPolicy:HistoryPolicy,historyRevision:number},
 *   roomId:string, advance():boolean, inspect():MockInput[], release(memberId:string):void, publishMember(member:Member):void
 * }}
 */
export function createMockRoomHostV2({ mode = 'group', historyPolicy, roomId = 'room-1', name = 'Compiler', cwd = '/example', roster, reply = () => ({ text: '任务已完成' }), onTurn } = {}) {
  if (!['full', 'group', 'direct'].includes(mode)) throw new Error('invalid context mode')
  let clock = Date.UTC(2026, 0, 1)
  const now = () => new Date(++clock).toISOString()
  if (mode !== 'full' && historyPolicy !== undefined) throw new Error('invalid-history-policy')
  /** @type {import('./v2.js').Room} */
  const room = { id: roomId, name, contextMode: mode, cwd, nextSeq: 1, createdAt: now(),
    ...(mode === 'full' && { historyPolicy: checkedPolicy(historyPolicy ?? {}), historyRevision: 0 }) }
  /** @type {Member[]} */
  const members = roster ?? /** @type {const} */ ([
    { id: 'm1', handle: 'kimi', name: 'Kimi', role: '评审员', adapter: { kind: 'kimi', transport: 'acp' } },
    { id: 'm2', handle: 'codex', name: 'Codex', role: '开发者', adapter: { kind: 'codex', transport: 'app-server' } },
    { id: 'm3', handle: 'tester', name: 'Tester', role: '测试员', adapter: { kind: 'dsh' } },
  ]).map(m => ({ ...m, roomId, status: 'idle', lastError: null, brief: '', createdAt: now() }))
  /** @type {Message[]} */
  const messages = []
  /** @type {Delivery[]} */
  const deliveries = []
  /** @type {MockInput[]} */
  const inputs = []
  /** @type {Map<string, number>} */
  const lastSeq = new Map()
  /** @type {Set<(event:RoomEvent)=>void>} */
  const listeners = new Set()
  /** @type {Map<string,Array<()=>void>>} */
  const lanes = new Map()
  /** @type {Map<string,()=>void>} */
  const retries = new Map()
  /** @type {Map<string,number>} */
  const runs = new Map()
  /** @param {Delivery} task */
  function receipt(task) {
    if (onTurn) {
      const state = task.state
      task.control = { revision: (task.control?.revision ?? 0) + 1,
        phase: state === 'accepted' ? 'queued' : state === 'replied' ? 'completed' : state,
        allowedActions: state === 'cancelled' || state === 'failed' ? ['retry'] : state === 'replied' ? [] : ['cancel'] }
    }
    emit({ version: 2, cursor: ++cursor, roomId, type: 'delivery', delivery: task })
  }
  /** @param {Member} member */
  function controls(member) {
    member.control = { revision: (member.control?.revision ?? 0) + 1, interruptedTaskId: null,
      inProgress: null, queued: deliveries.filter(d => d.memberId === member.id && d.state === 'accepted').length,
      allowedActions: member.status === 'running' ? [] : ['reset'] }
  }
  let cursor = 0
  /** @param {string} id */
  function check(id) {
    if (id !== roomId) throw Object.assign(new Error('Unknown room'), { code: 'unknown-room' })
  }
  /** @param {RoomEvent} event */
  function emit(event) {
    for (const fn of listeners) fn(structuredClone(event))
  }
  /** @param {Member} member */
  function publishMember(member) {
    emit({ version: 2, cursor: ++cursor, roomId, type: 'member', member })
  }

  /** An addressed request never includes siblings from its own message.
   * @param {string} memberId @param {Message} message
   */
  function visibleText(memberId, message) {
    if (message.from.kind === 'system' || (!message.segments.length && !message.source)) return ''
    if (message.from.kind === 'member' && message.from.id === memberId) return ''
    if (mode === 'full' || (mode === 'group' && message.source?.returnAudienceIds.includes(memberId))) {
      return message.text
    }
    return message.segments.filter(s => s.recipients.includes(memberId)).map(s => s.text).join('\n')
  }

  /** @param {Message} trigger @param {Delivery} task */
  function context(trigger, task) {
    const memberId = task.memberId
    /** @type {MockInput['history']} */
    const history = []
    const max = room.historyPolicy?.maxMessages
    let left = room.historyPolicy?.maxCharacters
    delete task.historyTruncated
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (!m || m.seq <= (lastSeq.get(memberId) ?? 0)) break
      if (m.seq >= trigger.seq) continue
      const text = visibleText(memberId, m)
      if (!text) continue
      if (history.length === max || left === 0) {
        task.historyTruncated = true
        break
      }
      const row = { seq: m.seq, from: m.from.kind === 'member' ? m.from.handle : m.from.kind, text }
      if (left !== undefined) {
        const chars = Array.from(text)
        if (chars.length > left) {
          history.push({ ...row, text: chars.slice(-left).join(''), truncated: true })
          task.historyTruncated = true
          break
        }
        left -= chars.length
      }
      history.push(row)
    }
    return {
      taskId: task.id, memberId, sessionKey: roomId + '/' + memberId,
      history: history.reverse(),
      request: {
        from: trigger.from.kind === 'member' ? trigger.from.handle : trigger.from.kind,
        ...(trigger.singleRound && { singleRound: /** @type {const} */ (true) }),
        texts: trigger.segments.filter(s => s.groupId === task.groupId).map(s => s.text),
      },
    }
  }

  /** @param {Message} message @param {Delivery} task @param {Member} member @param {{remaining: number}} budget */
  function enqueue(message, task, member, budget) {
    if (!runs.has(task.id)) deliveries.push(task)
    const run = (runs.get(task.id) ?? 0) + 1
    runs.set(task.id, run)
    retries.set(task.id, () => enqueue(message, task, member, budget))
    if (onTurn) { controls(member); publishMember(member) }
    const status = () => {
      onTurn?.(member, task)
      if (onTurn) controls(member)
      publishMember(member)
    }
    receipt(task)
    const lane = lanes.get(member.id) ?? []
    lanes.set(member.id, lane)
    /** @type {MockReply} */
    let answer
    lane.push(() => {
      if (runs.get(task.id) !== run || task.state === 'cancelled') return
      task.state = 'running'
      task.startedAt = ++clock
      task.executionId = 'exec-' + task.id + (run === 1 ? '' : '-' + run)
      member.status = 'running'
      member.modelInfo = {
        model: member.adapter.model || 'demo-' + member.handle,
        reasoningEffort: member.modelSettings?.reasoningEffort ?? (member.handle === 'codex' ? 'high' : 'medium'),
        source: 'reported',
      }
      member.lastError = null
      const input = context(message, task)
      inputs.push(input)
      answer = reply(structuredClone(input))
      status()
      receipt(task)
    })
    if (member.adapter.transport === 'acp') lane.push(() => {
      if (runs.get(task.id) !== run || task.state === 'cancelled') return
      const text = '正在处理…'
      task.partial = text
      emit({ version: 2, cursor: ++cursor, roomId, type: 'delta', deliveryId: task.id,
        executionId: String(task.executionId), text })
    })
    lane.push(() => {
      if (runs.get(task.id) !== run || task.state === 'cancelled') return
      task.partial = ''
      task.completedAt = ++clock
      member.status = 'idle'
      task.state = answer.state ?? 'replied'
      if (task.state === 'failed') {
        member.status = 'error'
        member.lastError = task.error = 'Mock connection closed'
      } else {
        lastSeq.set(member.id, message.seq)
        if (task.state === 'replied' && (answer.text || answer.segments?.length)) {
          const source = { taskId: task.id, executionId: String(task.executionId), messageId: message.id,
            groupId: task.groupId, segmentIds: task.segmentIds, returnAudienceIds: task.returnAudienceIds }
          const { id, handle, name, role, modelInfo } = member
          const result = append({ kind: 'member', id, handle, name, role, modelInfo: modelInfo ?? undefined },
            answer.segments ?? [], answer.text, source, message.hop + 1, budget, message.singleRound)
          task.replyMessageId = result.id
        }
      }
      status()
      receipt(task)
    })
  }

  /** @param {Message['from']} from @param {import('./v2.js').SegmentInput[]} addressed
   * @param {string} prefix @param {Message['source']} source @param {number} hop
   * @returns {Message}
   */
  function append(from, addressed, prefix, source, hop, budget = { remaining: 24 }, singleRound = false) {
    const id = 'msg-' + room.nextSeq
    const { segments, groups } = planMessage(addressed, members, mode, source, id,
      from.kind === 'member' ? from.id : undefined)
    const text = [prefix, ...segments.map(s => s.labels.join('') + ' ' + s.text)].filter(Boolean).join('\n')
    /** @type {Message} */
    const message = { id, seq: room.nextSeq++, kind: 'chat', from, text, segments, source, hop, createdAt: now() }
    if (singleRound && !source) message.singleRound = true
    if (singleRound && source && segments.length) {
      message.delegationBlocked = true
      message.segments = []
    }
    messages.push(message)
    emit({ version: 2, cursor: ++cursor, roomId, type: 'message', message })
    if (message.delegationBlocked || hop > 6) return message
    for (const group of groups) {
      for (const member of members.filter(m => group.recipients.includes(m.id))) {
        if (source && !budget.remaining) return message
        if (source) budget.remaining--
        enqueue(message, {
          id: 'task-' + (deliveries.length + 1), executionId: null, roomId, messageId: id, seq: message.seq,
          groupId: group.groupId, segmentIds: group.segmentIds, returnAudienceIds: group.returnAudienceIds,
          memberId: member.id, handle: member.handle, name: member.name, role: member.role,
          state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null, replyMessageId: null,
        }, member, budget)
      }
    }
    return message
  }

  return {
    roomId,
    publishMember,
    publishDelivery(delivery) {
      emit({ version: 2, cursor: ++cursor, roomId, type: 'delivery', delivery })
    },
    changeTask(action, input) {
      const task = deliveries.find(d => d.id === input.taskId)
      const member = members.find(m => m.id === task?.memberId)
      if (!task || !member || task.executionId !== input.executionId || task.control?.revision !== input.expectedRevision ||
          !task.control.allowedActions.includes(action)) throw Object.assign(new Error('Task changed'), { code: 'stale-control' })
      if (action === 'cancel') {
        if (task.state === 'running') member.status = 'idle'
        delete task.interactions
        task.state = 'cancelled'
        task.completedAt = ++clock
        task.partial = ''
        controls(member)
        publishMember(member)
        receipt(task)
      } else {
        task.state = 'accepted'
        task.error = task.executionId = task.startedAt = task.completedAt = null
        retries.get(task.id)?.()
      }
    },
    setRoomCwd(cwd, expectedCwd) {
      if (room.cwd !== expectedCwd) throw Object.assign(new Error('stale-configuration'), { code: 'stale-configuration' })
      if (room.cwd !== cwd) {
        room.cwd = cwd
        emit({ version: 2, cursor: ++cursor, roomId, type: 'invalidate', reason: 'actions' })
      }
      return { cwd }
    },
    setHistoryPolicy(policy, revision) {
      const previous = room.historyPolicy
      if (!previous) throw Object.assign(new Error('invalid-history-policy'), { code: 'invalid-history-policy' })
      if (revision !== room.historyRevision) throw Object.assign(new Error('stale-configuration'), { code: 'stale-configuration' })
      const next = checkedPolicy(policy)
      if (previous.maxMessages !== next.maxMessages || previous.maxCharacters !== next.maxCharacters) {
        room.historyPolicy = next
        room.historyRevision = revision + 1
        emit({ version: 2, cursor: ++cursor, roomId, type: 'invalidate', reason: 'actions' })
      }
      return { historyPolicy: { ...next }, historyRevision: room.historyRevision }
    },
    resetMember(memberId) {
      lastSeq.set(memberId, room.nextSeq - 1)
      const member = members.find(m => m.id === memberId)
      if (member) {
        if (member.forked) {
          delete member.forked
          if (member.modelSettings) delete member.modelSettings.providerLocked
        }
        member.status = 'idle'
        member.lastError = null
        controls(member)
        publishMember(member)
      }
    },
    async getState(id) {
      check(id)
      return structuredClone({ version: 2, ok: true, room, members, messages, deliveries, cursor,
        capabilities: { actions: [], singleRound: true } })
    },
    async getHistory(id, since = 0) {
      check(id)
      return { version: 2, ok: true, messages: structuredClone(messages.filter(m => m.seq > since)) }
    },
    async say(input) {
      check(input.room)
      if (input.singleRound !== undefined && typeof input.singleRound !== 'boolean') {
        throw Object.assign(new Error('invalid-message'), { code: 'invalid-message' })
      }
      const message = append({ kind: 'human', name: 'User' }, input.segments, '', null, 0, undefined, input.singleRound)
      return { version: 2, ok: true, message: structuredClone(message) }
    },
    subscribe(id, fn, connected) {
      check(id)
      listeners.add(fn)
      connected(true)
      return () => listeners.delete(fn)
    },
    advance() {
      const next = [...lanes.entries()].find(([memberId]) => !deliveries.some(d =>
        d.memberId === memberId && d.state === 'running' && d.interactions?.some(card => card.state === 'pending')))
      if (!next) return false
      const [id, lane] = next
      lanes.delete(id)
      const step = lane.shift()
      if (lane.length) lanes.set(id, lane)
      step?.()
      return true
    },
    release(memberId) {
      lanes.delete(memberId)
      lastSeq.delete(memberId)
      for (const delivery of deliveries) {
        if (delivery.memberId !== memberId || !['running', 'accepted'].includes(delivery.state)) continue
        delivery.state = 'cancelled'
        delivery.partial = ''
        delivery.completedAt = ++clock
        emit({ version: 2, cursor: ++cursor, roomId, type: 'delivery', delivery })
      }
    },
    inspect: () => structuredClone(inputs),
  }
}
