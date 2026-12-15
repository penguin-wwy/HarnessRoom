import { randomUUID } from 'node:crypto'
import { fork, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { version, mode as workerMode, incoming, outgoing, processGrant, type Command, type Notice, type Response } from '../../contracts/ipc.js'
import type { Mode, RemoteKind } from '../../contracts/agent.js'
import { AgentServer } from '../server/agent-server.js'
import type { SessionDriver } from '../server/session.js'
import { ProcessManager } from './process-manager.js'
import { OwnedGroups } from '../host/owned-groups.js'
import { workerEnvironment } from './launch-profiles.js'
import { workerRoute, type KimiProfiles } from '../../contracts/configuration.js'

/** The endpoint runs inside a forked child. Only a local, compiled entry point chooses drivers. */
export function serve(kind: RemoteKind, generation: string, build: (processes: ProcessManager, mode: Mode) => SessionDriver): void {
  if (!process.send) throw new Error('Node IPC required')
  const processes = new ProcessManager(generation, event => send(event))
  const mode = workerMode.parse(process.argv[4])
  workerRoute(kind, mode)
  const server = new AgentServer(kind, mode, generation, build(processes, mode), event => send(event))
  function send(message: unknown, shutdown = false): void {
    if (!process.connected) return
    process.send!(message, (error: Error | null) => {
      if ((error || shutdown) && process.connected) process.disconnect()
    })
  }
  process.once('disconnect', () => { void Promise.allSettled([server.dispose(), processes.dispose()]) })
  process.on('message', raw => {
    if (raw && typeof raw === 'object' && 'type' in raw && raw.type === 'process.grant') {
      const grant = processGrant.safeParse(raw)
      if (grant.success && grant.data.serverGeneration === generation) {
        processes.grant(grant.data.leaseId, grant.data.allowed)
      }
      return
    }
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
  private readonly groups = new OwnedGroups()

  constructor(entry: URL, kind: RemoteKind, mode: Mode, controlMs: number, profiles?: KimiProfiles) {
    this.controlMs = controlMs
    const route = workerRoute(kind, mode)
    this.child = fork(entry, [kind, this.generation, mode], {
      env: workerEnvironment(kind === 'kimi' && mode === 'persistent' ? profiles : undefined),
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
      if (frame.type === 'process.claim' || frame.type === 'process.release') {
        if (route.ownership !== 'dedicated' || !this.child.pid) return this.disconnect()
        if (frame.type === 'process.release') return this.groups.release(frame.leaseId)
        const { leaseId, pid } = frame
        void this.groups.claim(this.child.pid, leaseId, pid).then(allowed => {
          if (!this.connected) return
          const grant = { version, serverGeneration: this.generation, type: 'process.grant', leaseId, allowed }
          this.child.send(grant, error => { if (error) this.disconnect() })
        }).catch(() => this.disconnect())
      } else if (frame.type === 'response') {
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

  get ownedGroups(): number { return this.groups.size }
  get pendingControls(): number { return this.waiting.size }
  get subscribers(): number { return this.listeners.size }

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
    this.stopping ??= this.stop().finally(() => this.groups.reap())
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
