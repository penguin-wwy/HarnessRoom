# Agent Room Runtime

A standalone TypeScript package for member identity, execution and room routing.
The V1 DSH plugin in the repository root remains independently runnable.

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

## IPC lifecycle

`createRuntime()` owns a supervisor and a member registry. One worker per
backend hosts distinct member sessions. The host calls `execute` with a
unique execution ID, handles the returned terminal state exactly once, then
calls `ack(executionId)` after commit. A pending execution has no total
time limit. Controls, session setup and cleanup have independent bounds.

Only the host may select the worker entry point. IPC validates data against
strict schemas. Observers receive ordered preview events and cannot commit
a result. If a worker dies mid-turn, its active member becomes interrupted.
Never resubmit an uncertain operation automatically. Idle members can resume
on demand. Dedupe and unacknowledged results are bounded, process-local state.

## Kimi ACP

Install and sign in to Kimi Code as the current OS user. The worker starts
`kimi acp` with inherited configuration and the member's working directory.
Each member owns one process. Permission requests are declined. Use a
trusted directory since the agent can still use its built-in tools.

```sh
npm run smoke -- kimi                  # create an empty session
npm run smoke -- kimi --live --cancel  # two model turns and a cancelled turn
```

Live checks may consume quota and leave test conversations. They run in
temporary workspaces and print only status and counts. Cancellation retires
the old connection. The next request loads the same conversation or reports
a recovery error. Only a confirmed end_turn can produce a routable answer.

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
Do not retry until external activity is reconciled. This initial integration
requests a read-only sandbox and declines interactive approval requests.
It accepts final answers or completed unphased messages for routing, never
an unfinished delta or commentary.

- [Codex App Server protocol](https://developers.openai.com/codex/app-server/)
- [ACP prompt turns](https://agentclientprotocol.com/protocol/v1/prompt-turn)
