/** Fake Cordis context, DSH services and Runtime shared by the host tests. */
import type { PluginContext } from '../../src/integrations/dsh/plugin.js'
import type {
  AgentAdapter, AgentEvent, AgentSpec, ExecutionRequest, RuntimePort,
} from '../../src/integrations/dsh/runtime-port.js'

export function fakeContext(failTool = -1) {
  const events: string[] = []
  const routes: Array<{ handler(req: unknown, res: unknown): unknown }> = []
  const tools: Array<{ name: string; execute(args: unknown, exec?: unknown): unknown }> = []
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  const emit = (event: string, ...args: unknown[]): void => { for (const listener of handlers.get(event) ?? []) listener(...args) }
  const dsh = { creates: 0, resumes: 0, followups: 0, disposes: 0 }
  let turn = 0
  const makeAgent = (id: string) => {
    const agent = {
      session: { id, events: [] as unknown[], snapshotEvents() { return this.events } },
      followup() {
        dsh.followups += 1
        setImmediate(() => {
          turn += 1
          agent.session.events.push({ type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text: 'native reply' }] } } })
          emit('session/event', agent.session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } })
        })
      },
      cancel() {},
      model: { current: () => ({ model: 'native-model', reasoningEffort: null }) },
    }
    return agent
  }
  const agents = {
    async create(options: { sessionId: string }) {
      dsh.creates += 1
      const agent = makeAgent(options.sessionId)
      return { agent, dispose: async () => { dsh.disposes += 1; emit('agent/disposed', { agent }) } }
    },
    async resume(options: { resumeSessionId: string }) {
      dsh.resumes += 1
      const agent = makeAgent(options.resumeSessionId)
      return { agent, dispose: async () => { dsh.disposes += 1; emit('agent/disposed', { agent }) } }
    },
    async withoutInitiator<T>(callback: () => Promise<T>): Promise<T> { return callback() },
  }
  let calls = 0
  const ctx: PluginContext = {
    logger: { info: () => {}, warn: () => {} },
    webServer: {
      register(route) {
        const entry = route as { handler(req: unknown, res: unknown): unknown }
        routes.push(entry)
        events.push('route+')
        return () => { routes.splice(routes.indexOf(entry), 1); events.push('route-') }
      },
    },
    tools: {
      register(tool) {
        calls += 1
        if (calls === failTool) throw new Error('tool registration failed')
        const entry = tool as { name: string; execute(args: unknown, exec?: unknown): unknown }
        tools.push(entry)
        events.push(`tool+${entry.name}`)
        return () => { tools.splice(tools.indexOf(entry), 1); events.push(`tool-${entry.name}`) }
      },
    },
    on(event, listener) {
      const set = handlers.get(event) ?? new Set<(...args: unknown[]) => void>()
      set.add(listener as (...args: unknown[]) => void)
      handlers.set(event, set)
      return () => { set.delete(listener as (...args: unknown[]) => void) }
    },
    get(name) {
      if (name === 'agents') return agents
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-provider', model: 'default-model' }) }
      if (name === 'sessionPersistence') return { stat: async () => true }
      return undefined
    },
  }
  return { ctx, routes, tools, events, dsh }
}

export function fakeRuntime() {
  const specs: AgentSpec[] = []
  const requests: ExecutionRequest[] = []
  const workers = new Set<string>()
  const sessions = new Set<string>()
  let unavailable: string | null = null
  let disposed = 0
  let native: ((spec: AgentSpec) => AgentAdapter) | undefined
  const adapter = (spec: AgentSpec): AgentAdapter => {
    const listeners = new Set<(event: AgentEvent) => void>()
    const sessionId = `session-${spec.memberId}`
    return {
      memberId: spec.memberId, status: 'ready', sessionId,
      async connect() {}, async disconnect() {}, async reconnect() {}, async reset() {},
      async recover() { return true },
      async execute(request) {
        requests.push(request)
        sessions.add(sessionId)
        for (const listener of listeners) {
          listener({ name: 'text.delta', text: 'hello ', memberId: spec.memberId, taskId: request.taskId, executionId: request.executionId, sequence: 1 })
        }
        return { status: 'completed', text: 'hello world' }
      },
      async cancel() { return true },
      async snapshot() { return null },
      async ack() {},
      subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
      async dispose() {},
    }
  }
  const runtime: RuntimePort = {
    adapters: {
      register(spec) {
        if (unavailable !== null) throw new Error(unavailable)
        specs.push(spec)
        workers.add(spec.kind)
        return spec.kind === 'dsh' && native !== undefined ? native(spec) : adapter(spec)
      },
      async remove() {},
      async dispose() {},
    },
    useNative(factory) { native = factory },
    async dispose() { disposed += 1 },
  }
  return {
    runtime, specs, requests, workers, sessions,
    setUnavailable(value: string | null) { unavailable = value },
    disposed: () => disposed,
  }
}
