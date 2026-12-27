/** Native forks belong to the DSH controller. The source is only inspected, never resumed. */
import { realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { publicChoice, type NativeForkDriver, type NativeForkOrigin, type NativeForkPoint } from '../../../vendor/agent-room-runtime/index.js'
import { joinNativeWorkspace } from './native-workspace.js'

interface Services { get(name: string): unknown }
interface Header {
  id: string
  createdAt: number
  cwd?: string
  origin?: string
  parentSession?: string
  isSeeded?: boolean
  agentPreset?: string
}
interface Entry { seq: number; time: number; type: string; data: unknown }
interface Observation {
  header: Header
  source: 'prepared' | 'live'
  cursor: number
  persistedEventCount?: number
  inheritedEventCount: number
  data: { readEvents(start: number, end: number): Promise<readonly Entry[]> }
  projections?: { values: { agentPreset?: string | null } }
  [Symbol.dispose](): void
}
interface Session {
  header: Header
  inheritedEventCount: number
  readEvents(start: number, end: number): Promise<readonly Entry[]>
  append(type: string, value: unknown): void
}
interface Child {
  id: string
  session: Session
  inbox: { clear(): void }
  status?: string
}
interface Controller {
  resolveAgent(id: string): Promise<{ agent?: Child; error?: unknown }>
  forkSession(id: string, plan: (source: Observation) => Promise<{
    cut: { kind: 'exact'; seq: number }
    meta: { parentSession: string }
    beforePresetMount(ctx: Services, agent: Child): void
    afterPresetMount(ctx: Services, agent: Child): Promise<void>
  }>): Promise<{ sessionId: string }>
}
interface Query { observeSession(id: string): Promise<Observation> }
interface Agents { get(id: string): Child | undefined }
interface Projections {
  getProjections(session: Session, keys: string[]): { values: Record<string, unknown> }
}

function services(ctx: Services) {
  const controller = ctx.get('sessionController') as Controller | undefined
  const query = ctx.get('sessionQuery') as Query | undefined
  const agents = ctx.get('agents') as Agents | undefined
  if (typeof controller?.forkSession === 'function' && typeof controller.resolveAgent === 'function' &&
      typeof query?.observeSession === 'function' && typeof agents?.get === 'function') {
    return { controller, query, agents }
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

class ForkRefusal extends Error {
  constructor(readonly code: string) { super(code) }
}

function reject(code: string): never { throw new ForkRefusal(code) }

function ordinary(ctx: Services, id: string, h: Header) {
  const workspace = ctx.get('workspaceRegistry') as { archivedSessionIds?: readonly string[] } | undefined
  if (h.id !== id || id.startsWith('harness-') || (h.origin !== undefined && h.origin !== 'rewind') ||
      workspace?.archivedSessionIds?.includes(id)) reject('fork-not-found')
}

function completed(event: Entry | undefined) {
  return event?.type === 'turn/end' && record(record(event.data).reason).kind === 'completed'
}

// Exclude cold read-time repairs and never look beyond the inspected boundary on confirmation.
async function inspect(ctx: Services, observed: Observation, id: string, cwd: string, pinned?: NativeForkPoint): Promise<NativeForkPoint> {
  const h = observed.header
  ordinary(ctx, id, h)
  if (!h.cwd || !isAbsolute(h.cwd) || h.cwd !== cwd && h.cwd !== await realpath(cwd).catch(() => '')) reject('fork-workspace')
  const end = observed.persistedEventCount ?? observed.cursor + 1
  if (pinned && (h.createdAt !== pinned.createdAt || pinned.seq >= end)) reject('fork-changed')
  const events = await observed.data.readEvents(0, pinned ? pinned.seq + 1 : end)
  const cut = pinned ? events[pinned.seq] : events.findLast(completed)
  if (!cut || !completed(cut)) reject(pinned ? 'fork-changed' : 'fork-no-turn')
  const turn = record(cut.data).turn
  if (typeof turn !== 'number' || !Number.isSafeInteger(turn) || cut.seq < 0 || events[cut.seq] !== cut) reject('fork-changed')
  let config: Record<string, unknown> | undefined
  for (let i = cut.seq; i >= 0; i--) {
    const event = events[i]!
    if (event.type === 'user/message' && record(record(event.data).source).kind === 'harness-room') reject('fork-not-found')
    if (!config && event.type === 'request/header') config = record(record(record(event.data).header).config)
  }
  const provider = publicChoice(config?.provider)?.id
  const model = publicChoice(config?.model)?.id
  if (!provider || !model) reject('fork-provider')
  const preset = observed.projections?.values.agentPreset ?? h.agentPreset
  if (preset && !publicChoice(preset)) reject('fork-unavailable')
  const effort = config?.reasoningEffort
  const reasoningEffort = typeof effort === 'string' && /^[\w.+:-]{1,80}$/.test(effort) ? effort : undefined
  const point = { source: id, cwd: h.cwd, createdAt: h.createdAt, seq: cut.seq, completedAt: cut.time, turn,
    provider, model, reasoningEffort, preset, active: observed.source === 'live' && services(ctx)?.agents.get(id)?.status === 'running' }
  if (pinned && (point.completedAt !== pinned.completedAt || point.turn !== pinned.turn || point.seq !== pinned.seq ||
      point.provider !== pinned.provider || point.model !== pinned.model || point.reasoningEffort !== pinned.reasoningEffort ||
      point.preset !== pinned.preset)) reject('fork-changed')
  return point
}

type Cut = Pick<NativeForkOrigin, 'source' | 'seq' | 'turn' | 'completedAt'>

function matchesCut(h: Header, inherited: number, id: string, cwd: string, cut: Cut) {
  return id !== cut.source && h.id === id && h.cwd === cwd && h.origin === undefined &&
    h.isSeeded === true && h.parentSession === cut.source && inherited === cut.seq + 1
}

function storedCut(events: readonly Entry[], cut: Cut) {
  const [end, marker] = events
  return completed(end) && end?.seq === cut.seq && end.time === cut.completedAt && record(end.data).turn === cut.turn &&
    marker?.type === 'session/end-seed' && marker.seq === cut.seq + 1 && record(marker.data).inherited === true
}

async function verifyChild(agent: Child, id: string, cwd: string, cut: Cut) {
  const session = agent.session
  if (agent.id !== id || !matchesCut(session.header, session.inheritedEventCount, id, cwd, cut) ||
      !storedCut(await session.readEvents(cut.seq, cut.seq + 2), cut)) reject('fork-changed')
}

/** Keep completed history. Never start the parent's inbox, goal, pending plan or todo reminder. */
async function clearInheritedState(ctx: Services, session: Session) {
  const projections = ctx.get('sessionProjections') as Projections | undefined
  const entries = await session.readEvents(0, session.inheritedEventCount)
  const tasks = record(entries.findLast(e => e.type === 'todo/write')?.data).todos
  const unfinished = Array.isArray(tasks) && tasks.some(item => record(item).status !== 'completed')
  if (!projections && entries.some(e => e.type === 'plan/mode' || e.type === 'goal/change')) reject('fork-unavailable')
  const state = projections?.getProjections(session, ['todos', 'plan', 'goal']).values
  if (unfinished || (Array.isArray(state?.todos) && state.todos.length)) session.append('todo/write', { todos: [] })
  const plan = record(state?.plan)
  if (plan.active || plan.pending) session.append('plan/mode', { active: false })
  if (state?.goal != null) {
    const status = record(state.goal)
    const goal = record(status.goal)
    if (typeof goal.id !== 'string' || typeof goal.revision !== 'number' || typeof status.updatedAt !== 'number') {
      reject('fork-unavailable')
    }
    session.append('goal/change', { kind: 'goal/change', version: 1, operation: 'clear',
      cleared: { id: goal.id, revision: goal.revision + 1 }, clearedAt: Math.max(Date.now(), status.updatedAt) })
  }
}

/** The controller publishes and owns the child. No room adapter owns its disposal handle. */
export function nativeForks(ctx: Services): NativeForkDriver {
  return {
    available: () => !!services(ctx),
    async preview(id, cwd) {
      const api = services(ctx) ?? reject('unsupported-action')
      try {
        const source = await api.query.observeSession(id)
        try { return await inspect(ctx, source, id, cwd) }
        finally { source[Symbol.dispose]() }
      } catch (error) {
        if (error instanceof ForkRefusal) throw error
        reject('fork-not-found')
      }
    },
    async create(point) {
      const api = services(ctx) ?? reject('unsupported-action')
      let prepared: Child | undefined
      let verified = false
      try {
        const result = await api.controller.forkSession(point.source, async source => {
          await inspect(ctx, source, point.source, point.cwd, point)
          return {
            cut: { kind: 'exact', seq: point.seq },
            meta: { parentSession: point.source },
            beforePresetMount(_agentCtx, child) {
              if (!matchesCut(child.session.header, child.session.inheritedEventCount, child.id, point.cwd, point)) {
                reject('fork-changed')
              }
              child.inbox.clear()
              prepared = child
            },
            async afterPresetMount(agentCtx, child) {
              if (prepared !== child) reject('fork-changed')
              await verifyChild(child, child.id, point.cwd, point)
              await clearInheritedState(agentCtx, child.session)
              verified = true
            },
          }
        })
        if (!prepared || !verified || prepared.id !== result.sessionId || api.agents.get(result.sessionId) !== prepared) {
          reject('fork-uncertain')
        }
        // DSH inherits a grouped source's membership. A previously ungrouped
        // source can also have a matching workspace now. Only attach the child.
        await joinNativeWorkspace(ctx, point.cwd, result.sessionId)
        return result.sessionId
      } catch (error) {
        if (error instanceof ForkRefusal) throw error
        reject('fork-uncertain')
      }
    },
  }
}

/** Check the persisted parent and cut before asking DSH to reactivate a cold branch.
 * A seeded session alone never authorizes a room to borrow it. */
export async function resolveForkAgent(ctx: Services, id: string, cwd: string, cut: NativeForkOrigin) {
  const api = services(ctx) ?? reject('fork-unavailable')
  if (id === cut.source) reject('fork-changed')
  const source = await api.query.observeSession(id)
  try {
    ordinary(ctx, id, source.header)
    if (!matchesCut(source.header, source.inheritedEventCount, id, cwd, cut) ||
        !storedCut(await source.data.readEvents(cut.seq, cut.seq + 2), cut)) reject('fork-changed')
  } finally { source[Symbol.dispose]() }
  const { agent, error } = await api.controller.resolveAgent(id)
  if (error || !agent || api.agents.get(id) !== agent) reject('fork-unavailable')
  await verifyChild(agent, id, cwd, cut)
  return agent
}
