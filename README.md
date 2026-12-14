# dsh-harness-room

A DeepSeek Harness (DSH) Web bundle that adds one shared group-chat room to the
sidebar, where different agent backends work together as members: a DSH agent
session, Codex, Kimi Code or MiniMax Code (`mcode`).

Write `@handle` in a message to wake exactly those members. Every reply lands
in the same room log, where the other members can read it and mention each
other.

## Features

- **Heterogeneous members** — one room can mix a DSH agent session with the
  Codex, Kimi Code and MiniMax Code CLIs.
- **Mention routing** — only members named with `@handle` run. Click a member
  chip in the composer to insert its handle.
- **Member-to-member chat** — a reply that mentions `@someone` is routed to
  that member, so members can hand work to each other.
- **Session continuation** — each member keeps its backend session id, so the
  next turn continues the same conversation.
- **Long-lived backends** — Kimi Code and MiniMax Code can run over ACP, and
  Codex over its app-server protocol, so one process and one thread stay alive
  across turns instead of restarting per message.
- **One shared service** — the sidebar panel and the `harness_room_*` tools
  drive the same room store, so a room created in the panel is immediately
  usable from any session and vice versa.
- **Durable log** — rooms, members, messages and backend session ids survive a
  restart.
- **Live receipts and streaming** — every message shows per-member delivery
  receipts (accepted, running, replied, failed), and DSH and ACP members stream
  assistant text into the room while they answer.
- **Bounded fan-out** — a broadcast room sends a human message to every member,
  but member replies continue only when they mention someone; the reply tree
  one human message starts may add at most 24 deliveries beyond its direct
  addressees.

## Requirements

- A DSH profile that includes the Web app (`@deepseek-ai/dsh-web-app`), such
  as the `web` profile.
- DSH `^0.2.3-alpha.4`.
- For CLI members, the matching CLI installed on the same machine and already
  logged in:
  - `codex` for Codex
  - `kimi` for Kimi Code
  - `mcode` for MiniMax Code

  The Host process runs them with the same operating-system account as DSH.
- A model route for a DSH member: either its own `provider`/`model`, or the
  deployment default model.

## Install

Install this directory as a local bundle, which links the checkout so source
edits apply at the next profile recomposition:

```sh
dsh plugin --profile web add <path-to-this-repository>
```

Or use the GUI: **Plugins** → **Add plugin** → choose the local directory, then
enable **Squad rooms**. Restart only if the installer asks for it.

## Usage

1. Open **Squad rooms** in the sidebar.
2. Create a room.
3. Add at least one member: name, backend (`DSH`, `Codex`, `Kimi Code` or
   `MiniMax Code`), transport, permission, role, and a role card. A working
   directory and a model are optional.
4. Message the room. Name the members that should answer:
   `@codex check the failing test`, `@kimi review the change`.
5. Members that mention each other keep the conversation going in the same
   room.

### Member backends

| Kind | What runs | Continuation |
| --- | --- | --- |
| `dsh` | A real DSH agent session created by the Host | The same session |
| `codex` | `codex exec` once per turn | `codex exec resume <thread>` |
| `kimi` | `kimi -p` once per turn | `kimi -S <session>` |
| `mcode` | `mcode exec` once per turn | `mcode exec --session <id>` |

The default transport is `cli` (one process per turn). Kimi Code and MiniMax
Code also accept `transport: "acp"`, and Codex accepts
`transport: "app-server"`; those transports start the backend once, keep the
process and its session alive, and reattach the stored session after a restart
(ACP `session/load`, Codex `thread/resume`).

For Codex, enter any model ID, including an unlisted gateway alias, or leave
the field blank to use the Codex default. After the first mention, tags next
to the member name show the model and reasoning effort reported by the backend.
A dashed model tag indicates a configured but unconfirmed value. Unknown
effort is hidden. Replies retain the tags from their own turn.

Permissions are opt-in and use each backend's native values. A Kimi ACP member
accepts `allow`, `read-only` and `reject` (the default); grants are one-time only.
A Codex app-server member accepts `read-only` (the default) and `workspace-write`;
it declines interactive approvals and refuses `approve-for-me`,
`danger-full-access` and other unsupported values. The legacy CLI transports
keep their product defaults (`mcode` smart/full/off, Codex sandbox flag, Kimi's
non-interactive approval).

CLI members inherit the environment of the DSH process. To isolate one
backend, point its home at a separate directory in the member configuration:
`CODEX_HOME` for Codex, `KIMI_CODE_HOME` for Kimi Code, and
`MINIMAX_DATA_DIR` for mcode. That home needs its own login. CLI members run
with the file access of the account that started DSH.

### Tools

The calling agent can manage the same rooms through tools:

| Tool | Purpose |
| --- | --- |
| `harness_room_create` | Create a room with a routing policy |
| `harness_room_add_member` | Add a DSH, Codex, Kimi Code or mcode member, with an optional transport |
| `harness_room_remove_member` | Remove a member |
| `harness_room_roster` | Read the room and its members |
| `harness_room_say` | Post a message as the user, waking `@`-mentioned members |
| `harness_room_history` | Read messages, optionally after a sequence number |
| `harness_room_wait` | Wait for replies after a sequence number |

## Configuration

The bundle row accepts these optional fields:

| Field | Default | Meaning |
| --- | --- | --- |
| `dataDir` | `$DSH_HOME/dsh-harness-room` | Where the room store keeps `state.json` |
| `identityRef` | none | Stable, non-secret host identity used to bind saved remote sessions |
| `kimiProfiles` | none | Operator-approved Kimi launch profiles, keyed by name |

`identityRef` and `kimiProfiles` are trusted host settings. A Kimi profile has a
non-sensitive `identityRef` and may set an absolute `home`, an absolute
`command` and an `env` overlay:

```yaml
identityRef: work
kimiProfiles:
  review:
    identityRef: review-account
    home: /Users/me/.kimi-review
    env:
      LANG: en_US.UTF-8
```

Never build these values from the panel, room tools or a member record. Keep
credentials in the backend's own configuration directory: a profile is a
routing boundary, not an OS sandbox.

### Legacy v1 members

Rooms created before the Runtime keep their members and history in the old
`state.json`. Kimi ACP and Codex app-server members registered by such a room
run through the Runtime:

- Kimi ACP uses the inherited identity and default permission when the record
  has no overrides. A record with `home`, `env`, `command` or `args` must match
  exactly one `kimiProfiles` entry; other overrides are refused.
- Codex app-server always uses its existing daemon's account environment.
  Per-member `home`, `env`, `command` and `args` overrides are refused; only
  `read-only` and `workspace-write` are passed through.
- An old saved session resumes only with its original identity and binding. A
  session without a saved binding key is usable only with the inherited
  identity and default permission; the host never stamps a new fingerprint
  onto it.
- An incompatible member stays in the store and is refused before its first
  dispatch, with a stable error code and repair guidance. Fix the profile or
  record, or remove and re-add the member to start a new session. CLI and
  MiniMax members keep their existing legacy configuration.

## How it works

The room is its own message bus, not one agent session:

- The Host plugin owns the room store and the router; the panel talks to it
  over `/dsh-harness-room/api`, and the tools use the same service.
- A member is a role card plus a backend adapter. The adapter turns the
  bounded room context into one prompt, runs the backend, and returns the reply
  plus the backend session id that makes the next turn a continuation.
- The `cli` transport starts one process per turn. The `acp` and `app-server`
  transports keep one long-lived process and one session per member; a member
  that fails or times out is retired and reattached on its next turn. Removing
  a member or room terminates its per-turn CLI process as well.
- A long-lived backend result is acknowledged only after the Host has
  committed the reply and receipt. Dropped acknowledgements retry only the
  original result through a bounded queue; a full unconfirmed window pauses
  new work for that member instead of discarding existing results.
- Routing is mention-only by default. A mention wakes the named members;
  broadcast applies to human messages only, and a member reply continues only
  when it mentions someone. Hops and a per-root call budget (24 deliveries)
  bound every reply tree, so one message cannot fan out without limit.
- Each member runs one turn at a time; later mentions queue behind the running
  turn.
- The panel subscribes to `/dsh-harness-room/api/events` (SSE) for messages,
  delivery receipts, member status and assistant deltas. DSH and ACP members
  stream partial text; Codex and CLI members publish their final answer only.
- Delivery receipts live in Host memory and reset when the Host restarts.

## Limitations

- The panel still polls room state as a fallback when the SSE connection is
  unavailable; delivery receipts are not persisted across a Host restart.
- One turn per member at a time, with a fixed call budget but no per-member
  token budget or configurable rate limit yet.
- Long-lived ACP and app-server members keep one process per member with no
  idle reaping yet; the default `cli` transport still starts a process per
  turn.
- Room deletion is available in the panel only; there is no model tool for it.

## Development

Plain ESM JavaScript with no build step:

```sh
npm run check   # syntax-check the entries and modules
npm test        # node:test suite with fake ACP and app-server backends
```

Tests use Node's built-in test runner and local fixture processes, so they
need no real Codex, Kimi Code or MiniMax Code installation. GitHub Actions runs
`check`, `test` and `npm pack --dry-run` on Node 22 and 24.

A local installation links this directory, so edits apply at the next profile
recomposition. The room store uses `$DSH_HOME/dsh-harness-room/state.json`;
remove that directory to reset all rooms.

### Panel development

The [RoomHost v1 contract](contracts/room-ui/v1.d.ts) defines snapshots, commands and
room events. A frontend can inject [createMockRoomHost](contracts/room-ui/mock.js)
as the panel's `roomHost` prop. Call `advance()` to deliver the next scripted frame.

```sh
npm run test:ui     # check the mock and HTTP/SSE responses
npm run mock:ui     # export JSON examples to .local/mock/room-ui/
npm run setup:ui    # install optional preview dependencies locally, once
npm run preview:ui  # build the panel preview and print its local path
```

Open the printed HTML file and send `@kimi hello`, `@kimi /fail` or
`@kimi /cancel`. The preview runs in memory without a DSH profile or model login.
The mock uses scripted replies. The two slash commands only apply to the preview.

The [v2 feed contract](contracts/room-ui/v2.d.ts) and
[standalone mock](contracts/room-ui/mock-v2.js) are available for UI development.
Open the second preview (`v2.html`) to compare full, group and direct context,
try address chips, and inspect grouped receipts. The exported v2 examples
include `mockInputs` for testing only. Live HTTP and the DSH panel still use v1.

### Build and checks

The browser panel is strict TypeScript under `browser/src`; `client.js` is generated
from it. The Node integration is strict TypeScript under `src/integrations/dsh` and
is compiled to `dist/`, which the published package ships.

The Node integration embeds the compiled Runtime from `runtime/`, so build that
package first (`npm --prefix runtime ci && npm --prefix runtime run build`).

```sh
npm ci               # install the development toolchain
npm run vendor:runtime   # copy the compiled Runtime into vendor/
npm run build        # compile the host integration and the browser tests
npm run build:client # regenerate client.js after editing browser/src
npm run check        # strict type checks and syntax checks
npm test             # build, then run every suite
npm pack --dry-run   # inspect the installable package
```

## License

MIT. See [LICENSE](LICENSE).
