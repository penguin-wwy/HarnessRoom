import { serverKey, type AgentKind, type ServerKey } from '../../contracts/agent.js'
import { ServerConnection } from '../transport/node-ipc.js'

interface Instance {
  connection: ServerConnection
  ready: Promise<ServerConnection>
}

export class Supervisor {
  private readonly instances = new Map<ServerKey, Instance>()
  private readonly workers = new Set<ServerConnection>()
  private readonly entry: URL
  private readonly controlMs: number
  private closed = false

  constructor(entry = new URL('../server/entry.js', import.meta.url), controlMs = 5000) {
    this.entry = entry
    this.controlMs = controlMs
  }

  acquire(kind: AgentKind): Promise<ServerConnection> {
    if (this.closed) return Promise.reject(new Error('Runtime closed'))
    const key = serverKey(kind)
    const existing = this.instances.get(key)
    if (existing?.connection.connected) return existing.ready

    const connection = new ServerConnection(this.entry, kind, this.controlMs)
    this.workers.add(connection)
    connection.child.once('exit', () => this.workers.delete(connection))
    connection.subscribe(event => {
      if (event) return
      if (this.instances.get(key)?.connection === connection) this.instances.delete(key)
      void connection.shutdown()
    })
    const ready = connection.call({ method: 'server.initialize', kind }).then(response => {
      if (response.status !== 'ready' || response.kind !== kind || response.pid !== connection.child.pid) {
        throw new Error('Invalid server handshake')
      }
      return connection
    }).catch(async error => {
      if (this.instances.get(key)?.connection === connection) this.instances.delete(key)
      await connection.shutdown()
      throw error
    })
    this.instances.set(key, { connection, ready })
    return ready
  }

  list() {
    return [...this.instances].map(([key, { connection }]) => ({
      key, pid: connection.child.pid, generation: connection.generation, connected: connection.connected,
    }))
  }

  async dispose(): Promise<void> {
    this.closed = true
    await Promise.all([...this.workers].map(worker => worker.shutdown()))
    this.instances.clear()
  }
}
