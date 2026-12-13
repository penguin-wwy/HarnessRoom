#!/usr/bin/env node
import { createInterface, clearLine, cursorTo } from 'node:readline'
import { parseArgs, stripVTControlCharacters } from 'node:util'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRuntime, RoomService, type ContextMode, type RoomEvent } from '../index.js'
import { controlCommand } from './controls.js'

const help = `Agent Room · standalone
Usage: npm run dev:standalone -- [--context group|full|direct] [--cwd DIR]
Sending a message uses your existing Kimi and/or Codex account and may consume quota.
Use a trusted workspace. Server processes start lazily.

  @kimi@codex compare approaches     one question for both
  @kimi review @codex implement     two distinct groups
  @all introduce yourselves         address this room's roster
  /status   /servers   /sessions    inspect queues, worker health and member sessions
  /tasks [TASK-ID]                  list tasks or check live progress and past attempts
  /cancel @kimi | TASK-ID           cancel a running or queued task
  /retry TASK-ID                    explicitly retry a known failed or cancelled task
  /disconnect @kimi                 release the idle connection and pause its queue
  /reconnect @kimi                  reconnect and resume queued work
  /recover @kimi                    verify the interrupted conversation without resending
  /reset @kimi                      abandon the old binding and start a NEW conversation
  /context full|group|direct         begin a NEW empty room with fresh conversations
  /history   /help   /quit          show messages, help or stop (also Ctrl+C)
Plain lines without a recipient are rejected. EOF waits for runnable work.`

function context(value: string): ContextMode {
  if (value === 'full' || value === 'group' || value === 'direct') return value
  throw new Error('Use full, group or direct')
}

function safe(text: string) {
  return stripVTControlCharacters(text).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '')
}

async function main() {
  const { values } = parseArgs({ options: {
    help: { type: 'boolean', short: 'h' }, cwd: { type: 'string' }, context: { type: 'string' },
  } })
  if (values.help) { console.log(help); return }
  const cwd = resolve(process.env.INIT_CWD || process.cwd(), values.cwd ?? '.')
  if (!statSync(cwd).isDirectory()) throw new Error('Invalid directory')
  const initialMode = context(values.context ?? 'group')
  const runtime = createRuntime()
  const interactive = !!(process.stdin.isTTY && process.stdout.isTTY)
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: interactive })
  let exiting = false
  function print(text: string) {
    if (interactive && !exiting) {
      clearLine(process.stdout, 0)
      cursorTo(process.stdout, 0)
    }
    console.log(safe(text))
    if (interactive && !exiting) input.prompt(true)
  }
  function observe(event: RoomEvent) {
    if (event.type === 'message') {
      const message = event.message
      print('#' + message.seq + ' ' + message.from.name + ' > ' + message.text)
    }
    if (event.type === 'delivery') {
      const d = event.delivery
      const status = d.outcome ?? d.state
      print('[' + d.handle + '] ' + status + ' ' + d.id + (d.error ? ' · ' + d.error : '') +
        (d.partial ? ' · ' + d.partial : ''))
    }
    if (event.type === 'delta') print('[' + event.deliveryId.slice(0, 8) + '] Δ ' + event.text)
  }
  async function makeRoom(mode: ContextMode) {
    const room = new RoomService({
      name: 'standalone', cwd, mode, members: [
        { handle: 'kimi', kind: 'kimi', name: 'Kimi', role: 'Reviewer' },
        { handle: 'codex', kind: 'codex', name: 'Codex', role: 'Developer' },
      ],
    }, runtime.adapters)
    room.subscribe(room.id, observe)
    for (const member of (await room.getState(room.id)).members) {
      runtime.adapters.get(member.id).subscribe(event => {
        if (event.name === 'activity.changed') print('[' + member.handle + '] ' + event.activity)
      })
    }
    print('Room ' + room.id + ' · ' + mode + ' · @kimi @codex · ' + cwd)
    return room
  }
  let room = await makeRoom(initialMode)
  const quit = () => {
    exiting = true
    input.close()
    void room.dispose()
  }
  input.on('SIGINT', quit)
  process.on('SIGINT', quit)
  process.on('SIGTERM', quit)
  async function command(line: string) {
    if (!line) return
    if (!line.startsWith('/')) {
      await room.send(line)
      return
    }
    const [verb = '', arg = '', extra] = line.split(/\s+/)
    if (extra || (arg && ['/quit', '/help', '/status', '/servers', '/sessions', '/history'].includes(verb))) {
      throw new Error('Unexpected argument. Use /help')
    }
    switch (verb) {
      case '/quit': quit(); break
      case '/help': print(help); break
      case '/context': {
        const mode = context(arg)
        const state = await room.getState(room.id)
        if (state.deliveries.some(d => d.state === 'running' || d.state === 'accepted')) {
          print('Finish or cancel outstanding tasks before opening a fresh room')
          return
        }
        await room.dispose()
        if (!exiting) room = await makeRoom(mode)
        break
      }
      default: print(await controlCommand(room, runtime, verb, arg))
    }
  }

  try {
    if (interactive) print('Use /help for commands. Messages may use model quota.')
    for await (const line of input) {
      if (exiting) break
      try { await command(line.trim()) } catch (error) {
        if (!interactive) process.exitCode = 1
        print(error instanceof Error ? error.message : 'Command failed')
      }
      if (exiting) break
      if (interactive) input.prompt()
    }
    if (!exiting) {
      await room.waitForIdle()
      const state = await room.getState(room.id)
      if (state.deliveries.some(d => d.state === 'failed' || d.state === 'accepted')) process.exitCode = 1
    }
  } finally {
    exiting = true
    input.close()
    await room.dispose()
    await runtime.dispose()
    process.off('SIGINT', quit)
    process.off('SIGTERM', quit)
  }
}

main().catch(error => {
  console.error(safe(error instanceof Error ? error.message : 'Startup failed'))
  process.exitCode = 1
})
