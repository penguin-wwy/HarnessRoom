import type { Wire } from './json-rpc.js'
import type { ProcessManager } from './process-manager.js'

/** One owned process per ACP member. Never attach to an external process here. */
export function stdio(processes: ProcessManager, executable: string, args: string[], cwd: string, profileRef?: string): Wire {
  const { child, stdin, stdout, close } = processes.launch(executable, args, cwd, profileRef)
  return {
    send(line) { stdin.write(line + '\n') },
    subscribe(receive, closed) {
      let buffer = ''
      child.once('error', closed)
      child.once('exit', closed)
      stdin.on('error', closed)
      stdout.on('error', closed)
      stdout.once('end', closed)
      stdout.once('close', closed)
      stdout.setEncoding('utf8')
      stdout.on('data', (chunk: string) => {
        buffer += chunk
        let newline
        while ((newline = buffer.indexOf('\n')) !== -1) {
          if (newline > 8_388_608) return closed()
          const line = buffer.slice(0, newline)
          buffer = buffer.slice(newline + 1)
          if (line.trim()) receive(line)
        }
        if (buffer.length > 8_388_608) closed()
      })
    },
    close,
  }
}
