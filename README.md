# dsh-harness-room

[中文说明](README.zh.md) · [Offline preview](#offline-preview) · [Install](#install-in-dsh) · [Compare connections](docs/backends.md#compare-connections) · [Source-available under MITNC-1.1](#license)

**One group chat. No extra windows. You’re the boss.**

Squad rooms is a community plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) Web, currently in developer preview.

Bring Codex, DSH Native, Kimi Code and MiniMax Code into the same conversation. Assign tasks with `@` and let your agents compare notes, review each other’s work and remind one another what’s left to do. From the first assignment to the final review, it all happens in one chat.

![In the Full room “Kickoff at 5. Ship by 6.” the boss sends one message. Kimi researches the competition, Codex builds a prototype and MiniMax writes the launch post. All three steps are complete.](docs/assets/room.en.png)

*At 5:00, the boss sends one message. By 5:59, even the launch post is ready. Simulated conversation coordinated by DSH Native.*

## Offline preview

With Node.js installed (24.24.0 recommended), run these commands from the repository root. Once the dependencies are installed, you can try the panel offline without DSH or a model account.

```sh
npm ci
npm run preview:ui
```

Open `.local/mock/panel.html` in a browser. The demo controls are in Chinese. Select **插入测试** (insert a test) at the top, then open **执行计划** (plans). The fix is complete, the regression test is running and review is still pending.

## Install in DSH

Start with a model configured in DSH Web. External agents are optional. The examples use Node.js 24.24.0, DSH 0.3.0-rc.3 and a profile named `web`. Substitute your profile name if it differs. Upgrading a development build? [Back up the room store](docs/context.md#offline-backups-and-migration) first.

**From a release archive.** Place `dsh-harness-room-0.1.0.tgz` and `SHA256SUMS` from the [same release](CHANGELOG.md) in one directory. Run the following there. The package includes the built plugin and Runtime. DSH needs access to npm to install dependencies.

```sh
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-harness-room-0.1.0.tgz"
```

**From source.** Run these commands from the repository root. Keep the checkout in place while DSH links to it.

```sh
npm --prefix runtime ci
npm --prefix runtime run build
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

Restart that profile and open **Squad rooms** in the sidebar. For help, run `npm run doctor` or open [Environment checks](docs/backends.md#environment-checks) in the panel.

**Before sending a message**, use a disposable workspace and read-only access where available. Selected backends receive messages and visible history. With AI orchestration enabled, the coordinator can also receive individually addressed messages. Tools may change shared files. Both member and coordinator calls may incur charges. [Using rooms safely](SECURITY.md#using-rooms-safely)

## Your first handoff

1. Create a **group** room. Add a DSH Native member and set its handle to `dev`.
2. Type `@`, select `dev` from the list and send “The page times out after a customer pays. What could go wrong if they retry? Answer in one sentence without using tools.” Check the task status below your message. Pasting `@dev` inserts plain text.
3. Add a second member with the handle `review`. You can use DSH Native again. In **AI orchestration**, choose a backend and enable the coordinator. Select both members and send “A payment succeeds, but the page times out and the customer resubmits the order. Have dev design a test for duplicate charges, then ask review to define the pass criteria. Discuss only, without tools.” Open **Plans** to follow the handoff.

Pausing a plan stops new assignments. Running tasks can still finish. An ordinary `@` mention in a reply is just text. Members use [`/delegate`](docs/rooms.md#delegation-and-one-round-replies) to assign work. **One round only** limits further delegation and leaves tool permissions in effect.

## Who sees which messages

- **Full** is our recommendation if your token budget allows it. Members can catch up on the room discussion, including exchanges addressed to others. You can [limit history by message count or length](docs/context.md#history-limits-for-full-rooms).
- **Group** lets members who received the same request see each other’s replies on later turns. This can save tokens when many tasks run in parallel, but it takes more planning to make sure each group has the context it needs.
- **Direct** includes only the parts of earlier messages addressed to that member.

All three modes send only the new history visible to each member since their last update.

You can also [fork an existing DSH Native or Codex conversation](docs/rooms.md#fork-an-existing-conversation). A fork inherits its source conversation, which the model may quote in a room reply.

## Learn more

[Rooms and orchestration](docs/rooms.md) · [Backends and permissions](docs/backends.md) · [Context, storage and backups](docs/context.md) · [Development and APIs](docs/development.md)

Building another client? Start with the [standalone Runtime](runtime/README.md) and the [RoomHost contract](contracts/room-ui/v2.d.ts). See the [contribution guide](CONTRIBUTING.md) for local checks. Please [report security issues privately](SECURITY.md).

## License

This project uses the [MIT + No Capture License (MITNC-1.1)](LICENSE), identified by `LicenseRef-MITNC-1.1`. This source-available license restricts certain parties and uses and falls outside the OSI Open Source Definition. Read the full terms before use or redistribution.

Third-party components retain their own licenses. The distributed [client.js](client.js) includes the notices for Marked and entities.
