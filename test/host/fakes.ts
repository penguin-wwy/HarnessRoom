/** Fake Cordis context with DSH services, and the offline Runtime the host tests use. */
import type { PluginContext } from '../../src/integrations/dsh/plugin.js'

export function owner(): import('../../src/integrations/dsh/http.js').WebPeer {
  return { principal: { kind: 'owner' }, signal: new AbortController().signal }
}

export interface FakeContextOptions {
  replyText?: (input: string) => string
  /** Throw at this tool registration. */
  failTool?: number
  /** Omit the agent registry, so a native member reports an unavailable backend. */
  agents?: boolean
  /** Called with the agent and the prompt of every native turn, before it ends. */
  onFollowup?: (agent: { session: { id: string } }, input: string, callId: string) => void
}

export function fakeContext(options: FakeContextOptions = {}) {
  const events: string[] = []
  const routes: Array<{ handler(req: unknown, res: unknown, peer?: unknown): unknown }> = []
  const tools: Array<{ name: string; parameters: Record<string, unknown>; execute(args: unknown, exec?: unknown): unknown }> = []
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  const emit = (event: string, ...args: unknown[]): void => { for (const listener of handlers.get(event) ?? []) listener(...args) }
  const dsh = { creates: 0, resumes: 0, followups: 0, disposes: 0, inputs: [] as string[] }
  let turn = 0
  const makeAgent = (id: string) => {
    let idle = Promise.resolve()
    const agent = {
      id,
      inbox: { remove() { return false } },
      whenIdle: () => idle,
      session: { id, events: [] as unknown[], snapshotEvents() { return this.events } },
      followup(message: { content: Array<{ text: string }> }) {
        dsh.followups += 1
        const input = message.content[0]?.text ?? ''
        dsh.inputs.push(input)
        const current = ++turn
        idle = new Promise(resolve => setImmediate(() => {
          emit('agent/inbox/claimed', { agent, message, turn: current })
          if (options.onFollowup) {
            const callId = 'call-' + current
            emit('session/event', agent.session, { type: 'tool/call', data: { turn: current, callId } })
            options.onFollowup(agent, input, callId)
          }
          agent.session.events.push({ type: 'assistant/message', data: { turn: current, message: { content: [{ type: 'text', text: options.replyText?.(input) ?? 'native reply' }] } } })
          emit('session/event', agent.session, { type: 'turn/end', data: { turn: current, reason: { kind: 'completed' } } })
          resolve()
        }))
      },
      cancel() {},
      model: { current: () => ({ model: 'native-model', reasoningEffort: null }) },
    }
    return agent
  }
  const agents = {
    async create(agentOptions: { sessionId: string }) {
      dsh.creates += 1
      const agent = makeAgent(agentOptions.sessionId)
      return { agent, dispose: async () => { dsh.disposes += 1; emit('agent/disposed', { agent }) } }
    },
    async resume(agentOptions: { resumeSessionId: string }) {
      dsh.resumes += 1
      const agent = makeAgent(agentOptions.resumeSessionId)
      return { agent, dispose: async () => { dsh.disposes += 1; emit('agent/disposed', { agent }) } }
    },
    async withoutInitiator<T>(callback: () => Promise<T>): Promise<T> { return callback() },
  }
  let calls = 0
  const ctx: PluginContext = {
    logger: { info: () => {}, warn: () => {} },
    webServer: {
      register(route) {
        const entry = route as { handler(req: unknown, res: unknown, peer?: unknown): unknown }
        routes.push(entry)
        events.push('route+')
        return () => { routes.splice(routes.indexOf(entry), 1); events.push('route-') }
      },
    },
    tools: {
      register(tool) {
        calls += 1
        if (calls === options.failTool) throw new Error('tool registration failed')
        const entry = tool as { name: string; parameters: Record<string, unknown>; execute(args: unknown, exec?: unknown): unknown }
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
      if (name === 'agents') return options.agents === false ? undefined : agents
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-provider', model: 'default-model' }) }
      if (name === 'sessionPersistence') return { stat: async () => true }
      return undefined
    },
  }
  const tool = (name: string) => {
    const found = tools.find(entry => entry.name === name)
    if (found === undefined) throw new Error('no tool ' + name)
    return found
  }
  return { ctx, routes, tools, events, dsh, tool, emit }
}

/** The Runtime's own offline worker fixture: no backend, no account, no network. */
export const workerEntry = new URL('../../../runtime/dist/test/fixtures/worker.js', import.meta.url)
