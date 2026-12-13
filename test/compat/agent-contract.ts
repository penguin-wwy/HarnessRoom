/**
 * Compile-time guard: the plugin's Runtime port must stay compatible with the Runtime's own
 * contracts. This file is only type-checked (tsconfig.compat.json) and is never built or shipped.
 */
import type {
  AgentAdapter as RuntimeAdapter, AgentEvent as RuntimeEvent, AgentSpec as RuntimeSpec,
  AgentUpdate as RuntimeUpdate, DispatchResult as RuntimeDispatch, ExecutionRequest as RuntimeRequest,
} from '../../runtime/src/contracts/agent.js'
import type {
  AgentAdapter, AgentEvent, AgentSpec, AgentUpdate, DispatchResult, ExecutionRequest,
} from '../../src/integrations/dsh/runtime-port.js'

type Extends<A, B> = [A] extends [B] ? true : false
const check = <T extends true>(_value: T): void => {}

// A migrated member (kimi or codex) is described by the Runtime's own spec and request.
check<Extends<AgentSpec & { kind: 'kimi' | 'codex' }, RuntimeSpec>>(true)
check<Extends<ExecutionRequest, RuntimeRequest>>(true)
// The Runtime's results and events are accepted unchanged; the port only adds a model report.
check<Extends<RuntimeDispatch, DispatchResult>>(true)
check<Extends<RuntimeUpdate, AgentUpdate>>(true)
check<Extends<RuntimeEvent, AgentEvent>>(true)
// An adapter written against the port satisfies the Runtime's adapter contract.
check<Extends<AgentAdapter, RuntimeAdapter>>(true)
