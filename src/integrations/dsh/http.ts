/**
 * HTTP and SSE for the room. v1 paths keep the legacy handler; `/v2/*` binds the four
 * v2 methods of one room and answers only with whitelisted public fields.
 */
import { EventEmitter } from 'node:events'
import { refusal, statusOf } from './errors.js'

export const API_PREFIX = '/dsh-harness-room/api'

/** Request-body byte cap. */
export const BODY_LIMIT = 64 * 1024

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
}

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-store',
  connection: 'keep-alive',
  'referrer-policy': 'no-referrer',
}

export interface SegmentInput {
  to: string[]
  text: string
}

/** One v2 room as the HTTP layer needs it. Grouping, queueing and settlement stay inside. */
export interface V2Room {
  readonly id: string
  getState(): Promise<unknown>
  getHistory(since: number): Promise<unknown>
  say(segments: SegmentInput[]): Promise<unknown>
  subscribe(listener: (event: unknown) => void): () => void
}

export interface V2Rooms {
  protocolOf(roomId: string): 1 | 2 | undefined
  get(roomId: string): V2Room | undefined
}

/** Management of v2 rooms for the trusted panel, backed by the Runtime's application. */
export interface V2Admin {
  list(): Array<{ id: string; name: string; contextMode: string; archivedAt?: string }>
  createRoom(input: { name: string; cwd?: string; contextMode?: string }): Promise<{ id: string; name: string }>
  archive(room: string): Promise<boolean>
  addMember(room: string, input: Record<string, unknown>): Promise<unknown>
  removeMember(room: string, member: string): Promise<boolean>
}

export interface HttpTimers {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

export interface HttpOptions {
  /** The legacy v1 route handler. */
  v1: { handler(req: unknown, res: unknown): unknown }
  rooms: V2Rooms
  /** Omitted when the host has no v2 rooms to manage. */
  admin?: V2Admin
  heartbeatMs?: number
  /** Events a slow connection may fall behind before it is disconnected. */
  backlogLimit?: number
  logger?: { warn(...args: unknown[]): void }
  timers?: HttpTimers
}

interface RequestLike {
  url?: string
  method?: string
  headers: Record<string, string | undefined>
  socket?: { remoteAddress?: string }
  on(event: string, listener: (...args: any[]) => void): void
  destroy?(): void
}

interface ResponseLike {
  writeHead(status: number, headers: Record<string, string>): void
  write(chunk: string): boolean
  end(chunk?: string): void
  on(event: string, listener: () => void): void
}

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function nullable(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function modelView(value: unknown): Record<string, unknown> | null {
  const info = fields(value)
  if (typeof info.model !== 'string' || info.model === '') return null
  return {
    model: info.model,
    reasoningEffort: typeof info.reasoningEffort === 'string' ? info.reasoningEffort : null,
    source: info.source === 'configured' ? 'configured' : 'reported',
  }
}

/** Public member fields only. env, home, command, args and session references never pass. */
export function memberView(raw: unknown): Record<string, unknown> {
  const member = fields(raw)
  const adapter = fields(member.adapter)
  const view: Record<string, unknown> = {
    id: str(member.id),
    roomId: str(member.roomId),
    name: str(member.name),
    handle: str(member.handle),
    role: str(member.role),
    brief: str(member.brief),
    status: str(member.status, 'idle'),
    lastError: nullable(member.lastError),
    createdAt: str(member.createdAt),
    adapter: { kind: str(adapter.kind) },
    modelInfo: modelView(member.modelInfo),
  }
  for (const key of ['transport', 'model', 'provider', 'preset', 'permission'] as const) {
    if (typeof adapter[key] === 'string') (view.adapter as Record<string, unknown>)[key] = adapter[key]
  }
  return view
}

function fromView(raw: unknown): Record<string, unknown> {
  const from = fields(raw)
  if (from.kind === 'member') {
    const view: Record<string, unknown> = { kind: 'member', id: str(from.id), handle: str(from.handle), name: str(from.name), role: str(from.role) }
    const info = modelView(from.modelInfo)
    if (info !== null) view.modelInfo = info
    return view
  }
  return { kind: from.kind === 'system' ? 'system' : 'human', name: str(from.name) }
}

function segmentView(raw: unknown): Record<string, unknown> {
  const segment = fields(raw)
  return {
    id: str(segment.id),
    groupId: str(segment.groupId),
    to: strings(segment.to),
    recipients: strings(segment.recipients),
    labels: strings(segment.labels),
    text: str(segment.text),
  }
}

function sourceView(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null) return null
  const source = fields(raw)
  return {
    messageId: str(source.messageId),
    groupId: str(source.groupId),
    segmentIds: strings(source.segmentIds),
    taskId: str(source.taskId),
    executionId: str(source.executionId),
    returnAudienceIds: strings(source.returnAudienceIds),
  }
}

export function messageView(raw: unknown): Record<string, unknown> {
  const message = fields(raw)
  return {
    id: str(message.id),
    seq: typeof message.seq === 'number' ? message.seq : 0,
    kind: message.kind === 'system' ? 'system' : 'chat',
    from: fromView(message.from),
    text: str(message.text),
    segments: Array.isArray(message.segments) ? message.segments.map(segmentView) : [],
    source: sourceView(message.source),
    hop: typeof message.hop === 'number' ? message.hop : 0,
    createdAt: str(message.createdAt),
  }
}

export function deliveryView(raw: unknown): Record<string, unknown> {
  const delivery = fields(raw)
  return {
    id: str(delivery.id),
    roomId: str(delivery.roomId),
    messageId: str(delivery.messageId),
    seq: typeof delivery.seq === 'number' ? delivery.seq : 0,
    memberId: str(delivery.memberId),
    name: str(delivery.name),
    handle: str(delivery.handle),
    role: str(delivery.role),
    state: str(delivery.state, 'accepted'),
    ...(typeof delivery.outcome === 'string' ? { outcome: delivery.outcome } : {}),
    partial: str(delivery.partial),
    error: nullable(delivery.error),
    startedAt: numberOrNull(delivery.startedAt),
    completedAt: numberOrNull(delivery.completedAt),
    replyMessageId: nullable(delivery.replyMessageId),
    groupId: str(delivery.groupId),
    segmentIds: strings(delivery.segmentIds),
    executionId: nullable(delivery.executionId),
    returnAudienceIds: strings(delivery.returnAudienceIds),
  }
}

function roomView(raw: unknown): Record<string, unknown> {
  const room = fields(raw)
  return {
    id: str(room.id),
    name: str(room.name),
    contextMode: str(room.contextMode, 'group'),
    cwd: str(room.cwd),
    nextSeq: typeof room.nextSeq === 'number' ? room.nextSeq : 1,
    createdAt: str(room.createdAt),
  }
}

export function snapshotView(raw: unknown): Record<string, unknown> {
  const snapshot = fields(raw)
  return {
    room: roomView(snapshot.room),
    members: Array.isArray(snapshot.members) ? snapshot.members.map(memberView) : [],
    messages: Array.isArray(snapshot.messages) ? snapshot.messages.map(messageView) : [],
    deliveries: Array.isArray(snapshot.deliveries) ? snapshot.deliveries.map(deliveryView) : [],
    cursor: typeof snapshot.cursor === 'number' ? snapshot.cursor : 0,
  }
}

/** v2 sends the whole public member; v1 keeps its partial fields. */
export function eventView(raw: unknown): Record<string, unknown> {
  const event = fields(raw)
  const view: Record<string, unknown> = {
    version: 2,
    roomId: str(event.roomId),
    cursor: typeof event.cursor === 'number' ? event.cursor : 0,
    type: str(event.type),
  }
  if (event.type === 'message') view.message = messageView(event.message)
  else if (event.type === 'delivery') view.delivery = deliveryView(event.delivery)
  else if (event.type === 'member') view.member = memberView(event.member)
  else if (event.type === 'delta') {
    view.deliveryId = str(event.deliveryId)
    view.executionId = str(event.executionId)
    view.text = str(event.text)
  }
  return view
}

function isLoopback(address: unknown): boolean {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** The route fence: loopback socket, no cross-site marker, same host. */
function isTrusted(req: RequestLike): boolean {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  if (!isLoopback(req.socket?.remoteAddress)) return false
  const origin = req.headers.origin
  const host = req.headers.host
  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      return new URL(origin).host === host
    } catch {
      return false
    }
  }
  return true
}

function readBody(req: RequestLike): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error('request body is too large'), { code: 'too-large' }))
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', () => reject(Object.assign(new Error('request failed'), { code: 'invalid-json' })))
  })
}

function parseBody(buffer: Buffer): unknown {
  const text = buffer.toString('utf8').trim()
  if (text === '') return {}
  try {
    return JSON.parse(text)
  } catch {
    throw Object.assign(new Error('request body is not valid JSON'), { code: 'invalid-json' })
  }
}

function write(res: ResponseLike, status: number, body: Record<string, unknown>): void {
  res.writeHead(status, JSON_HEADERS)
  res.end(JSON.stringify({ ...body, version: 2 }))
}

function refuse(res: ResponseLike, status: number, code: string, message: string): void {
  write(res, status, { ok: false, code, error: message })
}

function refuseFromRoom(res: ResponseLike, cause: unknown, logger?: HttpOptions['logger']): void {
  const safe = refusal(cause)
  if (safe.code === 'internal') {
    // The backend sentence never reaches the client; only its category is logged.
    logger?.warn('harness-room: v2 request failed with an unexpected error')
  }
  refuse(res, statusOf(safe.code), safe.code, safe.message)
}

type Parsed =
  | { ok: true; room: string; segments: SegmentInput[] }
  | { ok: false; code: string; message: string }

/** Only `room` and `segments` are accepted; identity, task source, groups and visibility are host-owned. */
function parseSay(body: unknown): Parsed {
  const input = fields(body)
  const keys = Object.keys(input)
  if (keys.some(key => key !== 'room' && key !== 'segments') || typeof input.room !== 'string' || input.room === '') {
    return { ok: false, code: 'invalid-request', message: 'send only room and segments' }
  }
  if (!Array.isArray(input.segments) || input.segments.length === 0) {
    return { ok: false, code: 'missing-address', message: 'the message addresses no member' }
  }
  const segments: SegmentInput[] = []
  for (const raw of input.segments) {
    const segment = fields(raw)
    if (Object.keys(segment).some(key => key !== 'to' && key !== 'text')) {
      return { ok: false, code: 'invalid-request', message: 'a segment carries only to and text' }
    }
    if (!Array.isArray(segment.to) || segment.to.length === 0 || segment.to.some(id => typeof id !== 'string' || id === '')) {
      return { ok: false, code: 'invalid-segment', message: 'a segment is empty or malformed' }
    }
    if (typeof segment.text !== 'string' || segment.text.trim() === '') {
      return { ok: false, code: 'invalid-segment', message: 'a segment is empty or malformed' }
    }
    segments.push({ to: segment.to as string[], text: segment.text })
  }
  return { ok: true, room: input.room, segments }
}

const V1_POST = new Set(['/room', '/room/remove', '/member', '/member/remove'])

export function createRoomHttp(options: HttpOptions): {
  route: { kind: 'prefix'; path: string; auth: 'anonymous'; handler(req: unknown, res: unknown): Promise<void> }
  /** End every open stream; used when the plugin unloads. */
  close(): void
} {
  const heartbeatMs = options.heartbeatMs ?? 15_000
  const backlogLimit = options.backlogLimit ?? 256
  const timers = options.timers ?? { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: handle => clearInterval(handle as ReturnType<typeof setInterval>) }
  const streams = new Set<() => void>()

  const resolveRoom = (res: ResponseLike, roomId: string | null): V2Room | undefined => {
    if (roomId === null || roomId === '') {
      refuse(res, 400, 'invalid-request', 'room is required')
      return undefined
    }
    const protocol = options.rooms.protocolOf(roomId)
    if (protocol === undefined) {
      refuse(res, 404, 'unknown-room', 'this room does not exist')
      return undefined
    }
    if (protocol !== 2) {
      refuse(res, 409, 'unsupported-protocol', 'this room does not speak v2')
      return undefined
    }
    const room = options.rooms.get(roomId)
    if (room === undefined) refuse(res, 404, 'unknown-room', 'this room does not exist')
    return room
  }

  const stream = (req: RequestLike, res: ResponseLike, room: V2Room): void => {
    let open = true
    let backlog = 0
    let unsubscribe = (): void => {}
    let heartbeat: unknown
    const stop = (): void => {
      if (!open) return
      open = false
      streams.delete(stop)
      unsubscribe()
      timers.clearInterval(heartbeat)
      try {
        res.end()
      } catch {
        // The socket is already gone.
      }
    }
    const send = (chunk: string): void => {
      if (!open) return
      try {
        if (res.write(chunk)) return
        backlog += 1
        // A client that cannot keep up is disconnected; it pulls a snapshot instead.
        if (backlog > backlogLimit) stop()
      } catch {
        stop()
      }
    }
    res.writeHead(200, SSE_HEADERS)
    res.write('retry: 2000\n\n')
    unsubscribe = room.subscribe(event => send(`data: ${JSON.stringify(eventView(event))}\n\n`))
    // A heartbeat is a comment line: it never carries or changes a cursor.
    heartbeat = timers.setInterval(() => send(': ping\n\n'), heartbeatMs)
    streams.add(stop)
    res.on('drain', () => { backlog = 0 })
    res.on('close', stop)
    req.on('close', stop)
  }

  /** The v1 directory also lists v2 rooms, with their protocol and what removing them does. */
  const mergeDirectory = (text: string): string => {
    if (options.admin === undefined) return text
    let body: Record<string, unknown>
    try {
      body = JSON.parse(text) as Record<string, unknown>
    } catch {
      return text
    }
    if (body.ok !== true || !Array.isArray(body.rooms)) return text
    const rooms = [
      ...body.rooms as Array<Record<string, unknown>>,
      ...options.admin.list().map(room => ({
        id: room.id, name: room.name, protocol: 2, contextMode: room.contextMode, removal: 'archive',
        policy: 'mention-only', cwd: '', nextSeq: 1, createdAt: '',
      })),
    ]
    return JSON.stringify({
      ...body,
      rooms,
      capabilities: { create: { protocols: [1, 2], contextModes: ['full', 'group', 'direct'] }, manage: [1, 2], contextMode: false },
    })
  }

  const writeV1 = (res: ResponseLike, status: number, body: Record<string, unknown>): void => {
    res.writeHead(status, JSON_HEADERS)
    res.end(JSON.stringify({ ...body, version: 1 }))
  }

  const v1Admin = async (route: string, body: Record<string, unknown>, res: ResponseLike): Promise<boolean> => {
    const admin = options.admin
    if (admin === undefined) return false
    try {
      if (route === '/room' && body.protocol === 2) {
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        if (name === '') {
          writeV1(res, 400, { ok: false, code: 'invalid-room', error: 'a room needs a name' })
          return true
        }
        const contextMode = body.contextMode === 'full' || body.contextMode === 'direct' ? body.contextMode : 'group'
        const room = await admin.createRoom({
          name,
          ...(typeof body.cwd === 'string' && body.cwd.trim() !== '' ? { cwd: body.cwd.trim() } : {}),
          contextMode,
        })
        writeV1(res, 200, { ok: true, room: { id: room.id, name: room.name, protocol: 2, contextMode, policy: 'mention-only', cwd: '', nextSeq: 1, createdAt: '' } })
        return true
      }
      const roomId = typeof body.room === 'string' ? body.room : ''
      if (options.rooms.protocolOf(roomId) !== 2) return false
      if (route === '/room/remove') {
        writeV1(res, 200, { ok: true, removed: await admin.archive(roomId) })
        return true
      }
      if (route === '/member') {
        const member = await admin.addMember(roomId, body)
        writeV1(res, 200, { ok: true, member: memberView(fields(member).member) })
        return true
      }
      if (route === '/member/remove') {
        writeV1(res, 200, { ok: true, removed: await admin.removeMember(roomId, typeof body.member === 'string' ? body.member : '') })
        return true
      }
    } catch (cause) {
      const safe = refusal(cause)
      writeV1(res, statusOf(safe.code), { ok: false, code: safe.code, error: safe.message })
      return true
    }
    return false
  }

  const handler = async (rawReq: unknown, rawRes: unknown): Promise<void> => {
    const req = rawReq as RequestLike
    const res = rawRes as ResponseLike
    const url = new URL(req.url ?? '/', 'http://localhost')
    const route = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) || '/' : '/'
    if (!route.startsWith('/v2/')) {
      if (!isTrusted(req)) {
        // The legacy handler repeats the same fence; this keeps v1 and v2 identical.
        await options.v1.handler(rawReq, rawRes)
        return
      }
      if (req.method === 'GET' && route === '/state') {
        const proxy: ResponseLike = {
          writeHead: (status, headers) => res.writeHead(status, headers),
          write: chunk => res.write(chunk),
          end: text => res.end(typeof text === 'string' ? mergeDirectory(text) : text),
          on: (event, listener) => res.on(event, listener),
        }
        await options.v1.handler(rawReq, proxy)
        return
      }
      if (req.method === 'POST' && V1_POST.has(route) && options.admin !== undefined) {
        let buffer: Buffer
        try {
          buffer = await readBody(req)
        } catch (cause) {
          const code = fields(cause).code
          writeV1(res, code === 'too-large' ? 413 : 400, { ok: false, code: code === 'too-large' ? 'too-large' : 'invalid-json', error: code === 'too-large' ? 'the request body is too large' : 'the request body is not valid JSON' })
          return
        }
        let body: Record<string, unknown>
        try {
          body = fields(parseBody(buffer))
        } catch {
          writeV1(res, 400, { ok: false, code: 'invalid-json', error: 'the request body is not valid JSON' })
          return
        }
        if (await v1Admin(route, body, res)) return
        // A v1 room: replay the buffered body to the legacy handler.
        const replay = Object.assign(new EventEmitter(), { url: req.url, method: req.method, headers: req.headers, socket: req.socket })
        const done = Promise.resolve(options.v1.handler(replay, rawRes))
        replay.emit('data', buffer)
        replay.emit('end')
        await done
        return
      }
      await options.v1.handler(rawReq, rawRes)
      return
    }
    if (!isTrusted(req)) {
      refuse(res, 403, 'forbidden', 'this endpoint serves the local browser only')
      return
    }
    if (req.method === 'GET' && route === '/v2/state') {
      const room = resolveRoom(res, url.searchParams.get('room'))
      if (room === undefined) return
      try {
        write(res, 200, { ok: true, ...snapshotView(await room.getState()) })
      } catch (cause) {
        refuseFromRoom(res, cause, options.logger)
      }
      return
    }
    if (req.method === 'GET' && route === '/v2/history') {
      const room = resolveRoom(res, url.searchParams.get('room'))
      if (room === undefined) return
      const since = Number(url.searchParams.get('since') ?? 0)
      try {
        const history = fields(await room.getHistory(Number.isFinite(since) ? since : 0))
        write(res, 200, { ok: true, messages: Array.isArray(history.messages) ? history.messages.map(messageView) : [] })
      } catch (cause) {
        refuseFromRoom(res, cause, options.logger)
      }
      return
    }
    if (req.method === 'POST' && route === '/v2/say') {
      let body: unknown
      try {
        body = parseBody(await readBody(req))
      } catch (cause) {
        const code = fields(cause).code
        refuse(res, code === 'too-large' ? 413 : 400, code === 'too-large' ? 'too-large' : 'invalid-json', code === 'too-large' ? 'the request body is too large' : 'the request body is not valid JSON')
        return
      }
      const parsed = parseSay(body)
      if (!parsed.ok) {
        refuse(res, 400, parsed.code, parsed.message)
        return
      }
      const room = resolveRoom(res, parsed.room)
      if (room === undefined) return
      try {
        const result = fields(await room.say(parsed.segments))
        write(res, 200, { ok: true, message: messageView(result.message) })
      } catch (cause) {
        refuseFromRoom(res, cause, options.logger)
      }
      return
    }
    if (req.method === 'GET' && route === '/v2/events') {
      const room = resolveRoom(res, url.searchParams.get('room'))
      if (room === undefined) return
      // Subscribing reads state only; it never sends a command.
      stream(req, res, room)
      return
    }
    refuse(res, 404, 'unknown-route', 'this v2 route does not exist')
  }

  return {
    route: { kind: 'prefix', path: API_PREFIX, auth: 'anonymous', handler },
    close() {
      for (const stop of [...streams]) stop()
    },
  }
}
