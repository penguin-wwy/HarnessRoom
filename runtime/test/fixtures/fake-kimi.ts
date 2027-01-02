import { createInterface } from 'node:readline'
import { appendFileSync, existsSync, readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const mini = process.argv[2] === 'mcode' || /[/\\]mcode$/.test(process.argv[1]!)
let permissionMode = 'default'
let agyMode = 'default'
let model = 'mock/minimax'
const catalog = existsSync('catalog-options')
const agy = process.argv[2] === 'agy' || process.argv[1]?.endsWith('/agy')
if (agy) {
  const args = process.argv.slice(2)
  appendFileSync('agy-launches', JSON.stringify({ args, pid: process.pid }) + '\n')
  if (args.includes('--sandbox') && existsSync('unsupported-sandbox')) process.exit(2)
}
function agyModeConfig() {
  return existsSync('no-agy-mode') ? {} : { configOptions: [{
    id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: agyMode,
    options: ['default', 'accept-edits', 'auto', 'plan'].map(value => ({ value })),
  }] }
}
const effortKey = agy ? 'thought_level' : mini ? 'thinkingEffort' : 'thinking'
let effort = mini || agy ? 'low' : 'off'
function settings() {
  if (catalog) return { configOptions: [
    { id: 'model', currentValue: model, options: [{ group: 'private', options: [
      { value: 'mock/minimax', name: 'Workspace', token: 'PRIVATE' }, { value: 'alternate', name: 'Second' },
    ] }] },
    { id: 'permissionMode', category: 'thought_level', currentValue: permissionMode,
      options: ['default', 'auto', 'bypassPermissions'].map(value => ({ value })) },
    ...(model === 'alternate' ? [{ id: effortKey, currentValue: effort,
      options: (mini || agy ? ['low', 'max'] : ['off', 'on']).map(value => ({ value, name: value, description: 'PRIVATE' })) }] : []),
  ] }
  return { configOptions: [
    { id: 'model', currentValue: model }, { id: 'thinkingEffort', currentValue: 'high' },
    ...(existsSync('no-mode') ? [] : [{ id: 'permissionMode', currentValue: permissionMode,
      options: ['default', 'auto', 'bypassPermissions'].map(value => ({ value })) }]),
  ] }
}
const web = existsSync('web-test')
let sessionId: string = (web ? 'session_' : '') + randomUUID()
let changedSource: string | undefined
let stubborn = false
let approvalPrompt: number | undefined
let silentPrompt: number | undefined
let sequence: { prompt: number; count: number } | undefined
let checking: { id: number; results: string[] } | undefined
const lines = createInterface({ input: process.stdin })
const send = (frame: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n')
function chunk(text: string, session = sessionId) {
  send({ method: 'session/update', params: { sessionId: session,
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })
}

function requestRead(index: number) {
  const input = { Path: resolve('docs', 'guide.md') }
  const toolCall = { toolCallId: 'read-' + index, kind: 'read', name: 'read_file',
    rawInput: input, args: input, locations: [{ path: realpathSync(input.Path) }] }
  send({ id: 'permission-' + index, method: 'session/request_permission', params: { sessionId, toolCall,
    options: [{ kind: 'allow_once', optionId: 'once' }, { kind: 'reject_once', optionId: 'denied' }] } })
}

lines.on('line', raw => {
  const { method, params, id, result } = JSON.parse(raw)
  const reply = (result: object) => send({ id, result })
  const deny = () => send({ id, error: { code: -32001, message: 'PRIVATE_RPC @other' } })
  appendFileSync('trace', JSON.stringify({ method, params, id, result, pid: process.pid }) + '\n')
  if (checking && id >= 901 && id <= 904) {
    checking.results.push(result?.outcome?.optionId ?? result?.outcome?.outcome ?? 'missing')
    if (checking.results.length === 5) {
      chunk(checking.results.join(','))
      send({ id: checking.id, result: { stopReason: 'end_turn' } })
      checking = undefined
    }
    return
  }
  if (id === 'approval' && approvalPrompt !== undefined) {
    const action = result?.outcome?.optionId ?? result?.outcome?.outcome
    chunk(action === 'once' ? 'one grant' : 'declined')
    send({id:approvalPrompt,result:{stopReason:'end_turn'}})
    approvalPrompt = undefined
    return
  }
  if (sequence && id === 'permission-' + sequence.count) {
    const approved = result?.outcome?.optionId === 'once'
    send({ method: 'session/update', params: { sessionId, update: {
      sessionUpdate: 'tool_call_update', toolCallId: 'read-' + sequence.count, status: approved ? 'completed' : 'failed',
    } } })
    if (approved && ++sequence.count < 9) return requestRead(sequence.count)
    chunk(approved ? 'nine grants' : 'denied')
    send({ id: sequence.prompt, result: { stopReason: 'end_turn' } })
    sequence = undefined
    return
  }
  if (id === 'silent' && silentPrompt !== undefined) {
    send({ id: silentPrompt, result: { stopReason: 'end_turn' } })
    silentPrompt = undefined
    return
  }
  if (id === 800) return
  switch (method) {
    case 'initialize':
      reply({ protocolVersion: 1, agentCapabilities: { loadSession: true,
        ...(agy && !existsSync('no-fork') && { sessionCapabilities: { list: {}, fork: {}, close: {} } }),
        ...(web && { sessionCapabilities: { close: {} } }) },
        ...(web && { agentInfo: { name: 'Kimi Code CLI', version: existsSync('old-kimi') ? '2.1.1' : '2.10.1' } }) })
      return
    case 'session/list': {
      if (!agy) return void deny()
      if (!params.cursor) return void reply({ sessions: [], nextCursor: 'next' })
      const source = JSON.parse(readFileSync('source.json', 'utf8'))
      if (existsSync('change-during-fork') && source.sessionId === changedSource) source.updatedAt = '2026-12-01T00:00:00Z'
      reply({ sessions: [source] })
      return
    }
    case 'session/fork':
      if (!agy || params.sessionId !== JSON.parse(readFileSync('source.json', 'utf8')).sessionId) return void deny()
      changedSource = params.sessionId
      if (existsSync('same-id')) sessionId = params.sessionId
      reply({ sessionId })
      return
    case 'session/close':
      if (params.sessionId !== sessionId || existsSync('reject-close')) return void deny()
      reply({})
      return
    case 'session/new':
      if (existsSync('unauthenticated')) send({ id, error: { code: -32000, message: 'PRIVATE_AUTH' } })
      else if (mini || catalog) reply({ sessionId, ...settings() })
      else if (existsSync('report-model')) reply({ sessionId, configOptions: [
        { id: 'model', currentValue: 'native-model', meta: 'PRIVATE' },
        { id: 'thinking', currentValue: 'off' },
      ] })
      else if (agy) reply({ sessionId, ...agyModeConfig() })
      else reply({ sessionId })
      return
    case 'session/load':
      if (existsSync('reject-load')) return void deny()
      if (existsSync('wrong-loaded-id')) return void reply({ sessionId: 'foreign' })
      sessionId = params.sessionId
      chunk('replayed history')
      if (mini || catalog) reply(settings())
      else if (existsSync('report-model')) reply({ models: { currentModelId: 'resumed-model' },
        configOptions: [{ category: 'thought_level', currentValue: 'medium' }] })
      else if (agy) reply(agyModeConfig())
      else reply({})
      return
    case 'session/set_config_option':
      if (catalog && params.configId === effortKey && params.sessionId === sessionId) {
        effort = params.value
        reply(settings())
        return
      }
      if (agy && params.sessionId === sessionId && params.configId === 'mode') {
        if (existsSync('reject-agy-mode')) return void deny()
        agyMode = params.value
        reply(agyModeConfig())
        return
      }
      if (!mini || params.sessionId !== sessionId || params.configId !== 'permissionMode') return void deny()
      if (!existsSync('reject-mode')) permissionMode = params.value
      reply(settings())
      return
    case 'session/set_model':
      if (mini || catalog) model = params.modelId
      if (catalog && !mini) {
        reply({})
        setTimeout(() => send({ method: 'session/update', params: { sessionId, update: {
          sessionUpdate: 'config_option_update', ...settings(),
        } } }), 15)
        return
      }
      reply(mini ? settings() : {})
      return
    case 'session/prompt': {
      const command = params.prompt[0].text.split('\n').at(-1)
      if (command?.startsWith('{"members":') && command.includes('mock coordination')) {
        chunk('Scheduled.\n``')
        chunk('`decision\n{"action":"create_plan","plan":{"sequence":[{"agent":"a","prompt":"end_turn"},{"agent":"b","prompt":"end_turn"}]}}\n```')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (mini && command === 'settings') {
        chunk(model + ' ' + permissionMode)
        reply({ stopReason: 'end_turn' })
        break
      }
      if (agy && command === 'mode') {
        chunk(agyMode)
        reply({ stopReason: 'end_turn' })
        break
      }
      if (agy && command === 'linked-reads') {
        sequence = { prompt: id, count: 0 }
        requestRead(0)
        break
      }
      if (agy && command === 'empty-turn') {
        chunk('   ')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (agy && (command === 'approve-command' || command === 'approve-partial' || command === 'approve-search')) {
        approvalPrompt = id
        const rawInput = { CommandLine: 'scp docs/guide.md test-host:/docs/guide.md && ssh test-host ' +
          '"sha256sum /docs/guide.md" # ' + 'x'.repeat(540), WaitMsBeforeAsync: 5000, toolSummary: 'PRIVATE_SUMMARY' }
        const request = command === 'approve-search'
          ? { name: 'search_files', kind: 'search', rawInput: { Pattern: 'sample query' } }
          : { name: 'run_command', kind: 'execute', rawInput, args: rawInput }
        const toolCallId = 'tool-' + id
        send({ method: 'session/update', params: { sessionId, update: {
          sessionUpdate: 'tool_call', toolCallId, ...request, status: 'pending', title: 'PRIVATE_TITLE',
        } } })
        send({ id: 'approval', method: 'session/request_permission', params: { sessionId,
          toolCall: command === 'approve-partial' ? { toolCallId } : { toolCallId, ...request },
          options: [{ kind: 'allow_always', optionId: 'permanent' }, { kind: 'allow_once', optionId: 'once' },
            { kind: 'reject_once', optionId: 'denied' }] } })
        break
      }
      if (agy && (command === 'denied-tool' || command === 'denied-read')) {
        silentPrompt = id
        const read = command === 'denied-read'
        if (read) chunk('I will read the file.')
        const toolCall = read ? { kind: 'read', name: 'read_file', rawInput: { Path: 'guide.md' },
          locations: [{ path: 'guide.md' }] } : { kind: 'execute', name: 'run_command' }
        send({ id: 'silent', method: 'session/request_permission', params: { sessionId, toolCall,
          options: [{ kind: 'allow_once', optionId: 'once' }, { kind: 'reject_once', optionId: 'denied' }] } })
        break
      }
      if (command === 'approve-read') {
        approvalPrompt=id
        send({method:'session/update',params:{sessionId,update:{
          sessionUpdate:'tool_call',kind:'read',toolCallId:'mock-read',title:'PRIVATE_TITLE',
        }}})
        const frame={id:'approval',method:'session/request_permission',params:{sessionId,
          toolCall:{ toolCallId:'mock-read', title:'PRIVATE_TITLE', locations:[{path:'guide.md'}] },
          options:[{kind:'allow_always',optionId:'permanent'},{kind:'allow_once',optionId:'once'},
            {kind:'reject_once',optionId:'denied'}]}}
        send(frame)
        send(frame)
        break
      }
      if (command === 'check-profile') {
        const name = process.env.ROOM_TEST_NAME
        const isolated = (name === 'a' || name === 'b') &&
          process.env.KIMI_CODE_HOME?.endsWith('PRIVATE_HOME_' + name) &&
          (process.platform === 'win32' || process.argv0.endsWith('PRIVATE_EXECUTABLE') === (name === 'a')) &&
          process.env['ONLY_' + name] === 'PRIVATE_VALUE_' + name &&
          !process.env[name === 'a' ? 'ONLY_b' : 'ONLY_a'] &&
          !process.env.AGENT_ROOM_PRIVATE_KIMI_PROFILES
        checking = { id, results: [isolated ? name! : 'unexpected environment'] }
        for (const [index, kind] of ['read', 'edit', 'read', 'read'].entries()) {
          send({ id: 901 + index, method: 'session/request_permission', params: {
            sessionId: index === 2 ? 'foreign' : sessionId, toolCall: { kind },
            options: [{ kind: 'allow_always', optionId: 'persistent' },
              ...(index === 3 ? [] : [{ kind: 'allow_once', optionId: 'once' }])],
          } })
        }
        break
      }
      if (command === 'change-model') {
        for (const target of ['foreign', sessionId]) {
          send({ method: 'session/update', params: { sessionId: target, update: {
            sessionUpdate: 'config_option_update', configOptions: [
              { id: 'model', currentValue: target === sessionId ? 'routed' : 'PRIVATE' },
              { id: 'thinkingEffort', currentValue: 'high', token: 'PRIVATE' },
            ],
          } } })
        }
        chunk('selected')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (command === 'tree') {
        stubborn = true
        process.on('SIGTERM', () => {})
        const script = fileURLToPath(new URL('./stubborn-descendant.js', import.meta.url))
        spawn(process.execPath, [script], { stdio: 'ignore' })
        chunk('started')
        break
      }
      if (command === 'delegate') {
        chunk('Private notes.\n/delegate @codex ')
        chunk('verify the handoff')
        reply({ stopReason: 'end_turn' })
        break
      }
      if (command === 'fail') {
        process.stderr.write('PRIVATE_STDERR')
        deny()
        break
      }
      if (command === 'hang') {
        chunk('partial @other')
        break
      }
      if (command === 'die') {
        process.stdout.end()
        break
      }
      chunk('wrong session', 'other')
      send({ id: 800, method: 'session/request_permission', params: { sessionId,
        options: [{ kind: 'allow_once', optionId: 'grant' }] } })
      chunk('hello ')
      chunk('world')
      if (command === 'delayed') {
        setTimeout(() => reply({ stopReason: 'end_turn' }), 100)
        break
      }
      if (command === 'late') {
        reply({ stopReason: 'cancelled' })
        setTimeout(() => chunk('LATE @other'), 25)
        break
      }
      if (command === 'idle-close') {
        reply({stopReason: 'end_turn'})
        setTimeout(() => process.stdout.end(), 15)
        break
      }
      reply(command === 'missing' ? {} : { stopReason: command })
      break
    }
    default: if (id != null) reply({})
  }
})
lines.on('close', () => {
  if (stubborn) return
  if (!existsSync('ignore-eof')) process.exit(0)
  setTimeout(() => process.exit(0), 1800)
})
