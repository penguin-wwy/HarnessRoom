# Development and APIs

[dsh-harness-room](../README.md) · [中文说明](development.zh.md)

[TypeScript imports](#typescript-imports) · [Tools and panel API](#tools-and-panel-api) · [Development](#development) · [Packaging and verification](#packaging-and-verification)

## TypeScript imports

The plugin is an ES module. The root entry provides the DSH plugin
exports and their types. Use a type-only import for the
[RoomHost v2 contract](../contracts/room-ui/v2.d.ts).

```ts
import { apply, type PluginConfig, type PluginContext } from 'dsh-harness-room'
import type { RoomHost, Snapshot } from 'dsh-harness-room/room-ui/v2'

export function mount(ctx: PluginContext, config: PluginConfig) {
  return apply(ctx, config)
}

export async function snapshot(host: RoomHost, room: string): Promise<Snapshot> {
  return host.getState(room)
}
```

Use a TypeScript resolver that reads package exports, such as NodeNext.
The host supplies the implementation of RoomHost. Files under `dist/`
are internal. The [standalone Runtime](../runtime/README.md) is built
from its own source tree.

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
When adding members through a tool, use `kind` of `dsh`, `codex`, `kimi`,
`mcode` or `agy`. Omit `transport` for DSH. Use `app-server` for persistent Codex,
`acp` for persistent Kimi, MiniMax or Antigravity, and `cli` for one-shot commands.

When the room advertises `capabilities.orchestration`, the panel can use
`POST /coordinator/ask` for a question or clarification and
`POST /orchestration` for configuration and controls. The snapshot and event
stream contain public plans and decision status. Model control blocks and
private session bindings stay inside the Runtime.

`configure` accepts `config.planApproval` with `auto`, `review` (default) or
`strict`. A request in `awaiting_approval` exposes the proposal under
`review`. Send `approve` or `reject` with its `coordinationId`, room, stream ID,
expected orchestration revision and a new request ID. The Runtime owns the
proposal and checks the saved edit target again. The response never needs
to contain plan text. A manual or automatic refusal ends in `rejected`.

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

When `GET /rooms` advertises `capabilities.roomCwd`, the owner can post
`room`, the snapshot's original path as `expectedCwd`, and the new absolute
path as `cwd` to `/room/cwd`. The host checks that the directory is accessible
and saves the existing members' and coordinator's directories together with
the new default. The edit triggers an SSE refresh and a timeline event
without paths. It adds no chat message.

When adding a member with `POST /member` and no `cwd`, include `expectedCwd`
to confirm the default directory. Both requests return
`409 stale-configuration` if the room directory changed. Refresh the
snapshot before trying again.

## Development

Use Node.js 24.24.0 or a version supported by your DSH installation.
Build the standalone Runtime before the plugin. The
bundle ships the compiled host and Runtime. Regenerate `client.js` after
changing the browser TypeScript.

```sh
npm --prefix runtime ci --ignore-scripts
npm --prefix runtime run build
npm ci --ignore-scripts
npm run build:client
npm run check
npm --prefix runtime test
npm test
```

The offline suites use local fixtures. After `npm ci` in the repository root,
run `npm run preview:ui`. Open
`.local/mock/panel.html` to see the panel with simulated data, or
`.local/mock/v2.html` for segment and context diagnostics. Find the fixtures in
`contracts/room-ui/mock-panel.ts` in the source checkout.
`npm run mock:ui` exports deterministic JSON examples.

## Packaging and verification

Use a separate checkout for release builds. Building replaces `dist/` and
`client.js`, which a running profile may have linked. Install both sets
of dependencies as shown above. The packer skips an optional leading
`## Unreleased` section in the [changelog](../CHANGELOG.md). The first
release after that must match the root package version.

```sh
npm run release:pack
npm run test:release
```

The first command rebuilds the Runtime, host and browser bundle, then
writes the plugin tarball, `SHA256SUMS` and `RELEASE_NOTES.md` to
`.local/releases/v<version>/`. It does not publish or tag anything.
The release notes contain only that release's section.

The second command is an opt-in check using DSH Web and pnpm on your
PATH. It needs registry access to install dependencies. It verifies the
checksum, installs the archive into a temporary Web profile and checks
the reported DSH version. It sends a message to a local model stub,
restarts DSH and verifies that the next turn retains the first reply
without replaying the request. It then removes the plugin. No model
credentials are needed. See the [tested DSH versions](backends.md#compare-connections).
