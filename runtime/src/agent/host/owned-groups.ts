import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { terminateGroup } from '../transport/process-manager.js'

const inspect = promisify(execFile)

/** Only accept direct, detached children of this particular dedicated worker.
 * A PID from room input, a daemon or a backend protocol is never a claim. */
export class OwnedGroups {
  private readonly leases = new Map<string, number>()
  private readonly pending = new Set<string>()
  private closed = false

  get size(): number { return this.leases.size }

  async claim(worker: number, leaseId: string, pid: number): Promise<boolean> {
    if (this.closed || process.platform === 'win32' || pid <= 1 || pid === worker || pid === process.pid) return false
    if (this.pending.has(leaseId) || this.leases.has(leaseId)) return false
    this.pending.add(leaseId)
    try {
      const { stdout } = await inspect('/bin/ps', ['-o', 'ppid=,pgid=', '-p', String(pid)],
        { timeout: 2500, maxBuffer: 1024 })
      const [parent, group] = stdout.trim().split(/\s+/).map(Number)
      if (parent !== worker || group !== pid || this.closed || !this.pending.has(leaseId)) return false
      this.leases.set(leaseId, pid)
      return true
    } catch {
      return false
    } finally {
      this.pending.delete(leaseId)
    }
  }

  release(id: string): void {
    this.pending.delete(id)
    this.leases.delete(id)
  }

  async reap(): Promise<void> {
    this.closed = true
    const results = await Promise.allSettled([...this.leases].map(async ([id, pid]) => {
      await terminateGroup(pid)
      this.release(id)
    }))
    if (results.some(result => result.status === 'rejected')) throw new Error('Worker cleanup unconfirmed')
  }
}
