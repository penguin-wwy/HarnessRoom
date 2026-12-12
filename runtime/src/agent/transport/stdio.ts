import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import type { Wire } from './json-rpc.js'

/** One owned process per ACP member. Never attach to an external process here. */
export function stdio(executable: string, args: string[], cwd: string): Wire {
  const group = process.platform !== 'win32'
  const child = spawn(executable, args, { cwd, stdio: 'pipe', detached: group })
  child.stderr.on('error', () => {})
  child.stderr.resume()
  const exited = new Promise<void>(resolve => {
    child.once('exit', () => resolve())
    child.once('error', () => resolve())
  })

  function signalTree(signal: NodeJS.Signals | 0): boolean {
    const pid = child.pid
    if (!pid || pid <= 1) return false
    try {
      if (group) return process.kill(-pid, signal)
      if (child.exitCode !== null || child.signalCode !== null) return false
      if (signal === 0) return true
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
      killer.on('error', () => child.kill())
      return true
    } catch {
      return false
    }
  }

  return {
    send(line) { child.stdin.write(line + '\n') },
    subscribe(receive, close) {
      let buffer = ''
      child.once('error', close)
      child.once('exit', close)
      child.stdin.on('error', close)
      child.stdout.on('error', close)
      child.stdout.once('end', close)
      child.stdout.once('close', close)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buffer += chunk
        let newline
        while ((newline = buffer.indexOf('\n')) !== -1) {
          if (newline > 8_388_608) return close()
          const line = buffer.slice(0, newline)
          buffer = buffer.slice(newline + 1)
          if (line.trim()) receive(line)
        }
        if (buffer.length > 8_388_608) close()
      })
    },
    async close() {
      child.stdin.end()
      await Promise.race([exited, wait(200, undefined, { ref: false })])
      if (!signalTree('SIGTERM')) return
      // The group may still exist after its leader exited.
      for (let i = 0; i < 10; i++) {
        await wait(50)
        if (!signalTree(0)) return
      }
      signalTree('SIGKILL')
      await Promise.race([exited, wait(300)])
    },
  }
}
