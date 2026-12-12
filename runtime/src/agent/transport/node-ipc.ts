import { randomUUID } from 'node:crypto'
import { fork, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { version, incoming, outgoing, type Command, type Notice, type Response } from '../../contracts/ipc.js'
import type { AgentKind } from '../../contracts/agent.js'
import { AgentServer } from '../server/agent-server.js'
import type { OpenSession } from '../server/session.js'

/** The endpoint runs inside a forked child. Only a local, compiled entry point chooses drivers. */
export function serve(kind: AgentKind, generation: string, open: OpenSession): void {
  if (!process.send) throw new Error('Node IPC required')
  const server = new AgentServer(kind, generation, open, event => send(event))
  function send(message: unknown, shutdown = false): void {
    if (!process.connected) return
    process.send!(message, (error: Error | null) => {
      if ((error || shutdown) && process.connected) process.disconnect()
    })
  }
  process.once('disconnect', () => { void server.dispose() })
  process.on('message', raw => {
    const parsed = incoming.safeParse(raw)
    if (!parsed.success || parsed.data.serverGeneration !== generation) return
    const { requestId, command } = parsed.data
    void server.handle(command).then(response => {
      send({ version, serverGeneration: generation, type: 'response', requestId, response },
        command.method === 'server.shutdown')
    })
  })
}

type Pending = { settle: (response: Response) => void; reject: (error: Error) => void }
type Listener = (event: Notice | null) => void

/** Control calls have bounded waits. No task deadline is attached to a subscription. */
export class ServerConnection {
  readonly generation = randomUUID()
  readonly child: ChildProcess
  private readonly waiting = new Map<string, Pending>()
  private readonly listeners = new Set<Listener>()
  private readonly controlMs: number
  private closed = false
  private stopping?: Promise<void>

  constructor(entry: URL, kind: AgentKind, controlMs: number) {
    this.controlMs = controlMs
    this.child = fork(entry, [kind, this.generation], {
      serialization: 'json', stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      execArgv: ['--unhandled-rejections=strict'],
    })
    this.child.on('message', raw => {
      if (this.closed) return
      const parsed = outgoing.safeParse(raw)
      if (!parsed.success) {
        this.disconnect()
        return
      }
      const frame = parsed.data
      if (frame.serverGeneration !== this.generation) return
      if (frame.type === 'response') {
        this.waiting.get(frame.requestId)?.settle(frame.response)
      } else {
        for (const listener of this.listeners) listener(frame)
      }
    })
    this.child.once('error', () => this.disconnect())
    this.child.once('exit', () => this.disconnect())
    this.child.once('disconnect', () => this.disconnect())
  }

  get connected(): boolean {
    return !this.closed && this.child.connected
  }

  subscribe(listener: Listener): () => void {
    if (!this.connected) throw new Error('Disconnected')
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private disconnect(): void {
    if (this.closed) return
    this.closed = true
    for (const pending of this.waiting.values()) pending.reject(new Error('Server disconnected'))
    for (const listener of this.listeners) listener(null)
    this.listeners.clear()
    if (this.child.connected) this.child.disconnect()
  }

  call(command: Command, timeout = this.controlMs): Promise<Response> {
    const requestId = randomUUID()
    const frame = incoming.parse({ version, type: 'request', serverGeneration: this.generation, requestId, command })
    return new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error('Server disconnected'))
      const cleanup = () => {
        clearTimeout(timer)
        this.waiting.delete(requestId)
      }
      const timer = setTimeout(() => {
        cleanup()
        reject(new Error('Control request timed out'))
      }, timeout)
      this.waiting.set(requestId, {
        settle(response) { cleanup(); resolve(response) },
        reject(error) { cleanup(); reject(error) },
      })
      try {
        this.child.send(frame, error => { if (error) this.disconnect() })
      } catch {
        this.disconnect()
      }
    })
  }

  shutdown(): Promise<void> {
    this.stopping ??= this.stop()
    return this.stopping
  }

  private async stop(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null || !this.child.pid) return
    const exited = once(this.child, 'exit').catch(() => {})
    const timer = setTimeout(() => this.child.kill('SIGKILL'), 3500)
    try {
      if (this.connected) await this.call({ method: 'server.shutdown' }, 2500).catch(() => {})
      this.disconnect()
      await exited
    } finally {
      clearTimeout(timer)
    }
  }
}
