/** Deterministic directory and member administration for the offline panel. */
import { createMockRoomHostV2 } from './mock-v2.js'
import type { Member, MockInput, MockReply, PanelHost, Room, RoomHost, RoomRef } from './v2.js'

interface MockRoom {
  info: RoomRef
  members: Member[]
  feed: RoomHost & { advance(): boolean; release(id: string): void }
}

export function createMockPanelHost(options: {
  empty?: boolean
  reply?: (input: MockInput) => MockReply
} = {}): PanelHost & { advance(): boolean } {
  const rooms = new Map<string, MockRoom>()
  let nextRoom = 0
  let nextMember = 0
  const ok = <T extends object>(data: T) => ({ version: 2, ok: true, ...data } as const)
  const refuse = (code: string): never => { throw Object.assign(new Error(code), { code }) }
  const find = (id: string) => rooms.get(id) ?? refuse('unknown-room')
  const create = (name: string, mode: Room['contextMode'] = 'group', cwd = '/example') => {
    const id = 'room-' + ++nextRoom
    const members: Member[] = []
    const feed = createMockRoomHostV2({ roomId: id, name, mode, cwd, roster: members, reply: options.reply })
    rooms.set(id, { info: { id, name, protocol: 2, contextMode: mode }, members, feed })
    return id
  }
  const add = (input: Parameters<PanelHost['addMember']>[0]) => {
    const { room, kind, name, handle = name.toLowerCase(), role = '', brief = '', model, permission, provider, preset } = input
    const { members } = find(room)
    if (members.some(m => m.handle === handle)) refuse('invalid-handle')
    const backend = kind === 'dsh' ? { kind, provider, preset } as const
      : kind === 'codex' ? { kind, transport: 'app-server' } as const : { kind, transport: 'acp' } as const
    if (input.transport && input.transport !== backend.transport) refuse('unsupported-transport')
    const member: Member = { id: 'm' + ++nextMember, roomId: room, handle, role, brief, name,
      status: 'idle', lastError: null, createdAt: new Date(Date.UTC(2026, 0, 1) + nextMember).toISOString(),
      adapter: { ...backend, model, permission } }
    members.push(member)
    return structuredClone(member)
  }
  if (!options.empty) {
    const room = create('Compiler')
    add({ room, kind: 'kimi', name: 'Kimi', role: '评审员' })
    add({ room, kind: 'codex', name: 'Codex', role: '开发者' })
    add({ room, kind: 'dsh', name: 'Tester', role: '测试员' })
  }
  return {
    async listRooms() { return ok({ rooms: [...rooms.values()].reverse().map(r => ({ ...r.info })) }) },
    async createRoom(input) {
      const id = create(input.name, input.contextMode, input.cwd)
      return ok({ room: (await find(id).feed.getState(id)).room })
    },
    async archiveRoom({ room }) { return ok({ removed: rooms.delete(room) }) },
    async addMember(input) { return ok({ member: add(input) }) },
    async removeMember({ room, member }) {
      const { members, feed } = find(room)
      const index = members.findIndex(m => m.id === member)
      if (index < 0) refuse('unknown-member')
      members.splice(index, 1)
      feed.release(member)
      return ok({ removed: true })
    },
    async getState(id) { return find(id).feed.getState(id) },
    async getHistory(id, since) { return find(id).feed.getHistory(id, since) },
    async say(input) { return find(input.room).feed.say(input) },
    subscribe(id, event, connection) { return find(id).feed.subscribe(id, event, connection) },
    advance() { return [...rooms.values()].some(r => r.feed.advance()) },
  }
}
