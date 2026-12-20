/** Kimi's one-use local Web process, exercised only in a temporary CLI fixture. */
import { createServer } from 'node:http'
import { appendFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const token = randomBytes(32).toString('base64url')
const record = (row: object) => appendFileSync('web-trace', JSON.stringify(row) + '\n')
record({ pid: process.pid, args: process.argv.slice(2), cronOff: process.env.KIMI_DISABLE_CRON === '1',
  telemetryOff: process.env.KIMI_DISABLE_TELEMETRY === '1', profile: process.env.KIMI_CODE_HOME?.endsWith('test-profile') })
const server = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  record({ method: req.method, path: req.url, authenticated: req.headers.authorization === 'Bearer ' + token, body })
  if (existsSync('hang-import')) return
  if (existsSync('redirect')) return void res.writeHead(307, { location: '/do-not-follow' }).end()
  const ok = !existsSync('busy')
  const id = existsSync('wrong-id') ? 'foreign' : body.ids[0]
  res.writeHead(200, { 'content-type': 'application/json' })
  if (existsSync('oversized')) return void res.end('x'.repeat(24_000))
  res.end(JSON.stringify({ code: existsSync('bad-envelope') ? 50001 : 0, data: {
    succeeded: Number(ok), failed: Number(!ok), results: [{ id, ok, ...(!ok && { error: { message: 'PRIVATE' } }) }],
  } }))
})
server.listen(0, '127.0.0.1', () => {
  const addr = server.address()
  if (!addr || typeof addr === 'string' || existsSync('hang-start')) return
  const origin = 'http://127.0.0.1:' + addr.port + (existsSync('bad-origin') ? '/other' : '')
  process.stdout.write(JSON.stringify({ origin, token }) + '\n')
})
