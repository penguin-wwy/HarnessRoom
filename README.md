# dsh-harness-room

[中文说明](README.zh.md)

Squad rooms adds multi-agent group chat to the DeepSeek Harness (DSH) Web
sidebar. Invite DSH Native, Codex and Kimi Code to the same room. Each member
keeps a separate conversation and receives the parts of the discussion
selected by the room's context mode.

## Getting started

Use a DSH Web profile with `@deepseek-ai/dsh-web-app` and DSH `^0.2.3-alpha.4`.
For a source checkout, [build the project](#development) before adding it.
In **Plugins** → **Add plugin**, select the local bundle and enable **Squad
rooms**. You can also install the built directory from a terminal.

```sh
dsh plugin --profile web add <path-to-this-repository>
```

1. Open **Squad rooms** and create a room. The default context mode is **Group**.
2. Add a member. Give it a unique handle, choose a backend and optionally set
   its role, instructions, working directory and model.
3. Type `@` and select a recipient, or click a member chip. Confirm multiple
   recipients before a request to give each of them the same task.
4. Press Enter to send or Shift+Enter for a line break. Watch the receipts
   and streaming drafts below each request.

For example, select `@kimi` and `@codex`, type “Review this change”, then
select `@codex` again and type “Run the tests”. This produces two groups
and three receipts. Codex runs its two tasks in order. Different members
can work in parallel.

Only confirmed recipient tags address a request. The panel omits text before
the first tag and treats pasted handles as literal text. `@all` expands to
the current roster for that segment. Segments with the same recipient set
within one message form a single task per recipient. A completed answer can
hand work to another member by mentioning it. Drafts and failed, cancelled,
interrupted or truncated results never trigger handoffs.

## Backends

| Member | Connection | Requirements and permissions |
| --- | --- | --- |
| DSH Native | Host agent session | Use the deployment default or choose a provider, model and optional preset. Omit `permission`. DSH manages permissions. |
| Codex | Existing App Server, one thread per member | Run an accessible server under `CODEX_HOME` or `~/.codex`. The default sandbox is `read-only`. You may select `workspace-write`. |
| Kimi Code | Dedicated `kimi acp` process per member | Make `kimi` available on the host path and sign in under the host account. Tool requests default to `reject`. `read-only` and `allow` grant eligible requests once. |

Each external backend runs through an isolated Runtime worker. Removing a
member releases its session resources. Closing the plugin releases its own
workers and Kimi processes and leaves the external Codex service running.
Unsupported products, transports and permissions are rejected. The panel
and tools cannot supply executable paths, secrets or private session IDs.

If an older DSH Native member has an explicit `permission`, the room keeps
its history and binding but reports `unsupported` for that member. Other
members can continue. Add a new Native member without this field to start
a separate session.

## Context and storage

| Mode | What enters a member's subsequent requests |
| --- | --- |
| Group | Discussion and replies for groups that included the member, plus the results of their handoffs |
| Direct | Only parts addressed to this member |
| Full | Recent room discussion, excluding the member's own replies |

The current request is always scoped to its recipient group. Context modes
govern the room history supplied to a backend. A persistent conversation
also retains its own previous turns.

The plugin stores active and archived rooms in `runtime-v2.json` under
`$DSH_HOME/dsh-harness-room`. The default home is `~/.dsh`. The optional
bundle settings are `dataDir`, a stable non-secret `identityRef` for binding
checks, and trusted `kimiProfiles` for the [Runtime](runtime/README.md).
Keep this directory private. A workspace can be shared by several members.

Archiving a room preserves its history and retires its active bindings.
Only the current room store is opened. Older `state.json` files are left
untouched. On restart, saved members and formal messages are restored.
An unresolved execution stays interrupted until reconciled. Waiting queues
and completed receipts live in memory. A disconnected panel reloads a
snapshot when its event stream reconnects.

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
are bound to its active execution. Archiving is available in the panel.

The [RoomHost v2 contract](contracts/room-ui/v2.d.ts) defines the local
HTTP interface under `/dsh-harness-room/api/v2`. The panel reads `/rooms`,
`/state`, `/history` and `/events` (SSE). It posts to `/room`, `/room/archive`,
`/member`, `/member/remove` and `/say`. A panel message contains a room ID and
structured segments with recipient IDs.

## Development

Use Node.js 22 or 24. Build the standalone Runtime before the plugin. The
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

The offline suites use local fixtures. For a browser preview, run
`npm run setup:ui` followed by `npm run preview:ui`. Open
`.local/mock/panel.html` for the packaged panel with the [mock directory](contracts/room-ui/mock-panel.ts)
or `.local/mock/v2.html` for segment and context diagnostics.
`npm run mock:ui` exports deterministic JSON examples.

## License

MIT. See [LICENSE](LICENSE).
