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
