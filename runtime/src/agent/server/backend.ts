import type { RemoteAgentSpec } from '../../contracts/agent.js'
import { RpcPeer, type Wire } from '../transport/json-rpc.js'
import type { ProcessManager } from '../transport/process-manager.js'
import { stdio } from '../transport/stdio.js'
import { agyFlags } from '../transport/agy.js'
import { unixWebSocket } from '../transport/unix-websocket.js'

export type Ownership = 'dedicated' | 'external'

/** A session only holds a lease. No daemon process handle crosses this boundary. */
export class BackendLease {
  readonly ownership: Ownership
  private readonly wire: Wire
  private rpc?: RpcPeer
  private invalid = false
  private closing?: Promise<void>

  constructor(ownership: Ownership, wire: Wire) {
    this.ownership = ownership
    this.wire = wire
  }

  /** The protocol driver chooses framing independently of backend ownership. */
  connect(includeVersion: boolean): RpcPeer {
    if (this.rpc || this.closed) throw new Error('Lease already used')
    this.rpc = new RpcPeer(this.wire, includeVersion)
    return this.rpc
  }

  get closed(): boolean { return this.invalid || !!this.closing || !!this.rpc?.closed }

  release(): Promise<void> { return this.closing ??= this.rpc?.close() ?? this.wire.close() }

  invalidate(): Promise<void> {
    this.invalid = true
    return this.release()
  }
}

export interface BackendProvider {
  readonly ownership: Ownership
  acquire(spec: RemoteAgentSpec, signal: AbortSignal): Promise<BackendLease>
}

/** Executable and arguments are selected only by the trusted worker entry point. */
export class DedicatedProvider implements BackendProvider {
  readonly ownership = 'dedicated'
  private readonly processes: ProcessManager
  private readonly command: string
  private readonly args: string[]

  constructor(processes: ProcessManager, command: string, args: string[]) {
    this.processes = processes
    this.command = command
    this.args = [...args]
  }

  async acquire(spec: RemoteAgentSpec, signal: AbortSignal): Promise<BackendLease> {
    signal.throwIfAborted()
    const args = this.command === 'agy' ? [...this.args, ...agyFlags(spec)] : this.args
    return new BackendLease(this.ownership, stdio(this.processes, this.command, args, spec.cwd, spec.profileRef))
  }
}

/** Closing the owned socket only detaches this client from an existing daemon. */
export class ExternalProvider implements BackendProvider {
  readonly ownership = 'external'
  private readonly path: string

  constructor(path: string) { this.path = path }

  async acquire(_spec: RemoteAgentSpec, signal: AbortSignal): Promise<BackendLease> {
    return new BackendLease(this.ownership, await unixWebSocket(this.path, signal))
  }
}
