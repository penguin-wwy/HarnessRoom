/**
 * Line-framed JSON-RPC 2.0 client for a long-lived agent subprocess.
 *
 * The transport owns framing, request correlation, server-initiated requests
 * and notifications. It never decides product behavior: the caller supplies
 * the request and notification handlers, and every failure rejects the calls
 * waiting on the connection so the owner can restart it.
 * @module dsh-harness-room/jsonrpc
 */

/**
 * Create one line-framed JSON-RPC connection.
 * @param {{ input: import('node:stream').Readable,
 *   output: import('node:stream').Writable,
 *   label: string,
 *   onRequest?: (method: string, params: unknown) => Promise<unknown>,
 *   onNotification?: (method: string, params: unknown) => void }} spec - the streams and handlers.
 * @returns {{ request: Function, notify: Function, close: Function, closed: boolean }} the connection.
 */
export function createLineRpc({ input, output, label, onRequest, onNotification }) {
  /** Pending client requests by JSON-RPC id. */
  const pending = new Map()
  let nextId = 1
  let closed
  let buffer = ''

  /** Fail every waiting call once the connection ends. */
  function failAll(error) {
    if (closed !== undefined) return
    closed = error
    for (const entry of pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    pending.clear()
  }

  /** Write one frame; a write failure fails the connection. */
  function write(message) {
    if (closed !== undefined) return
    try {
      output.write(`${JSON.stringify(message)}\n`)
    } catch (error) {
      failAll(error instanceof Error ? error : new Error(String(error)))
    }
  }

  /** Answer one server-initiated request. */
  function respond(id, handler) {
    Promise.resolve()
      .then(() => handler())
      .then(
        (result) => write({ jsonrpc: '2.0', id, result: result ?? null }),
        (error) => write({
          jsonrpc: '2.0',
          id,
          error: { code: -32000, message: String(error?.message ?? error).slice(0, 500) },
        }),
      )
  }

  /** Dispatch one decoded frame. */
  function dispatch(message) {
    if (message === null || typeof message !== 'object') return
    if (typeof message.method === 'string') {
      if (message.id !== undefined && message.id !== null) {
        respond(message.id, () => onRequest?.(message.method, message.params))
      } else {
        onNotification?.(message.method, message.params)
      }
      return
    }
    if (message.id === undefined) return
    const entry = pending.get(message.id)
    if (entry === undefined) return
    pending.delete(message.id)
    clearTimeout(entry.timer)
    entry.signal?.removeEventListener('abort', entry.abort)
    if (message.error !== undefined && message.error !== null) {
      const error = new Error(`${label}: ${String(message.error.message ?? 'request failed')}`)
      error.code = message.error.code
      entry.reject(error)
      return
    }
    entry.resolve(message.result)
  }

  input.setEncoding('utf8')
  input.on('data', (chunk) => {
    buffer += chunk
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line === '') continue
      try {
        dispatch(JSON.parse(line))
      } catch {
        // A log line or a truncated frame; product traffic stays JSON.
      }
    }
  })
  input.on('error', (error) => { failAll(error instanceof Error ? error : new Error(String(error))) })
  input.on('close', () => { failAll(new Error(`${label}: protocol stream closed`)) })
  output.on('error', (error) => { failAll(error instanceof Error ? error : new Error(String(error))) })

  return {
    /**
     * Send one request and wait for its response.
     * @param {string} method - JSON-RPC method.
     * @param {unknown} params - method parameters.
     * @param {{ timeoutMs?: number, signal?: AbortSignal }} [options] - bounds and cancellation.
     * @returns {Promise<unknown>} the response result.
     */
    request(method, params, options = {}) {
      if (closed !== undefined) return Promise.reject(closed)
      const id = nextId++
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`${label}: ${method} timed out`))
        }, options.timeoutMs ?? 120_000)
        timer.unref?.()
        const entry = { resolve, reject, timer, signal: options.signal, abort: undefined }
        if (options.signal !== undefined) {
          entry.abort = () => {
            pending.delete(id)
            clearTimeout(timer)
            reject(new Error(`${label}: ${method} aborted`))
          }
          if (options.signal.aborted) {
            entry.abort()
            return
          }
          options.signal.addEventListener('abort', entry.abort, { once: true })
        }
        pending.set(id, entry)
        write({ jsonrpc: '2.0', id, method, params })
      })
    },
    /** Send one notification. */
    notify(method, params) {
      write({ jsonrpc: '2.0', method, params })
    },
    /** Close the connection and fail every waiting call. */
    close(error = new Error(`${label}: connection closed`)) {
      failAll(error)
    },
    get closed() {
      return closed !== undefined
    },
  }
}
