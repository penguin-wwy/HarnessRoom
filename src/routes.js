/**
 * The Host HTTP surface of the room: one root-absolute `/dsh-harness-room/api`
 * prefix serving the JSON routes the panel and local automation call.
 * The fence admits only this machine's own browser: a loopback socket and no
 * cross-site marker. Every refusal is a stable code plus one bounded sentence.
 * @module dsh-harness-room/routes
 */

import { UI_VERSION, memberView, snapshotView } from './room-view.js'

/** Root-absolute API prefix. */
export const API_PREFIX = '/dsh-harness-room/api'

/** Request-body byte cap. */
const BODY_LIMIT = 64 * 1024

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
}

/** Whether the request arrived over a loopback socket. */
function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/**
 * The route fence: refuse cross-site requests and non-loopback sockets.
 * @param {object} req - the incoming request.
 * @returns {boolean} whether the request may reach the API.
 */
function isTrusted(req) {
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

/** Write one JSON response. */
function write(res, status, body) {
  res.writeHead(status, JSON_HEADERS)
  res.end(JSON.stringify({ ...body, version: UI_VERSION }))
}

/** Write one refusal. */
function refuse(res, status, code, message) {
  write(res, status, { ok: false, code, error: message })
}

/**
 * Read one JSON request body.
 * @param {object} req - the incoming request.
 * @returns {Promise<object>} the parsed body.
 */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(new Error('request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text === '') {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('request body is not valid JSON'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Build the room API route.
 * @param {object} hub - the room hub.
 * @param {object} store - the room store.
 * @returns {object} one WebRoute registration.
 */
export function createRoomRoute(hub, store) {
  return {
    kind: 'prefix',
    path: API_PREFIX,
    auth: 'anonymous',
    async handler(req, res) {
      if (!isTrusted(req)) {
        refuse(res, 403, 'forbidden', 'this endpoint admins only the local browser same-origin')
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) || '/' : '/'
      try {
        if (req.method === 'GET' && route === '/state') {
          const roomId = url.searchParams.get('room') ?? undefined
          write(res, 200, { ok: true, ...snapshotView(hub.state(roomId)) })
          return
        }
        if (req.method === 'GET' && route === '/history') {
          const roomId = url.searchParams.get('room')
          if (roomId === null) {
            refuse(res, 400, 'invalid-request', 'room is required')
            return
          }
          const since = Number(url.searchParams.get('since') ?? '0')
          write(res, 200, { ok: true, messages: store.messages(roomId, Number.isFinite(since) ? since : 0) })
          return
        }
        if (req.method === 'GET' && route === '/events') {
          const roomId = url.searchParams.get('room')
          if (roomId === null || store.getRoom(roomId) === undefined) {
            refuse(res, 404, 'unknown-room', 'this room no longer exists')
            return
          }
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-store',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          })
          res.write('retry: 2000\n\n')
          const unsubscribe = hub.subscribe(roomId, (event) => {
            try {
              res.write(`data: ${JSON.stringify({ ...event, version: UI_VERSION, roomId })}\n\n`)
            } catch {
              unsubscribe()
            }
          })
          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n')
            } catch {
              // The connection is already gone; the close listener cleans up.
            }
          }, 15_000)
          heartbeat.unref?.()
          let closed = false
          const close = () => {
            if (closed) return
            closed = true
            clearInterval(heartbeat)
            unsubscribe()
          }
          req.on?.('close', close)
          res.on?.('close', close)
          return
        }
        if (req.method === 'POST') {
          const body = await readJson(req)
          if (route === '/room') {
            const room = store.createRoom({ name: body.name, policy: body.policy, cwd: body.cwd })
            write(res, 200, { ok: true, room })
            return
          }
          if (route === '/room/remove') {
            write(res, 200, { ok: true, removed: hub.removeRoom(body.room) })
            return
          }
          if (route === '/member') {
            if (store.getRoom(body.room) === undefined) {
              refuse(res, 404, 'unknown-room', 'this room no longer exists')
              return
            }
            const member = store.addMember(body.room, {
              name: body.name,
              handle: body.handle,
              role: body.role,
              brief: body.brief,
              kind: body.kind,
              cwd: body.cwd,
              preset: body.preset,
              provider: body.provider,
              model: body.model,
              permission: body.permission,
              command: body.command,
              home: body.home,
              transport: body.transport,
              timeoutMs: body.timeoutMs,
              env: body.env,
            })
            write(res, 200, { ok: true, member: memberView(member) })
            return
          }
          if (route === '/member/remove') {
            write(res, 200, { ok: true, removed: hub.removeMember(body.room, body.member) })
            return
          }
          if (route === '/say') {
            if (store.getRoom(body.room) === undefined) {
              refuse(res, 404, 'unknown-room', 'this room no longer exists')
              return
            }
            const message = hub.post({
              roomId: body.room,
              from: { kind: 'human', name: '我' },
              text: body.text,
            })
            write(res, 200, { ok: true, message })
            return
          }
        }
        refuse(res, 404, 'not-found', 'this endpoint does not exist')
      } catch (error) {
        refuse(res, 400, 'rejected', String(error?.message ?? error).slice(0, 300))
      }
    },
  }
}
