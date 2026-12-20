import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { Writable, type Readable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { version, type ProcessNotice } from '../../contracts/ipc.js'
import { launchProfile } from './launch-profiles.js'

type ManagedProcess = { child: ChildProcess; stdin: Writable; stdout: Readable; close: () => Promise<void> }

function signalGroup(pid: number, signal: NodeJS.Signals | 0): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) throw new Error('Invalid process group')
  try {
    return process.kill(-pid, signal)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false
    throw error
  }
}

/** Only used with a detached child we started or a verified claim from that child's parent. */
export async function terminateGroup(pid: number): Promise<void> {
  try {
    await stopGroup(pid)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error
    // On macOS the last group member can be exiting when the owner is
    // lost. Never send another termination signal after a permission
    // error. Only an explicit ESRCH on a subsequent probe proves absence.
    for (let attempt = 0; attempt < 8; attempt++) {
      await wait(25)
      try {
        if (!signalGroup(pid, 0)) return
      } catch (probe) {
        if ((probe as NodeJS.ErrnoException).code !== 'EPERM') throw probe
      }
    }
    throw error
  }
}

async function stopGroup(pid: number): Promise<void> {
  if (!signalGroup(pid, 'SIGTERM')) return
  for (let i = 0; i < 10; i++) {
    await wait(50)
    if (!signalGroup(pid, 0)) return
  }
  if (!signalGroup(pid, 'SIGKILL')) return
  for (let i = 0; i < 20; i++) {
    await wait(25)
    if (!signalGroup(pid, 0)) return
  }
  throw new Error('Dedicated process group is still present')
}

// Keep the gate separate from protocol stdin. No executable, argument or
// room value is interpolated into the script. EOF before a grant fails closed.
const gateScript = 'IFS= read -r gate <&3 && [ "$gate" = start ] || exit 1; exec 3<&-; exec "$@"'

/** Worker-side ownership. Each dedicated backend has its own POSIX process group. */
export class ProcessManager {
  private readonly pending = new Map<string, (allowed: boolean) => void>()
  private readonly children = new Set<ManagedProcess>()
  private readonly generation: string
  private readonly publish: (event: ProcessNotice) => void
  private stopped = false

  constructor(generation: string, publish: (event: ProcessNotice) => void) {
    this.generation = generation
    this.publish = publish
  }

  grant(leaseId: string, allowed: boolean): void {
    this.pending.get(leaseId)?.(allowed)
  }

  launch(executable: string, args: string[], cwd: string, profileRef?: string,
    overrides?: Readonly<Record<string, string>>): ManagedProcess {
    if (this.stopped) throw new Error('Process manager stopped')
    const { command = executable, env } = launchProfile(profileRef)
    if (overrides) Object.assign(env, overrides)
    const posix = process.platform !== 'win32'
    const child = posix
      ? spawn('/bin/sh', ['-c', gateScript, 'agent-room', command, ...args],
          { cwd, env, stdio: ['pipe', 'pipe', 'ignore', 'pipe'], detached: true })
      : spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] })
    const pid = child.pid
    const { stdin, stdout } = child
    if (!stdin || !stdout) throw new Error('Missing protocol pipes')
    const lease = { version, serverGeneration: this.generation, leaseId: randomUUID() } as const
    const exited = new Promise<void>(resolve => {
      child.once('error', () => resolve())
      child.once('exit', () => resolve())
    })
    if (posix && pid) {
      const gate = child.stdio[3]
      if (!(gate instanceof Writable)) throw new Error('Missing ownership gate')
      gate.on('error', () => gate.destroy())
      const timer = setTimeout(() => this.grant(lease.leaseId, false), 5000)
      this.pending.set(lease.leaseId, allowed => {
        this.pending.delete(lease.leaseId)
        clearTimeout(timer)
        if (allowed && !this.stopped) gate.end('start\n')
        else gate.destroy()
      })
      this.publish({ ...lease, type: 'process.claim', pid })
    }

    const stop = async (): Promise<void> => {
      this.grant(lease.leaseId, false)
      stdin.end()
      await Promise.race([exited, wait(200, undefined, { ref: false })])
      if (!pid) return
      if (posix) {
        // Descendants can outlive the leader. Confirm group exit before
        // releasing the host's fallback ownership record.
        await terminateGroup(pid)
        this.publish({ ...lease, type: 'process.release' })
      } else if (child.exitCode === null && child.signalCode === null) {
        const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
        killer.on('error', () => child.kill())
        await Promise.race([exited, wait(1000)])
        if (child.exitCode === null && child.signalCode === null) throw new Error('Process did not exit')
      }
    }
    let closing: Promise<void> | undefined
    const owned: ManagedProcess = {
      child, stdin, stdout, close: () => closing ??= stop().finally(() => this.children.delete(owned)),
    }
    this.children.add(owned)
    return owned
  }

  async dispose(): Promise<void> {
    this.stopped = true
    await Promise.allSettled([...this.children].map(owned => owned.close()))
  }
}
