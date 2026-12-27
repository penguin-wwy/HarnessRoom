# Development and APIs

[dsh-harness-room](../README.md) · [中文说明](development.zh.md)

[Tools and panel API](#tools-and-panel-api) · [Development](#development)

## Tools and panel API

The panel and the seven `harness_room_*` tools use the same Runtime.

| Tool suffix | Operation |
| --- | --- |
| `create` | Create a room with an optional `contextMode` |
| `add_member`, `remove_member` | Manage members |
| `roster` | List public member information |
| `say` | Send addressed text as the current caller |
| `history`, `wait` | Read visible messages or wait for a new one |

Room management requires a trusted human caller. A member's tool messages
are bound to its active execution. Member calls to `harness_room_say` use
the same `/delegate @handle task` syntax. A human caller can set `singleRound: true` for one message. Archiving is available in the panel.
When adding members through a tool, use `kind` of `dsh`, `codex`, `kimi` or
`mcode`. Omit `transport` for DSH. Use `app-server` for persistent Codex,
`acp` for persistent Kimi or MiniMax, and `cli` for one-shot commands.

When the room advertises `capabilities.orchestration`, the panel can use
`POST /coordinator/ask` for a question or clarification and
`POST /orchestration` for configuration and controls. The snapshot and event
stream contain public plans and decision status. Model control blocks and
private session bindings stay inside the Runtime.

When the directory advertises `capabilities.memberFork.dsh` or
`capabilities.memberFork.codex` for the selected backend, the owner
panel can check a source with `POST /member/fork/preview` and confirm with
`POST /member/fork` using the member settings and a single-use preview ID.
The ordinary add-member endpoint and agent tools reject external bindings.

The [RoomHost v2 contract](../contracts/room-ui/v2.d.ts) defines the local
HTTP interface under `/dsh-harness-room/api/v2`. The panel reads `/rooms`,
`/backends?room=…`, `/state`, `/task`, `/history` and `/events` (SSE). It posts to
`/room`, `/room/archive`, `/member`, `/member/remove`, `/member/permissions`,
`/task/cancel`, `/task/retry`, `/member/recover`, `/member/reset`,
`/interaction/respond` and `/say`. A panel message contains a room ID and structured segments with
recipient IDs. Permission updates include the member's `expectedRevision`.
Read the snapshot or member events for confirmation. When the host
advertises the corresponding capabilities, `/archives` and `/timeline`
are owner-only GET routes. Use `/send-receipt` to check a send ID after
a lost reply. `/member/continue` requires a new confirmation for an
ordered prefix of the current queue.

When `GET /state` advertises `capabilities.singleRound: true`, `POST /say`
accepts the optional boolean `singleRound`. Omitting it or passing `false`
allows explicit delegation. Use a new `requestId` when changing this choice.
The feed and timeline carry `singleRound: true` on a limited user message
and `delegationBlocked: true` on a reply with a suppressed command.

With `capabilities.historyPolicy`, Full rooms accept `historyPolicy` at
creation. To edit it, post `room`, `expectedRevision` from the snapshot's
`room.historyRevision` and the complete `historyPolicy` to
`/room/history-policy`. Optional `maxMessages` and `maxCharacters` must be
positive integers. An empty object removes both limits.

## Development

Use Node.js 24.24.0 or a version supported by your DSH installation.
Build the standalone Runtime before the plugin. The
bundle ships the compiled host and Runtime. Regenerate `client.js` after
changing the browser TypeScript.

```sh
npm --prefix runtime ci
npm --prefix runtime run build
npm ci
npm run build:client
npm run check
npm --prefix runtime test
npm test
npm pack --dry-run
```

The offline suites use local fixtures. After `npm ci` in the repository root,
run `npm run preview:ui`. Open
`.local/mock/panel.html` to see the panel with simulated data, or
`.local/mock/v2.html` for segment and context diagnostics. Find the fixtures in
`contracts/room-ui/mock-panel.ts` in the source checkout.
`npm run mock:ui` exports deterministic JSON examples.
