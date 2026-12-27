# dsh-harness-room

[中文说明](README.zh.md) · [Offline preview](#offline-preview) · [Install](#install-in-dsh) · [Compare connections](docs/backends.md#compare-connections) · [Source-available under MITNC-1.1](#license)

**Have Codex fix a bug, Kimi review the patch and MiniMax run the regression tests, all in one chat.**

Squad rooms is a community plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) Web, currently in developer preview. Choose who gets each request with `@`. Each member keeps a separate conversation. Members work independently by default. Turn on a coordinator when one task depends on another.

![A plan to prevent duplicate charges. Codex has patched the bug, Kimi has flagged two test cases and MiniMax is testing concurrent retries.](docs/assets/room.en.png)

*This example uses simulated data. The coordinator, named Admin, runs on DSH Native and gives each member a turn.*

## Offline preview

With Node.js installed (24.24.0 recommended), run these commands from the repository root. Once the dependencies are installed, you can try the panel offline without DSH or a model account.

```sh
npm ci
npm run preview:ui
```

Open `.local/mock/panel.html` in a browser. The demo controls are in Chinese. Select **插入测试** (insert a test), then **执行计划** (plans). In this example the fix is complete, the regression test is running and review is still pending.

## Install in DSH

Start with a model configured in DSH Web. External agents are optional. The example uses Node.js 24.24.0, DSH 0.3.0-rc.3 and a profile named `web`. Substitute your own profile name in the last command. Run these commands from the repository root.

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
2. Type `@`, choose `dev` from the list and write “The payment page times out after checkout. What's the risk of retrying? Answer in one sentence without tools.” Send it and check the status below your message. Pasting `@dev` inserts plain text.
3. Add another member with the handle `review`. You can use DSH Native again. Open **AI orchestration**, select a backend and enable the coordinator. Select both recipients, then write “A payment succeeds but the page times out and the customer retries. Have dev design a test for duplicate charges, then ask review to define the pass criteria. Discuss only, without tools.” Open **Plans** to follow the handoff.

Pausing a plan stops new assignments. Running tasks can still finish. An ordinary `@` mention in a reply is just text. Members use [`/delegate`](docs/rooms.md#delegation-and-one-round-replies) to assign work. **One round only** limits further delegation and leaves tool permissions in effect.

## Who sees which messages

In **group** mode, recipients can see each other's replies on subsequent tasks. **Direct** mode supplies only segments addressed to that member. **Full** mode shares the room discussion, with optional limits by message count or length. All three modes send new visible history since the member's last update.

You can also [fork an existing DSH Native or Codex conversation](docs/rooms.md#fork-an-existing-conversation). A fork inherits its source conversation, which the model may quote in a room reply.

## Learn more

[Rooms and orchestration](docs/rooms.md) · [Backends and permissions](docs/backends.md) · [Context, storage and backups](docs/context.md) · [Development and APIs](docs/development.md)

Building another client? Start with the [standalone Runtime](runtime/README.md) and the [RoomHost contract](contracts/room-ui/v2.d.ts). See the [contribution guide](CONTRIBUTING.md) for local checks. Please [report security issues privately](SECURITY.md).

## License

This project uses the [MIT + No Capture License (MITNC-1.1)](LICENSE), identified by `LicenseRef-MITNC-1.1`. This source-available license restricts certain parties and uses and falls outside the OSI Open Source Definition. Read the full terms before use or redistribution.

Third-party components retain their own licenses. The distributed [client.js](client.js) includes the notices for Marked and entities.
