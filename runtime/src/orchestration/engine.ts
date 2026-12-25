import type { Plan, PlanCall } from '../contracts/plan.js'
import { planSchema } from '../contracts/plan.js'
import type { TaskPhase } from '../contracts/controls.js'

export interface BoundCall extends PlanCall {
  id: string
  kind: 'call'
  memberId: string
}

export type Flow =
  | BoundCall
  | { id: string; kind: 'sequence' | 'parallel'; steps: Flow[] }
  | { id: string; kind: 'if'; test: BoundCall; yes: Flow[]; no: Flow[] }
  | { id: string; kind: 'repeat'; test: BoundCall; steps: Flow[]; maxIterations: number; variants?: LoopVariant[] }

export interface LoopVariant {
  parents: number[]
  start: number
  end: number
  steps: Flow[]
  test: BoundCall
}

export function cycle(node: Extract<Flow, { kind: 'repeat' }>, rounds: readonly number[]) {
  const at = rounds.at(-1)!
  const variants = node.variants ?? []
  for (let i = variants.length - 1; i >= 0; i--) {
    const v = variants[i]!
    if (v.start <= at && at <= v.end && v.parents.length === rounds.length - 1 &&
      v.parents.every((n, j) => n === rounds[j])) return v
  }
  return node
}

export type Slot = 'sequence' | 'parallel' | 'if' | 'then' | 'else' | 'repeat' | 'until'
export type NodeState = 'pending' | 'ready' | 'queued' | 'running' | 'completed' | 'skipped' | 'blocked'

export interface TaskFact {
  taskId: string
  executionId: string | null
  phase: TaskPhase
  decision?: boolean
}

export interface NodeView {
  id: string
  kind: Flow['kind']
  state: NodeState
  rounds: number[]
  parent?: string
  slot?: Slot
  agent?: string
  memberId?: string
  prompt?: string
  task?: TaskFact
  maxIterations?: number
  reason?: 'judgment-missing' | 'iteration-limit' | 'task-stopped'
}

export interface ReadyCall {
  call: BoundCall
  rounds: number[]
  judgment: boolean
}

export interface Evaluation {
  state: NodeState
  nodes: NodeView[]
  ready: ReadyCall[]
}

/** A plan revision is deliberately absent. Unaffected nodes survive edits. */
export function occurrence(nodeId: string, rounds: readonly number[]): string {
  return JSON.stringify([nodeId, ...rounds])
}

/** Resolve every handle at admission, including unselected branches. */
export function bindPlan(input: Plan, roster: ReadonlyMap<string, string>, nextId: () => string): Flow {
  const call = (value: PlanCall, id: string): BoundCall => {
    const memberId = roster.get(value.agent)
    if (!memberId) throw Object.assign(new Error('unknown-recipient'), { code: 'unknown-recipient' })
    return { kind: 'call', id, memberId, ...value }
  }
  function bind(value: Plan): Flow {
    const id = nextId()
    if ('agent' in value) return call(value, id)
    if ('sequence' in value) return { kind: 'sequence', id, steps: value.sequence.map(bind) }
    if ('parallel' in value) return { kind: 'parallel', id, steps: value.parallel.map(bind) }
    if ('if' in value) return {
      kind: 'if', id, test: call(value.if, nextId()),
      yes: value.then.map(bind), no: value.else?.map(bind) ?? []
    }
    return {
      kind: 'repeat', id, steps: value.repeat.map(bind), test: call(value.until, nextId()),
      maxIterations: value.maxIterations
    }
  }
  return bind(planSchema.parse(input))
}

export function calls(node: Flow): BoundCall[] {
  switch (node.kind) {
    case 'call': return [node]
    case 'if': return [node.test, ...node.yes.flatMap(calls), ...node.no.flatMap(calls)]
    case 'repeat': return [...node.steps.flatMap(calls), node.test,
    ...(node.variants ?? []).flatMap(v => [...v.steps.flatMap(calls), v.test])]
    default: return node.steps.flatMap(calls)
  }
}

export function definition(node: Flow): Plan {
  const plain = ({ agent, prompt }: BoundCall): PlanCall => ({ agent, prompt })
  switch (node.kind) {
    case 'call': return plain(node)
    case 'sequence': return { sequence: node.steps.map(definition) }
    case 'parallel': return { parallel: node.steps.map(definition) }
    case 'if': return {
      if: plain(node.test), then: node.yes.map(definition),
      ...(node.no.length && { else: node.no.map(definition) })
    }
    case 'repeat': return { repeat: node.steps.map(definition), until: plain(node.test), maxIterations: node.maxIterations }
  }
}

function callState(fact: TaskFact, judgment: boolean): NodeState {
  switch (fact.phase) {
    case 'queued': case 'deferred': return 'queued'
    case 'running': case 'dispatching': case 'cancelling': return 'running'
    case 'completed': return judgment && fact.decision === undefined ? 'blocked' : 'completed'
    default: return 'blocked'
  }
}

type Mode = 'visit' | 'pending' | 'skipped'

/** Derive the frontier from committed Task facts. No callbacks, mutations or
 * random IDs. Holding a plan only suppresses dispatch, never settlement. */
export function evaluate(root: Flow, facts: ReadonlyMap<string, TaskFact>): Evaluation {
  const ready: ReadyCall[] = []
  const nodes: NodeView[] = []
  function series(items: Flow[], rounds: number[], parent: string, slot: Slot, mode: Mode): NodeState {
    let state: NodeState = mode === 'visit' ? 'completed' : mode
    for (const item of items) {
      const next = visit(item, rounds, mode, parent, slot)
      if (mode === 'visit') {
        state = next
        if (state !== 'completed') mode = 'pending'
      }
    }
    return state
  }
  function visit(node: Flow, rounds: number[], mode: Mode, parent?: string, slot?: Slot): NodeState {
    const view: NodeView = {
      id: node.id, kind: node.kind, state: 'pending', rounds,
      ...(parent && { parent }), ...(slot && { slot })
    }
    nodes.push(view)
    switch (node.kind) {
      case 'call': {
        const judgment = slot === 'if' || slot === 'until'
        const task = mode === 'visit' ? facts.get(occurrence(node.id, rounds)) : undefined
        view.agent = node.agent
        view.memberId = node.memberId
        view.prompt = node.prompt
        if (mode !== 'visit') view.state = mode
        else if (!task) {
          view.state = 'ready'
          ready.push({ call: node, rounds, judgment })
        } else {
          view.task = task
          view.state = callState(task, judgment)
          if (view.state === 'blocked') view.reason = task.phase === 'completed' ? 'judgment-missing' : 'task-stopped'
        }
        break
      }
      case 'sequence':
        view.state = series(node.steps, rounds, node.id, 'sequence', mode)
        break
      case 'parallel': {
        const states = node.steps.map(step => visit(step, rounds, mode, node.id, 'parallel'))
        view.state = mode !== 'visit' ? mode : states.find(s => s === 'blocked') ??
          states.find(s => s === 'running') ?? states.find(s => s === 'ready') ??
          states.find(s => s === 'queued') ?? 'completed'
        break
      }
      case 'if': {
        const state = visit(node.test, rounds, mode, node.id, 'if')
        const chosen = state === 'completed' ? facts.get(occurrence(node.test.id, rounds))?.decision : undefined
        const waiting = mode === 'skipped' ? 'skipped' : 'pending'
        const yes = series(node.yes, rounds, node.id, 'then', chosen === undefined ? waiting : chosen ? 'visit' : 'skipped')
        const no = series(node.no, rounds, node.id, 'else', chosen === undefined ? waiting : chosen ? 'skipped' : 'visit')
        view.state = chosen === undefined ? state : chosen ? yes : no
        break
      }
      case 'repeat': {
        // Previous rounds remain in Task history. Show only the current round in the live tree.
        const start = nodes.length
        view.maxIterations = node.maxIterations
        for (let round = 1; round <= node.maxIterations; round++) {
          nodes.length = start
          const path = [...rounds, round]
          view.rounds = path
          const version = cycle(node, path)
          const body = series(version.steps, path, node.id, 'repeat', mode)
          const test = visit(version.test, path, body === 'completed' ? 'visit' :
            mode === 'skipped' ? 'skipped' : 'pending', node.id, 'until')
          view.state = body === 'completed' ? test : body
          if (view.state !== 'completed' || facts.get(occurrence(version.test.id, path))?.decision) break
          if (round === node.maxIterations) {
            view.state = 'blocked'
            view.reason = 'iteration-limit'
          }
        }
        break
      }
    }
    return view.state
  }
  const state = visit(root, [], 'visit')
  return { state, nodes, ready }
}
