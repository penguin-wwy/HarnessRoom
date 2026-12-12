import { connect } from 'node:net'
import { isAbsolute } from 'node:path'
import { WebSocket } from 'ws'
import { SessionError } from '../server/session.js'
import type { Wire } from './json-rpc.js'

/** Codex upgrades /rpc over a local Unix socket. Never start or own the daemon. */
export function unixWebSocket(path: string, signal: AbortSignal): Promise<Wire> {
  signal.throwIfAborted()
  if (!isAbsolute(path)) throw new SessionError('invalid_request')
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('ws://localhost/rpc', {
      createConnection: () => connect({ path }),
      handshakeTimeout: 5000,
      maxPayload: 16 * 1024 * 1024,
      perMessageDeflate: false,
    })
    let notifyClose: (() => void) | undefined
    const abort = () => {
      socket.terminate()
      reject(new SessionError('disposed'))
    }
    const close = () => {
      signal.removeEventListener('abort', abort)
      if (notifyClose) notifyClose()
      else reject(new SessionError('unavailable'))
    }
    signal.addEventListener('abort', abort, { once: true })
    socket.on('error', close)
    socket.once('close', close)
    socket.once('open', () => {
      signal.removeEventListener('abort', abort)
      resolve({
        send(payload) {
          if (socket.readyState !== WebSocket.OPEN) throw new SessionError('unavailable')
          socket.send(payload, error => { if (error) close() })
        },
        subscribe(receive, onClose) {
          notifyClose = onClose
          if (socket.readyState !== WebSocket.OPEN) return onClose()
          socket.on('message', data => receive(data.toString()))
        },
        async close() {
          if (socket.readyState === WebSocket.CLOSED) return
          await new Promise<void>(done => {
            const timer = setTimeout(() => { socket.terminate(); done() }, 500)
            socket.once('close', () => { clearTimeout(timer); done() })
            socket.close()
          })
        },
      })
    })
  })
}
