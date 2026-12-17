import { randomUUID } from 'node:crypto'
import { responseInput } from '../contracts/interactions.js'
import type { createRuntime, PermissionValues, MemberControl, Message, RoomService } from '../index.js'

type Runtime = Pick<ReturnType<typeof createRuntime>, 'inspect'> & Partial<Pick<ReturnType<typeof createRuntime>, 'capacity'>>

const encode = (data: unknown) => JSON.stringify(data)

export function formatMessage(message: Message): string {
  const info = message.from.kind === 'member' ? message.from.modelInfo : undefined
  const label = info ? ' [' + [info.model, info.reasoningEffort, info.source === 'configured' ? 'unconfirmed' : '']
    .filter(Boolean).join(' · ') + ']' : ''
  return '#' + message.seq + ' ' + message.from.name + label + ' > ' + message.text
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
