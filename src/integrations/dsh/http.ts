/* One room protocol for the directory, administration, snapshots and events. */
import { BlockList, isIP } from 'node:net'
import { forkPreview, historyPolicy, modelCatalog, modelSettings, nativeFailure, permissionMismatch } from '../../../vendor/agent-room-runtime/index.js'
import type { EnvironmentReport } from '../../../contracts/room-ui/v2.js'
import type { RoomApplication } from './application.js'
import { historyRequest, historyResponse } from './history.js'
import { refusal, statusOf } from './errors.js'
import { capabilities, interactions, optionalView, progress, sessionControl, taskControl, workload } from './controls.js'
import { permissionView } from './permissions.js'
import { orchestrationView } from './orchestration.js'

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
  readonly supportsReceipts?: boolean
  readonly supportsSingleRound?: boolean
  say(segments: SegmentInput[], requestId?: string, singleRound?: boolean): Promise<unknown>
  sendReceipt?(requestId: string): Promise<{known:boolean;messageId?:string;seq?:number}>
  subscribe(listener: (event: unknown) => void): () => void
}

export interface V2Rooms {
  get(roomId: string): V2Room | undefined
}

export type RoomAdmin = Pick<RoomApplication,
  'listRooms' | 'listBackends' | 'createRoom' | 'archiveRoom' | 'addMember' | 'removeMember' | 'setPermissions' | 'command' | 'inspectTask' | 'respond'> & Partial<Pick<RoomApplication, 'continueQueue' | 'hasHistory' | 'listArchives' | 'getTimeline' | 'listModels' | 'setModel' | 'setHistoryPolicy' | 'setRoomCwd' | 'orchestrate' | 'askCoordinator' | 'previewMemberFork' | 'addForkedMember' | 'supportsNativeFork'>>

export interface HttpTimers {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

export interface HttpOptions {
  rooms: V2Rooms
  ready?: Promise<{ code: string; message: string } | null>
  accepting?(): boolean
  /** A feed-only host can omit administration. */
  admin?: RoomAdmin
  workspaceRooms?: () => Promise<{ id: string; name: string; workspaceId: string }[]>
  checkEnvironment?: () => Promise<EnvironmentReport>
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
  const settings = modelSettings.safeParse(member.modelSettings)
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
    ...(member.forked === true && (adapter.kind === 'dsh' || adapter.kind === 'agy' && adapter.transport === 'acp' ||
      adapter.kind === 'codex' && adapter.transport === 'app-server') &&
      { forked: true }),
    ...(adapter.kind === 'kimi' && adapter.transport === 'acp' && typeof member.kimiWebShared === 'boolean' &&
      { kimiWebShared: member.kimiWebShared }),
    ...(settings.success && { modelSettings: settings.data }),
  }
  for (const key of ['transport', 'model', 'provider', 'preset', 'permission'] as const) {
    if (key === 'permission' && adapter.kind === 'dsh') continue
    if (typeof adapter[key] === 'string') (view.adapter as Record<string, unknown>)[key] = adapter[key]
  }
  if (adapter.kind === 'codex' && adapter.transport === 'app-server' && fields(member.interactions).input === true) {
    view.interactions = { input: true }
  }
  const control = optionalView(sessionControl, member.control)
  if (control) view.control = control
  if (member.permissions !== undefined) {
    const permissions = permissionView(member.permissions, str(member.id), adapter)
    if (permissions) view.permissions = permissions
  }
  return view
}

function fromView(raw: unknown, coordinator: boolean): Record<string, unknown> {
  const from = fields(raw)
  const view: Record<string, unknown> = from.kind === 'member'
    ? { kind: 'member', id: str(from.id), handle: str(from.handle), name: str(from.name), role: str(from.role) }
    : { kind: from.kind === 'system' ? 'system' : 'human', name: str(from.name) }
  if (from.kind === 'member' || coordinator) {
    const info = modelView(from.modelInfo)
    if (info !== null) view.modelInfo = info
  }
  return view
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
  const coordinator = message.coordinator === true && fields(message.from).kind === 'system'
  return {
    id: str(message.id),
    seq: typeof message.seq === 'number' ? message.seq : 0,
    kind: message.kind === 'system' ? 'system' : 'chat',
    from: fromView(message.from, coordinator),
    ...(coordinator && { coordinator: true }),
    text: str(message.text),
    ...(message.singleRound === true && { singleRound: true }),
    ...(message.delegationBlocked === true && { delegationBlocked: true }),
    segments: Array.isArray(message.segments) ? message.segments.map(segmentView) : [],
    source: sourceView(message.source),
    hop: typeof message.hop === 'number' ? message.hop : 0,
    createdAt: str(message.createdAt),
  }
}

export function deliveryView(raw: unknown): Record<string, unknown> {
  const delivery = fields(raw)
  const control = optionalView(taskControl, delivery.control)
  const conflict = (delivery.error === 'permission_mismatch' || control?.waitReason === 'permission-blocked') &&
    optionalView(permissionMismatch, delivery.permissionMismatch)
  const preparation = delivery.state === 'failed' && delivery.error !== 'interrupted' &&
    optionalView(nativeFailure, delivery.nativeFailure)
  const overlap = optionalView(workload, delivery.workload)
  const observation = optionalView(progress, delivery.progress)
  const cards = optionalView(interactions, delivery.interactions)?.filter(card => delivery.state === 'running' &&
    card.memberId === delivery.memberId && card.taskId === delivery.id && card.executionId === delivery.executionId)
  return {
    ...(preparation && { nativeFailure: preparation }),
    ...(conflict && { permissionMismatch: conflict }),
    ...(cards && { interactions: cards }),
    ...(overlap?.shared && { workload: overlap }),
    ...(delivery.historyTruncated === true && { historyTruncated: true }),
    ...(observation && { progress: observation }),
    ...(control && { control }),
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
  const policy = historyPolicy.safeParse(room.historyPolicy)
  return {
    ...(room.contextMode === 'full' && policy.success && typeof room.historyRevision === 'number' &&
      Number.isSafeInteger(room.historyRevision) && room.historyRevision >= 0 &&
      { historyPolicy: policy.data, historyRevision: room.historyRevision }),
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
  const actions = optionalView(capabilities, snapshot.capabilities)
  const plans = actions?.orchestration && fields(snapshot.room).contextMode !== 'direct'
    ? optionalView(orchestrationView, snapshot.orchestration) : undefined
  if (!plans && actions) delete actions.orchestration
  return {
    ...(plans && { orchestration: plans }),
    ...(numberOrNull(snapshot.serverTime) !== null && { serverTime: snapshot.serverTime }),
    ...(typeof snapshot.streamId === 'string' && { streamId: snapshot.streamId }),
    ...(actions && { capabilities: actions }),
    room: roomView(snapshot.room),
    members: Array.isArray(snapshot.members) ? snapshot.members.map(memberView) : [],
    messages: Array.isArray(snapshot.messages) ? snapshot.messages.map(messageView) : [],
    deliveries: Array.isArray(snapshot.deliveries) ? snapshot.deliveries.map(deliveryView) : [],
    cursor: typeof snapshot.cursor === 'number' ? snapshot.cursor : 0,
  }
}

/** Project the same public fields for snapshots and incremental events. */
export function eventView(raw: unknown): Record<string, unknown> {
  const event = fields(raw)
  const view: Record<string, unknown> = {
    version: 2,
    roomId: str(event.roomId),
    ...(typeof event.streamId === 'string' && { streamId: event.streamId }),
    cursor: typeof event.cursor === 'number' ? event.cursor : 0,
    type: str(event.type),
  }
  if (event.type === 'message') view.message = messageView(event.message)
  else if (event.type === 'orchestration') {
    const plans = optionalView(orchestrationView, event.orchestration)
    if (!plans) return { ...view, type: 'invalidate', reason: 'actions' }
    view.orchestration = plans
  } else if (event.type === 'coordination-preview') {
    view.requestId = str(event.requestId)
    view.text = str(event.text).slice(-4000)
  }
  else if (event.type === 'delivery') view.delivery = deliveryView(event.delivery)
  else if (event.type === 'member') view.member = memberView(event.member)
  else if (event.type === 'invalidate') view.reason = event.reason === 'roster' ? 'roster' : 'actions'
  else if (event.type === 'delta') {
    view.deliveryId = str(event.deliveryId)
    view.executionId = str(event.executionId)
    view.text = str(event.text)
  }
  return view
}

// Match the socket peer, never client-supplied forwarding headers. BlockList also
// matches IPv4-mapped IPv6 peers against the IPv4 subnets on dual-stack hosts.
const lan = new BlockList()
lan.addSubnet('10.0.0.0', 8)
lan.addSubnet('172.16.0.0', 12)
lan.addSubnet('192.168.0.0', 16)
lan.addSubnet('fc00::', 7, 'ipv6')

function isTrusted(req: RequestLike): boolean {
  const address = req.socket?.remoteAddress
  if (!address || req.headers['sec-fetch-site'] === 'cross-site') return false
  const { origin, host } = req.headers
  const local = address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
  if (!local) {
    const family = isIP(address)
    if (!host || !family || !lan.check(address, family === 6 ? 'ipv6' : 'ipv4')) return false
    // Browser GETs (including EventSource) can omit Origin. LAN writes must include it.
    if (req.method === 'POST' && !origin) return false
  }
  if (origin === undefined) return true
  return !!host && (origin === 'http://' + host || origin === 'https://' + host)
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
  | { ok: true; room: string; segments: SegmentInput[]; requestId?: string; singleRound?: boolean }
  | { ok: false; code: string; message: string }

/** Only the send ID is client-generated. Identity, grouping and visibility are host-owned. */
function parseSay(body: unknown): Parsed {
  const input = fields(body)
  const keys = Object.keys(input)
  const id = input.requestId
  if ((id !== undefined && (typeof id !== 'string' || !id.trim() || id.length > 256)) ||
      (input.singleRound !== undefined && typeof input.singleRound !== 'boolean') ||
      keys.some(key => !['room','segments','requestId','singleRound'].includes(key)) || typeof input.room !== 'string' || input.room === '') {
    return { ok: false, code: 'invalid-request', message: 'send room and segments with an optional requestId and boolean singleRound' }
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
  return { ok: true, room: input.room, segments, ...(typeof id === 'string' && { requestId: id }),
    ...(input.singleRound && { singleRound: true }) }
}

/** Identity comes only from DSH's authenticated WebRoute third argument. */
export interface WebPeer {
  readonly principal: { readonly kind: string }
  readonly signal: AbortSignal
}

const commands = new Map<string, 'cancel' | 'retry' | 'recover' | 'reset'>([
  ['/v2/task/cancel', 'cancel'], ['/v2/task/retry', 'retry'],
  ['/v2/member/recover', 'recover'], ['/v2/member/reset', 'reset'],
])
const POST = new Set(['/v2/member/fork/preview', '/v2/member/fork', '/v2/orchestration', '/v2/coordinator/ask', '/v2/room/cwd', '/v2/room/history-policy', '/v2/models', '/v2/member/model', '/v2/environment', '/v2/member/continue', ...commands.keys(), '/v2/interaction/respond', '/v2/room', '/v2/room/archive', '/v2/member', '/v2/member/remove', '/v2/member/permissions', '/v2/say'])

export function createRoomHttp(options: HttpOptions): {
  route: { kind: 'prefix'; path: string; auth: 'required'; handler(req: unknown, res: unknown, peer?: WebPeer): Promise<void> }
  /** End every open stream; used when the plugin unloads. */
  invalidateModels(): void
  close(): void
} {
  const heartbeatMs = options.heartbeatMs ?? 15_000
  const backlogLimit = options.backlogLimit ?? 256
  const timers = options.timers ?? { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: handle => clearInterval(handle as ReturnType<typeof setInterval>) }
  const streams = new Map<() => void, { roomId: string; send(chunk: string): void }>()

  const resolveRoom = (res: ResponseLike, roomId: string | null): V2Room | undefined => {
    if (roomId === null || roomId === '') {
      refuse(res, 400, 'invalid-request', 'room is required')
      return undefined
    }
    const room = options.rooms.get(roomId)
    if (room === undefined) refuse(res, 404, 'unknown-room', 'this room does not exist')
    return room
  }

  const stream = (req: RequestLike, res: ResponseLike, room: V2Room, signal: AbortSignal): void => {
    let open = true
    let backlog = 0
    let unsubscribe = (): void => {}
    let heartbeat: unknown
    const stop = (): void => {
      if (!open) return
      open = false
      signal.removeEventListener('abort', stop)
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
    streams.set(stop, { roomId: room.id, send })
    signal.addEventListener('abort', stop, { once: true })
    res.on('drain', () => { backlog = 0 })
    res.on('close', stop)
    req.on('close', stop)
  }

  const handler = async (rawReq: unknown, rawRes: unknown, peer?: WebPeer): Promise<void> => {
    const req = rawReq as RequestLike
    const res = rawRes as ResponseLike
    if (!peer?.principal || !peer.signal || peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
    if (peer.principal.kind !== 'owner') return refuse(res, 403, 'forbidden', 'the DSH owner is required')
    if (!isTrusted(req)) {
      refuse(res, 403, 'forbidden', 'room access requires a local or private network connection and a matching browser origin')
      return
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : ''
    const admin = options.admin
    const unknown = () => refuse(res, 404, 'unknown-route', 'this room route does not exist')
    try {
      const unloading = () => refuse(res, 503, 'unloading', 'harness-room is unloading')
      if (options.accepting && !options.accepting()) return unloading()
      // Attach the bounded body reader before yielding to asynchronous storage initialization.
      let body: Record<string, unknown> | undefined
      if (req.method === 'POST' && POST.has(path)) {
        try {
          const parsed = parseBody(await readBody(req))
          if (path === '/v2/environment' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
              Object.keys(parsed).length || url.search)) {
            return refuse(res, 400, 'invalid-request', 'the environment check takes no parameters')
          }
          body = fields(parsed)
        } catch (cause) {
          return fields(cause).code === 'too-large'
            ? refuse(res, 413, 'too-large', 'the request body is too large')
            : refuse(res, 400, 'invalid-json', 'the request body is not valid JSON')
        }
      }
      const failure = options.ready && await options.ready
      if (options.accepting && !options.accepting()) return unloading()
      if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
      if (failure) return refuse(res, 503, failure.code, failure.message)
      if (req.method === 'GET') {
        if (path === '/v2/workspace-rooms' && admin && options.workspaceRooms) {
          const rooms = await options.workspaceRooms()
          if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
          return write(res, 200, { ok: true, rooms })
        }
        if (path === '/v2/rooms' && admin) {
          const rooms = admin.listRooms().map(({ id, name, contextMode }) => ({ id, name, contextMode, protocol: 2 }))
          const features = {
            ...(admin.previewMemberFork && admin.addForkedMember &&
              { memberFork: { codex: true, agy: true, ...(admin.supportsNativeFork && { dsh: true }) } }),
            ...(admin.hasHistory && { history: { archives: !!admin.listArchives, timeline: !!admin.getTimeline } }),
            ...(options.checkEnvironment && { diagnostics: true }),
            ...(admin.setHistoryPolicy && { historyPolicy: true }),
            ...(admin.setRoomCwd && { roomCwd: true }),
            ...(admin.listModels && { models: { list: true, update: !!admin.setModel } }),
          }
          return write(res, 200, { ok: true, rooms, ...(Object.keys(features).length && { capabilities: features }) })
        }
        if (path === '/v2/archives' || path === '/v2/timeline') {
          // Archive reads never call resolveRoom(), even for an active but dormant room.
          if (!admin?.hasHistory || !admin.listArchives || !admin.getTimeline) return unknown()
          const input = historyRequest(url.searchParams,path === '/v2/timeline')
          if (!input) return refuse(res,400,'invalid-request','invalid history selection')
          const page = 'room' in input ? await admin.getTimeline(input) : await admin.listArchives(input)
          if (peer.signal.aborted) return refuse(res,401,'unauthenticated','sign in to DSH')
          return write(res,200,historyResponse(page))
        }
        if (path === '/v2/send-receipt') {
          const params = url.searchParams
          const id = params.get('requestId')
          if (!id?.trim() || id.length > 256 || params.getAll('requestId').length !== 1 ||
              params.getAll('room').length !== 1 || [...params.keys()].some(k => !['room','requestId'].includes(k))) {
            return refuse(res, 400, 'invalid-request', 'supply a room and request ID')
          }
          const room = resolveRoom(res, params.get('room'))
          if (!room) return
          if (!room.supportsReceipts || !room.sendReceipt) return unknown()
          const receipt = await room.sendReceipt(id)
          if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
          return write(res, 200, { ok:true, requestId:id, known:receipt.known,
            ...(receipt.known && {messageId:receipt.messageId,seq:receipt.seq}) })
        }
        if (path === '/v2/task' && admin) {
          const params = url.searchParams
          const keys = ['room', 'streamId', 'taskId', 'executionId']
          if ([...params.keys()].some(key => !keys.includes(key) || params.getAll(key).length !== 1)) {
            return refuse(res, 400, 'invalid-request', 'supply one target')
          }
          const query = Object.fromEntries(keys.map(key => [key, params.get(key)]))
          return write(res, 200, { ok: true, ...await admin.inspectTask(query) })
        }
        if (path === '/v2/backends' && admin) {
          const room = url.searchParams.get('room')
          if (room === null || room === '') return refuse(res, 400, 'invalid-request', 'room is required')
          const { backends } = await admin.listBackends(undefined, { room })
          return write(res, 200, { ok: true, backends })
        }
        if (!['/v2/state', '/v2/history', '/v2/events'].includes(path)) return unknown()
        const room = resolveRoom(res, url.searchParams.get('room'))
        if (!room) return
        if (path === '/v2/events') return stream(req, res, room, peer.signal)
        if (path === '/v2/state') return write(res, 200, { ok: true, ...snapshotView(await room.getState()) })
        const since = Number(url.searchParams.get('since') ?? 0)
        if (!Number.isSafeInteger(since) || since < 0) return refuse(res, 400, 'invalid-history-range', 'invalid since')
        const history = fields(await room.getHistory(since))
        return write(res, 200, { ok: true, messages: Array.isArray(history.messages) ? history.messages.map(messageView) : [] })
      }
      if (!body) return unknown()
      if (path === '/v2/environment') {
        if (!options.checkEnvironment) return unknown()
        const report = await options.checkEnvironment()
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, report })
      }
      if (path === '/v2/say') {
        const parsed = parseSay(body)
        if (!parsed.ok) return refuse(res, 400, parsed.code, parsed.message)
        const room = resolveRoom(res, parsed.room)
        if (!room) return
        if (parsed.requestId && !room.supportsReceipts) return refuse(res,400,'invalid-request','send receipts unavailable')
        if (parsed.singleRound && !room.supportsSingleRound) return refuse(res,400,'unsupported-action','single-round replies unavailable')
        const result = fields(await room.say(parsed.segments, parsed.requestId, parsed.singleRound))
        return write(res, 200, { ok: true, message: messageView(result.message),
          ...(parsed.requestId && {requestId:parsed.requestId}) })
      }
      if (!admin) return unknown()
      if (path === '/v2/member/fork/preview' || path === '/v2/member/fork') {
        if (!admin.previewMemberFork || !admin.addForkedMember) return unknown()
        if (url.search) return refuse(res, 400, 'invalid-request', 'use the request body')
        const result = path === '/v2/member/fork/preview'
          ? { preview: forkPreview.parse(await admin.previewMemberFork(body)) }
          : { member: await admin.addForkedMember(body) }
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, ...result })
      }
      if (path === '/v2/orchestration' || path === '/v2/coordinator/ask') {
        if (!admin.orchestrate || !admin.askCoordinator) return unknown()
        if (url.search) return refuse(res, 400, 'invalid-request', 'supply the room and action in the request body')
        if (path === '/v2/orchestration') {
          const receipt = await admin.orchestrate(body)
          if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
          return write(res, 200, { ok: true, requestId: receipt.requestId, accepted: receipt.accepted })
        }
        const reply = await admin.askCoordinator(body)
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, requestId: reply.requestId, message: messageView(reply.message) })
      }
      if (path === '/v2/models' || path === '/v2/member/model') {
        if (url.search) return refuse(res, 400, 'invalid-request', 'supply model fields in the request body')
        if (path === '/v2/models') {
          if (!admin.listModels) return unknown()
          const catalog = modelCatalog.parse(await admin.listModels(undefined, body))
          if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
          return write(res, 200, { ok: true, catalog })
        }
        if (!admin.setModel) return unknown()
        const result = await admin.setModel(undefined, body)
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, settings: modelSettings.parse(result.settings) })
      }
      if (path === '/v2/member/continue') return admin.continueQueue
        ? write(res,200,{ok:true,...await admin.continueQueue(body)}) : unknown()
      if (path === '/v2/interaction/respond') return write(res, 200, { ok: true, ...await admin.respond(body) })
      const command = commands.get(path)
      if (command) return write(res, 200, { ok: true, ...await admin.command(command, body) })
      if (path === '/v2/room') {
        const { room } = await admin.createRoom(undefined, body)
        return write(res, 200, { ok: true, room: roomView(room) })
      }
      if (path === '/v2/room/cwd') {
        if (!admin.setRoomCwd) return unknown()
        if (url.search) return refuse(res, 400, 'invalid-request', 'supply the working directory in the request body')
        const { cwd } = await admin.setRoomCwd(undefined, body)
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, cwd })
      }
      if (path === '/v2/room/history-policy') {
        if (!admin.setHistoryPolicy) return unknown()
        if (url.search) return refuse(res, 400, 'invalid-request', 'supply history limits in the request body')
        const result = await admin.setHistoryPolicy(undefined, body)
        if (peer.signal.aborted) return refuse(res, 401, 'unauthenticated', 'sign in to DSH')
        return write(res, 200, { ok: true, historyPolicy: historyPolicy.parse(result.historyPolicy),
          historyRevision: result.historyRevision })
      }
      if (path === '/v2/room/archive') {
        const { removed } = await admin.archiveRoom(body)
        if (removed) for (const [stop, stream] of streams) if (stream.roomId === body.room) stop()
        return write(res, 200, { ok: true, removed })
      }
      if (path === '/v2/member') return write(res, 200, { ok: true, ...await admin.addMember(undefined, body) })
      if (path === '/v2/member/permissions') return write(res, 200, { ok: true, ...await admin.setPermissions(undefined, body) })
      if (path === '/v2/member/remove') return write(res, 200, { ok: true, ...await admin.removeMember(undefined, body) })
      return unknown()
    } catch (cause) {
      refuseFromRoom(res, cause, options.logger)
    }
  }

  return {
    route: { kind: 'prefix', path: API_PREFIX, auth: 'required', handler },
    invalidateModels() {
      // A hint about the host registry, independent of the durable room cursor.
      for (const { send } of streams.values()) send('event: models-changed\ndata: {}\n\n')
    },
    close() {
      for (const stop of streams.keys()) stop()
    },
  }
}
