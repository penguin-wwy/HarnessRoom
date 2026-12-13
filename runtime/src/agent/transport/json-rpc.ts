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

type Options = { signal?: AbortSignal; timeoutMs?: number }
type Reply = (result?: unknown, error?: SessionError) => void

/** RPC correlation and cancellation shared by ACP and Codex. No default prompt timeout. */
export class RpcPeer {
  private readonly wire: Wire
  private readonly pending = new Map<number, Reply>()
  private readonly includeVersion: boolean
  private next = 1
  private closing?: Promise<void>
  closed = false
  onNotification?: (method: string, params: Fields) => void
  onRequest?: (method: string, params: Fields) => unknown
  onClose?: () => void

  constructor(wire: Wire, includeVersion = true) {
    this.wire = wire
    this.includeVersion = includeVersion
    wire.subscribe(raw => this.receive(raw), () => { void this.close().catch(() => {}) })
  }

  private send(frame: Fields): void {
    if (this.closed) return
    try {
      this.wire.send(JSON.stringify(this.includeVersion ? { jsonrpc: '2.0', ...frame } : frame))
    } catch {
      void this.close().catch(() => {})
    }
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
        const result = this.onRequest?.(method, params)
        this.send(result === undefined ? { id, error: { code: -32601, message: 'Method not supported' } } : { id, result })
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
    this.closing = Promise.resolve().then(() => this.wire.close())
    for (const settle of this.pending.values()) settle(undefined, new SessionError('unavailable'))
    this.onClose?.()
    return this.closing
  }
}
