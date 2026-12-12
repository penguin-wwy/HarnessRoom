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
