/**
 * Model-facing tools over the same room hub the panel uses: create a room,
 * add or remove members, post a message, read the roster and history, and
 * wait for replies. Each returns bounded JSON; a refusal is a value.
 * @module dsh-harness-room/tools
 */

/** Render one JSON tool result. */
function render(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

/** Output schema shared by every room tool. */
const OUTPUT = { schema: { type: 'object' }, render }

/** One parameter description for a room member definition. */
const MEMBER_FIELDS = {
  room: { type: 'string', required: true, description: 'Room id from harness_room_create or harness_room_roster.' },
  name: { type: 'string', required: true, description: 'Member display name, such as Codex.' },
  handle: { type: 'string', description: 'Mention handle without @; defaults to the lower-cased name. Must be unique in the room.' },
  role: { type: 'string', description: 'Short role label the room shows, such as reviewer or implementer.' },
  brief: { type: 'string', description: 'Role card delivered to this member with every turn: its responsibilities and constraints.' },
  kind: {
    type: 'string',
    required: true,
    enum: ['dsh', 'codex', 'kimi', 'mcode'],
    description: 'Backend: dsh opens a DSH agent session; the others run the local CLI for that product.',
  },
  cwd: { type: 'string', description: 'Working directory for this member; defaults to the room directory.' },
  preset: { type: 'string', description: 'DSH agent preset id for kind=dsh. Defaults to standard.' },
  provider: { type: 'string', description: 'Model provider route for kind=dsh, paired with model.' },
  model: { type: 'string', description: 'Model override: provider/model for dsh, a model id for CLI members.' },
  permission: {
    type: 'string',
    description: 'Backend permission mode. ACP (kimi/mcode): allow, read-only or reject; unset denies tool requests. Codex app-server: approve-for-me lets Codex answer its own approval requests, otherwise requests are declined; read-only, workspace-write and danger-full-access select the sandbox. Codex CLI has no approval channel and uses the sandbox only. mcode CLI: smart, full or off. kimi CLI ignores it.',
  },
  command: { type: 'string', description: 'Executable override for a CLI member, such as an absolute path.' },
  home: { type: 'string', description: 'Isolated home for a CLI member: sets CODEX_HOME, KIMI_CODE_HOME or MINIMAX_DATA_DIR for that backend.' },
  transport: {
    type: 'string',
    enum: ['cli', 'acp', 'app-server'],
    description: 'Backend transport. cli runs one process per turn (default); acp keeps a long-lived kimi/mcode ACP process; app-server keeps a long-lived Codex app-server thread.',
  },
  timeoutMs: { type: 'number', description: 'Per-turn timeout in milliseconds. Defaults to 300000.' },
}

/** Convert a parameter spec map into the JSON schema the registry expects. */
function schema(fields) {
  const properties = {}
  const required = []
  for (const [key, field] of Object.entries(fields)) {
    const { required: isRequired, ...rest } = field
    properties[key] = rest
    if (isRequired === true) required.push(key)
  }
  return { type: 'object', properties, required }
}

/**
 * Build the harness-room tool definitions.
 * @param {object} hub - the room hub.
 * @param {object} store - the room store.
 * @returns {object[]} tool definitions to register.
 */
export function createRoomTools(hub, store) {
  return [
    {
      name: 'harness_room_create',
      description: 'Create a room: one group-chat log whose members can be DSH sessions, Codex, Kimi Code or MiniMax Code. Rooms appear in the Squad rooms panel in the sidebar, where the user chats with any member and members @ each other.',
      parameters: schema({
        name: { type: 'string', required: true, description: 'Room display name.' },
        cwd: { type: 'string', description: 'Default working directory for members; defaults to the Host process directory.' },
        policy: { type: 'string', enum: ['mention-only', 'broadcast'], description: 'Delivery policy. mention-only wakes only @-mentioned members; broadcast wakes every member. Defaults to mention-only.' },
      }),
      output: OUTPUT,
      async execute(args) {
        const room = store.createRoom({ name: args.name, cwd: args.cwd, policy: args.policy })
        return { ok: true, room }
      },
    },
    {
      name: 'harness_room_add_member',
      description: 'Add one member to a room. A member is a role plus a backend: dsh opens a DSH agent session, and codex, kimi or mcode run that local CLI once per turn with the member room context. The member brief is delivered with every turn.',
      parameters: schema(MEMBER_FIELDS),
      output: OUTPUT,
      async execute(args) {
        const member = store.addMember(args.room, args)
        return { ok: true, member }
      },
    },
    {
      name: 'harness_room_remove_member',
      description: 'Remove one member from a room. Its past messages stay in the room log.',
      parameters: schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        member: { type: 'string', required: true, description: 'Member id, handle or display name.' },
      }),
      output: OUTPUT,
      async execute(args) {
        return { ok: true, removed: hub.removeMember(args.room, args.member) }
      },
    },
    {
      name: 'harness_room_roster',
      description: 'Read a room roster: every member with its handle, role, backend, status and last error.',
      parameters: schema({
        room: { type: 'string', required: true, description: 'Room id.' },
      }),
      output: OUTPUT,
      async execute(args) {
        const room = store.getRoom(args.room)
        if (room === undefined) return { ok: false, error: 'unknown room' }
        return { ok: true, room, members: store.members(args.room) }
      },
    },
    {
      name: 'harness_room_say',
      description: 'Post one message into a room as the user. Write @handles to wake those members; with mention-only routing an unmentioned message only stays in the log. Returns the message sequence for harness_room_wait.',
      parameters: schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        text: { type: 'string', required: true, description: 'Message text. @handle mentions select the members that run.' },
      }),
      output: OUTPUT,
      async execute(args) {
        const message = hub.post({ roomId: args.room, from: { kind: 'human', name: 'user' }, text: args.text })
        return { ok: true, message }
      },
    },
    {
      name: 'harness_room_history',
      description: 'Read room messages, optionally after a sequence number. Use this to inspect replies and member failures.',
      parameters: schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', description: 'Return only messages with a greater sequence. Defaults to 0.' },
        limit: { type: 'number', description: 'Maximum messages to return, newest last. Defaults to 50.' },
      }),
      output: OUTPUT,
      async execute(args) {
        const since = Number.isFinite(args.sinceSeq) ? args.sinceSeq : 0
        const limit = Number.isFinite(args.limit) && args.limit > 0 ? Math.min(args.limit, 200) : 50
        const messages = store.messages(args.room, since).slice(-limit)
        return { ok: true, messages }
      },
    },
    {
      name: 'harness_room_wait',
      description: 'Wait for new room messages after a sequence number: the way to read member replies after harness_room_say. Returns an empty list on timeout.',
      parameters: schema({
        room: { type: 'string', required: true, description: 'Room id.' },
        sinceSeq: { type: 'number', required: true, description: 'The last sequence already read.' },
        timeoutMs: { type: 'number', description: 'Wait bound in milliseconds, 1000-300000. Defaults to 60000.' },
      }),
      output: OUTPUT,
      async execute(args) {
        const messages = await hub.waitFor(args.room, args.sinceSeq, args.timeoutMs)
        return { ok: true, messages }
      },
    },
  ]
}
