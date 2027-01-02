#!/usr/bin/env node
import { createInterface, clearLine, cursorTo } from 'node:readline'
import { parseArgs, stripVTControlCharacters } from 'node:util'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { backupStorage, restoreStorage, verifyBackup, inspectEnvironment, openRuntime, openHistory, migrateStorage, preflightStorage, listRemoteBackends, resolveRemoteBackend, type MemberOptions, type ContextMode, type RoomEvent, type RoomService } from '../index.js'
import { controlCommand, formatMessage, parseHistoryPolicy } from './controls.js'
import type { OrchestrationView } from '../contracts/orchestration.js'

const help = `Agent Room · standalone
Usage: npm run dev:standalone -- [--context group|full|direct] [--cwd DIR]
       agent-room --data-dir DIR [--list | --room ROOM-ID]
       agent-room --data-dir DIR [--storage sqlite|json]   new directories default to SQLite
       agent-room --data-dir DIR --backup NEW-BACKUP       take a verified offline snapshot
       agent-room --verify-backup BACKUP                   check an existing snapshot
       agent-room --restore BACKUP --data-dir NEW-DIR      restore to an unused path
       agent-room --data-dir DIR --preflight    check existing V2 data without writing
       agent-room --data-dir DIR --archives
       agent-room --data-dir DIR --timeline ROOM [--root MESSAGE | --task TASK] [--messages]
       agent-room --data-dir DIR --migrate      import offline V2 data into SQLite
       agent-room --doctor                   check tools and the existing Codex daemon without starting a session
       agent-room --backends
       agent-room --member dev=codex:app-server --member qa=mcode:acp
Optional limits: --max-running N and --max-running-per-room N.
New full rooms accept --history-limit "messages N", "characters N", "both N M" or unlimited.
Use --questions HANDLE to enable input for a new Codex App Server member.
Use --share-kimi-with-web to list newly created Kimi ACP sessions in Kimi CLI and Web.
Repeat --member HANDLE=PRODUCT:TRANSPORT to replace the default roster.
Without --data-dir the room is temporary. A stored room resumes only by explicit ID.
Sending a message uses the selected backend accounts and may consume quota.
Use a trusted workspace. Server processes start lazily.

  @kimi@codex compare approaches     one question for both
  @kimi review @codex implement     two distinct groups
  @all introduce yourselves         address this room's roster
  /once @all introduce yourselves   only direct replies, no delegation
  Members can delegate with /delegate @handle task on a separate line.
  /status   /servers   /sessions    inspect queues, worker health and member sessions
  /models @HANDLE [JSON]           list models and effort levels (ACP opens a temporary session)
  /model @HANDLE [JSON|reset]       read or replace model settings for future tasks
  /permissions @HANDLE [JSON|reset] inspect or change native permission settings
    Codex danger-full-access removes sandbox restrictions. With never, commands can run without approval.
    Antigravity bypassPermissions automatically approves tool calls. mode accepts default, accept-edits, auto or plan. terminalSandbox accepts default or enabled.
  /continue @HANDLE [N]             resume the first N reviewed tasks (default all held)
  /requests                         list open approvals and questions
  /respond ID allow_once|deny|JSON  answer one request with a decision or answer list
  /tasks [TASK-ID]                  list tasks or check live progress and past attempts
  /coordinator [codex|kimi|mcode|agy|JSON|off]  read or set the private planner (group/full)
    Enabling sends room history from this point and plan state to the selected model.
    JSON planApproval can be auto, review (default) or strict.
  /ask TEXT   /answer QUESTION-ID TEXT     talk to the planner or answer a question
  /plans    /plan JSON              inspect the room or submit an explicit plan
  /plan-pause ID   /plan-resume ID   /plan-cancel ID
  /coord-retry ID  /coord-abandon ID       handle an unresolved decision
  /coord-approve ID  /coord-reject ID      decide a proposed plan or edit listed by /plans
  /cancel @kimi | TASK-ID           cancel a running or queued task
  /retry TASK-ID                    explicitly retry a known failed or cancelled task
  /disconnect @kimi                 release the idle connection and pause its queue
  /reconnect @kimi                  reconnect and resume queued work
  /recover @kimi                    verify the interrupted conversation without resending
  /reset @kimi                      abandon the old binding and start a NEW conversation
  /context full|group|direct         begin a NEW empty room with fresh conversations
  /cwd [ABSOLUTE PATH]              view or change the default directory for future members
  /history-limit [POLICY]           view or set full-room limits (same syntax as --history-limit)
  /history   /help   /quit          show messages, help or stop (also Ctrl+C)
Unaddressed lines require an enabled coordinator. EOF waits for runnable work.`

function context(value: string): ContextMode {
  if (value === 'full' || value === 'group' || value === 'direct') return value
  throw new Error('Use full, group or direct')
}

function safe(text: string) {
  return stripVTControlCharacters(text).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '')
}

function member(input: string): MemberOptions {
  const match = /^([a-z0-9][a-z0-9_-]{0,31})=([a-z]+):([a-z-]+)$/.exec(input)
  if (!match || match[1] === 'all') throw new Error('Use --member HANDLE=PRODUCT:TRANSPORT')
  const { kind, transport } = resolveRemoteBackend({ kind: match[2]!, transport: match[3]! })
  return { handle: match[1]!, kind, transport }
}

async function main() {
  const { values } = parseArgs({ options: {
    doctor: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, cwd: { type: 'string' }, context: { type: 'string' },
    'share-kimi-with-web': { type: 'boolean' },
    questions: { type: 'string', multiple: true }, 'history-limit': { type: 'string' },
    member: { type: 'string', multiple: true }, backends: { type: 'boolean' },
    'max-running': { type: 'string' }, 'max-running-per-room': { type: 'string' },
    archives: { type: 'boolean' }, timeline: { type: 'string' }, root: { type: 'string' }, task: { type: 'string' }, messages: { type: 'boolean' },
    backup: { type: 'string' }, 'verify-backup': { type: 'string' }, restore: { type: 'string' },
    storage: { type: 'string' }, preflight: { type: 'boolean' }, migrate: { type: 'boolean' }, 'data-dir': { type: 'string' }, room: { type: 'string' }, list: { type: 'boolean' },
  } })
  if (values.help) { console.log(help); return }
  if (values.doctor) {
    if (Object.keys(values).length !== 1) throw new Error('Use --doctor alone')
    console.log(JSON.stringify(await inspectEnvironment()))
    return
  }
  if (values.backup !== undefined || values.restore !== undefined || values['verify-backup'] !== undefined) {
    const keys = Object.keys(values)
    const dir = values['data-dir']
    const path = (name: string) => resolve(process.env.INIT_CWD || process.cwd(), name)
    if (values['verify-backup']?.trim() && keys.length === 1) {
      console.log(JSON.stringify(await verifyBackup(path(values['verify-backup']))))
    } else if (dir?.trim() && keys.length === 2 && values.backup?.trim()) {
      console.log(JSON.stringify(await backupStorage(path(dir), path(values.backup))))
    } else if (dir?.trim() && keys.length === 2 && values.restore?.trim()) {
      console.log(JSON.stringify(await restoreStorage(path(values.restore), path(dir))))
    } else throw new Error('Use --backup or --restore with --data-dir, or --verify-backup alone')
    return
  }
  if (values.archives || values.timeline !== undefined || values.root !== undefined || values.task !== undefined || values.messages) {
    const dir = values['data-dir']
    const allowed = values.archives ? ['data-dir', 'archives'] : ['data-dir', 'timeline', 'root', 'task', 'messages']
    if (!dir?.trim() || !values.archives && !values.timeline?.trim() || values.root && values.task ||
        Object.keys(values).some(key => !allowed.includes(key))) throw new Error('Use --archives or --timeline ROOM with --data-dir DIR')
    const reader = await openHistory(resolve(process.env.INIT_CWD || process.cwd(), dir),
      { kind: 'human', principalId: 'terminal', permissions: ['read', 'history'] })
    try {
      let page: string | undefined
      do {
        const data = values.archives ? await reader.listArchives({ page }) : await reader.getTimeline({
          room: values.timeline!, rootMessageId: values.root, taskId: values.task, page, view: values.messages ? 'messages' : 'events',
        })
        for (const row of 'rooms' in data ? data.rooms : data.items) console.log(safe(JSON.stringify(row)))
        page = data.next
      } while (page)
    } finally { await reader.close() }
    return
  }
  if (values.migrate) {
    const dir = values['data-dir']
    if (!dir?.trim() || Object.keys(values).some(key => !['migrate', 'data-dir'].includes(key))) {
      throw new Error('Use --migrate with --data-dir only')
    }
    console.log(JSON.stringify(await migrateStorage(resolve(process.env.INIT_CWD || process.cwd(), dir))))
    return
  }
  if (values.preflight) {
    if (Object.keys(values).some(key => !['preflight', 'data-dir'].includes(key))) {
      throw new Error('Use --preflight with --data-dir only')
    }
    const path = values['data-dir']
    const result = preflightStorage(path?.trim() ? resolve(process.env.INIT_CWD || process.cwd(), path) : '')
    console.log(JSON.stringify(result))
    if (!result.ok) process.exitCode = 1
    return
  }
  if (values.backends) { console.log(JSON.stringify(listRemoteBackends())); return }
  const members: MemberOptions[] = values.member?.map(member) ?? [
    { handle: 'kimi', kind: 'kimi', name: 'Kimi', role: 'Reviewer' },
    { handle: 'codex', kind: 'codex', name: 'Codex', role: 'Developer' },
  ]
  for (const handle of values.questions ?? []) {
    const target = members.find(row => row.handle === handle)
    if (target?.kind !== 'codex' || target.transport === 'cli') {
      throw new Error('Use --questions with a Codex App Server member handle')
    }
    target.interactions = { input: true }
  }
  const base = process.env.INIT_CWD || process.cwd()
  const cwd = resolve(base, values.cwd ?? '.')
  if (!statSync(cwd).isDirectory()) throw new Error('Invalid directory')
  const initialMode = context(values.context ?? 'group')
  const historyLimit = values['history-limit']
  if (historyLimit !== undefined && (initialMode !== 'full' || values.room !== undefined || values.list)) {
    throw new Error('Use --history-limit with --context full for a new room')
  }
  const initialPolicy = historyLimit === undefined ? undefined : parseHistoryPolicy(historyLimit)
  const directory = values['data-dir']
  if (directory !== undefined && !directory.trim()) throw new Error('Invalid data directory')
  if (values.room !== undefined || values.list) {
    if (values.member || values.questions) throw new Error('Only new rooms accept --member or --questions')
    if (!directory) throw new Error('Use --data-dir with --room or --list')
    if (values.room !== undefined && (!values.room || values.list)) throw new Error('Choose one room or --list')
    if (values.context !== undefined || values.cwd !== undefined) throw new Error('Only new rooms accept --context and --cwd')
  }
  const limit = (raw?: string) => raw === undefined ? undefined : /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN
  if (values.storage && !directory) throw new Error('Use --data-dir with --storage')
  if (values.storage !== undefined && values.storage !== 'json' && values.storage !== 'sqlite') {
    throw new Error('Use --storage sqlite or json')
  }
  const runtime = await openRuntime({ dataDir: directory ? resolve(base, directory) : undefined, storage: values.storage,
    shareKimiWithWeb: values['share-kimi-with-web'], scheduling: {
    maxRunning: limit(values['max-running']), maxRunningPerRoom: limit(values['max-running-per-room']),
  } })
  if (values.list) {
    try { console.log(safe(JSON.stringify(runtime.rooms.list()))) } finally { await runtime.dispose() }
    return
  }
  if (values.room && !runtime.rooms.protocolOf(values.room)) {
    await runtime.dispose()
    throw new Error('Unknown room')
  }
  const interactive = !!(process.stdin.isTTY && process.stdout.isTTY)
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: interactive })
  // Register the iterator before the first asynchronous room checkpoint. Piped lines and EOF can arrive immediately.
  const lines = input[Symbol.asyncIterator]()
  let exiting = false
  function print(text: string) {
    if (interactive && !exiting) {
      clearLine(process.stdout, 0)
      cursorTo(process.stdout, 0)
    }
    console.log(safe(text))
    if (interactive && !exiting) input.prompt(true)
  }
  const announced = new Set<string>()
  function announceReviews(view: OrchestrationView) {
    for (const turn of view.requests) {
      if (turn.state !== 'awaiting_approval' || !turn.review || announced.has(turn.id)) continue
      announced.add(turn.id)
      print('[plan] Approval required · ' + turn.review.issues.map(issue => issue.code).join(', ') +
        ' · /plans · /coord-approve ' + turn.id + ' · /coord-reject ' + turn.id)
    }
  }
  function observe(event: RoomEvent) {
    if (event.type === 'orchestration') announceReviews(event.orchestration)
    if (event.type === 'message') {
      print(formatMessage(event.message))
    }
    if (event.type === 'delivery') {
      const d = event.delivery
      for (const card of d.interactions ?? []) {
        if (card.state === 'pending') print('[' + d.handle + '] /requests · ' + card.kind + ' ' + card.interactionId)
      }
      const status = d.outcome ?? d.state
      print('[' + d.handle + '] ' + status + ' ' + d.id + (d.error ? ' · ' + d.error : '') +
        (d.historyTruncated ? ' · history limited' : '') + (d.partial ? ' · ' + d.partial : ''))
    }
    if (event.type === 'delta') print('[' + event.deliveryId.slice(0, 8) + '] Δ ' + event.text)
  }
  async function makeRoom(mode: ContextMode, id?: string, policy?: ReturnType<typeof parseHistoryPolicy>) {
    const room = id ? runtime.rooms.open(id) : runtime.rooms.create({
      name: 'standalone', cwd, mode, members, historyPolicy: policy,
    })
    room.subscribe(room.id, observe)
    const state = await room.getState(room.id)
    for (const member of state.members) {
      runtime.adapters.get(member.id).subscribe(event => {
        if (event.name === 'activity.changed') print('[' + member.handle + '] ' + event.activity)
      })
    }
    print('Room ' + room.id + ' · ' + state.room.contextMode + ' · ' +
      state.members.map(m => '@' + m.handle).join(' ') + ' · ' + state.room.cwd)
    if (state.orchestration) announceReviews(state.orchestration)
    return room
  }
  let room: RoomService
  try {
    room = await makeRoom(initialMode, values.room, initialPolicy)
  } catch (error) {
    input.close()
    await runtime.dispose()
    throw error
  }
  const quit = () => {
    exiting = true
    input.close()
    void runtime.rooms.close(room.id).catch(() => { process.exitCode = 1 })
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
    if (verb === '/once') {
      await room.send(line.slice(verb.length).trim(), { singleRound: true })
      return
    }
    if (['/cwd', '/history-limit', '/model', '/models', '/permissions', '/respond', '/continue',
      '/coordinator', '/ask', '/answer', '/plan'].includes(verb)) {
      print(await controlCommand(room, runtime, verb, line.slice(verb.length).trim()))
      return
    }
    if (extra || (arg && ['/quit', '/help', '/status', '/servers', '/sessions', '/history', '/requests'].includes(verb))) {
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
        await runtime.rooms.close(room.id)
        if (!exiting) room = await makeRoom(mode)
        break
      }
      default: print(await controlCommand(room, runtime, verb, arg))
    }
  }

  try {
    if (interactive) print('Use /help for commands. Messages may use model quota.')
    for await (const line of lines) {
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
    await runtime.dispose()
    process.off('SIGINT', quit)
    process.off('SIGTERM', quit)
  }
}

main().catch(error => {
  console.error(safe(error instanceof Error ? error.message : 'Startup failed'))
  process.exitCode = 1
})
