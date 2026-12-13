/**
 * Durable room store: rooms, members and the append-only room log.
 * One JSON file under the plugin data directory, written atomically after a
 * short debounce. The store is the source of truth for the room panel and the
 * tools; live adapter state (running turns, queues) stays in memory.
 * @module dsh-harness-room/store
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Messages retained per room. */
const MAX_MESSAGES = 500

/** Short random identity fragment. */
function shortId() {
  return randomUUID().slice(0, 8)
}

/** Normalize a member handle: drop a leading @ and lower-case it. */
export function normalizeHandle(value) {
  return String(value ?? '').trim().replace(/^@+/, '').toLowerCase()
}

/**
 * Open the room store, loading the persisted state when present.
 * @param {string} dir - the plugin data directory.
 * @param {{ warn: Function, info: Function }} [logger] - the Host logger.
 * @returns {object} the store API.
 */
export function createStore(dir, logger) {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'state.json')
  let state = { rooms: {}, members: {}, messages: {} }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed !== null && typeof parsed === 'object') {
      state = {
        rooms: parsed.rooms ?? {},
        members: parsed.members ?? {},
        messages: parsed.messages ?? {},
      }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') logger?.warn('harness-room: could not read %s: %s', file, error?.message ?? error)
  }

  for (const room of Object.values(state.rooms)) {
    room.nextSeq = Number.isSafeInteger(room.nextSeq) ? room.nextSeq : 1
  }
  for (const list of Object.values(state.members)) {
    for (const member of list) {
      member.status = 'idle'
      delete member.modelInfo
      member.lastError = null
    }
  }

  let timer = null
  let closed = false
  /** Write the whole state atomically. */
  function write() {
    try {
      const temporary = `${file}.tmp`
      writeFileSync(temporary, JSON.stringify(state))
      renameSync(temporary, file)
    } catch (error) {
      logger?.warn('harness-room: could not write %s: %s', file, error?.message ?? error)
    }
  }
  /** Schedule one atomic write of the whole state. */
  function save() {
    if (timer !== null || closed) return
    timer = setTimeout(() => {
      timer = null
      write()
    }, 120)
    timer.unref?.()
  }

  return {
    directory: dir,
    /** Every room, newest first. */
    listRooms() {
      return Object.values(state.rooms).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    },
    /** One room or undefined. */
    getRoom(roomId) {
      return state.rooms[roomId]
    },
    /**
     * Create a room.
     * @param {{ name: string, policy?: string, cwd?: string }} spec - room fields.
     * @returns {object} the stored room.
     */
    createRoom(spec) {
      const name = String(spec.name ?? '').trim()
      if (name === '') throw new Error('room name must not be blank')
      const room = {
        id: `room_${shortId()}`,
        name: name.slice(0, 80),
        policy: spec.policy === 'broadcast' ? 'broadcast' : 'mention-only',
        cwd: typeof spec.cwd === 'string' && spec.cwd.trim() !== '' ? spec.cwd.trim() : process.cwd(),
        nextSeq: 1,
        createdAt: new Date().toISOString(),
      }
      state.rooms[room.id] = room
      state.members[room.id] = []
      state.messages[room.id] = []
      save()
      return room
    },
    /** Remove a room and everything it owns. */
    removeRoom(roomId) {
      if (state.rooms[roomId] === undefined) return false
      delete state.rooms[roomId]
      delete state.members[roomId]
      delete state.messages[roomId]
      save()
      return true
    },
    /** Members of one room, in creation order. */
    members(roomId) {
      return state.members[roomId] ?? []
    },
    /** Find one member by id, handle or display name. */
    findMember(roomId, reference) {
      const list = state.members[roomId] ?? []
      const value = String(reference ?? '')
      const handle = normalizeHandle(value)
      return list.find(member => member.id === value)
        ?? list.find(member => member.handle === handle)
        ?? list.find(member => member.name.toLowerCase() === value.toLowerCase())
    },
    /**
     * Add one member to a room.
     * @param {string} roomId - target room.
     * @param {{ name: string, handle?: string, role?: string, brief?: string,
     *   kind: 'dsh'|'codex'|'kimi'|'mcode', adapter?: object }} spec - member fields.
     * @returns {object} the stored member.
     */
    addMember(roomId, spec) {
      const room = state.rooms[roomId]
      if (room === undefined) throw new Error(`unknown room ${roomId}`)
      const name = String(spec.name ?? '').trim()
      if (name === '') throw new Error('member name must not be blank')
      const kind = String(spec.kind ?? 'dsh')
      if (!['dsh', 'codex', 'kimi', 'mcode'].includes(kind)) throw new Error(`unknown member kind ${kind}`)
      const handle = normalizeHandle(spec.handle === undefined || String(spec.handle).trim() === '' ? name : spec.handle)
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(handle)) {
        throw new Error('handle must be 1-32 characters of a-z, 0-9, "-" or "_"')
      }
      const list = state.members[roomId] ?? []
      if (list.some(member => member.handle === handle)) throw new Error(`handle @${handle} is already taken`)
      /** Keep only meaningful optional fields: tool results must be lossless JSON. */
      const optional = (value) => typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
      const transport = optional(spec.transport)
      if (transport !== undefined) {
        const allowed = kind === 'codex'
          ? ['cli', 'app-server']
          : kind === 'kimi' || kind === 'mcode'
            ? ['cli', 'acp']
            : []
        if (!allowed.includes(transport)) {
          throw new Error(`transport "${transport}" is not supported for kind ${kind}`)
        }
      }
      const adapter = {
        kind,
        cwd: optional(spec.cwd) ?? room.cwd,
        preset: optional(spec.preset) ?? 'standard',
        timeoutMs: Number.isSafeInteger(spec.timeoutMs) && spec.timeoutMs > 0 ? spec.timeoutMs : 300000,
      }
      const extra = {
        model: optional(spec.model),
        provider: optional(spec.provider),
        permission: optional(spec.permission),
        command: optional(spec.command),
        home: optional(spec.home),
        transport,
        env: spec.env !== null && typeof spec.env === 'object' ? spec.env : undefined,
      }
      for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) adapter[key] = value
      }
      const member = {
        id: `mem_${shortId()}`,
        roomId,
        handle,
        name: name.slice(0, 60),
        role: typeof spec.role === 'string' ? spec.role.trim().slice(0, 60) : '',
        brief: typeof spec.brief === 'string' ? spec.brief.trim().slice(0, 4000) : '',
        adapter,
        status: 'idle',
        lastSeq: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      }
      list.push(member)
      state.members[roomId] = list
      save()
      return member
    },
    /** Remove one member. */
    removeMember(roomId, reference) {
      const list = state.members[roomId] ?? []
      const member = this.findMember(roomId, reference)
      if (member === undefined) return false
      state.members[roomId] = list.filter(entry => entry.id !== member.id)
      save()
      return true
    },
    /** Append one message to the room log and advance its sequence. */
    appendMessage(roomId, spec) {
      const room = state.rooms[roomId]
      if (room === undefined) throw new Error(`unknown room ${roomId}`)
      const message = {
        id: `msg_${shortId()}`,
        seq: room.nextSeq,
        from: spec.from,
        text: spec.text,
        mentions: spec.mentions ?? [],
        kind: spec.kind ?? 'chat',
        hop: spec.hop ?? 0,
        createdAt: new Date().toISOString(),
      }
      room.nextSeq += 1
      const list = state.messages[roomId] ?? []
      list.push(message)
      if (list.length > MAX_MESSAGES) list.splice(0, list.length - MAX_MESSAGES)
      state.messages[roomId] = list
      save()
      return message
    },
    /** Messages of one room, optionally after a sequence. */
    messages(roomId, sinceSeq = 0) {
      return (state.messages[roomId] ?? []).filter(message => message.seq > sinceSeq)
    },
    /** Persist a member's live fields (status, lastSeq, adapter session id). */
    touch() {
      save()
    },
    /** Write pending state now and accept no further writes. Idempotent. */
    close() {
      if (closed) return
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      closed = true
      write()
    },
  }
}
