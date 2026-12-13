/** The seven room tools. Every call runs with the caller's identity through the room application. */
import { Refusal, resolveCaller, type Caller, type ExecutionLedger, type LegacyRooms, type RoomApplication, type ToolExec } from './application.js'
import type { V2Rooms } from './http.js'

interface Field {
  type: string
  required?: boolean
  description: string
  enum?: string[]
}

const MEMBER_FIELDS: Record<string, Field> = {
  room: { type: 'string', required: true, description: 'Room id from harness_room_create or harness_room_roster.' },
  name: { type: 'string', required: true, description: 'Member display name, such as Codex.' },
  handle: { type: 'string', description: 'Mention handle without @; defaults to the lower-cased name. Must be unique in the room; all is reserved.' },
  role: { type: 'string', description: 'Short role label the room shows, such as reviewer or implementer.' },
  brief: { type: 'string', description: 'Role card for the member session: its responsibilities and constraints. It is set once per conversation, not repeated each turn.' },
  kind: {
    type: 'string', required: true, enum: ['dsh', 'codex', 'kimi', 'mcode'],
    description: 'Backend: dsh opens a DSH agent session; the others run the local product.',
  },
  cwd: { type: 'string', description: 'Working directory for this member; defaults to the room directory.' },
  preset: { type: 'string', description: 'DSH agent preset id for kind=dsh. Defaults to standard.' },
  provider: { type: 'string', description: 'Model provider route for kind=dsh, paired with model.' },
  model: { type: 'string', description: 'Model override: provider/model for dsh, a model id for other members. Blank keeps the backend default.' },
  permission: {
    type: 'string',
    description: 'Backend-native permission value, passed through unchanged: ACP (kimi/mcode) allow, read-only or reject; Codex app-server approve-for-me, read-only, workspace-write or danger-full-access; mcode CLI smart, full or off.',
  },
  transport: {
    type: 'string', enum: ['cli', 'acp', 'app-server'],
    description: 'Backend transport. cli runs one process per turn; acp keeps a long-lived kimi/mcode ACP process; app-server keeps a long-lived Codex thread.',
  },
}

function schema(fields: Record<string, Field>): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, field] of Object.entries(fields)) {
    const { required: isRequired, ...rest } = field
    properties[key] = rest
    if (isRequired === true) required.push(key)
  }
  return { type: 'object', properties, required }
}

const OUTPUT = {
  schema: { type: 'object' },
  render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }],
}

export interface ToolIdentity {
  sessionMember(sessionId: string): { memberId: string; roomId: string } | undefined
  ledger: ExecutionLedger
}

export interface RoomTool {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: typeof OUTPUT
  execute(args: unknown, exec?: ToolExec): Promise<Record<string, unknown>>
}

export function createRoomTools(options: {
  app: RoomApplication
  identity: ToolIdentity
  logger?: { warn(...args: unknown[]): void }
}): RoomTool[] {
  const { app, identity, logger } = options
  const run = async (exec: ToolExec | undefined, handler: (caller: Caller) => unknown): Promise<Record<string, unknown>> => {
    // The identity comes from the host binding table; no argument can grant it.
    const caller = resolveCaller(exec, identity)
    try {
      return { ok: true, ...(await handler(caller)) as Record<string, unknown> }
    } catch (error) {
      if (error instanceof Refusal) return { ok: false, code: error.code, error: error.message }
      // A backend sentence never reaches the model; only its category is logged.
      logger?.warn('harness-room: tool call failed with code %s', typeof (error as { code?: unknown })?.code === 'string' ? (error as { code: string }).code : 'internal')
      return { ok: false, code: 'internal', error: 'the room could not process the request' }
    }
  }
  const args = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const tool = (name: string, description: string, parameters: Record<string, unknown>, handler: (caller: Caller, input: Record<string, unknown>, exec?: ToolExec) => unknown): RoomTool => ({
    name, description, parameters, output: OUTPUT,
    execute: (value, exec) => run(exec, caller => handler(caller, args(value), exec)),
  })
  return [
    tool('harness_room_create',
      'Create a room: one group-chat log whose members can be DSH sessions, Codex, Kimi Code or MiniMax Code. Only the room administrator may create rooms; rooms appear in the Squad rooms panel.',
      schema({
        name: { type: 'string', required: true, description: 'Room display name.' },
        cwd: { type: 'string', description: 'Default working directory for members; defaults to the Host process directory.' },
        policy: { type: 'string', enum: ['mention-only', 'broadcast'], description: 'Legacy v1 delivery policy. mention-only wakes only @-mentioned members; broadcast wakes every member for a human message.' },
      }),
      (caller, input) => app.createRoom(caller, input)),
    tool('harness_room_add_member',
      'Add one member to a room. Only the room administrator may add members; private process settings cannot be set through this tool.',
      schema(MEMBER_FIELDS),
      (caller, input) => app.addMember(caller, input)),
    tool('harness_room_remove_member',
      'Remove one member from a room by id, handle or unique name. Waiting work is cancelled and the history stays. Only the room administrator may remove members.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        member: { type: 'string', required: true, description: 'Member id, handle or unique display name in that room.' },
      }),
      (caller, input) => app.removeMember(caller, input)),
    tool('harness_room_roster',
      'List the members of one room the caller may read, with public settings only.',
      schema({ room: { type: 'string', required: true, description: 'Room id.' } }),
      (caller, input) => app.roster(caller, String(input.room ?? ''))),
    tool('harness_room_say',
      'Send one message to a room as the caller. A member speaks as itself, bound to its own reply tree; a tool never speaks for the user. Only addressed members are woken.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        text: { type: 'string', required: true, description: 'Message text; @handle addresses a member.' },
      }),
      (caller, input) => app.say(caller, input)),
    tool('harness_room_history',
      'Read the messages of one room the caller may see, after an optional sequence number. A member sees only its own visible fragments and no display labels.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', description: 'Exclusive lower bound; defaults to 0.' },
        limit: { type: 'number', description: 'Maximum number of messages, 1 to 200; defaults to 50.' },
      }),
      (caller, input) => app.history(caller, input)),
    tool('harness_room_wait',
      'Wait for the next message the caller may see in one room. Unrelated messages do not wake it; a timeout or an abort returns an empty list. Waiting never starts a model task.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', description: 'Exclusive lower bound; defaults to 0.' },
        timeoutMs: { type: 'number', description: 'How long to wait, up to 600000 ms; defaults to 300000.' },
      }),
      (caller, input, exec) => app.wait(caller, input, exec?.signal)),
  ]
}

/** The identity table the plugin builds from its own session bindings. */
export function storeIdentity(legacy: LegacyRooms, ledger: ExecutionLedger): ToolIdentity {
  return {
    sessionMember(sessionId) {
      for (const room of legacy.listRooms()) {
        const member = legacy.members(room.id).find(entry => entry.adapter.sessionId === sessionId)
        if (member !== undefined) return { memberId: member.id, roomId: room.id }
      }
      return undefined
    },
    ledger,
  }
}

export type { V2Rooms }
