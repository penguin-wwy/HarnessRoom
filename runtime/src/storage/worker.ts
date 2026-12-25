import { ArchiveQueries } from './queries.js'
import { parentPort } from 'node:worker_threads'
import { reconcile } from './recovery.js'
import { loadRooms, packRoom, writeRoom } from './commit.js'
import { directory, requireStorage, StorageError } from './files.js'
import { ImportError } from './preflight.js'
import { ensureLiveDirectory } from './guard.js'
import type { Sql } from './sql.js'
import type { StorageRequest, StorageReply } from './transport.js'

const port = parentPort!
let db: Sql | undefined
let reader: ArchiveQueries | undefined
let lease: { close(): void } | undefined

function close() {
  try { db?.close() } finally {
    db = undefined
    reader = undefined
    lease?.close()
    lease = undefined
  }
}

async function run(request: StorageRequest): Promise<unknown> {
  switch (request.method) {
    case 'snapshot': {
      requireStorage(!db && !lease)
      const { transfer } = await import('./backup.js')
      return transfer(request.input)
    }
    case 'support': {
      const { sqliteSupport } = await import('./sql.js')
      return sqliteSupport()
    }
    case 'readOnly': {
      requireStorage(!db && !lease)
      const { Sql } = await import('./sql.js').catch(() => { throw new StorageError('unsupported-sqlite') })
      const { selectedPath, verifyIdentity } = await import('./migration.js')
      const { path, current } = selectedPath(directory(request.input.directory))
      db = new Sql(path, 'read')
      verifyIdentity(db, current)
      reader = new ArchiveQueries(db)
      return
    }
    case 'archives':
      requireStorage(reader, 'storage-closed')
      return reader.archives(request.input.access, request.input.input)
    case 'timeline':
      requireStorage(reader, 'storage-closed')
      return reader.timeline(request.input.access, request.input.input)
    case 'migrate':
    case 'directory':
    case 'open': {
      requireStorage(!db && !lease)
      const { Sql, claim } = await import('./sql.js').catch(() => { throw new StorageError('unsupported-sqlite') })
      const { activate, confirmSelection, selectedPath, verifyIdentity } = await import('./migration.js')
      const root = directory(request.input.directory, request.method !== 'migrate')
      ensureLiveDirectory(root)
      lease = claim(root)
      if (request.method === 'migrate') {
        try { return activate(root, true) } finally { close() }
      }
      activate(root, false)
      const { path, current } = selectedPath(root)
      db = new Sql(path, 'open')
      verifyIdentity(db, current)
      db.integrity()
      confirmSelection(db)
      reconcile(db)
      const rooms = loadRooms(db)
      return request.method === 'directory' ? rooms.map(packRoom) : rooms
    }
    case 'reconcile': {
      requireStorage(db, 'storage-closed')
      reconcile(db, request.input)
      return loadRooms(db, request.input)[0]
    }
    case 'commit': {
      const writer = db
      requireStorage(writer, 'storage-closed')
      if (request.input.record.orchestration) await writer.enablePlans()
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
      if (request.method === 'open' || request.method === 'directory' || request.method === 'readOnly') close()
      reply = { id: request.id, ok: false, code: error instanceof StorageError ? error.code : error instanceof ImportError ? 'invalid-record' : 'storage-failed' }
    }
    port.postMessage(reply)
    if (request.method === 'close') port.close()
  })
})
