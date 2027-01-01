# Rooms and orchestration

[dsh-harness-room](../README.md) · [中文说明](rooms.zh.md)

[Getting started](#getting-started) · [Fork an existing conversation](#fork-an-existing-conversation) · [AI orchestration](#ai-orchestration) · [Delegation and one-round replies](#delegation-and-one-round-replies) · [What members receive](#what-members-receive) · [Chatting privately with a DSH Native member](#chatting-privately-with-a-dsh-native-member) · [Uninstall](#uninstall)

## Getting started

**Before installing**, choose a disposable working directory and start
with a read-only member where supported. Messages and visible history go
to the selected backends. AI orchestration can send individually
addressed messages to the coordinator. Tools may access shared files
and model calls may incur charges. **One round only** limits delegation
but leaves tool permissions in effect.

Use a DSH Web profile with `@deepseek-ai/dsh-web-app`. The supported DSH
version range is `^0.2.3-alpha.4 || ^0.3.0-rc.3 || ^0.4.0-alpha.1 || ^0.4.1-alpha.1`.
For a source checkout, [build the project](../README.md#install-in-dsh) before adding it.
In **Plugins** → **Add plugin**, select the local bundle and enable **Squad
rooms**. You can also run the following command from the built repository
root. Keep the directory available while the profile links to it.

```sh
dsh plugin --profile web add "$PWD"
```

Choose English or 中文 in DSH under **Settings → General → Language**.
The sidebar and open room update immediately. Drafts and unfinished forms
stay in place. Room names, messages and member replies keep their original text.

1. Open **Squad rooms** and click **New room**. Enter the project's absolute path on the DSH host under **Room working directory**. Leave it blank to use the DSH startup directory. For a team working on one problem, change **Context mode** from the default `group` to [`full`](context.md#context-and-storage). Messages to one member can then inform another member’s next task.
2. Add a member. Give it a unique handle and choose a backend and connection.
   You can set its role, instructions, model and available permissions. Leave
   **Working directory** blank to use the room directory. Enter another
   absolute path only for a member working in a different directory.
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

### Collapse the room sidebar

Click **Collapse room sidebar** at the top left to hide the room list,
**New room** and the environment check. On narrow screens this hides
the top row. Click **Expand room sidebar** in the same corner to bring
it back. DSH workspace shortcuts still let you switch rooms.

The sidebar starts expanded. Your browser remembers your choice locally.
Toggling the sidebar preserves your message draft and any unfinished
room creation form.

### Use files and terminals in a room

Click **Open right sidebar** at the top right of the room to use DSH's
file tree, previews, terminal and other conversation tools. The file tree
and new terminals start in the **Room working directory**, regardless of
individual member directories. Use DSH's top-right control to collapse or
reopen the sidebar. Tools open full screen on narrow displays.

In an active room or its history, click a file link in a member's reply
to open it in the sidebar. Relative paths start at the room directory.
Absolute paths inside that directory also work. DSH resolves symbolic
links in the directory and checks access to the target. For example,
`[Report](./report/README.md)` opens the report and
`[Code](src/main.ts#L12)` jumps to line 12. HTML files use DSH's native preview.

Archives have no working directory. Use **View source** to copy a path
in an archive, for a file outside the room directory or on a host without
file preview support. Web links still open in a new tab.

The first click creates a dedicated blank DSH session for the room. It
may appear under **Ungrouped → New session**. Opening tools makes no
model request and sends no room messages to the session. The plugin
tries to reuse it while it remains blank, idle and in the same directory.

Switching rooms, changing the room directory or opening history hides the
previous sidebar. Hiding it leaves terminals running. DSH manages tabs,
terminals, available tools and permissions. Hosts without the required
interfaces keep the room chat and omit the button.

### Jump between messages

After the second user message, the left edge of the chat shows one mark
per user message, even when several members reply. Hover to preview the
message and linked replies. Click to jump to the message. With the keyboard,
Tab to the marks, use ↑ or ↓ to choose one and press Enter to jump.
Home and End select the first and last marks.

Scroll up to read earlier messages at your own pace. Use the down arrow
above the composer or scroll to the bottom to follow new replies again.

### Open a room from a workspace

Group the DSH sidebar by workspace and expand the workspace for the
**Room working directory**. Select a room by its chat icon and name.
Rooms sharing a directory each get a row. Changing the room directory
moves its shortcut, and archiving the room removes it.

Exactly one workspace must have that directory as its main folder.
If none matches, you can add the directory as a workspace in DSH.
Use **Squad rooms** when several workspaces share the directory, in flat
or search views, or on versions without compatible sidebar support.

These shortcuts open the existing rooms. They create no extra sessions
and leave member directories and session assignments unchanged.

### Change a room's working directory

Select **Edit** next to **Room working directory** under the room title.
Enter an existing, accessible absolute path on the DSH host and select
**Save directory**.

Each member keeps the directory selected when it joined, even before its
first message. A new member uses its own directory if supplied, or the
room default at the time it joins. Subsequent edits leave that choice intact.

Existing member and coordinator sessions continue in their original
directories. Files stay in place, tasks continue, and messages and task
history are preserved.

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
- **Antigravity CLI**. Run `agy conversations list --limit 0` and choose
  **Add member → Antigravity CLI → ACP**. Use an ID listed by the current
  CLI account. App and IDE conversations are unavailable. Wait for any
  running turn to finish and keep the source idle until the fork completes.

1. Set the member’s working directory to the original thread’s directory.
   Leave it blank to use the room directory.
2. Paste the ID and choose **Check thread**. The check expires
   after five minutes. DSH and Codex pin the last completed turn.
   Antigravity shows the last update time and copies the current session.
   A change to that timestamp before or during creation blocks the join.
3. Review the timestamp, model and permissions. DSH and Codex retain the provider.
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

Use an unarchived conversation accessible to the current host. DSH shows
the fork option only when it can fork at a specific event and resume the
child. Hosts without those APIs can still start new DSH Native sessions.
DSH and Codex exclude subagents, side conversations and room-managed sessions. Codex requires an
App Server supporting a pinned fork and context injection (tested on
0.180.0). A failed fork never resumes the source. If creation is uncertain,
check the roster and original client for a new fork before trying again.

### AI orchestration

Rooms use rules by default. In a **Full** or **Group** room, open **AI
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

**Plan approval**

Choose **Settings → Plan approval** for new AI plans and later changes,
including requests triggered by a member's work. Member tool permissions
remain independent.

| Setting | Behavior |
| --- | --- |
| Allow automatically | Skip plan checks. This can omit recipients, add other members or repeat work. |
| Ask me when validation fails (default) | Run valid plans immediately and hold exceptions for review. Existing rooms without a setting use this mode. |
| Reject when validation fails | Decline exceptions automatically and show the reason in **Recent decisions**. |

If you address two members and only one receives an assignment, click
**Review proposal** at the top of the room to see the missing recipient,
tasks and execution order. Edits show the original revision, affected steps
and removals. Checks also cover member requests for repeated assignments,
replacements and loops.

**Approve** applies the displayed proposal without another model call.
**Reject** releases only this hold. Existing plans may continue and manual
pauses remain in effect. Pending reviews survive reopening and changing the
setting never approves an existing card. Every mode still checks plan
syntax, member identity, edit boundaries, single-round limits and handoff
budgets.

**Data and access.** The coordinator uses a separate, on-demand session.
The selected backend can receive room messages since activation, including
individual requests, plans and execution status. Changing backends can share
this context with another provider. Both planner and member calls may use
quota. Codex uses a read-only sandbox. The ACP client declines approval
requests from Kimi, MiniMax and Antigravity. Native backends may still read data or run
tools under their own policies. The DSH Native coordinator restricts tools
within its own session. Use trusted workspaces and avoid sending credentials.

On the first opt-in, an older SQLite store saves a `before-plans-*.sqlite`
snapshot in the same private directory before upgrading its internal schema.
The filename stays `runtime-v3.sqlite`. Older plugins cannot open the upgraded
schema. Make an [offline backup](context.md#offline-backups-and-migration) before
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
session. The room keeps any workspace already assigned by DSH. Otherwise,
it looks up the member's working directory, using the room directory
when left blank. Only a unique match adds the session to a workspace.
If no workspace matches or several share that directory, the session
stays under **Ungrouped**. Older sessions are checked on their next
task or recovery. No member reset is needed.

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

## Uninstall

Wait for running tasks to finish or confirm cancellation. Stop the profile
and make an [offline backup](context.md#offline-backups-and-migration)
if you want to keep a separate copy. Replace `web` with the profile you used.

```sh
dsh plugin --profile web remove dsh-harness-room
```

Restart the profile. Removing the plugin leaves the room store, workspace
files and backend conversations in place. On pnpm 11.21.0 a local link
remained in the test profile's `node_modules` after removal. Check the
profile's plugin list to see whether the plugin is active.
