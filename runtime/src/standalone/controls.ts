import { randomUUID } from 'node:crypto'
import { historyPolicy, type HistoryPolicy } from '../contracts/history-policy.js'
import { selection } from '../contracts/models.js'
import { responseInput } from '../contracts/interactions.js'
import { coordinatorConfig } from '../contracts/orchestration.js'
import { planSchema } from '../contracts/plan.js'
import { bindPlan, calls } from '../orchestration/engine.js'
import type { createRuntime, PermissionValues, MemberControl, Message, RoomService } from '../index.js'

type Runtime = Pick<ReturnType<typeof createRuntime>, 'inspect'> & Partial<Pick<ReturnType<typeof createRuntime>, 'capacity' | 'application'>>

const encode = (data: unknown) => JSON.stringify(data)

export function formatMessage(message: Message): string {
  const info = message.from.kind === 'member' || (message.coordinator && message.from.kind === 'system')
    ? message.from.modelInfo : undefined
  const label = info ? ' [' + [info.model, info.reasoningEffort, info.source === 'configured' ? 'unconfirmed' : '']
    .filter(Boolean).join(' · ') + ']' : ''
  return '#' + message.seq + ' ' + message.from.name + label + (message.singleRound ? ' [one round]' : '') + ' > ' + message.text
}

export function parseHistoryPolicy(arg: string): HistoryPolicy {
  const words = arg.trim().split(/\s+/)
  const [kind, ...numbers] = words
  const usage = 'Use unlimited, messages N, characters N or both N M with positive integers'
  if (!numbers.every(n => /^[1-9]\d*$/.test(n))) throw new Error(usage)
  if (kind === 'unlimited' && !numbers.length) return {}
  const [n, m] = numbers.map(Number)
  const choice = kind === 'messages' && numbers.length === 1 ? { maxMessages: n }
    : kind === 'characters' && numbers.length === 1 ? { maxCharacters: n }
    : kind === 'both' && numbers.length === 2 ? { maxMessages: n, maxCharacters: m } : null
  const result = historyPolicy.safeParse(choice)
  if (!result.success) throw new Error(usage)
  return result.data
}

/** Host commands never parse agent output, take session IDs or select a worker executable. */
export async function controlCommand(
  room: RoomService, runtime: Runtime, verb: string, arg: string,
): Promise<string> {
  const member = (address = arg) => {
    const handle = address.toLowerCase()
    const session = room.getSessions().find(s => '@' + s.handle === handle)
    if (!session) throw new Error('Expected a member handle such as @kimi')
    return session
  }
  switch (verb) {
    case '/plans':
      return encode((await room.getState(room.id)).orchestration ?? { enabled: false, available: false })
    case '/plan': {
      const input: unknown = JSON.parse(arg)
      const plan = planSchema.parse(input)
      const tree = bindPlan(plan, new Map(room.getSessions().map(m => [m.handle, m.memberId])), randomUUID)
      const recipients = [...new Set(calls(tree).map(c => '@' + c.agent))]
      return 'Plan ' + await room.submitPlan(recipients.join(' ') + ' Manual plan', plan)
    }
    case '/ask':
    case '/answer': {
      if (!runtime.application) throw new Error('No room application')
      const questionId = verb === '/answer' ? arg.split(/\s+/)[0] : undefined
      const text = questionId ? arg.slice(questionId.length).trim() : arg
      const { message } = await runtime.application.askCoordinator({ kind: 'human', principalId: 'terminal' },
        { room: room.id, text, requestId: randomUUID(), questionId })
      return 'Request #' + message.seq
    }
    case '/coordinator':
    case '/plan-pause':
    case '/plan-resume':
    case '/plan-cancel':
    case '/coord-retry':
    case '/coord-approve':
    case '/coord-reject':
    case '/coord-abandon': {
      if (!runtime.application) throw new Error('No room application')
      const state = await room.getState(room.id)
      if (!state.orchestration) throw new Error('Orchestration unavailable for this room')
      if (verb === '/coordinator' && !arg) return encode({ status: state.orchestration.status, config: state.orchestration.config })
      const base = { room: room.id, streamId: state.streamId, expectedRevision: state.orchestration.revision, requestId: randomUUID() }
      const operation = verb === '/coordinator' ? arg === 'off' ? { action: 'disable' } :
        { action: 'configure', config: coordinatorConfig.parse(arg.startsWith('{') ? JSON.parse(arg) : { kind: arg }) }
        : verb.startsWith('/plan-') ? { action: verb.slice(6), planId: arg }
          : { action: verb.slice(7), coordinationId: arg }
      await runtime.application.orchestrate({ kind: 'human', principalId: 'terminal' }, { ...base, ...operation })
      return encode({ accepted: true, action: operation.action })
    }
    case '/continue': {
      const [handle,count,extra] = arg.split(/\s+/)
      if (!handle || extra || count && !/^[1-9]\d*$/.test(count)) throw new Error('Use /continue @member [N]')
      const {memberId} = member(handle)
      const state = await room.getState(room.id)
      const control = state.members.find(m=>m.id===memberId)?.control
      if (!control?.recovery?.canContinue) throw new Error('No verified queue to continue')
      const taskIds = control.recovery.taskIds.slice(0,count ? Number(count) : undefined)
      if (count && Number(count)!==taskIds.length) throw new Error('Queue changed')
      await room.continueQueue('terminal',{room:room.id,streamId:state.streamId,memberId,taskIds,
        expectedRevision:control.revision,requestId:randomUUID()})
      return 'Released ' + taskIds.length + ' queued tasks'
    }
    case '/requests':
    case '/respond': {
      const state = await room.getState(room.id)
      const cards = state.deliveries.flatMap(d => d.interactions ?? []).filter(c => c.state === 'pending')
      if (verb === '/requests') return encode(cards)
      const id = arg.split(/\s+/,1)[0]!
      const card = cards.find(c => c.interactionId === id)
      if (!card) throw new Error('interaction-expired')
      const value = arg.slice(id.length).trim()
      let fields: object
      if (card.kind === 'input') {
        try { fields = { answers: JSON.parse(value) } } catch { throw new Error('Expected a JSON answer list') }
      } else fields = { decision: value }
      const input = responseInput.safeParse({ room: room.id, streamId: state.streamId, requestId: randomUUID(),
        expectedRevision:card.revision, taskId:card.taskId, executionId:card.executionId,
        memberId:card.memberId, interactionId:id, kind:card.kind, ...fields })
      if (!input.success) throw new Error('invalid-request')
      return encode(await room.respond('terminal',input.data))
    }
    case '/cwd': {
      const { room: current } = await room.getState(room.id)
      if (!arg) return encode({ cwd: current.cwd })
      return encode(await room.setRoomCwd({ room: current.id, expectedCwd: current.cwd, cwd: arg }))
    }
    case '/history-limit': {
      const { room: current } = await room.getState(room.id)
      if (current.contextMode !== 'full') {
        if (arg) throw new Error('Only full rooms accept history limits')
        return encode({ historyPolicy: {} })
      }
      if (!arg) return encode({ historyPolicy: current.historyPolicy, historyRevision: current.historyRevision })
      return encode(await room.setHistoryPolicy({ room: current.id, expectedRevision: current.historyRevision!,
        historyPolicy: parseHistoryPolicy(arg) }))
    }
    case '/models':
    case '/model': {
      const [handle] = arg.split(/\s+/, 1)
      const { memberId } = member(handle)
      const target = (await room.getState(room.id)).members.find(row => row.id === memberId)
      const saved = target?.modelSettings
      if (!target || !saved || !runtime.application) throw new Error('unsupported-action')
      const caller = { kind: 'human', principalId: 'terminal' } as const
      const payload = arg.slice(handle!.length).trim()
      if (verb === '/model' && !payload) return encode(saved)
      const reset = verb === '/model' && payload === 'reset'
      let input: unknown = {}
      if (payload && !reset) {
        try { input = JSON.parse(payload) } catch { throw new Error('Expected model settings as JSON') }
      }
      const parsed = selection.safeParse(input)
      if (!parsed.success) throw new Error('invalid-request')
      const { provider, model, reasoningEffort } = parsed.data
      if (verb === '/models') {
        if (reasoningEffort) throw new Error('Use /models @member with an optional provider or model')
        const { kind, transport } = target.adapter
        return encode(await runtime.application.listModels(caller, {
          room: room.id, memberId, kind, transport, provider: provider ?? saved.provider,
          model: model ?? saved.model, ...((kind === 'kimi' || kind === 'mcode' || kind === 'agy') && { discover: true }),
        }))
      }
      const { settings } = await runtime.application.setModel(caller, {
        room: room.id, memberId, expectedRevision: saved.revision,
        provider: provider ?? (saved.providerLocked ? saved.provider : undefined), model, reasoningEffort,
      })
      return encode(settings)
    }
    case '/permissions': {
      const [address] = arg.split(/\s+/)
      const { memberId } = member(address)
      const settings = (await room.getState(room.id)).members.find(m => m.id === memberId)?.permissions
      if (!settings) throw new Error('unsupported-permission')
      const payload = arg.slice(address!.length).trim()
      if (!payload) return encode(settings)
      const target = { room: room.id, memberId, expectedRevision: settings.configRevision }
      if (payload === 'reset') return encode(await room.setPermissions({ ...target, action: 'reset' }))
      let values: PermissionValues
      try { values = JSON.parse(payload) as PermissionValues } catch { throw new Error('Expected permission JSON or reset') }
      return encode(await room.setPermissions({ ...target, action: 'set', values }))
    }
    case '/status':
      return encode({ room: room.id, capacity: runtime.capacity?.(), members: room.getSessions(), tasks: room.getTasks().length })
    case '/servers': return encode(await runtime.inspect())
    case '/sessions':
      return room.getSessions().map(s => '@' + s.handle + ' ' + s.status + (s.bound ? ' · bound' : '') +
        (s.kimiWebShared === undefined ? '' : s.kimiWebShared ? ' · Kimi Web shared' : ' · Kimi Web unconfirmed') +
        (s.paused ? ' · paused' : '') + (s.interruptedTaskId ? ' · recover or reset' : '') +
        ' · queued ' + s.queued + ' · pending ACKs ' + s.pendingAcks).join('\n')
    case '/tasks':
      return encode(arg ? await room.getTask(arg) : room.getTasks())
    case '/history':
      return (await room.getHistory(room.id)).messages.map(formatMessage).join('\n') || 'No messages'
    case '/cancel': {
      let task: string | undefined = arg
      if (arg.startsWith('@')) {
        const session = member()
        task = session.runningTaskId ?? room.getTasks().find(t =>
          t.handle === session.handle && (t.state === 'queued' || t.state === 'deferred'))?.taskId
      }
      return task && await room.cancel(task) ? 'Cancellation requested' : 'No matching task'
    }
    case '/retry':
      room.retry(arg)
      return 'Retry queued for ' + arg
    case '/disconnect':
    case '/reconnect':
    case '/recover':
    case '/reset': {
      const { memberId, handle, interruptedTaskId } = member()
      const action: MemberControl = verb === '/disconnect' ? 'disconnect' : verb === '/reconnect' ? 'reconnect'
        : verb === '/recover' ? 'recover' : 'reset'
      await room.control(memberId, action)
      if (action === 'recover') return '@' + handle + ' recovered. The interrupted task was not replayed.'
      if (action === 'reset') return '@' + handle + ' started a new conversation.' + (interruptedTaskId
        ? ' The previous turn may still run externally and remains ineligible for retry.' : '')
      return '@' + handle + (action === 'disconnect' ? ' disconnected. Queue paused.' : ' reconnected.')
    }
    default: throw new Error('Unknown command. Use /help')
  }
}
