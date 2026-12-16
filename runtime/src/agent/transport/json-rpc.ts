import { SessionError } from '../server/session.js'

export type Fields = Record<string, unknown>
export function fields(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {}
}

export interface Wire {
  send(payload: string): void
  subscribe(message: (payload: string) => void, close: () => void): void
  close(): Promise<void>
}

export const DEFERRED = Symbol('pending RPC reply')
export interface IncomingRequest {
  id: number | string
  send(result: unknown): boolean
  abandon(): void
}

type Options = { signal?: AbortSignal; timeoutMs?: number }
type Reply = (result?: unknown, error?: SessionError) => void

/** RPC correlation and cancellation shared by ACP and Codex. No default prompt timeout. */
export class RpcPeer {
  private readonly wire: Wire
  private readonly incoming = new Map<number | string, IncomingRequest>()
  private readonly pending = new Map<number, Reply>()
  private readonly includeVersion: boolean
  private next = 1
  private closing?: Promise<void>
  closed = false
  onNotification?: (method: string, params: Fields) => void
  onRequest?: (method: string, params: Fields, request: IncomingRequest) => unknown
  onClose?: () => void

  constructor(wire: Wire, includeVersion = true) {
    this.wire = wire
    this.includeVersion = includeVersion
    wire.subscribe(raw => this.receive(raw), () => { void this.close().catch(() => {}) })
  }

  private send(frame: Fields): boolean {
    if (this.closed) return false
    try {
      this.wire.send(JSON.stringify(this.includeVersion ? { jsonrpc: '2.0', ...frame } : frame))
      return true
    } catch {
      void this.close().catch(() => {})
      return false
    }
  }

  /** A slow inbound request must never block notifications or outbound RPC replies. */
  private dispatch(id: number | string, method: string, params: Fields): void {
    if (this.incoming.has(id)) return
    if (this.incoming.size >= 64) {
      this.send({ id, error: { code: -32603, message: 'Too many pending requests' } })
      return
    }
    const take = () => this.incoming.get(id) === request && this.incoming.delete(id)
    const request: IncomingRequest = {
      id, abandon: () => { take() },
      send: result => take() && this.send(result === undefined
        ? { id, error: { code: -32601, message: 'Method not supported' } } : { id, result }),
    }
    this.incoming.set(id, request)
    const finish = (value: unknown) => { if (value !== DEFERRED) request.send(value) }
    const failed = () => {
      if (take()) this.send({ id, error: { code: -32603, message: 'Request failed' } })
    }
    try {
      const result = this.onRequest?.(method, params, request)
      if (result instanceof Promise) void result.then(finish, failed)
      else finish(result)
    } catch { failed() }
  }

  private receive(raw: string): void {
    if (this.closed) return
    let frame: Fields
    try {
      frame = fields(JSON.parse(raw))
    } catch {
      // Some CLIs emit non-protocol startup lines on stdout.
      return
    }
    const { id, method } = frame
    if (typeof method === 'string') {
      const params = fields(frame.params)
      if (id == null) {
        this.onNotification?.(method, params)
      } else if (typeof id === 'number' || typeof id === 'string') {
        this.dispatch(id, method, params)
      }
      return
    }
    if (typeof id !== 'number') return
    const reply = this.pending.get(id)
    if (!reply) return
    if (frame.error != null) {
      const auth = this.includeVersion && fields(frame.error).code === -32000
      reply(undefined, new SessionError(auth ? 'authentication_required' : 'rejected'))
    } else if ('result' in frame) reply(frame.result)
    else reply(undefined, new SessionError('backend_failure'))
  }

  request(method: string, params: Fields, { signal, timeoutMs }: Options = {}): Promise<Fields> {
    if (this.closed) return Promise.reject(new SessionError('unavailable'))
    const id = this.next++
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined
      const settle: Reply = (value, error) => {
        if (!this.pending.delete(id)) return
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        if (error) reject(error)
        else resolve(fields(value))
      }
      const abort = () => settle(undefined, new SessionError('disposed'))
      this.pending.set(id, settle)
      if (signal?.aborted) return abort()
      signal?.addEventListener('abort', abort, { once: true })
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => settle(undefined, new SessionError('unavailable')), timeoutMs)
      }
      this.send({ id, method, params })
    })
  }

  notify(method: string, params?: Fields): void {
    this.send({ method, params })
  }

  close(): Promise<void> {
    if (this.closing) return this.closing
    this.closed = true
    this.incoming.clear()
    this.closing = Promise.resolve().then(() => this.wire.close())
    for (const settle of this.pending.values()) settle(undefined, new SessionError('unavailable'))
    this.onClose?.()
    return this.closing
  }
}
