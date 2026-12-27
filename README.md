# dsh-harness-room

[中文说明](README.zh.md)

Squad rooms adds multi-agent group chat to the DeepSeek Harness (DSH) Web
sidebar. Invite DSH Native, Codex, Kimi Code and MiniMax Code to the same room. Each member
keeps a separate conversation and receives the parts of the discussion
selected by the room's context mode.

## Getting started

Use a DSH Web profile with `@deepseek-ai/dsh-web-app`. The supported DSH
version range is `^0.2.3-alpha.4 || ^0.3.0-rc.3`.
For a source checkout, [build the project](#development) before adding it.
In **Plugins** → **Add plugin**, select the local bundle and enable **Squad
rooms**. You can also install the built directory from a terminal.

```sh
dsh plugin --profile web add <path-to-this-repository>
```

1. Open **Squad rooms** and create a room. The default context mode is **Group**.
2. Add a member. Give it a unique handle and choose a backend and connection.
   You can set its role, instructions, working directory, model and available permissions.
3. Type `@` and select a recipient, or click a member chip. Confirm multiple
   recipients before a request to give each of them the same task.
4. Press Enter to send or Shift+Enter for a line break. Check each task's
   receipt. Persistent members can stream drafts. CLI members return a final result only.

Completed member replies render as Markdown in rooms, history and archives.
Choose **View source** to inspect or copy the original Markdown. Your
messages and streaming drafts stay in plain text. HTML tags appear as
text and external images never load automatically.

With the default rules, select `@kimi` and `@codex`, type “Review this change”, then
select `@codex` again and type “Run the tests”. This produces two groups
and three receipts. Codex runs its two tasks in order. Different members
can work in parallel.

Only confirmed recipient tags address a member. The panel omits text before
the first tag and treats pasted handles as literal text. `@all` expands to
the current roster for that segment. Segments with the same recipient set
within one message form a single task per recipient under the default rules.

### Fork an existing conversation

New conversations are the default. Choose **Fork an existing conversation**
to bring previous work into a room.

- **DSH Native**. Open the source conversation’s **…** menu in the DSH
  sidebar and choose **Copy Session ID**. In the room, select **Add
  member → DSH**. The fork inherits the source preset. It starts without
  queued input, standing goals, pending todos or plan mode. Room
  instructions accompany the first actual assignment.
- **Codex App Server**. Choose **Add member → Codex → App Server** and
  use the original **Thread ID** (`thread.id`).

1. Set the member’s working directory to the original thread’s directory.
   Leave it blank to use the room directory.
2. Paste the ID and choose **Check thread**. This pins the last
   successfully completed turn for five minutes. The source can
   continue independently without moving the selected cut.
3. Review the timestamp, model and permissions. The provider stays fixed.
   You can change the model and effort. Full rooms start at the join point
   by default. You can include earlier visible messages under the room's
   history limits.
4. Confirm the sharing scope and choose **Fork and join room**. The
   separate thread receives room instructions and appears with a **Fork**
   badge. The first assignment triggers the first model request.

The fork inherits prior messages, instructions and tool results. The room
does not import this transcript, but the model can quote it in new replies.
The threads share a working directory and can change the same files. Keep
other clients off the room's branch. A member reset starts a clean thread.
Removal and archiving leave the original and fork in the source client.

Use an unarchived conversation accessible to the current host. DSH requires
native fork and resume support (tested on 0.3.0-rc.3). Subagents, side
conversations and room-managed sessions are excluded. Codex requires an
App Server supporting a pinned fork and context injection (tested on
0.180.0). A failed fork never resumes the source. If creation is uncertain,
check the roster and original client for a new fork before trying again.

### AI orchestration

Rooms use rules by default. In a **Group** or **Full** room, open **AI
orchestration**, choose a backend, model and reasoning effort, then enable
it. This requires a compatible host with SQLite storage or a temporary
Runtime. Direct rooms keep their existing routing.

- Give the coordinator a display name in **Settings** or clear it to restore
  the default. Renaming preserves the session and adds no `@` recipient.
  Replies retain the name, model and reasoning effort from their own turn.
  A dashed model tag indicates a configured value. Unknown effort is hidden.
- Address one member to send directly. Tag multiple members to request a
  plan, for example “Have Codex fix the bug, then have Kimi review it once.”
  Send plain text to the coordinator to ask about progress or change future steps.
- Open **Plans** to inspect sequence, parallel, conditional and loop steps.
  Pausing stops new dispatch while running members can finish. Cancelling
  cannot undo file changes. Disabling coordination leaves committed plans in place.
- Members use `/delegate @handle task` to request help. The final reply appears
  in chat first. The coordinator checks existing assignments before scheduling.
  Each member reads its own visible history. Sequential calls keep the original
  group audience.
- Choose an option or type a different answer when clarification is needed.
  **Retry decision** reconsiders the request. Dismissing a held request may
  allow the original plan to continue.

**Data and access.** The coordinator uses a separate, on-demand session.
The selected backend can receive room messages since activation, including
individual requests, plans and execution status. Changing backends can share
this context with another provider. Both planner and member calls may use
quota. Codex uses a read-only sandbox. The ACP client declines approval
requests from Kimi and MiniMax. Native backends may still read data or run
tools under their own policies. The DSH Native coordinator restricts tools
within its own session. Use trusted workspaces and avoid sending credentials.

On the first opt-in, an older SQLite store saves a `before-plans-*.sqlite`
snapshot in the same private directory before upgrading its internal schema.
The filename stays `runtime-v3.sqlite`. Older plugins cannot open the upgraded
schema. Make an [offline backup](#offline-backups-and-migration) before
switching. Existing JSON directories are never migrated automatically.


### Delegation and one-round replies

Ordinary `@` mentions in member replies never start work. To delegate,
a member starts a separate line in its completed answer with `/delegate`.

```text
/delegate @codex Review the proposal by @kimi
/delegate @kimi Add regression tests
```

Each command covers one line. The first line assigns work only to Codex.
A leading list of handles can address multiple members. `@all` addresses
everyone except the sender. Unknown recipients, empty tasks, quoted lines
and fenced code never trigger work. Drafts and failed, cancelled, interrupted,
refused or truncated results cannot delegate.

For introductions or status reports, check **One round only** before
sending. Each addressed group can reply directly. The runtime blocks
further assignments via commands and room tools. Suppressed commands
show **Delegation blocked** on the reply. The checkbox starts off and
resets after a successful send. A failed send keeps the choice with its
room draft. Queued tasks and retries retain the original setting across
restarts.

### What members receive

A new conversation gets the member's identity, role, brief, collaboration
rules and delegation examples. Each task describes the room's context mode
and what a delegate can see. Full rooms flag actual omissions from history.
The first task and subsequent roster changes include other members' handles
and roles. Briefs stay with their owners.

Codex App Server receives developer instructions on thread creation. The
ACP, CLI and DSH Native adapters prefix the first input of each conversation.
Existing conversations receive revised rules on their next task without
replaying past requests.

### Chatting privately with a DSH Native member

Unless you fork an existing session, the first task starts the member's
session. The room adds it to the existing DSH workspace that matches the
member's working directory. Leaving the directory blank uses the room
directory. Without a match, the session stays under **Ungrouped**. Older
sessions join on their next task or recovery. No member reset is needed.

Open the member's original session in the same DSH instance. A private chat
uses the context already in that session. The plugin adds no extra room
history. Renaming the session is fine. The room verifies the binding and
prior room messages before reusing a live Agent. If a private turn is
running, the room waits and sends its request when the Agent is ready.

- If a room message A starts a turn and you **steer** it privately with B,
  B can influence the final answer C. Only A and C enter room history.
- A **queued** private message starts a separate turn. Its drafts, replies
  and delegations stay private. Existing room visibility rules still apply.

The session shares memory across both conversations. The plugin forwards
only room-turn output and asks the model to keep private exchanges private.
The model could still mention remembered information in a new answer.
Use a separate session for material that requires strict isolation.

### Environment checks

Run `npm run doctor` in a built checkout or `dsh-harness-room-doctor`
from an installed package to check DSH, Node.js, SQLite, the three local
commands and the shared Codex server. A missing DSH CLI or incompatible
Node version for a known DSH release gives a nonzero exit status. An
unavailable optional backend does not block the others.

Choose **Environment** in the room sidebar to check the actual Web host.
Its PATH can differ from the terminal's. The check also displays the
active store and Native service registration. Only a signed-in
owner can request it. No session, thread or model turn is created.

Codex CLI and App Server report their default account status separately.
Custom providers may not need that account. Kimi and MiniMax logins stay
unverified until normal use when no read-only status command is available.
Neither check copies credentials or starts a sign-in flow.

## Backends

| Member | Connection | Requirements and permissions |
| --- | --- | --- |
| DSH Native | Host agent session | Use the deployment default or choose a provider, model and optional preset. Omit `permission`. DSH manages permissions. |
| Codex | Existing App Server, one thread per member | Run an accessible server under `CODEX_HOME` or `~/.codex`. The default sandbox is `read-only`. You may select `workspace-write` or `danger-full-access`. |
| Kimi Code | Dedicated `kimi acp` process per member | Make `kimi` available on the host path and sign in under the host account. Tool requests default to `reject`. `read-only` and `allow` grant eligible requests once. |
| MiniMax Code | Dedicated `mcode acp` process per member | Choose `default`, `auto` or `bypassPermissions` for `permissionMode`. Leave it unset to inherit the backend configuration. |
| Codex | CLI | `sandbox` accepts `read-only`, `workspace-write` or `danger-full-access`. |
| Kimi Code | CLI | No permission selector. The prompt is a process argument and may be visible to local users. |
| MiniMax Code | CLI | `permission` accepts `smart`, `full` or `off`. |

Codex model IDs are case-sensitive. Leave the field blank to use the
backend default. For App Server connections, a unique display name
that differs from the model ID only in capitalization resolves to the
listed ID. Private aliases and ambiguous or incomplete catalog matches
keep their original spelling. Failed requests are never replayed.

Make the selected executable available on the DSH host's path and sign
in under the same OS account. Opening the form reads the capability catalog
without starting a model. Each CLI turn starts a new process and can reuse
the member's saved conversation. A failed turn stays on its selected route.

Each external backend runs through an isolated Runtime worker. Removing a
member releases its session resources. Closing the plugin releases its own
workers and subprocesses and leaves the external Codex service running.
Unsupported products, transports and permissions are rejected. The panel
and tools cannot supply executable paths, secrets or private session IDs.

If an older DSH Native member has an explicit `permission`, the room keeps
its history and binding but reports `unsupported` for that member. Other
members can continue. Add a new Native member without this field to start
a separate session.

### Choosing a model and reasoning effort

When adding a member, choose the backend and connection first, then
**Provider** (if available), **Model** and **Reasoning effort**. The menu
shows the choices advertised by the backend and saves their native IDs.
Changing the provider or model clears the previous effort. Leave settings
blank to use the backend defaults.

- **DSH Native** uses the host catalog. Select a provider and a model together
  or leave both blank. A member change leaves the deployment default alone.
- **Codex** reads the existing App Server catalog, also available to CLI
  members. Use **Custom ID** for private models missing from the list.
  A bound conversation can change models and effort within its provider.
  To change providers, wait for an empty queue, confirm a session reset,
  then choose the provider before the next task. A reset starts a new
  conversation.
- **Kimi Code and MiniMax Code** offer **Load models**. An existing ACP
  session can supply its current choices. When a preview is necessary,
  the plugin reuses a temporary ACP session without sending a prompt.
  The backend may keep an empty session record. Kimi CLI has no effort
  selector.

For an existing member, click **Model** beside the name, then **Save model
settings**. The next task uses the new selection. Active tasks and earlier
replies keep their original labels. Retry failed tasks explicitly. Labels
prefer the backend report and mark unconfirmed settings. A catalog entry
alone cannot guarantee access to a model.

### Viewing room sessions in Kimi Web

Kimi Code 2.10.1 lists ACP conversations for ACP clients by default.
To include new room conversations in Kimi CLI and Web, enable
`shareKimiWithWeb` in your DSH Web profile. It defaults to off. If a
`harness-room` entry already exists, merge the field into its `config`.

```yaml
- id: harness-room
  name: dsh-harness-room
  config:
    shareKimiWithWeb: true
```

Clients using the same Kimi data directory can see the project and the
shared session, including prompts, room context and tool activity.
Only newly created Kimi ACP room conversations are imported. Existing
bindings and model previews are skipped. Turning sharing off leaves
previously shared sessions visible.

The plugin requests visibility through a temporary local Kimi service
and reloads the same conversation before the first prompt. **Kimi Web**
beside a member indicates a confirmed import. **Web unconfirmed** means
that sharing could not be verified. Earlier sessions may have no badge.
Refresh Kimi Web and check the member's working directory. Updates may
lag, so keep sending from the room to avoid concurrent edits.

### Editing permissions

Select **Permission** beside a configurable member to change its settings
or restore the backend defaults. Compare **Requested** and **Last confirmed**
to check whether a change took effect. Kimi ACP applies its local approval
policy immediately. Codex App Server applies the change when the member
reopens its session before the next turn. MiniMax ACP and editable CLI
members apply changes on their next turn. Existing tasks keep running.

**Codex full access is high risk.** Choose the sandbox and approval
policy together when creating or editing an App Server member. The
defaults are `read-only` and `never`. Selecting `danger-full-access`
removes Codex sandbox restrictions, including on network access and
writes outside the workspace. With `never`, actions run without approval
prompts. Confirm only for a trusted member and trusted tasks. Settings
apply to the member's thread and leave the shared daemon config alone.

Codex must confirm both settings when starting or resuming a thread.
The plugin rechecks them before sending later turns on a reused connection.
A loaded thread with other subscribers can retain its previous settings.
On a mismatch the panel shows the requested and reported values and
withholds the prompt. If the reported values are what you want, explicitly
select and save them for that member. To change the thread's settings,
detach other clients and let the thread unload. Retry failed tasks
manually. If a pending change blocked the queue, check the queued tasks
before saving the permissions again. The queue continues after confirmation.
Resetting a member abandons its original conversation binding.

If a backend rejects a change or cannot confirm it, new work for that
member pauses. Choose another setting or restore defaults. If another
manager edited the same member, review the new revision before resubmitting.

### Controlling work

Cancel queued or running tasks from their receipts. A cancellation request
stays pending until the outcome is known. Retry keeps the original task
and starts a new execution. Check previous side effects before retrying.

Recover verifies an interrupted member's conversation and releases queued
work without resending input. An interrupted CLI invocation or a historical
interruption restored from disk cannot be retried directly. Reset abandons
the binding and keeps unstarted work. External work may still be running.

The DSH Web API requires a signed-in owner. For LAN access, bind DSH Web
to the server's LAN address (for example, `dsh web --host 192.168.31.236 --port 3080`)
and sign in at that address. The plugin accepts loopback, private IPv4
(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) and unique local IPv6
(`fc00::/7`) connections. LAN POST requests must include an `Origin` matching
the DSH host and port. The plugin checks the direct socket peer, so reverse
proxies must restrict client access themselves. Use plain HTTP only on a
trusted network.

Control
requests use POST to `/task/cancel`, `/task/retry`, `/member/recover` and
`/member/reset`. Use the current stream ID, object revision and available
actions from the room feed.

### Diagnosing DSH Native preparation failures

When a receipt says **No turn sent**, open **Details** to check the
execution ID, duration and stage of each attempt. SQLite retains these
details after a successful retry.

| Stage | What to check |
|---|---|
| `session-open` | Check the saved session, DSH storage and access permissions. Reset the member only if the original session cannot be recovered. |
| `session-write-owner` | Retry shortly. If another DSH instance is writing to this session, let it finish and close that instance before retrying. |
| `agent-register` | If DSH cannot verify a live Agent, check that the room and private chat use the same DSH instance and original session. |
| `preset-mount` | Check the Agent preset and its required plugins. An explicitly configured preset must match the live Agent. |
| `model-resolve`, `model-select` | Check the provider, model, reasoning effort and confirmed session settings. |
| `session-init` | Wait for an active task to finish or look up the execution ID in the host log. |

A prior direct conversation or rename alone does not establish an
ownership conflict. Use **Retry** on the original receipt after a
preparation failure. If DSH may already have received the input, the
room marks the execution interrupted. Check its outcome before recovery.

Search the host log for `DSH Native preparation failed` and the execution
ID. Console output depends on the DSH logging configuration.
The plugin sends member, task and execution IDs and sanitized exception
metadata to `ctx.logger.warn`. These diagnostics exclude unknown exception
text, message content, credentials and native session IDs.

### Progress, approvals and questions

Open **Details** on a receipt for observations and recent attempts. The
panel displays a countdown only for a reported retry deadline. Two minutes
without activity triggers a hint. No idle duration cancels or replays work.

- Choose the Kimi ACP local policy `ask` to review one-time read and edit
  requests with verifiable workspace targets. The default remains `reject`.
  Kimi can perform operations in the working directory without issuing an
  ACP request. This policy handles only requests Kimi sends. Use a trusted
  workspace.
- Codex App Server defaults to `approvalPolicy=never`. Use `on-request`
  for scoped file changes and supported status queries. Opt into
  non-sensitive structured questions when creating the member. The plugin
  requests this feature for that thread only. Availability depends on the
  installed Codex version and the requests it issues.
- Answer a request on its card. Chat and permission edits never grant a
  pending request. Unclear scopes, persistent grants and secret questions
  are declined. Keep credentials out of answers.
- Closing the panel leaves work running. Reconnect to read pending cards.
  When delivery is unconfirmed, check the original execution. The Host
  will not resend an approval.

### Concurrency and shared workspaces

Each member runs in FIFO order. Different members run concurrently by
default. The optional positive integer settings `scheduling.maxRunning`
and `scheduling.maxRunningPerRoom` limit active work across this Runtime
and within each room. A shared workspace hint signals overlapping use.
Coordinate writes with other members and external clients.

Approvals, backend retries, cancellation and uncertain outcomes hold a
slot. Queued tasks can still be cancelled. Verify the original session
or explicitly reset it after checking for external work before removing
an interrupted member or archiving its room.

## Context and storage

| Mode | What enters a member's subsequent requests |
| --- | --- |
| Group | Discussion and replies for groups that included the member, plus the results of their handoffs |
| Direct | Only parts addressed to this member |
| Full | Room discussion excluding the member's own replies, with configurable history limits |

The current request is scoped to its recipient group. The room adds visible
messages after the member's previous progress boundary and before the
current request. Group and Direct send that entire increment. A persistent
conversation also retains its own previous turns.

### History limits for Full rooms

Choose **Full** when creating a room or click **Incremental history** under
the title of an existing Full room. New Full rooms default to **No limit**.
Older Full rooms without saved settings start with both previous limits of
15 messages and 14,000 characters. You can change or remove either limit.

| Setting | What the room sends |
| --- | --- |
| No limit | All newly visible history |
| By message count | The most recent N visible messages, each in full |
| By character count | The last N Unicode code points of visible text, marking a partial oldest message |
| Both limits | Recent history up to whichever limit is reached first |

The room sends messages in chronological order. Mentions, spaces and line
breaks in visible text count toward the character limit. JSON formatting
and the current request are outside the limit. **History limited** on a
receipt indicates an actual omission. The chat log stays intact. Omitted
history is not sent automatically on a later turn once the cursor advances.

Changes apply when a task's input is first prepared. Already prepared
inputs and retries keep the original selection. Long histories can increase
model usage. Backend context windows and transport limits still apply.
Kimi CLI reports a failure if the OS rejects an oversized argument.

### Room storage

Fresh directories use `runtime-v3.sqlite` under `$DSH_HOME/dsh-harness-room`.
The default home is `~/.dsh`. The optional
bundle settings are `dataDir`, a stable non-secret `identityRef` for binding
checks, and trusted `kimiProfiles` for the [Runtime](runtime/README.md).
Keep this directory private. A workspace can be shared by several members.

Check the active format under **Environment**. Existing `runtime-v2.json`
directories stay on JSON until an explicit import. To create a separate
compatibility directory, set `storage: json`. A new Web profile can still
share the same data directory. Set a distinct `dataDir` for a trial.

### Offline backups and migration

Stop DSH and every other writer to the directory. Use the standalone
`agent-room` CLI or replace it with `node dist/vendor/agent-room-runtime/standalone/main.js`
from the installed plugin root. Use absolute paths for these examples.

```sh
agent-room --data-dir DIR --backup NEW-BACKUP
agent-room --verify-backup NEW-BACKUP
agent-room --restore NEW-BACKUP --data-dir NEW-DIR
```

Use new destinations under existing private directories. A backup covers
the current room store and its private session references. Keep workspaces
and agent-managed data separately. Verify trusted backups before restoring
and keep only one copy active. For a V2 JSON import, run `agent-room
--preflight --data-dir DIR`, verify the backup and switch explicitly with
`agent-room --migrate --data-dir DIR`. New writes require a SQLite-aware host.

Archiving a room preserves its history and retires its active bindings.
Only the current room store is opened. Older `state.json` files are left
untouched. On restart, saved members and formal messages are restored.
An unresolved execution stays interrupted until reconciled. In JSON mode
waiting queues and completed receipts live in memory. A disconnected panel
reloads a snapshot when its event stream reconnects.

With SQLite, choose **Review queue** to check pending inputs and current
permissions after a restart. Continue only the first item or the listed
batch. Cancel unwanted work on its receipt. An uncertain execution keeps
its slot until verified or explicitly reset. Previously submitted answers
and approvals are never replayed.

### Read-only history

In SQLite rooms, **History** opens the message log. Select **Archived
rooms** to browse closed rooms. Switch to **Execution history** to trace
a retry, a handoff or a decision by task or by the original message.
History never opens an agent or repeats an approval. Native credentials,
turn IDs and answer bodies stay out of this view.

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

The [RoomHost v2 contract](contracts/room-ui/v2.d.ts) defines the local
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
