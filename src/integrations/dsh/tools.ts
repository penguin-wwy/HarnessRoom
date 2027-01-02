/** The seven room tools. Every call runs with the caller's identity through the room application. */
import type { RoomApplication, ToolExec } from './application.js'
import type { Backend } from '../../../contracts/room-ui/v2.js'
import { refusal } from './errors.js'

interface Field {
  type: string
  required?: boolean
  description: string
  enum?: string[]
  properties?: Record<string, { type: 'integer'; minimum: number } | { type: 'string'; enum: string[] }>
  additionalProperties?: boolean
}

const MEMBER_FIELDS: Record<string, Field> = {
  room: { type: 'string', required: true, description: 'Room id from harness_room_create or harness_room_roster.' },
  name: { type: 'string', required: true, description: 'Member display name, such as Codex.' },
  handle: { type: 'string', description: 'Mention handle without @; defaults to the lower-cased name. Must be unique in the room; all is reserved.' },
  role: { type: 'string', description: 'Short role label the room shows, such as reviewer or implementer.' },
  brief: { type: 'string', description: 'Role card for the member session: its responsibilities and constraints. It is set once per conversation, not repeated each turn.' },
  cwd: { type: 'string', description: 'Working directory for this member; defaults to the room directory.' },
  preset: { type: 'string', description: 'DSH agent preset id for kind=dsh. Defaults to standard.' },
  provider: { type: 'string', description: 'Provider ID for DSH Native or Codex, paired with model.' },
  model: { type: 'string', description: 'Exact backend model ID. Blank keeps the backend default.' },
  reasoningEffort: { type: 'string', description: 'Optional native reasoning effort supported by that model and transport.' },
}

/** Derive the tool's choices from the same public catalog used by the panel. */
function memberFields(backends: readonly Backend[]): Record<string, Field> {
  const remote = backends.filter(row => row.transport !== undefined)
  const transports = remote.map(row => `${row.kind}/${row.transport}`)
  const permissions = remote.flatMap(row => row.permissionFields.filter(field => field.onCreate).slice(0, 1).map(field =>
    `${row.kind}/${row.transport} (${field.name}) = ${field.options.map(option => option.value).join(', ')}`))
  const agy = remote.filter(row => row.kind === 'agy').flatMap(row => row.permissionFields.filter(f => f.onCreate))
  const choices = (name: string) => [...new Set(agy.filter(f => f.name === name)
    .flatMap(f => f.options.flatMap(o => typeof o.value === 'string' ? [o.value] : [])))]
  return {
    ...MEMBER_FIELDS,
    kind: {
      type: 'string', required: true, enum: [...new Set(backends.map(row => row.kind))],
      description: 'Backend for the member. MiniMax Code uses mcode. Antigravity CLI uses agy.',
    },
    transport: {
      type: 'string', enum: [...new Set(remote.map(row => row.transport))],
      description: `Omit for DSH. Select a product/transport pair from ${transports.join(', ')}. CLI returns a final result only.`,
    },
    permission: {
      type: 'string',
      description: `Optional. Omit for unlisted routes. ${permissions.join('. ')}. Require explicit consent for this member before selecting danger-full-access or bypassPermissions. Codex full access removes sandbox restrictions. Antigravity bypassPermissions approves all tool requests.`,
    },
    ...(agy.length && { permissionValues: {
      type: 'object', additionalProperties: false,
      description: 'Antigravity only. Omit the top-level permission when using this object. mode selects native execution mode (default, accept-edits, auto, plan). terminalSandbox=enabled requests terminal restrictions. Set bypassPermissions only with explicit consent for this member.',
      properties: {
        permission: { type: 'string' as const, enum: choices('permission') },
        mode: { type: 'string' as const, enum: choices('mode') },
        terminalSandbox: { type: 'string' as const, enum: choices('terminalSandbox') },
      },
    } }),
  }
}

function schema(fields: Record<string, Field>): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const [key, field] of Object.entries(fields)) {
    const { required: isRequired, ...rest } = field
    properties[key] = rest
    if (isRequired === true) required.push(key)
  }
  return { type: 'object', properties, required, additionalProperties: false }
}

const OUTPUT = {
  schema: { type: 'object' },
  render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }],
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
  backends: readonly Backend[]
  logger?: { warn(...args: unknown[]): void }
}): RoomTool[] {
  const { app, logger } = options
  const run = async (exec: ToolExec | undefined, handler: (exec: ToolExec | undefined) => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    try {
      return { ok: true, ...await handler(exec) }
    } catch (error) {
      // A backend sentence never reaches the model; only its category is logged.
      const safe = refusal(error)
      if (safe.code === 'internal') logger?.warn('harness-room: unexpected tool failure')
      return { ok: false, code: safe.code, error: safe.message }
    }
  }
  const args = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const tool = (name: string, description: string, parameters: Record<string, unknown>,
    handler: (exec: ToolExec | undefined, input: Record<string, unknown>) => Promise<Record<string, unknown>>): RoomTool => ({
    name, description, parameters, output: OUTPUT,
    execute: (value, exec) => run(exec, caller => handler(caller, args(value))),
  })
  return [
    tool('harness_room_create',
      'Create a group chat for DSH, Codex, Kimi, MiniMax and Antigravity members. Only the room administrator may create rooms. Rooms appear in the Squad rooms panel.',
      schema({
        name: { type: 'string', required: true, description: 'Room display name.' },
        cwd: { type: 'string', description: 'Default working directory for members; defaults to the Host process directory.' },
        contextMode: { type: 'string', enum: ['full', 'group', 'direct'], description: 'Room context mode. Defaults to group.' },
        historyPolicy: {
          type: 'object', description: 'Full rooms only. Limit recent history by messages and/or visible characters. Omit for unlimited.',
          properties: { maxMessages: { type: 'integer', minimum: 1 }, maxCharacters: { type: 'integer', minimum: 1 } },
          additionalProperties: false,
        },
      }),
      (exec, input) => app.createRoom(exec, input)),
    tool('harness_room_add_member',
      'Add one member to a room. Only the room administrator may add members; private process settings cannot be set through this tool.',
      schema(memberFields(options.backends)),
      (exec, input) => app.addMember(exec, input)),
    tool('harness_room_remove_member',
      'Remove one member from a room by id, handle or unique name. Waiting work is cancelled and the history stays. Only the room administrator may remove members.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        member: { type: 'string', required: true, description: 'Member id, handle or unique display name in that room.' },
      }),
      (exec, input) => app.removeMember(exec, input)),
    tool('harness_room_roster',
      'List the members of one room the caller may read, with public settings only.',
      schema({ room: { type: 'string', required: true, description: 'Room id.' } }),
      (exec, input) => app.roster(exec, String(input.room ?? ''))),
    tool('harness_room_say',
      'Send as the caller. Members can delegate only during their active room turn. Do not use this tool for private chats or single-round requests, or repeat a tool delegation in the final reply.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        text: { type: 'string', required: true, description: 'Humans address @handle. Members must write /delegate @handle task on its own line for each assignment.' },
        singleRound: { type: 'boolean', description: 'Human senders only. Allow direct replies and block all further delegation for this message.' },
      }),
      (exec, input) => app.say(exec, input)),
    tool('harness_room_history',
      'Read the messages of one room the caller may see, after an optional sequence number. A member sees only its own visible fragments and no display labels.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', description: 'Exclusive lower bound; defaults to 0.' },
        limit: { type: 'number', description: 'Maximum number of messages, 1 to 200; defaults to 50.' },
      }),
      (exec, input) => app.history(exec, input)),
    tool('harness_room_wait',
      'Wait for the next message the caller may see in one room. Unrelated messages do not wake it; a timeout or an abort returns an empty list. Waiting never starts a model task.',
      schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', description: 'Exclusive lower bound; defaults to 0.' },
        timeoutMs: { type: 'number', description: 'How long to wait, up to 600000 ms; defaults to 300000.' },
      }),
      (exec, input) => app.wait(exec, input, exec?.signal)),
  ]
}
