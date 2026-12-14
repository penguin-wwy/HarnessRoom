/**
 * Legacy v1 rooms: one execution, one path. Migrated members run on the Runtime's
 * adapter registry; CLI and MiniMax members stay on the legacy adapters. A refusal
 * never falls back to the other path.
 */
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { publicFailure } from '../../failure.js'
import type {
  AdapterBinding, AgentAdapter, AgentEvent, AgentKind, AgentSpec, DispatchResult, PostCommitAck,
  PreparedRemoteMember, RemoteConfigurationCode, RemoteKind, RemoteMemberInput,
} from '../../../vendor/agent-room-runtime/index.js'
import type { Runtime } from './runtime.js'

export type Route = 'runtime' | 'compat' | 'unavailable'

interface MemberLike {
  id: string
  handle: string
  roomId?: string
  adapter: {
    kind: string
    transport?: string
    cwd?: string
    model?: string
    preset?: string
    provider?: string
    permission?: string
    sessionId?: string
    bindingKey?: string
    firstTurnPending?: boolean
    home?: string
    env?: Readonly<Record<string, unknown>>
    command?: string
    args?: readonly string[]
    profileRef?: string
  }
}

export interface LegacyRunSpec {
  member: MemberLike
  context: unknown
  /** Host-generated identity for this execution; the bridge echoes it back. */
  executionId?: string
  onDelta?: (text: string) => void
  onReplace?: (text: string) => void
  onModel?: (selection: unknown) => void
}

export interface LegacyReply {
  text: string
  sessionId: string
  status?: string
  /** Public terminal error for an admitted failed or interrupted execution. */
  error?: string
  /** The original execution id of this accepted terminal. */
  executionId?: string
  /** One-shot private confirmation for the settlement owner. Never persisted. */
  confirm?: PostCommitAck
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

/** Only categorical repair guidance crosses this boundary; raw member settings never do. */
const CONFIGURATION_MESSAGES: Readonly<Record<RemoteConfigurationCode, string>> = {
  'invalid-configuration': '旧成员配置不完整或无效。请核对工作目录、传输方式和模型设置后重试',
  'unsupported-transport': '该后端不支持这个成员记录的传输方式。请保留原记录，改用受支持的传输方式重建成员',
  'unsupported-permission': '该后端不支持这个成员记录的权限值。请改用后端支持的权限后重试',
  'external-override': 'Codex app-server 使用现有服务的账号环境，不能应用 home、env、command 或 args 覆盖。请移除这些覆盖后重试',
  'unmatched-profile': '旧启动配置没有唯一匹配的受控配置。请在插件配置的 kimiProfiles 中提供唯一匹配的配置，或移除 home、env、command 覆盖后重试',
  'binding-mismatch': '已保存的会话绑定与当前身份、目录或配置不一致。请恢复原来的身份和配置，或移除该成员后重新添加',
  'binding-key-required': '旧会话缺少与当前身份匹配的绑定。请恢复原始身份与权限，或移除该成员后重新添加',
}

type ConfigurationFailure = Error & { public: true; code: RemoteConfigurationCode }

function configurationCode(error: unknown): RemoteConfigurationCode | undefined {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  return typeof code === 'string' && Object.hasOwn(CONFIGURATION_MESSAGES, code)
    ? code as RemoteConfigurationCode : undefined
}

function configurationFailure(member: MemberLike, code: RemoteConfigurationCode): ConfigurationFailure {
  const error = new Error(`${label(member)} 无法启动：${CONFIGURATION_MESSAGES[code]}（${code}）`) as ConfigurationFailure
  error.public = true
  error.code = code
  return error
}

/** Pass only the known legacy fields; private settings stay out of the IPC spec. */
function remoteInput(member: MemberLike, kind: RemoteKind, cwd: string): RemoteMemberInput {
  const adapter = member.adapter
  return {
    memberId: member.id,
    kind,
    cwd,
    ...(adapter.transport === undefined ? {} : { transport: adapter.transport }),
    ...(adapter.model === undefined || adapter.model === '' ? {} : { model: adapter.model }),
    ...(adapter.permission === undefined ? {} : { permission: adapter.permission }),
    ...(adapter.home === undefined ? {} : { home: adapter.home }),
    ...(adapter.env === undefined ? {} : { env: adapter.env }),
    ...(adapter.command === undefined ? {} : { command: adapter.command }),
    ...(adapter.args === undefined ? {} : { args: adapter.args }),
    ...(adapter.profileRef === undefined ? {} : { profileRef: adapter.profileRef }),
  }
}

/** The prior binding comes only from the saved record; an old session is never stamped. */
function priorFor(member: MemberLike, kind: AgentKind, cwd: string): AdapterBinding | undefined {
  const saved = member.adapter.sessionId
  if (typeof saved !== 'string' || saved === '') return undefined
  return {
    memberId: member.id,
    kind,
    cwd,
    sessionId: saved,
    firstTurnPending: member.adapter.firstTurnPending === true,
    ...(typeof member.adapter.bindingKey === 'string' && member.adapter.bindingKey !== ''
      ? { bindingKey: member.adapter.bindingKey } : {}),
  }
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

/** A bounded retry wait that releases its timer and listener on abort. */
function waitForRetry(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout>
    const onAbort = (): void => {
      clearTimeout(timer)
      resolve(false)
    }
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

interface Registration {
  adapter: AgentAdapter
  spec: AgentSpec
  bindingKey?: string
  stopBinding?: () => void
}

export function createRoutingAdapters(options: {
  legacy: LegacyAdapters
  runtime: Runtime
  /** Schedule a private store write after a remote binding changes. */
  persistBinding?: () => void
}): RoutingAdapters {
  const { legacy, runtime, persistBinding } = options
  const adapters = new Map<string, Registration>()
  const controllers = new Map<string, AbortController>()
  const counts: Record<Route, number> = { runtime: 0, compat: 0, unavailable: 0 }

  const begin = (memberId: string): { signal: AbortSignal; done: () => void } => {
    controllers.get(memberId)?.abort()
    const controller = new AbortController()
    controllers.set(memberId, controller)
    return {
      signal: controller.signal,
      done: () => {
        if (controllers.get(memberId) === controller) controllers.delete(memberId)
      },
    }
  }

  const forget = (memberId: string): Registration | undefined => {
    const registration = adapters.get(memberId)
    if (registration === undefined) return undefined
    adapters.delete(memberId)
    try {
      registration.stopBinding?.()
    } catch {
      // A binding observer must not keep its adapter alive.
    }
    return registration
  }

  const retire = async (memberId: string): Promise<void> => {
    if (forget(memberId) === undefined) return
    await runtime.adapters.remove(memberId)
  }

  /**
   * Mirror binding changes into the member's private record. A saved session keeps
   * its historical fingerprint; only a session created here may be stamped with the
   * current one. Resetting abandons the old reference.
   */
  const watchBinding = (member: MemberLike, adapter: AgentAdapter, historical: boolean): (() => void) | undefined => {
    let savedSession = historical
    const save = (): void => {
      const sessionId = adapter.sessionId
      if (sessionId === undefined || sessionId === '') {
        const had = member.adapter.sessionId !== undefined || member.adapter.bindingKey !== undefined
          || member.adapter.firstTurnPending !== undefined
        if (!had) return
        delete member.adapter.sessionId
        delete member.adapter.bindingKey
        delete member.adapter.firstTurnPending
        savedSession = false
        persistBinding?.()
        return
      }
      if (savedSession) return
      let changed = false
      if (member.adapter.sessionId !== sessionId) {
        member.adapter.sessionId = sessionId
        changed = true
      }
      if (adapter.bindingKey !== undefined && member.adapter.bindingKey !== adapter.bindingKey) {
        member.adapter.bindingKey = adapter.bindingKey
        changed = true
      }
      if (adapter.firstPromptPending !== undefined && member.adapter.firstTurnPending !== adapter.firstPromptPending) {
        member.adapter.firstTurnPending = adapter.firstPromptPending
        changed = true
      }
      if (changed) persistBinding?.()
    }
    return adapter.subscribeBinding?.(save)
  }

  const acquire = async (member: MemberLike): Promise<AgentAdapter> => {
    const cwd = member.adapter.cwd ?? process.cwd()
    const base = {
      memberId: member.id,
      cwd,
      ...(member.adapter.model === undefined || member.adapter.model === '' ? {} : { model: member.adapter.model }),
    }
    if (member.adapter.kind === 'dsh') {
      const existing = adapters.get(member.id)
      if (existing !== undefined) return existing.adapter
      const spec: AgentSpec = {
        ...base, kind: 'dsh',
        ...(member.roomId === undefined ? {} : { roomId: member.roomId }),
        ...(member.adapter.provider === undefined ? {} : { provider: member.adapter.provider }),
        ...(member.adapter.preset === undefined ? {} : { preset: member.adapter.preset }),
        ...(member.adapter.permission === undefined ? {} : { permission: member.adapter.permission }),
      }
      const prior = priorFor(member, 'dsh', cwd)
      try {
        const adapter = runtime.adapters.register(spec, prior)
        adapters.set(member.id, { adapter, spec })
        return adapter
      } catch (error) {
        // The member stays in the room; the refusal says which backend could not start.
        throw publicFailure(label(member), '启动', error)
      }
    }
    const kind = member.adapter.kind
    if (kind !== 'kimi' && kind !== 'codex') throw publicFailure(label(member), '', { category: '后端不可用' })
    const prior = priorFor(member, kind, cwd)
    let prepared: PreparedRemoteMember
    try {
      prepared = runtime.prepareRemoteMember(remoteInput(member, kind, cwd), prior)
    } catch (error) {
      const code = configurationCode(error)
      if (code !== undefined) throw configurationFailure(member, code)
      throw publicFailure(label(member), '启动', error)
    }
    const existing = adapters.get(member.id)
    if (existing !== undefined) {
      if (existing.bindingKey === prepared.bindingKey && isDeepStrictEqual(existing.spec, prepared.spec)) {
        return existing.adapter
      }
      if (existing.bindingKey !== prepared.bindingKey
        && (prior !== undefined || existing.adapter.sessionId !== undefined)) {
        throw configurationFailure(member, 'binding-mismatch')
      }
      // A non-binding setting changed, or a never-bound adapter predates a new
      // configuration. Replace the instance instead of reusing stale settings.
      try {
        await retire(member.id)
      } catch (error) {
        throw publicFailure(label(member), '启动', error)
      }
    }
    try {
      const adapter = runtime.adapters.register(prepared.spec, prior)
      const stopBinding = watchBinding(member, adapter, prior !== undefined)
      adapters.set(member.id, {
        adapter, spec: prepared.spec, bindingKey: prepared.bindingKey,
        ...(stopBinding === undefined ? {} : { stopBinding }),
      })
      return adapter
    } catch (error) {
      const code = configurationCode(error)
      if (code !== undefined) throw configurationFailure(member, code)
      throw publicFailure(label(member), '启动', error)
    }
  }

  const runOnRuntime = async (spec: LegacyRunSpec): Promise<LegacyReply> => {
    const { member } = spec
    const adapter = await acquire(member)
    const queue = runtime.adapters.acknowledgements(member.id)
    const executionId = typeof spec.executionId === 'string' && spec.executionId !== ''
      ? spec.executionId : randomUUID()
    const request = { taskId: `turn-${executionId}`, executionId, input: legacy.prompt(spec.context) }
    const { signal, done } = begin(member.id)
    const unsubscribe = adapter.subscribe((event: AgentEvent) => {
      if (event.executionId !== executionId) return
      if (event.name === 'text.delta') spec.onDelta?.(event.text)
      else if (event.name === 'text.replace') spec.onReplace?.(event.text)
      else if (event.name === 'model.reported') spec.onModel?.({ model: event.model, reasoningEffort: event.reasoningEffort })
    })
    let result: DispatchResult
    try {
      let retryMs = 25
      while (true) {
        if (!await queue.waitForCapacity(signal)) {
          throw publicFailure(label(member), '执行', { category: '已取消' })
        }
        try {
          const outcome = await adapter.execute(request)
          if (outcome.status !== 'busy') {
            result = outcome
            break
          }
        } catch (error) {
          throw publicFailure(label(member), '执行', error)
        }
        // Busy is a pre-admission refusal. Reuse the same execution identity
        // after a bounded backoff; no result exists to acknowledge.
        if (!await waitForRetry(retryMs, signal)) {
          throw publicFailure(label(member), '执行', { category: '已取消' })
        }
        retryMs = Math.min(retryMs * 2, 2000)
      }
    } finally {
      unsubscribe()
      done()
    }
    // Capture the private confirmation before mapping the original result. The
    // Hub calls it only after its own receipt and reply commit.
    const confirm = queue.afterCommit(executionId, result)
    const sessionId = adapter.sessionId ?? ''
    const terminal = (status: string, text: string, error?: string): LegacyReply => ({
      text, sessionId, status, executionId, confirm,
      ...(error === undefined ? {} : { error }),
    })
    // Only a completed turn is routable; the hub routes mentions for status ok alone.
    if (result.status === 'completed') return terminal('ok', result.text)
    if (result.status === 'cancelled') return terminal('cancelled', '')
    if (result.status === 'truncated') return terminal('truncated', result.text)
    if (result.status === 'refused') return terminal('refused', result.text)
    if (result.status === 'interrupted') {
      return terminal('interrupted', '', publicFailure(label(member), '执行', { category: '连接中断' }).message)
    }
    return terminal('failed', '', publicFailure(label(member), '执行', { category: '执行失败' }).message)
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
      controllers.get(memberId)?.abort()
      controllers.delete(memberId)
      forget(memberId)
      // The hub is synchronous; a failure to release must not block removing the member.
      void runtime.adapters.remove(memberId).catch(() => {})
      legacy.disposeMember?.(memberId)
    },
    async dispose() {
      // Runtime adapters are released with the Runtime itself, after rooms and storage close.
      for (const controller of controllers.values()) controller.abort()
      controllers.clear()
      for (const registration of adapters.values()) {
        try {
          registration.stopBinding?.()
        } catch {
          // A failed observer must not block unloading.
        }
      }
      adapters.clear()
      legacy.dispose()
    },
    counts: () => ({ ...counts }),
  }
}
