/**
 * Legacy v1 rooms: one execution, one path. Migrated members run on the Runtime's
 * adapter registry; CLI and MiniMax members stay on the legacy adapters. A refusal
 * never falls back to the other path.
 */
import { randomUUID } from 'node:crypto'
import { publicFailure } from '../../failure.js'
import type { AgentAdapter, AgentEvent, AgentSpec } from '../../../vendor/agent-room-runtime/index.js'
import type { Runtime } from './runtime.js'

export type Route = 'runtime' | 'compat' | 'unavailable'

interface MemberLike {
  id: string
  handle: string
  roomId?: string
  adapter: { kind: string; transport?: string; cwd?: string; model?: string; preset?: string; provider?: string; permission?: string; sessionId?: string }
}

export interface LegacyRunSpec {
  member: MemberLike
  context: unknown
  onDelta?: (text: string) => void
  onReplace?: (text: string) => void
  onModel?: (selection: unknown) => void
}

export interface LegacyReply {
  text: string
  sessionId: string
  status?: string
}

export interface LegacyAdapters {
  run(spec: LegacyRunSpec): Promise<LegacyReply>
  prompt(context: unknown): string
  disposeMember?(memberId: string): void
  dispose(): void
}

export interface RoutingAdapters {
  run(spec: LegacyRunSpec): Promise<LegacyReply>
  /** Retire one removed member's backend session on whichever path it ran. */
  disposeMember(memberId: string): void
  dispose(): Promise<void>
  counts(): Record<Route, number>
}

/** DSH Native, Kimi ACP and Codex app-server run on the Runtime; CLI and MiniMax stay legacy. */
export function routeFor(member: MemberLike): Route {
  const { kind, transport } = member.adapter
  if (kind === 'dsh') return 'runtime'
  if (kind === 'kimi' && transport === 'acp') return 'runtime'
  if (kind === 'codex' && transport === 'app-server') return 'runtime'
  if (kind === 'codex' || kind === 'kimi' || kind === 'mcode') return 'compat'
  return 'unavailable'
}

function label(member: MemberLike): string {
  const { kind, transport } = member.adapter
  if (kind === 'dsh') return 'DSH Native'
  if (kind === 'codex') return transport === 'app-server' ? 'Codex app-server' : 'Codex CLI'
  if (kind === 'kimi') return transport === 'acp' ? 'kimi ACP' : 'Kimi CLI'
  if (kind === 'mcode') return transport === 'acp' ? 'MiniMax ACP' : 'MiniMax CLI'
  return kind
}

export function createRoutingAdapters(options: { legacy: LegacyAdapters; runtime: Runtime }): RoutingAdapters {
  const { legacy, runtime } = options
  const adapters = new Map<string, AgentAdapter>()
  const counts: Record<Route, number> = { runtime: 0, compat: 0, unavailable: 0 }

  const register = (member: MemberLike): AgentAdapter => {
    const base = {
      memberId: member.id,
      cwd: member.adapter.cwd ?? process.cwd(),
      ...(member.adapter.model === undefined || member.adapter.model === '' ? {} : { model: member.adapter.model }),
    }
    const spec: AgentSpec = member.adapter.kind === 'dsh'
      ? {
        ...base, kind: 'dsh',
        ...(member.roomId === undefined ? {} : { roomId: member.roomId }),
        ...(member.adapter.provider === undefined ? {} : { provider: member.adapter.provider }),
        ...(member.adapter.preset === undefined ? {} : { preset: member.adapter.preset }),
        ...(member.adapter.permission === undefined ? {} : { permission: member.adapter.permission }),
      }
      : { ...base, kind: member.adapter.kind as 'kimi' | 'codex' }
    // A v1 room keeps its resume reference in the plugin store; the Runtime only accepts
    // a prior binding of the same member, kind and directory.
    const saved = member.adapter.sessionId
    const prior = typeof saved === 'string' && saved !== ''
      ? { memberId: member.id, kind: spec.kind, cwd: spec.cwd, sessionId: saved, firstTurnPending: false }
      : undefined
    try {
      const adapter = runtime.adapters.register(spec, prior)
      adapters.set(member.id, adapter)
      return adapter
    } catch (error) {
      // The member stays in the room; the refusal says which backend could not start.
      throw publicFailure(label(member), '启动', error)
    }
  }

  const runOnRuntime = async (spec: LegacyRunSpec): Promise<LegacyReply> => {
    const { member } = spec
    const adapter = adapters.get(member.id) ?? register(member)
    const executionId = randomUUID()
    const request = { taskId: `turn-${executionId}`, executionId, input: legacy.prompt(spec.context) }
    const unsubscribe = adapter.subscribe((event: AgentEvent) => {
      if (event.executionId !== executionId) return
      if (event.name === 'text.delta') spec.onDelta?.(event.text)
      else if (event.name === 'text.replace') spec.onReplace?.(event.text)
      else if (event.name === 'model.reported') spec.onModel?.({ model: event.model, reasoningEffort: event.reasoningEffort })
    })
    let result: Awaited<ReturnType<AgentAdapter['execute']>>
    try {
      result = await adapter.execute(request)
    } catch (error) {
      throw publicFailure(label(member), '执行', error)
    } finally {
      unsubscribe()
    }
    // The worker keeps a result until it is acknowledged. A v1 room has no post-commit
    // hook and never recovers a result by snapshot, so the single terminal state this
    // call handled is acknowledged here, before the hub stores its reply.
    try {
      await adapter.ack(executionId)
    } catch {
      // An unacknowledged result is retired by the worker's own bound.
    }
    const sessionId = adapter.sessionId ?? ''
    // Only a completed turn is routable; the hub routes mentions for status ok alone.
    if (result.status === 'completed') return { text: result.text, sessionId, status: 'ok' }
    if (result.status === 'cancelled') return { text: '', sessionId, status: 'cancelled' }
    if (result.status === 'truncated') return { text: result.text, sessionId, status: 'truncated' }
    if (result.status === 'refused') return { text: result.text, sessionId, status: 'refused' }
    throw publicFailure(label(member), '执行', {
      category: result.status === 'interrupted' ? '连接中断' : result.status === 'busy' ? '请求被拒绝' : '执行失败',
    })
  }

  return {
    async run(spec) {
      const route = routeFor(spec.member)
      counts[route] += 1
      if (route === 'compat') return legacy.run(spec)
      if (route === 'unavailable') throw publicFailure(label(spec.member), '', { category: '后端不可用' })
      return runOnRuntime(spec)
    },
    disposeMember(memberId) {
      adapters.delete(memberId)
      // The hub is synchronous; a failure to release must not block removing the member.
      void runtime.adapters.remove(memberId).catch(() => {})
      legacy.disposeMember?.(memberId)
    },
    async dispose() {
      // Runtime adapters are released with the Runtime itself, after rooms and storage close.
      adapters.clear()
      legacy.dispose()
    },
    counts: () => ({ ...counts }),
  }
}
