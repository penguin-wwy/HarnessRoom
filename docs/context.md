# Context, storage and backups

[dsh-harness-room](../README.md) · [中文说明](context.zh.md)

[Context and storage](#context-and-storage) · [History limits for Full rooms](#history-limits-for-full-rooms) · [Room storage](#room-storage) · [Offline backups and migration](#offline-backups-and-migration) · [Read-only history](#read-only-history)

## Context and storage

**We recommend Full when everyone is working on the same problem.** For
example, ask `@dev` why a payment might be processed twice. After dev
replies, ask only `@review` to design a test. In Full mode, review can
see that first exchange. In Group mode, include both members in the
original request if you want them to share the discussion.

| Mode | What enters a member's subsequent requests |
| --- | --- |
| Full (recommended) | Room discussion excluding the member's own replies, with configurable history limits |
| Group (default) | Discussion and replies for groups that included the member, plus the results of their handoffs |
| Direct | Only parts addressed to this member |

The current request is scoped to its recipient group. The room adds visible
messages after the member's previous progress boundary and before the
current request. Group and Direct send that entire increment. A persistent
conversation also retains its own previous turns.

With [AI orchestration](rooms.md#ai-orchestration) enabled, the coordinator
can see individually addressed messages. Its chat explanations and
your questions sent only to it stay out of members’ shared history,
even in Full mode. Each assigned member receives the instructions for
its own step. The complete plan stays with the coordinator and the panel.

Messages that require coordination appear in the chat immediately.
Members can read them through history and room tools once the decision
takes effect, subject to the room's visibility rules. Pending reviews, manual
and automatic rejections, failures, interruptions and dismissed requests
consume no member history budget and stay out of other coordination requests.
This covers the original message, clarifications, member replies requesting
work and related tool transfers. Only admitted proposals enter the plan.

The coordinator reads the original request to make its decision. After
a failure, rejection or request for approval, the next decision uses a fresh
coordinator session with eligible room history. **Retry decision** sends
that request and the relevant clarifications again. The plugin cannot
recall content already sent to a model.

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
checks, and trusted `kimiProfiles` for the [Runtime](../runtime/README.md).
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
