# Backends and permissions

[dsh-harness-room](../README.md) · [中文说明](backends.zh.md)

[Compare connections](#compare-connections) · [Environment checks](#environment-checks) · [Backends](#backends) · [Choosing a model and reasoning effort](#choosing-a-model-and-reasoning-effort) · [Viewing room sessions in Kimi Web](#viewing-room-sessions-in-kimi-web) · [Editing permissions](#editing-permissions) · [Controlling work](#controlling-work) · [Diagnosing DSH Native preparation failures](#diagnosing-dsh-native-preparation-failures) · [Progress, approvals and questions](#progress-approvals-and-questions) · [Concurrency and shared workspaces](#concurrency-and-shared-workspaces)

## Compare connections

If you already have a model in DSH, start with DSH Native. To use an
external assistant, configure it under the OS account running DSH.
You can install just the one you want to try.

| Member and connection | Replies | [Fork from](rooms.md#fork-an-existing-conversation) | [Approvals and questions](#progress-approvals-and-questions) in the room |
| --- | --- | --- | --- |
| DSH Native | Streaming | Session ID | DSH manages permissions |
| Codex App Server | Streaming | Thread ID | Optional one-time approvals and non-sensitive questions |
| Kimi Code ACP | Streaming | Unavailable | Select `ask` to review eligible reads and edits |
| MiniMax Code ACP | Streaming | Unavailable | Uses the backend's permission mode |
| Antigravity CLI over ACP | Streaming | CLI conversation ID | Select `ask` to review commands, file operations and other tools |
| Codex, Kimi Code, MiniMax Code or Antigravity in CLI mode | Final result only | Unavailable | No interactive cards |

The plugin declares DSH `^0.2.3-alpha.4 || ^0.3.0-rc.3 || ^0.4.0-alpha.1 || ^0.4.1-alpha.1`.
The minimum remains `0.2.3-alpha.4`. Installation and Native session
recovery were tested on macOS ARM64 with Node.js 24.24.0 and DSH
`0.2.3-alpha.4`, `0.3.0-rc.3`, `0.4.0-alpha.1`, `0.4.0-rc.1`,
`0.4.0-rc.2` and `0.4.1-alpha.1`. These DSH releases require Node.js
`^24.22.3 || >=26.13.1`. Check other releases for their own requirements.

Forking depends on host capabilities. It was tested with DSH
`0.4.0-rc.1` and `0.4.1-alpha.1`, and Codex 0.180.0. The Kimi Web
visibility notes below cover Kimi Code 2.10.1. Available models, tools
and permissions depend on your local configuration.

## Environment checks

Run `npm run doctor` in a built checkout or `dsh-harness-room-doctor`
from an installed package to check DSH, Node.js, SQLite, the four local
commands and the shared Codex server. A missing DSH CLI or incompatible
Node version for a known DSH release gives a nonzero exit status. An
unavailable optional backend does not block the others.

Choose **Environment** in the room sidebar to check the actual Web host.
Its PATH can differ from the terminal's. The check also displays the
active store and Native service registration. Only a signed-in
owner can request it. No session, thread or model turn is created.

Codex CLI and App Server report their default account status separately.
Custom providers may not need that account. Antigravity reports login status through `agy login --status`. Kimi and MiniMax logins stay
unverified until normal use when no read-only status command is available.
Neither check copies credentials or starts a sign-in flow.

## Backends

| Member | Connection | Requirements and permissions |
| --- | --- | --- |
| DSH Native | Host agent session | Use the deployment default or choose a provider, model and optional preset. Omit `permission`. DSH manages permissions. |
| Codex | Existing App Server, one thread per member | Run an accessible server under `CODEX_HOME` or `~/.codex`. The default sandbox is `read-only`. You may select `workspace-write` or `danger-full-access`. |
| Kimi Code | Dedicated `kimi acp` process per member | Make `kimi` available on the host path and sign in under the host account. Tool requests default to `reject`. Select `ask` to review requests individually. `read-only` and `allow` grant eligible requests once. |
| MiniMax Code | Dedicated `mcode acp` process per member | Choose `default`, `auto` or `bypassPermissions` for `permissionMode`. Leave it unset to inherit the backend configuration. |
| Antigravity CLI | Dedicated `agy acp` process per member | Run `agy login` under the DSH account. Choose `reject` (default), `ask` or `bypassPermissions` for approvals; `default`, `accept-edits`, `auto` or `plan` for native execution mode; and the terminal sandbox separately. |
| Antigravity CLI | CLI | Sends one message over stdin and resumes with `--conversation`. Inherits local settings by default. Supports execution mode, automatic approval and the terminal sandbox. |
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
Unsupported products, transports and permissions are rejected. Member
settings cannot supply executable paths, credentials or an ID to attach
a live conversation. To bring in existing work, check the source
conversation in the panel and create a fork.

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
- **Kimi Code, MiniMax Code and Antigravity CLI** offer **Load models**. An existing ACP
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

**Antigravity has separate approval, execution mode and terminal sandbox settings.**
They apply to one member. Local settings and the coordinator stay unchanged.

- ACP defaults to `reject`. Switch between `reject` and `ask` immediately.
  These policies handle requests sent to the room. AGY may permit some
  tools itself. CLI inherits local settings (`default`) and has no cards.
- **Execution mode** (`mode`) selects AGY's native mode: `default` (inherit
  local settings), `accept-edits` (approve workspace file edits without
  asking), `auto` (approve edits and safe commands; ask before high-risk
  actions), or `plan` (plan-only). ACP applies changes in place via
  `session/set_config_option` without restarting the process; CLI passes
  `--mode=<mode>`. Pairing `ask` with `accept-edits` or `auto` reduces
  routine approval cards without enabling `bypassPermissions`.
- **Auto-approve all tools (high risk)** selects `bypassPermissions`.
  After you confirm, AGY starts with `--dangerously-skip-permissions`.
  The member can run commands, write files and invoke other tools without
  asking. Review the working directory and queued tasks first.
- **Terminal sandbox** (`terminalSandbox`) inherits local settings by
  default. Selecting `enabled` passes `--sandbox`. Restrictions depend on
  local AGY and OS support and cover terminal operations only.
- Changing only the execution mode updates the live ACP session before the
  next turn. Changing automatic approval or the terminal sandbox reconnects
  the same ACP conversation before the next turn. The current task keeps its
  permissions and pending cards still require a response. CLI confirms
  changes after a successful run. Restore all defaults to remove all overrides.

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
to the server's LAN address (for example, `dsh web --host 192.168.1.10 --port 3080`)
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

- Kimi and Antigravity ACP default to `reject`. Select `ask` to choose
  **Allow once** or **Deny** for requests the backend sends to the ACP
  client. The backend may run other tools without asking. Kimi cards cover
  reads and edits with verifiable workspace targets.
- Antigravity can request one-time approval for commands, file operations,
  searches and other tools. Review the working directory and full command.
  A single grant covers the entire invocation, including pipes, chained
  commands and remote operations. File cards can show external paths and
  resolved links. The plugin checks the targets again before granting.
  Other tools show the tool name and reviewable arguments.
- The plugin declines requests that lack an unambiguous one-time option
  and commands that are incomplete, too long or contain apparent credentials
  or unsafe control characters. If this ends the turn without a reply, the
  receipt explains that no approval card could be shown. Check what the
  member already completed before retrying.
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
