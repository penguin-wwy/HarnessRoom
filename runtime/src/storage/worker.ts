import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { parentPort } from 'node:worker_threads'
import { loadRooms, writeRoom } from './commit.js'
import { checkFile, databaseName, databasePath, directory, requireStorage, StorageError } from './files.js'
import type { Sql } from './sql.js'
import type { StorageRequest, StorageReply } from './transport.js'

const port = parentPort!
let db: Sql | undefined
let lease: { close(): void } | undefined

function close() {
  try { db?.close() } finally {
    db = undefined
    lease?.close()
    lease = undefined
  }
}

async function run(request: StorageRequest): Promise<unknown> {
  switch (request.method) {
    case 'open': {
      requireStorage(!db && !lease)
      const { Sql, claim } = await import('./sql.js').catch(() => { throw new StorageError('unsupported-sqlite') })
      const root = directory(request.input.directory, true)
      lease = claim(root)
      const fresh = !checkFile(join(root, databaseName))
      requireStorage(!fresh || !existsSync(join(root, 'runtime-v2.json')), 'migration-required')
      db = new Sql(databasePath(root, databaseName, fresh), fresh ? 'new' : 'open')
      db.integrity()
      return loadRooms(db)
    }
    case 'commit': {
      const writer = db
      requireStorage(writer, 'storage-closed')
      return writer.transaction(() => writeRoom(writer, request.input))
    }
    case 'close':
      close()
      return null
  }
}

// Open can yield while loading node:sqlite. A close during startup must still release the lease.
let tail = Promise.resolve()
port.on('message', (request: StorageRequest) => {
  tail = tail.then(async () => {
    let reply: StorageReply
    try {
      reply = { id: request.id, ok: true, value: await run(request) }
    } catch (error) {
      if (request.method === 'open') close()
      reply = { id: request.id, ok: false, code: error instanceof StorageError ? error.code : 'storage-failed' }
    }
    port.postMessage(reply)
    if (request.method === 'close') port.close()
  })
})
