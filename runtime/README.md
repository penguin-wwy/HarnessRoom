# Agent Room Runtime

A standalone TypeScript package for member identity, execution and room routing.
The DSH plugin in the repository root uses the same room service.

This package is [source-available under MITNC-1.1](LICENSE). The license
restricts certain parties and uses. Report vulnerabilities privately to
[940375606@qq.com](mailto:940375606@qq.com) using a minimal example with
synthetic data. Omit credentials, session IDs, databases and backups.

From this directory, use Node.js 22 or newer and run:

```sh
npm ci
npm run check
npm test
```

The public entry point is `src/index.ts`. Host integrations supply adapters
through the registry. Keep DSH registration, native-agent APIs and UI globals
outside this package. Member IDs must be unique across rooms. A logical task
retains its ID on explicit retry, while every execution has a fresh ID.

## Checking existing room data

Run `agent-room --preflight --data-dir DIR` or call `preflightStorage(directory)`
to check a V2 directory without creating or editing any files. The CLI
reports counts as JSON and exits with a nonzero status on error. It reads
only `runtime-v2.json`. It does not start an agent or print any messages,
paths, credentials or native IDs. A queued message without a delivery record
cannot establish what work was pending.

### Checking the environment

Run `agent-room --doctor` on its own, or call `await inspectEnvironment()`.
The report includes Node, SQLite API support, default backend command
versions and Codex daemon availability. The check invokes only fixed
version queries and Codex and Antigravity login status, and may connect to the existing
local App Server for its handshake and a non-refreshing account read.
It opens no room or agent session and sends no prompt. A missing tool
does not affect another route. An unknown login is inconclusive.
Private profiles are checked by their own backend during normal use.

### Selecting storage

Run `agent-room --data-dir DIR` to open a private local store. A fresh
directory uses SQLite. Existing `runtime-v2.json` directories keep their
original format until you migrate them. To create a new JSON store for
compatibility, use `--storage json`. An explicitly selected SQLite store
always takes precedence over its historical JSON. A missing or mismatched
database fails closed. Without `--data-dir`, rooms remain temporary.

In an embedding host, use `await openRuntime({ dataDir })`. The
`runtime.storage` field identifies the selected store.
With the synchronous `createRuntime` factory, await `runtime.ready` before
accessing rooms. Direct room creation and roster edits schedule writes.
Use `await room.flush()` before relying on their durability. The application
API awaits writes. Always await `runtime.dispose()` to drain and release
the worker. SQLite is loaded in that worker only. Use Node 22.16 or newer
on the 22.x line, or Node 24+, with built-in SQLite enabled.

### Offline backups and recovery

Stop every Host that writes to this directory, including any older DSH
installation. Use private locations on a local disk. The parent directories
must already exist. Use a fresh destination for each backup and restore.

```sh
agent-room --data-dir DIR --backup NEW-BACKUP
agent-room --verify-backup NEW-BACKUP
agent-room --restore NEW-BACKUP --data-dir NEW-DIR
agent-room --data-dir NEW-DIR --list
```

The corresponding asynchronous APIs are `backupStorage(directory, destination)`,
`verifyBackup(directory)` and `restoreStorage(backup, destination)`.
They return the format and counts, without starting agents or reconciling
work. A restored store keeps its format. Review counts before switching
your host to the new directory. Start only one copy of a room with the
original account and workspace. Pending work in SQLite still needs review.

The snapshot contains the active room store, including messages and private
session references. It excludes agent-managed conversations, secrets held
in external profiles, workspaces, unrelated files and obsolete JSON after
cutover. Protect both snapshot files like the original data. SHA-256 detects
accidental corruption. Only restore backups from a trusted source.

The SQLite backup API includes committed WAL data. Verification checks the
digest, storage schema and record relationships. A live writer, corrupt
snapshot or occupied restore path stops the operation. Never open a backup
directory as a live store.

### Importing a V2 directory

Stop every writer to the directory, including any older DSH instance.
Run `agent-room --preflight --data-dir DIR`, take and verify an offline
backup, then use `agent-room --migrate --data-dir DIR` to switch explicitly.
The import keeps the original file and a private digest-named copy. It
validates the staged database after reopening it, then selects it with
`runtime-storage.json`. Repeating an identical import is safe. A changed
source, an inconsistent marker or an active writer stops the operation.

Keep the whole directory private and on a local filesystem. After new
work is committed, the original JSON is historical. Never downgrade to
a JSON-only host on the same live directory. For a manual directory backup,
stop all writers first and retain the SQLite sidecar files.

## Backend selection

`runtime.listRemoteBackends()` returns a detached catalog of external
drivers. `runtime.resolveRemoteBackend({ kind, transport })` selects one
entry or throws a categorical configuration error. Both calls are local.
They never start a worker, check credentials or create a conversation.
Hosts add their own native services separately.

The host submits only the product and transport. The selected driver
determines its mode, resource ownership, streaming support and permission
fields. Existing Kimi and Codex members default to ACP and App Server,
respectively. An explicit unsupported combination cannot select a fallback.
Use the field source to distinguish an ACP client approval policy from a
backend's own sandbox setting.

## Changing member permissions

A trusted host can call `runtime.application.setPermissions(caller, input)`
for an authorized human administrator. Read `member.permissions` from the
room snapshot or a full member event. A missing setting descriptor means
the corresponding operation is unavailable. The host should project
`updateAt: null` until its own permission endpoint and authorization checks
are in place.

```ts
const { permissions } = await runtime.application.setPermissions(caller, {
  room: room.id, memberId: member.id, expectedRevision: current.configRevision,
  action: 'set', values: { sandbox: 'read-only' },
})
```

Use `action: 'reset'` without `values` to restore inheritance. Each accepted
change increments `configRevision`. A stale write fails with
`stale-configuration`. The last confirmed value and revision stay in
`effective` and `effectiveRevision` until the new configuration is verified.
An empty map means the driver omitted the override. It cannot reveal an
inherited option that the backend did not report.

- Kimi ACP and Antigravity ACP can update local policies immediately.
  Changing either Antigravity launch flag reopens the same conversation
  before the next turn. Pending cards retain their original policy.
- Codex App Server reopens only the member's thread before the next turn.
  MiniMax ACP reloads its own conversation in a dedicated process. Both
  require the backend to confirm the requested option before dispatch.
- CLI flags take effect on the next invocation. The Runtime records them
  as applied only when that process returns a valid successful result.
  Kimi CLI has no editable permission field.
- A rejected change or an unknown result with an error holds new work for
  that member. Submit a corrected value or an explicit reset. Other members
  remain available. A new backend with no observations yet may have
  `applyState: 'unknown'` and no error.

Use `/permissions @kimi`, `/permissions @kimi {"permission":"read-only"}`
or `/permissions @kimi reset` in the standalone terminal.

## IPC lifecycle

`createRuntime()` owns a supervisor and a member registry. One worker per
product and connection mode hosts distinct member sessions. The host
calls `execute` with a
unique execution ID, handles the returned terminal state exactly once, then
calls `ack(executionId)` after commit. A pending execution has no total
time limit. Controls, session setup and cleanup have independent bounds.

Only the host may select the worker entry point. IPC validates data against
strict schemas. The private IPC v4 handshake checks the product, mode,
process ID, worker generation and required features. Observers receive ordered preview events and cannot commit
a result. If a worker dies mid-turn, its active member becomes interrupted.
Never resubmit an uncertain operation automatically. Idle members can resume
on demand. Dedupe and unacknowledged results are bounded, process-local state.

## Scheduling

Use `--max-running 4 --max-running-per-room 2` or pass
`scheduling: { maxRunning: 4, maxRunningPerRoom: 2 }` to createRuntime.
Both limits are optional positive integers. Waiting for a reply or
backend retry retains the slot. Controls use a separate path.
Use `runtime.capacity()` to read running, waiting and uncertain counts.
Waiting counts ready members, each of which can have several queued
tasks. Shared worktrees are detected by real paths and Git roots.

## Interactive requests

Use `/requests` to list pending interactions, then `/respond ID allow_once`,
`/respond ID deny` or `/respond ID JSON` with an array of answers. Each
answer carries its public question ID and either an option ID or text.
The terminal never interprets a chat message as approval.

Kimi ACP accepts `permission: 'ask'` for supported one-time requests.
This setting handles only requests sent by Kimi. Its native mode may
allow operations inside the workspace without an ACP permission prompt.
Codex App Server accepts `approvalPolicy: 'on-request'` and the separate
option `interactions: { input: true }`. Existing defaults are unchanged.

For example, start `agent-room --member dev=codex:app-server --questions dev`
to enable non-sensitive questions on that member's own thread. Repeat
`--questions HANDLE` for each new member who needs it. The setting is
retained on reopen. Use the full map when editing settings so the
existing sandbox choice is preserved. For example, use the following
command to opt into scoped approvals with a read-only sandbox.

```text
/permissions @dev {"sandbox":"read-only","approvalPolicy":"on-request"}
```

For a trusted Codex App Server member, explicitly setting
`{"sandbox":"danger-full-access","approvalPolicy":"never"}` removes
Codex sandbox restrictions and disables approval prompts. This includes
network access and changes outside the workspace. Require informed
consent for that member before submitting these values. The default
remains `read-only` with `never`.

On start and resume the driver compares both native fields before
sending a turn. Before reusing an open thread for subsequent turns,
it reads the current settings with `thread/resume`, excluding history
and omitting overrides. An unconfirmed or mismatched pair yields
`permission_mismatch` with a bounded `permissionMismatch` observation.
A deferred edit instead leaves the last confirmed binding intact and
sets `member.permissions.mismatch` while the queue is blocked. Detach
other clients and allow the thread to unload before retrying or saving
the edit again. The driver never changes the shared daemon's settings.

An embedding host must authorize the human for both `read` and `respond`.
The trusted host must keep account credentials and native request IDs
private. The public response targets the current stream, interaction,
member, task and execution. Submitted decisions are never auto-replayed.

## Single-command backends

Use `transport: 'cli'` explicitly on a Codex, Kimi, MiniMax or Antigravity member.
For example, `agent-room --member build=codex:cli --member check=kimi:acp`
creates a mixed room. Each one-shot worker owns a new process group per
execution. An idle connection runs no CLI command. The Runtime publishes
one final result after validating both process exit and structured output.
It keeps a confirmed native conversation ID for subsequent invocations.

| Product | Input and result | Optional permission |
| --- | --- | --- |
| Codex | `codex exec`, stdin and JSON events | `sandbox` accepts `read-only`, `workspace-write` or `danger-full-access` |
| Kimi | `kimi --prompt` with stream-json output | No selectable permission |
| Antigravity | `agy`, one stream-json message on stdin and a final result event | `permission` accepts `default` or `bypassPermissions`. `terminalSandbox` accepts `default` or `enabled`. |
| MiniMax | `mcode exec`, stdin and JSON ExecResult | `permission` accepts `smart`, `full` or `off` |

Omitting a CLI permission leaves the product's own settings in effect.
Kimi prompt mode passes text as a process argument. Consider local process
visibility before sending sensitive text. Only use trusted workspaces and
accounts. A killed worker can leave an unknown outcome. CLI adapters cannot
verify the old command through a live connection, so recovery stays blocked
until an explicit reset.

## Kimi ACP

Use `openRuntime({ shareKimiWithWeb: true })` or pass `--share-kimi-with-web`
to `agent-room` to include new Kimi ACP room sessions in the Kimi CLI
and Web lists. Only opt in if those clients may see the session's full
history and its project. Run `/sessions` to check the import result.

Sharing defaults to off. The Kimi worker checks for a compatible 2.x
agent (tested with 2.10.1), closes the newly created empty session,
then calls Kimi's `sessions:import` for that single ID with target `cli`.
A temporary `kimi web --json` helper uses the same profile and an
ephemeral loopback port. The worker keeps its token private and reaps the
helper. It loads the original ID and applies model and permission settings
before the first prompt. A failed visibility check does not trigger a
second prompt or reassign a session. A failed reload blocks dispatch.

No import happens on an ordinary reconnect, a catalog preview or a
one-shot CLI invocation. A reset creates a new conversation and uses the
current host setting. Each binding may retain the last import result as
`kimiWebShared`. The receipt describes the import at creation time.
Disabling the setting does not revoke earlier grants.

Install and sign in to Kimi Code as the current OS user. The worker starts
`kimi acp` with inherited configuration and the member's working directory.
Each member owns one process. Permission requests are declined by default. Use a
trusted directory since the agent can still use its built-in tools.

```sh
npm run smoke -- kimi                  # create an empty session
npm run smoke -- kimi --live --cancel  # two model turns and a cancelled turn
```

Live checks may consume quota and leave test conversations. They run in
temporary workspaces and print only status and counts. Cancellation retires
the old connection. The next request loads the same conversation or reports
a recovery error. Only a confirmed end_turn can produce a routable answer.
Kimi receives the role prefix on its first prompt. Opening an empty
conversation and reconnecting before that prompt preserves the pending
role, including after a worker restart.

## Antigravity CLI

Run `agy login` under the host account and check `agy acp --help`.
Use `--member dev=agy:acp` for streaming or `--member dev=agy:cli` for
one-shot execution. Both keep a private conversation ID. The CLI driver
sends one NDJSON user message, closes stdin and resumes later turns with
`--conversation`. It requires support for `--input-format stream-json`.

Both transports accept `terminalSandbox` and `permission` in member options.
Use the same keys in a permission update's `values` or in the RoomHost
creation field `permissionValues`. A settings update replaces the requested
map, so include every override you want to keep.

- `terminalSandbox: 'enabled'` passes `--sandbox`. The default omits the
  argument. The recorded setting confirms the launch option. Actual
  containment depends on the installed AGY and operating system.
- `permission: 'bypassPermissions'` passes `--dangerously-skip-permissions`.
  Obtain explicit consent for that member. Commands, writes and other tools
  can run without review. If ACP still asks, only a unique `allow_once`
  option for the active session is eligible for automatic approval.
- Changing either flag leaves any running task alone. ACP reopens the
  member's conversation before the next prompt. CLI applies the flags to
  its next invocation. Reset removes both overrides. Model previews, fork
  preparation and the coordinator never inherit a member's launch flags.

The ACP driver launches a dedicated `agy acp` process. It uses
`thought_level` for reasoning effort and defaults to rejecting permission
requests. Choose `ask` to review one-time tool requests across ACP tool kinds.
Command cards include the working directory and the entire command, including
pipelines and remote operations. File operations may target external paths.
The worker displays both sides of a link and verifies file identity again
before granting. Other tools show the tool name and filtered arguments.
The approval scope is limited to 65,536 UTF-16 code units. Commands are
never truncated for approval. Local Antigravity settings may permit other
tools without sending an ACP request.

The driver chooses `reject_once` when available so a declined request can
be reported to the model. If the turn ends without further text after a
denial, the receipt reports `tool_permission_denied`. A request that cannot
be presented in `ask` mode reports `tool_approval_unavailable` if the turn
ends without further text. Other empty `end_turn` replies report
`empty_response`. These failures produce no room reply.

Use `previewMemberFork` with `{ room, kind: 'agy', transport: 'acp', sessionId }`
for a CLI conversation in the same working directory. Keep the source idle.
Only the confirmed preview can create a branch with `addForkedMember`.
ACP copies the current head. The worker checks the source update time
before and after the fork and binds only the returned child ID.
See the [ACP reference](https://antigravity.google/docs/ide/extensions/acp/)
and [headless mode](https://antigravity.google/docs/cli/headless/).

## MiniMax Code ACP

Register a MiniMax member with `{ kind: 'mcode', transport: 'acp' }`.
The dedicated worker runs `mcode acp` in a separate process for each
member. This isolates MiniMax's process-scoped `permissionMode`.
An explicit value must be advertised and confirmed by that session.
Leaving it unset preserves the backend configuration. Unexpected ACP
approval requests are declined. Both `MINIMAX_DATA_DIR` and
`MINIMAX_PROFILE` participate in checks before a saved session resumes.

Use `agent-room --backends` to inspect routes without starting a model.
On a new room, repeat `--member` to replace the default pair. The following command creates a three-member room.

```sh
agent-room --member dev=codex:app-server --member reviewer=kimi:acp --member qa=mcode:acp
```

## External Codex Daemon

The Codex adapter connects over WebSocket on the existing local Unix
control socket under `CODEX_HOME` (default `~/.codex`). It never spawns a
server, starts a login flow, attaches to an arbitrary thread, or stops the
daemon. Check availability with `codex app-server daemon version`. This
path requires a compatible local Codex installation with Unix sockets.

```sh
npm run smoke -- codex
npm run smoke -- codex --live --cancel
npm run smoke -- codex --live --restart-worker
```

The first command creates a new empty member thread. The optional restart
probe stops the runtime worker **between** turns, then resumes the original
member thread in a fresh worker. A dropped connection **during** a turn
returns interrupted, since detaching does not prove external work stopped.
Do not retry until external activity is reconciled. By default the driver
requests a read-only sandbox and declines interactive approval requests.
It accepts final answers or completed unphased messages for routing, never
an unfinished delta or commentary.

- [Codex App Server protocol](https://developers.openai.com/codex/app-server/)
- [ACP prompt turns](https://agentclientprotocol.com/protocol/v1/prompt-turn)

## Standalone terminal

From the repository root, install only the runtime package and choose a
trusted working directory for agent tools. Use an absolute path when
invoking through npm.

```sh
npm --prefix runtime ci
npm --prefix runtime run dev:standalone -- --cwd "$PWD" --context group
```

By default, rooms are temporary. To keep the room log and member
bindings between runs, choose a private directory. Use only one writer
per directory. The second and third invocations below assume you have
closed the preceding session. Replace ROOM-ID with an ID from the list.

```sh
npm --prefix runtime run dev:standalone -- --data-dir "$HOME/.agent-room" --cwd "$PWD"
npm --prefix runtime run dev:standalone -- --data-dir "$HOME/.agent-room" --list
npm --prefix runtime run dev:standalone -- --data-dir "$HOME/.agent-room" --room ROOM-ID
```

Opening a saved room uses its stored working directories and context
mode. Listing rooms and reading history do not start an agent. A room
from another host identity may require that host to reopen it.

Use `/cwd` to inspect the room default or `/cwd /absolute/path` to change
it to an accessible directory. Existing members and coordinator sessions
keep their original directories. A new member uses the default at the
time it joins unless you supply its own directory.

From inside `runtime/`, use `npm run dev:standalone -- --help` to list the
commands. Sending a message or explicitly opening a connection uses the
local backend. Session controls on their own do not send model prompts.
The two default members use your local Kimi login and Codex daemon respectively.
Prompts and room context go to the selected agents, which may use paid
model quota. Use `/requests` to inspect pending approvals.

```text
/once @all Introduce yourselves.
@kimi@codex Give a short status report.
@codex Draft a plan, then delegate its review to Kimi.
/status
/servers
/sessions
/tasks
/history
/cancel @kimi
/quit
```

- Use `/cancel TASK-ID` for queued or running work, and `/retry TASK-ID`
  for an explicit retry with a new execution ID. Until an uncertain turn
  is reconciled, its member is blocked. A new room never adopts old threads.
- `/status` summarizes queues, `/servers` shows worker health and owned
  groups, and `/sessions` reports bindings without printing native IDs.
  Use `/tasks` for task IDs and `/tasks TASK-ID` for live or last-known
  activity, preview, timestamps and completed attempts. `/cancel @kimi`
  selects the active task or the first waiting task for that member.
- `/disconnect @kimi` releases an idle connection and pauses its queue.
  `/reconnect @kimi` restores that conversation and releases queued work.
  A failed reconnect leaves the queue paused. Cancel any running task
  and wait for its outcome before switching connections.
- `/recover @codex` checks an interrupted conversation. Success unblocks
  queued work. An interrupted attempt from this running room can then
  be retried explicitly. A historical interruption restored from disk
  remains ineligible. Review possible external side effects before
  retrying. No old input is sent by recovery.
- `/reset @codex` abandons the previous binding and opens a new conversation.
  Queued requests remain, with a fresh room history boundary. This does
  not stop unknown work in the shared daemon or permit retry of that
  unverified task. Native records and the local room log remain intact.
- `/context direct`, `/context group` or `/context full` opens a **fresh**
  room after outstanding work finishes. With `--data-dir`, the previous
  room remains available by ID. Native history may remain at the backend.
- Send one line at a time. Only addressed text runs. Use backticks or escape
  an address as `\@kimi` for literal text. The terminal recognizes handles,
  not display names or roles. Structured callers can send literal bodies
  via `room.say({room: room.id, segments: [{to: [memberId], text}]})`.
- Pipe input for batch use. EOF waits for runnable work. Use Ctrl+C or
  `/quit` to close the room and release resources.
- `npm run smoke:room` from this directory uses both **real** accounts in
  a temporary directory. It asks Codex to delegate to Kimi, then checks
  that Codex can read the returned marker from the shared context.

### Room plans

In a temporary room or a SQLite-backed Group or Full room, you can submit
a fixed plan without a coordination model. This example uses two existing
handles and can send real prompts to their backends.

```text
/plan {"sequence":[{"agent":"dev","prompt":"Fix the issue"},{"agent":"review","prompt":"Review the change"}]}
/plans
```

A plan is a single `{agent, prompt}` call or a nested control structure.
`sequence` and `parallel` take lists. Parallel groups require at least two
branches. `if` takes one call and selects a `then` or optional `else` list.
`repeat` takes a body list, one `until` call and a positive `maxIterations`.
Only judgment calls should end their explanation with a final JSON line
such as `{"decision":false}`. Missing judgments and exhausted loops block
progress. Members publish final replies to the room. A later task reads
its own visible increment through the assignment boundary.

To opt into AI coordination use `/coordinator codex`, `/coordinator kimi`,
`/coordinator mcode` or `/coordinator agy`. A JSON configuration can include `kind`, `model`,
`provider`, `reasoningEffort` and `planApproval` where supported. A native adapter requires
a host that supplies it. The selected model receives room history since
activation, including single-recipient messages, the current request and
execution state. Select a trusted provider and workspace. Coordinator calls
are separate from member calls and can consume additional quota.

`/coordinator {"kind":"codex","planApproval":"review"}` enables the default
approval mode. Valid plans run immediately. Exceptions such as missing
recipients, extra assignees or member requests for rework wait for a human
decision. Choose `strict` to reject exceptions or `auto` to skip these
checks. The setting applies to initial plans and future edits. Every mode
enforces recipient identity, edit boundaries, single-round limits and
handoff budgets. Pending and rejected requests remain outside member and
coordinator history, including related tool transfers.

| Command | Effect |
| --- | --- |
| `/coordinator` or `/coordinator off` | Inspect settings or disable new coordination while retaining committed plans |
| `/ask TEXT` | Ask about progress or request a change to future steps |
| `/answer QUESTION-ID TEXT` | Answer the specified open question |
| `/plan-pause ID`, `/plan-resume ID`, `/plan-cancel ID` | Control a plan listed by `/plans` |
| `/coord-retry ID`, `/coord-abandon ID` | Reconsider or dismiss an unresolved coordination request |
| `/coord-approve ID`, `/coord-reject ID` | Apply or decline a saved proposal from `/plans` without another model call |

`RoomService.submitPlan(addressedText, plan)` is a trusted local entry.
Use the authenticated `application.orchestrate` and
`application.askCoordinator` methods in a host. Only the active coordinator's
completed reply can submit a decision. A proposal consists of human-readable
text and one trailing `decision` fence. The supported actions are `reply`,
`ask_user`, `create_plan`, `update_plan` and `pause_plan`. Editable ranges
come from the current snapshot. Earlier, active and interrupted invocations
cannot be replaced. The Runtime rechecks the binding and plan before commit.

SQLite uses schema 4 for new databases, retaining the existing storage
filename and directory marker. The first plan or AI opt-in in a schema 3
database creates a private `before-plans-*.sqlite` snapshot before upgrading.
Old clients cannot write this database. Make a verified [offline backup](#offline-backups-and-recovery)
for rollback and keep new writes separate. Legacy JSON directories retain
rule-based delivery until explicitly migrated.


### Delegation

Human terminal input uses `@handle` or `@all`. Ordinary mentions in member
replies are literal. A completed reply can request a handoff with an explicit
line starting in the first column.

```text
/delegate @codex Review the design from @kimi
/delegate @kimi @tester Verify the result
```

Each line needs a space after the command and between the recipient list and
the task. Only leading handles select recipients. Use `@all` alone to select
the other members. The runtime ignores a line with an unknown recipient,
mixed `@all` and individual targets, or no task. It skips Markdown fences,
block quotes and indented commands. Valid assignments appear as ordinary
addresses in the transcript. Task receipts show the actual deliveries.
A reply may combine multiple commands, with the usual grouping and budget.

Use `/once @all Introduce yourselves` to limit a single user message to
direct replies. The corresponding API calls are
`room.send('@all Introduce yourselves', { singleRound: true })` and
`room.say({ room: room.id, segments, singleRound: true })`. The flag applies
to every addressed group and survives queue recovery and retries. The next
user message can delegate again by default. A changed flag requires a new
send ID. Suppressed assignments have no addressed segments or follow-up
tasks. The reply carries `delegationBlocked: true` in the feed and timeline.

### Room instructions and turn input

The room builds `spec.instructions` from the room name, the member's own
identity and brief, and the shared collaboration and delegation rules.
Examples have labels so quoting the full template cannot assign work.

| Adapter | Delivery of fixed instructions |
| --- | --- |
| Codex App Server | `developerInstructions` on `thread/start` |
| Kimi, MiniMax and Antigravity ACP | Prefix of the first `session/prompt` |
| Codex, Kimi, MiniMax and Antigravity CLI | Prefix of the first prompt for the logical conversation |
| DSH Native | Prefix of the first user followup, owned by the adapter |

Each admitted turn carries a short context policy, visible incremental
history when available, any single-round restriction and the current task.
The initial roster and later changes include handles and roles only. The
roster is selected when preparing input so members added before the first
task appear exactly once. A full-room limit adds a notice only if it
actually removes visible text.

For a saved conversation with older rules, the next task includes a
one-time update to the collaboration and delegation sections. The room
records the revision after a reply settles. A failed attempt leaves the
update pending. Resetting a conversation starts a fresh set of instructions.

### Context and routing

Full mode adds public room messages. Group mode (default) includes
messages for co-recipients and returns a delegate's answer to the original
group. Direct mode sends only directly addressed segments. All three reuse
each member's own conversation across groups. This is context selection,
not a confidentiality boundary. Separate members for independent memories.

Group and Direct forward every visible history entry since the member's
last progress boundary. All modes exclude the member's own replies and
messages at or after the trigger. The current request is always separate.

For Full rooms, pass `historyPolicy` when creating a room. Use `{}` for
unlimited history, `{ maxMessages: 30 }` for the most recent 30 entries,
`{ maxCharacters: 24000 }` for a character budget, or supply both positive
integers. Limits count visible message bodies in Unicode code points before
JSON encoding. A partial row contains the newest suffix and `truncated: true`.
An actual omission sets `delivery.historyTruncated`. Stored messages and
explicit history reads remain complete.

New Full rooms start unlimited. Existing Full rooms without a policy
start with 15 messages and 14,000 characters. Call
`runtime.application.setHistoryPolicy(caller, { room, expectedRevision, historyPolicy })`
as a manager, using `room.historyRevision` from the room snapshot. Updates
replace both limits and leave previously prepared inputs unchanged.

Use `--context full --history-limit "messages 30"` for a new standalone
room. In the terminal use `/history-limit` to inspect settings or replace
them with one of the following commands.

```text
/history-limit unlimited
/history-limit messages 30
/history-limit characters 24000
/history-limit both 30 24000
```

A single message can create several groups. Equal recipient sets within a
message merge in original segment order. Different groups have distinct
receipts even when the same member appears in both. The host schedules one
turn per member, with a bounded FIFO (20 waiting by default). Others may
run in parallel. Use separate working directories to avoid write conflicts.

Only successful, complete answers may wake peers. Replies are limited to
six hops and 24 additional deliveries per root message. The user-facing
feed (`getState`, `getHistory`, `say`, `subscribe`) exposes the whole room
to its trusted host. Do not give this feed to an agent as a history tool.

## Settlement and backpressure

Only an admission response of `busy` guarantees that no work started. The
room keeps that job at the front of its member queue and retries admission
with the same input and execution ID after a 50 ms to 2 s backoff. A failure
reported by a backend never triggers automatic replay. If an admission
response goes missing, the adapter asks for the original execution snapshot.

A worker retains at most 256 running or unacknowledged executions. It
repeats unconfirmed **results** with the original sequence, never the work.
The room commits a result once, then retries its ACK independently. Each
member has at most 256 pending ACKs. A full set pauses new admissions for
that member. Each worker retains the last 2,048 acknowledged execution IDs.
Each member adapter also rejects the last 2,048 submitted terminal IDs,
including interrupted attempts, across worker replacements and resets.
Always generate a fresh execution ID on manual retry. The worker's cache
and outstanding ACK attempts end with the original connection. After a
Host restart, SQLite restores committed deliveries and pauses eligible
work for review. Memory-only and JSON rooms lose their waiting queues.

## Worker health and reconciliation

`runtime.health()` reports each backend's last generation, PID, heartbeat
state, consecutive misses, failure count and earliest restart time. The
default heartbeat runs every 15 seconds with a five-second control wait.
A stalled worker is marked `unresponsive`. Silent tasks and model retries
continue. A lost worker is replaced on demand with shared exponential
backoff from 100 ms to 10 seconds. A minute of stability clears the penalty.
The host can adjust these intervals via `createRuntime({ supervision })`.

`await runtime.inspect()` and `/servers` add local group, subscription and
pending control counts. Responsive workers also report session counts,
running and unacknowledged executions, retirement windows and heap usage.
Inspection does not start workers. Missing worker metrics mean no fresh
observation was available.

`adapter.lastSnapshot` is a local observation and may be stale. Use
`await adapter.snapshot()` for a live check. Missing preview events trigger
a bounded replacement from the original execution's snapshot. An interrupted
member remains isolated until `await adapter.recover()` verifies the original
conversation. A running or unrecognized Codex thread, a missing binding or
a failed load leaves the fence in place. Recovery never replays the prompt
or publishes a late answer. The interrupted outcome remains in history.

## Resource ownership

Each persistent session holds a `BackendLease`. Releasing or invalidating
a lease closes its transport once. A dedicated ACP lease owns a child
process and its process group. One-shot commands own a group per turn.
An external Codex lease owns only its client socket.
The worker cannot claim a Codex daemon process. Other clients can continue
using the same daemon after this runtime exits.

On macOS and Linux the worker starts a detached group behind a startup
gate. The host uses `/bin/ps` to verify the worker's direct child and group
leader before `/bin/sh` executes the configured program with literal
arguments. A failed check prevents startup. On worker loss the host cleans
up registered groups, waits for exit, then allows a replacement worker.
Normal release also checks descendants after the group leader exits.
The fallback covers processes that remain in the original group. It cannot
reclaim tools that deliberately start a separate session or survive both
host and worker being forcibly killed together. Windows uses best-effort
`taskkill /T` on normal release and lacks POSIX crash cleanup.

## Offline resilience checks

Run `npm test` for the full suite. The focused `npm run test:stress` command
uses compiled fixtures, real Node IPC and explicit garbage collection. It
runs 1,000 queued executions across eight members and two workers, checks
identity and FIFO ordering, fills the retirement window with 2,100 turns,
and checks for retained resources after eight start/stop cycles. It also
injects stale and duplicate frames, malformed IPC and cancellation races.
These checks measure the local runtime without using a model account.
The full suite adds simulated ACP stdio and Unix socket daemon tests,
including simultaneous turns, process loss and resistant descendants.

On macOS and Linux, `npm run test:package` builds a real tarball and
installs it with its production dependencies from local archives into a
temporary consumer directory. It exercises all eight production routes with
local fixture backends in one room, checks delegation and permission
updates, verifies group and ACK counts, and resumes all eight conversations
after reopening the room. It also tests the installed terminal entry.
No DSH checkout, account or network connection is required.

## Model selection

The standalone terminal can inspect and replace one member's settings.
Choose IDs listed by that member's backend. The following commands assume
a Codex member named `dev` and a catalog offering the illustrated values.

```text
/models @dev
/models @dev {"provider":"openai"}
/model @dev {"provider":"openai","model":"gpt-6.3-astra","reasoningEffort":"high"}
/model @dev
/model @dev reset
```

`/model` with no JSON displays the desired selection and revision. A JSON
object replaces the selection for the next task. `/model @dev reset` clears
the overrides while keeping a bound Codex provider. `/reset @dev` separately
abandons that conversation. A new Codex thread binds its provider on the
next use. Select the provider before sending a task.

For Kimi, MiniMax or Antigravity, `/models @dev {"model":"ID"}` queries model-specific
choices. Explicit discovery can create a short-lived ACP preview session,
which never receives a prompt. Kimi uses `thinking` on ACP, MiniMax uses
`thinkingEffort` on ACP and `--effort` on CLI. Kimi CLI has no effort option.
Codex reads its existing daemon's provider and model catalogs and uses
workspace defaults when available. An unlisted private ID can still be set.

Hosts call `runtime.application.listModels(caller, query)` with the room,
backend, transport and optionally a member, provider or model. Only an
explicit `discover: true` request may open an ACP preview. Use
`runtime.application.setModel(caller, update)` with `room`, `memberId`,
`expectedRevision` from `member.modelSettings.revision` and the desired
selection. A stale revision fails without overwriting a newer selection.
The room sends a snapshot of the choice at dispatch. A running job keeps
its original settings, and the room persists the next selection separately
from reported model information.

## Model labels

A room member's optional `modelInfo` contains only `model`, `reasoningEffort`
and `source`. A requested ID is `configured` until the backend reports a
selection. An unknown effort is `null`. The explicit setting `off` is kept.
Codex accepts private IDs on both start and resume. Blank selections leave
the daemon default untouched. An ACP configuration update changes the
member selection without copying the backend's option catalog.

Adapters may emit `model.reported` with the two display values. A scope of
`turn` overrides only the current execution. The room captures the label
on each member reply in `from.modelInfo` and uses the session selection for
the next turn. Labels never enter incremental prompt history.

## Shared room directory and storage

A host can manage many rooms with one runtime. Creating or reopening a
room registers its members without starting a model. Member removal
cancels waiting deliveries, isolates late replies and retires the binding.
Removing and re-adding a handle allocates a new ID. Directory subscribers
can refresh their roster on a `roster` event.

```ts
import { openRuntime } from 'agent-room-runtime'

const runtime = await openRuntime({ dataDir, identityRef: 'work-profile' })
const room = runtime.rooms.create({ name: 'Review', cwd, mode: 'group' })
const member = room.addMember({ kind: 'kimi', handle: 'reviewer' })
await room.say({ room: room.id, segments: [{ to: [member.id], text: 'Review the plan' }] })
await room.waitForIdle()
await runtime.rooms.close(room.id)
const reopened = runtime.rooms.open(room.id)
console.log((await reopened.getHistory(room.id)).messages.length)
await runtime.dispose()
```

Omit `dataDir` for memory-only operation, or supply a single-writer
`RoomStore` as `store`. The JSON implementation replaces `runtime-v2.json`
atomically and saves IDs, ordered formal messages, role configuration,
per-member read positions and private resume bindings. Use a private
directory and a stable non-secret `identityRef` that changes when the
account changes. The host must verify the actual identity before reuse.
A binding mismatch prevents reopening. `archive(id)` revokes active
bindings. `history(id, since)` reads the log without opening the room.

The JSON reader uses only `runtime-v2.json`. Opening a directory never
imports other files or adopts sessions from a different store.

In SQLite rooms, `snapshot.capabilities.sendReceipts` enables an optional
`requestId` in `room.say`. Generate one ID per user action, keep it across
a lost response, and check `room.sendReceipt(actor, requestId)`. A repeat
with a different payload is a conflict. In-turn tool transfers use their
own stable call ID when available. One execution may have several transfers
and at most one final reply. SQLite commits related messages, deliveries,
attempts and remaining transfer budget together before releasing events
or result acknowledgements.

An in-flight marker is written before dispatch. On restart this becomes
an interrupted receipt that must be reconciled or reset. No historical
prompt is replayed. In JSON rooms, waiting queues, full attempt journals
and ACK state remain process-local. The synchronous JSON store suits
small local rooms without transactional recovery.

### Recovering SQLite work

Opening the directory reconciles interrupted executions before any
member is mounted. Jobs that might have reached a backend stay fenced.
A lost turn counts against scheduling limits even if its room has not
been opened. Recover the original conversation when possible. Reset
only after checking possible external side effects. Neither action
replays old prompts or approvals.

Queued and explicitly unadmitted work retains its order and budget.
Review `/tasks`, then use `/continue @dev 1` for the first item or
`/continue @dev` for the displayed batch. Use `/cancel TASK-ID` to
remove an item instead. Embedded hosts call
`runtime.application.continueQueue(caller, input)` with the latest
stream, member ID, request ID, member control revision and ordered
prefix of `control.recovery.taskIds`. The host verifies read and
control authority. A changed queue needs fresh confirmation.

Interactive choices are linked to the current execution. Store records
carry categories, times and delivery status. Question text, answers,
native RPC payloads and streamed drafts are excluded. Stored native
session and turn references remain private.

### Read-only timelines

Read a selected SQLite directory without initializing agents, checking
model credentials or creating another writer.

```sh
agent-room --data-dir DIR --archives
agent-room --data-dir DIR --timeline ROOM-ID --messages
agent-room --data-dir DIR --timeline ROOM-ID --root MESSAGE-ID
agent-room --data-dir DIR --timeline ROOM-ID --task TASK-ID
```

The CLI prints one JSON object per line. Embedding hosts call
`await openHistory(dataDir, caller)`, use `listArchives({})` or
`getTimeline({room})`, and await `close()`. Live hosts may also use
`runtime.application.listArchives(caller)` and
`runtime.application.getTimeline(caller, query)`. Only a verified human
principal with explicit `read` and `history` permissions may access the
timeline. Room restrictions apply to both calls.

Pages include at most 100 rows. Pass the opaque `next` value as `page`
to continue with the same room, principal, view and filters. Refresh to
pick up newer events. An old receipt may lack a native turn reference.
Never infer one from timestamps or adjacent messages.

## Native host integration

Register a trusted native factory once per runtime, before opening rooms
with native members. Pass it as `createRuntime({ nativeFactory })` or call
`runtime.useNative(factory)`. The factory receives the member spec and,
when reopened, its verified private binding. The spec includes the room
ID for managed rooms, provider, model, preset and optional permission.
A host without the factory preserves the member as unavailable. There is
no automatic substitution of an external product.

The native adapter implements the same `AgentAdapter` contract in the
host process. It never creates an IPC worker. Set `usesSessionInstructions`
if the host applies `spec.instructions` at session setup or prefixes the first
prompt itself. Otherwise the room prefixes the first native turn. Preserve prior session references,
notify binding changes, report the active model and return one terminal
result. A thrown error after dispatch is treated as uncertain. The room
confirms results through `ack` after settlement. Direct adapter callers
must do the same. If a saved binding exists, the adapter must report
that session ID on connect before it receives further member input.
Use `await runtime.dispose()` for complete teardown.

## Application and feed ports

Use `runtime.application` for calls made on behalf of an authenticated
identity. The host constructs a `RoomCaller` outside the request body.
`callerFor(sessionId)` looks up live native bindings and captures the
current task and execution IDs. An absent identity is unknown. Unbound
agents have no default access. An explicit external read grant is
limited to one room, one member's visible view and the listed operations.

- `createRoom`, `setRoomCwd`, `addMember`, `removeMember` and `archive` require host
  management authority. The host supplies an absolute working directory.
- `say` accepts exactly one of `text` and `segments`. Human text uses the
  terminal mention parser. Member text requires `/delegate` lines. Structured
  segments always have explicit recipients and literal bodies. A member
  needs its live execution binding. Its transfers share the root message's
  hop and delivery budget, including any subsequent final reply. Only human
  senders may set `singleRound`. The runtime refuses member writes during
  such a turn with `delegation-disabled`. Reads remain available.
- `roster`, `history` and `wait` select a view using the caller's identity.
  Member history is filtered before the limit. The current trigger is
  further limited to that task's segments. The result omits raw segments,
  reply ancestry and model labels. An abort or wait timeout returns an
  empty list, without stopping the model.
- `cancel`, `retry` and `control` require a human with task control
  authority. Each command includes `room`, `streamId`, `requestId` and
  `expectedRevision` from the relevant control. Generate a new request
  ID for each user action. Reuse it only for the same request.
- Task commands include `taskId` and the current `executionId`, even
  when null. For `control(caller, 'recover' | 'reset', input)` include
  `memberId` and the current `interruptedTaskId`, even when null.
  Check the latest snapshot after a conflict or lost response.

```ts
const state = await runtime.application.getState(caller, room.id)
const task = state.deliveries.find(row => row.id === selectedId)
if (task?.control?.allowedActions.includes('cancel')) {
  await runtime.application.cancel(caller, {
    room: room.id, streamId: state.streamId, requestId: crypto.randomUUID(),
    taskId: task.id, executionId: task.executionId,
    expectedRevision: task.control.revision,
  })
}
```

An accepted command can still be waiting for its terminal result.
Use the room feed to show the outcome. A stale stream, revision or
execution cannot target a replacement task or conversation.

For a trusted HTTP host, `runtime.rooms.protocolOf(id)` identifies active
v2 rooms and `runtime.rooms.get(id)` returns the room-bound feed with
`getState()`, `getHistory(since)`, `say(segments)` and `subscribe(listener)`.
These full-room methods require authorization by the caller's host.
The port also provides `rosterFor`, `historyFor`, `sayAs` and `parse(text)`.
Use the target room's parser since handles can repeat across rooms.
`runtime.ledger.active(memberId)` returns the current execution reference
and remaining budget. Treat that lookup and the private binding table as
host-only. Do not forward an entire feed to an agent or use HTTP fields
to select its identity.

## Integrating existing external members

A trusted host can inspect a private launch descriptor **before** registering a
member. Keep raw settings inside the host. Pass only the resulting spec
to the registry. The public entry point exports the relevant types.

```ts
const { spec, bindingKey } = runtime.prepareRemoteMember({
  memberId, kind, transport, cwd, model, permission, home, command, env,
}, prior)
const adapter = runtime.adapters.register(spec, prior)
```

Save `bindingKey` with the private session reference and pass it back in
`prior.bindingKey`. An incompatible request raises a
`RemoteConfigurationError` with a stable `code`. Do not retry it using a
different backend. A session with a non-default identity must already have
a matching key or be explicitly reset. Read `remoteCapabilities(kind)`
for supported transport and permission values. Native members use the host-provided adapter.

| Driver | Default | Explicit settings |
| --- | --- | --- |
| Antigravity ACP | `reject`, `default` | `permission` accepts `reject`, `ask` or `bypassPermissions`. `terminalSandbox` accepts `default` or `enabled`. |
| MiniMax ACP | inherited | `default`, `auto` or `bypassPermissions`, checked against the session options |
| Kimi ACP | `reject` | `read-only` grants read, search and think once. `allow` permits a one-time grant for other tools as well. `ask` offers a choice on supported requests. A persistent-only offer is declined. |
| Codex app-server | `read-only`, `never` | Choose `read-only`, `workspace-write` or `danger-full-access` for `sandbox`, and `never` or `on-request` for `approvalPolicy`. The server must confirm both settings before a turn. |

An operator can configure a private, immutable catalog when constructing
the runtime. Use absolute paths. A trusted host can select a profile with
`profileRef` on the spec, or request a unique exact match to a trusted
member's home, environment and executable via `prepareRemoteMember`.
Never build the catalog from client payloads. Keep credentials in the
backend's own configuration directory.

```ts
const runtime = createRuntime({
  identityRef: 'work-account',
  kimiProfiles: {
    review: { identityRef: 'review-account', home: reviewHome, env: { LANG: 'en_US.UTF-8' } },
  },
})
```

The Kimi worker inherits the private catalog at launch. Each backend
receives only its own environment overlay, without the catalog. The host
environment is unchanged. Ordinary IPC carries the profile name and
permission, never the override object. The public feed excludes binding
keys, profile names and private settings. The JSON store records a private
reference and fingerprint. A profile is a routing boundary, not an OS
sandbox. Use a fresh runtime when changing accounts or profiles.

Codex uses the existing daemon's environment. Per-member home, command,
arguments, environment and profile overrides are refused. A binding key
detects changes to the host-provided identity and effective configuration.
The host must verify the daemon account and change its identity reference
when the account changes. An old session ID without a key can be used
only with the inherited identity and default policy. Do not stamp an old
unverified conversation with a new key to force a resume.

## Confirming results in another host

`RoomService` already confirms its own results. A host that calls
`adapter.execute` directly must perform the equivalent step after its
own commit. Always use the original result object before changing or
mapping its status. Keep one queue for each registered member.

```ts
const adapter = runtime.adapters.get(memberId)
const queue = runtime.adapters.acknowledgements(memberId)
if (!await queue.waitForCapacity(signal)) return

const result = await adapter.execute(request)
if (result.status === 'busy') {
  deferAdmission(request)
  return
}
const confirm = queue.afterCommit(request.executionId, result)
await commitResultOnce(request.executionId, result)
confirm()
```

Here `deferAdmission` and `commitResultOnce` belong to the host. A
bridge can return the private `confirm` callback to the transaction
owner. Never invoke it on a failed write or in a blanket `finally`.
A successful commit includes any reply, final delivery status and
reply association. A cancellation or failure can have no reply text.
The host remains responsible for deduplicating its own side effects.

An inert callback is returned for non-admission or a result that
does not belong to the given execution. A late callback cannot
acknowledge a replacement binding. The queue retries ACKs only, with
a delay starting at 50 ms and capped at 5 s. Until a locally interrupted
turn is confirmed terminal, the adapter checks the original execution
by snapshot. It never sends the prompt again.

`size` includes in-flight acknowledgements. Pause serial dispatch at
`full` (256) and wait for capacity, or supply a wake callback when
first obtaining the queue. `waitForCapacity` resolves false on abort
or disposal. Registry removal and runtime shutdown retire the queue.
For independent lifetimes use `new Acknowledgements(adapter, wake)`
and always call `dispose()` on removal. The low-level `commit(id)`
method is for results already verified and committed by the host.
