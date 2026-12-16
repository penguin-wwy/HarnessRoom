/** Controlled v2 hosts for panel tests: roster changes, refusals and held responses. */
import { planMessage } from '../../contracts/room-ui/segments.js'
import type {
  DeliveryV2, Member, MessageV2, RoomEventV2, RoomHostV2, SegmentInput, TaskAction, TaskControls,
} from '../../browser/src/types.js'

export interface ControlledV2 {
  host: RoomHostV2
  /** Every accepted or refused payload, in call order. */
  sent: Array<{ room: string; segments: SegmentInput[] }>
  snapshots(): number
  /** Replace the roster. The host then keeps its own log instead of the mock's. */
  replaceRoster(members: Member[]): void
  /** Reject the next and later says with this error until cleared. */
  failSay(error: Error | null): void
  /** Hold say responses until releaseSay() rejects them. */
  holdSay(): void
  releaseSay(error: Error): void
}

export function coded(code: string): Error {
  return Object.assign(new Error(code), { code })
}

type Mock = RoomHostV2 & { roomId: string }
type Listener = (event: RoomEventV2) => void

interface Own {
  members: Member[]
  messages: MessageV2[]
  deliveries: DeliveryV2[]
  cursor: number
  listeners: Set<Listener>
}

function validate(segments: SegmentInput[], members: readonly Member[]): void {
  const ids = new Set(members.map(member => member.id))
  // Validate the whole message first: a refusal adds no message and no task.
  for (const segment of segments) {
    if (!Array.isArray(segment.to) || segment.to.length === 0 || segment.text.trim() === '') throw coded('invalid-segment')
    if (segment.to.includes('all') && segment.to.length !== 1) throw coded('ambiguous-all')
    if (segment.to.some(id => id !== 'all' && !ids.has(id))) throw coded('unknown-recipient')
  }
}

export function controlled(mock: Mock): ControlledV2 {
  const sent: ControlledV2['sent'] = []
  let own: Own | null = null
  let failure: Error | null = null
  let holding = false
  let rejectHeld: ((reason: unknown) => void) | null = null
  let snapshots = 0

  const emit = (event: { type: 'message'; message: MessageV2 } | { type: 'delivery'; delivery: DeliveryV2 }): void => {
    if (own === null) return
    const full = { ...event, version: 2, roomId: mock.roomId, cursor: ++own.cursor } as RoomEventV2
    for (const listener of own.listeners) listener(structuredClone(full))
  }

  const ownSay = (input: { room: string; segments: SegmentInput[] }): { version: 2; ok: true; message: MessageV2 } => {
    if (own === null) throw new Error('no own room')
    const id = `own-${own.messages.length + 1}`
    const { segments, groups } = planMessage(input.segments, own.members, 'group', null, id)
    const message: MessageV2 = {
      id, seq: own.messages.length + 1, kind: 'chat', from: { kind: 'human', name: 'User' },
      text: segments.map(segment => segment.labels.join('') + ' ' + segment.text).join('\n'),
      segments, source: null, hop: 0, createdAt: new Date().toISOString(),
    }
    own.messages.push(message)
    emit({ type: 'message', message })
    for (const group of groups) {
      for (const member of own.members.filter(candidate => group.recipients.includes(candidate.id))) {
        const delivery: DeliveryV2 = {
          id: `own-task-${own.deliveries.length + 1}`, executionId: null, roomId: mock.roomId, messageId: id,
          seq: message.seq, groupId: group.groupId, segmentIds: group.segmentIds, returnAudienceIds: group.returnAudienceIds,
          memberId: member.id, handle: member.handle, name: member.name, role: member.role,
          state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null, replyMessageId: null,
        }
        own.deliveries.push(delivery)
        emit({ type: 'delivery', delivery })
      }
    }
    return { version: 2, ok: true, message: structuredClone(message) }
  }

  const host: RoomHostV2 = {
    async getState(room) {
      snapshots += 1
      if (own === null) return mock.getState(room)
      return {
        version: 2, ok: true, cursor: own.cursor,
        room: { id: mock.roomId, name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: own.messages.length + 1, createdAt: new Date(0).toISOString() },
        members: own.members.map(member => ({ ...member })),
        messages: structuredClone(own.messages),
        deliveries: structuredClone(own.deliveries),
      }
    },
    async getHistory(room, since = 0) {
      if (own === null) return mock.getHistory(room, since)
      return { version: 2, ok: true, messages: structuredClone(own.messages.filter(message => message.seq > since)) }
    },
    subscribe(room, onEvent, onConnection) {
      if (own === null) return mock.subscribe(room, onEvent, onConnection)
      own.listeners.add(onEvent)
      onConnection(true)
      return () => { own?.listeners.delete(onEvent) }
    },
    async say(input) {
      sent.push(structuredClone(input))
      const members = own === null ? (await mock.getState(input.room)).members : own.members
      validate(input.segments, members)
      if (failure !== null) throw failure
      if (holding) return await new Promise<never>((_resolve, reject) => { rejectHeld = reject })
      return own === null ? mock.say(input) : ownSay(input)
    },
  }
  return {
    host,
    sent,
    snapshots: () => snapshots,
    replaceRoster(members) {
      own = { members: members.map(member => ({ ...member })), messages: [], deliveries: [], cursor: 0, listeners: new Set() }
    },
    failSay(error) { failure = error },
    holdSay() { holding = true },
    releaseSay(error) {
      holding = false
      const reject = rejectHeld
      rejectHeld = null
      reject?.(error)
    },
  }
}

export type ScriptEvent =
  | { type: 'message'; message: MessageV2 }
  | { type: 'delivery'; delivery: DeliveryV2 }
  | { type: 'member'; member: Member }
  | { type: 'delta'; deliveryId: string; executionId: string; text: string }

export interface ScriptedV2 {
  host: RoomHostV2
  roomId: string
  members: Member[]
  messages: MessageV2[]
  deliveries: DeliveryV2[]
  sent: Array<{ room: string; segments: SegmentInput[] }>
  snapshots(): number
  /** Push one event with the next cursor. The host state follows, so a later snapshot agrees. */
  emit(event: ScriptEvent): void
}

function upsert<T extends { id: string }>(list: T[], item: T): void {
  const index = list.findIndex(entry => entry.id === item.id)
  if (index < 0) list.push(item)
  else list[index] = item
}

export function member(id: string, extra: Partial<Member> = {}): Member {
  return {
    control: { revision: 1, queued: 0, inProgress: null, interruptedTaskId: extra.lastError === 'interrupted' ? 'lost' : null,
      allowedActions: extra.lastError === 'interrupted' ? ['recover','reset'] : ['reset'] },
    id, roomId: 'room-1', handle: id, name: id, role: '', brief: '', status: 'idle', lastError: null,
    createdAt: new Date(0).toISOString(), adapter: { kind: 'kimi', transport: 'acp' }, ...extra,
  }
}

/** A v2 host whose events the test writes by hand, to control their order. */
export function scripted(): ScriptedV2 {
  const roomId = 'room-1'
  const members: Member[] = [
    member('m1', { handle: 'kimi', name: 'Kimi', role: '评审员' }),
    member('m2', { handle: 'codex', name: 'Codex', role: '开发者', adapter: { kind: 'codex', transport: 'app-server' } }),
    member('m3', { handle: 'tester', name: 'Tester', role: '测试员', adapter: { kind: 'dsh' } }),
  ]
  const messages: MessageV2[] = []
  const deliveries: DeliveryV2[] = []
  const listeners = new Set<Listener>()
  const sent: ScriptedV2['sent'] = []
  let cursor = 0
  let snapshots = 0
  const host: RoomHostV2 = {
    async getState(room) {
      if (room !== roomId) throw coded('unknown-room')
      snapshots += 1
      return {
        version: 2, ok: true, cursor, streamId: 's1', capabilities: { actions: ['cancel', 'retry', 'recover', 'reset'] },
        room: { id: roomId, name: 'Compiler', contextMode: 'group', cwd: '/example', nextSeq: messages.length + 1, createdAt: new Date(0).toISOString() },
        members: structuredClone(members), messages: structuredClone(messages), deliveries: structuredClone(deliveries),
      }
    },
    async getHistory(room, since = 0) {
      if (room !== roomId) throw coded('unknown-room')
      return { version: 2, ok: true, messages: structuredClone(messages.filter(message => message.seq > since)) }
    },
    subscribe(room, onEvent, onConnection) {
      if (room !== roomId) throw coded('unknown-room')
      listeners.add(onEvent)
      onConnection(true)
      return () => { listeners.delete(onEvent) }
    },
    async say(input) {
      // Tests emit the resulting events themselves.
      sent.push(structuredClone(input))
      throw coded('scripted')
    },
  }
  return {
    host, roomId, members, messages, deliveries, sent,
    snapshots: () => snapshots,
    emit(event) {
      const full = { ...event, version: 2, roomId, streamId: 's1', cursor: ++cursor } as RoomEventV2
      if (event.type === 'message') upsert(messages, event.message)
      else if (event.type === 'delivery') upsert(deliveries, event.delivery)
      else if (event.type === 'member') upsert(members, event.member)
      else {
        const delivery = deliveries.find(entry => entry.id === event.deliveryId)
        if (delivery !== undefined && delivery.state === 'running' && delivery.executionId === event.executionId) {
          delivery.partial = `${delivery.partial}${event.text}`.slice(-4000)
        }
      }
      for (const listener of listeners) listener(structuredClone(full))
    },
  }
}

export function delivery(id: string, extra: Partial<DeliveryV2> = {}): DeliveryV2 {
  return {
    control: { revision: 1, phase: extra.state === 'failed' ? 'failed' : extra.state === 'running' ? 'running' : 'queued',
      allowedActions: extra.error === 'interrupted' || extra.state === 'replied' ? []
        : extra.state === 'failed' || extra.state === 'cancelled' ? ['retry'] : ['cancel'] },
    id, roomId: 'room-1', messageId: 'msg-1', seq: 1, memberId: 'm1', handle: 'kimi', name: 'Kimi', role: '',
    groupId: 'msg-1-g1', segmentIds: ['msg-1-s1'], returnAudienceIds: ['m1'], executionId: null,
    state: 'accepted', partial: '', error: null, startedAt: null, completedAt: null, replyMessageId: null, ...extra,
  }
}

export function message(id: string, seq: number, extra: Partial<MessageV2> = {}): MessageV2 {
  return {
    id, seq, kind: 'chat', from: { kind: 'human', name: 'User' }, text: id, segments: [], source: null, hop: 0,
    createdAt: new Date(0).toISOString(), ...extra,
  }
}

export interface RecordingControls {
  controls: TaskControls
  calls: Array<{ action: TaskAction; input: unknown }>
  hold(): void
  release(error?: Error): void
}

/** Task controls that record calls and can hold a response open. */
export function recordingControls(allowed: readonly TaskAction[]): RecordingControls {
  const calls: RecordingControls['calls'] = []
  let held: { resolve(): void; reject(error: Error): void } | null = null
  const make = (action: TaskAction) => (input: unknown): Promise<void> => {
    calls.push({ action, input: structuredClone(input) })
    if (held === null) return Promise.resolve()
    return new Promise<void>((resolve, reject) => { held = { resolve, reject } })
  }
  const controls: TaskControls = { allowed: [...allowed] }
  for (const action of allowed) controls[action] = make(action)
  return {
    controls,
    calls,
    hold() { held = { resolve() {}, reject() {} } },
    release(error) {
      const gate = held
      held = null
      if (gate === null) return
      if (error === undefined) gate.resolve()
      else gate.reject(error)
    },
  }
}
