/** Offline plugin instance with the real Runtime and a local HTTP/SSE test client. */
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RoomEvent } from '../../contracts/room-ui/v2.js'
import { API_PREFIX } from '../../src/integrations/dsh/http.js'
import { assembleRoomPlugin } from '../../src/integrations/dsh/plugin.js'
import { fakeContext, owner, workerEntry } from './fakes.js'

export async function mountHost(t: { after(fn: () => void): void }, shareKimiWithWeb?: boolean, replyText?: (input: string) => string) {
  const dir = mkdtempSync(join(tmpdir(), 'room-panel-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = fakeContext({ replyText })
  const plugin = assembleRoomPlugin({ ctx: fake.ctx, config: { dataDir: dir, identityRef: 'offline', shareKimiWithWeb }, entry: workerEntry })
  t.after(() => plugin.dispose())
  await plugin.runtime.ready
  return { dir, fake, plugin, request: clientFor(fake) }
}

export function clientFor(fake: ReturnType<typeof fakeContext>) {
  return async (method: string, path: string, body?: unknown, remote = '127.0.0.1', peer: unknown = owner()) => {
    const headers = { host: 'room.test', origin: 'http://room.test' }
    const req = Object.assign(new EventEmitter(), { url: API_PREFIX + path, method, headers, socket: { remoteAddress: remote } })
    let status = 0
    let payload: Record<string, unknown> | undefined
    const events: RoomEvent[] = []
    const hints: string[] = []
    const res = Object.assign(new EventEmitter(), {
      writeHead(value: number) { status = value },
      end(text?: string) { if (text !== undefined) payload = JSON.parse(text) as Record<string, unknown> },
      write(chunk: string) {
        if (chunk.startsWith('event: ')) hints.push(chunk)
        if (chunk.startsWith('data: ')) events.push(JSON.parse(chunk.slice(6)) as RoomEvent)
        return true
      },
    })
    const done = fake.routes[0]!.handler(req, res, peer)
    if (body !== undefined) {
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
    }
    await done
    return { status, payload: payload ?? {}, events, hints, close: () => req.emit('close') }
  }
}
