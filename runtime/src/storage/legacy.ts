import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { ContextMode, MemberOptions } from '../contracts/room.js'
import type { RoomRecord } from '../contracts/storage.js'
import { validateRecord } from './records.js'
import { invalid } from '../room/segments.js'

const id = z.string().min(1).max(256)
const room = z.object({ id, name: z.string(), cwd: z.string(), createdAt: z.string(), nextSeq: z.int().positive() })
const member = z.object({
  id, roomId: id, handle: id, name: z.string(), role: z.string().default(''), brief: z.string().default(''),
  createdAt: z.string(), adapter: z.looseObject({
    kind: id, transport: id.optional(), cwd: z.string().optional(), model: id.optional(),
  }),
})
const state = z.object({
  rooms: z.record(id, z.unknown()), members: z.record(id, z.unknown()), messages: z.record(id, z.unknown()),
})
const message = z.object({
  id, seq: z.int().positive(), text: z.string(), createdAt: z.string(), hop: z.int().nonnegative().default(0),
  kind: z.enum(['chat', 'system']).default('chat'),
  from: z.object({ kind: z.enum(['member', 'human', 'system']), name: z.string().optional() }).passthrough(),
})

export interface LegacyImport {
  /** A trusted host must explicitly map any non-default route before migration. */
  mapMember?: (input: Readonly<z.infer<typeof member>>) => MemberOptions
  contextMode: ContextMode
}

function defaults(input: z.infer<typeof member>): MemberOptions {
  const { kind, transport, cwd, model, ...other } = input.adapter
  if (kind === 'dsh' && !transport &&
      Object.keys(other).every(key => ['sessionId', 'timeoutMs', 'preset', 'provider', 'permission'].includes(key))) {
    const field = (key: string) => typeof other[key] === 'string' ? other[key] : undefined
    return { kind, handle: input.handle, name: input.name, role: input.role, brief: input.brief, cwd, model,
      provider: field('provider'), preset: field('preset'), permission: field('permission') }
  }
  if (!((kind === 'kimi' && transport === 'acp') || (kind === 'codex' && transport === 'app-server')) ||
      Object.keys(other).some(key => !['sessionId', 'timeoutMs', 'preset'].includes(key))) {
    invalid('legacy-route-needs-mapping')
  }
  return { kind, handle: input.handle, name: input.name, role: input.role, brief: input.brief, cwd, model }
}

/** An explicit one-room copy. No private v1 binding or implicit broadcast policy is inherited. */
export function readLegacyRoom(directory: string, roomId: string, options: LegacyImport): RoomRecord {
  let parsed: z.infer<typeof state>
  try {
    parsed = state.parse(JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8')))
  } catch {
    invalid('invalid-legacy-store')
  }
  const selected = room.safeParse(parsed.rooms[roomId])
  const roster = member.array().safeParse(parsed.members[roomId] ?? [])
  const history = message.array().safeParse(parsed.messages[roomId] ?? [])
  if (!selected.success || selected.data.id !== roomId || !roster.success || !history.success) invalid('invalid-legacy-room')
  const nextSeq = Math.max(selected.data.nextSeq, (history.data.at(-1)?.seq ?? 0) + 1)
  return validateRecord({
    room: { ...selected.data, nextSeq, contextMode: options.contextMode },
    members: roster.data.map(m => {
      if (m.roomId !== roomId) invalid('invalid-legacy-member')
      const mapped = (options.mapMember ?? defaults)(m)
      if (mapped.kind !== m.adapter.kind) invalid('legacy-kind-mismatch')
      return { id: m.id, createdAt: m.createdAt, options: mapped, lastSeq: nextSeq - 1, paused: false }
    }),
    messages: history.data.map(item => ({
      ...item, legacy: true, segments: [], source: null,
      from: { ...item.from, name: item.from.name ?? item.from.kind },
    })),
    cursor: 0, queueLimit: 20,
  })
}
