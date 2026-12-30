import { randomUUID } from 'node:crypto'
import { planSchema } from '../contracts/plan.js'
import type { PlanView } from '../contracts/orchestration.js'
import { bindPlan, calls, cycle, definition, type Flow, type LoopVariant } from './engine.js'
import type { StoredPlan } from './records.js'
import { invalid } from '../room/segments.js'

export interface EditPosition {
  planId: string
  revision: number
  key: string
  label: string
  kind: 'gap' | 'tail' | 'step' | 'template'
  scope?: { parent: number; slot: 'sequence' | 'parallel' | 'then' | 'else' | 'repeat'; node?: number; rounds: number[] }
  removable: boolean
  apply(value?: Flow): Flow
}

type Write = (node: Flow) => Flow
type ListWrite = (nodes: Flow[]) => Flow

// A new predecessor can change even an otherwise identical future invocation.
// Never rebind a retained handle to a freshly added, similarly named member.
function renew(node: Flow) {
  return bindPlan(definition(node), new Map(calls(node).map(c => [c.agent, c.memberId])), () => randomUUID())
}

/** Closures and stable keys stay in the host. Only the ephemeral short references
 * and human-readable boundaries are shown to the model. Rebuild before commit. */
export function positions(plan: StoredPlan, view: PlanView, locked: ReadonlySet<string>): EditPosition[] {
  if (plan.cancelled || (view.state === 'completed' && !plan.holds.length)) return []
  const result: EditPosition[] = []
  const rows = new Map(view.nodes.map(n => [n.id, n]))
  const number = new Map(view.nodes.map((n, i) => [n.id, i + 1]))
  const pending = (node: Flow): boolean => mutable(node.id)
  function mutable(id: string): boolean {
    const item = rows.get(id)!
    return ['pending', 'ready', 'queued'].includes(item.state) &&
      !(item.kind === 'repeat' && item.rounds.at(-1)! > 1) &&
      (!item.task || !locked.has(item.task.taskId)) &&
      view.nodes.every(child => child.parent !== id || mutable(child.id))
  }

  function offer(kind: EditPosition['kind'], id: string, label: string, removable: boolean, write: (v?: Flow) => Flow,
    scope?: EditPosition['scope']) {
    result.push({
      planId: plan.id, revision: plan.revision, kind, label, removable, key: id, scope, apply: value => {
        if (!value && !removable) invalid('invalid-target')
        const tree = write(value)
        if (!planSchema.safeParse(definition(tree)).success) invalid('invalid-plan')
        return tree
      }
    })
  }

  function list(nodes: Flow[], owner: Flow, part: NonNullable<EditPosition['scope']>['slot'], write: ListWrite, min: number, parallel = false) {
    const scope = rows.get(owner.id)!
    const context = part + ' of #' + number.get(owner.id) + (scope.rounds.length ? ' round ' + scope.rounds.join('.') : '')
    const key = [owner.id, part, ...scope.rounds].join('/')
    const canFollow = (i: number) => parallel || nodes.slice(i).every(pending)
    const suffix = (i: number) => parallel ? nodes.slice(i) : nodes.slice(i).map(renew)
    const end = nodes.length
    for (let i = 0; i <= end; i++) {
      const child = nodes[i]
      const location = { parent: number.get(owner.id)!, slot: part, node: child && number.get(child.id), rounds: scope.rounds }
      const label = child ? '#' + number.get(child.id) : 'end'
      const prefix = nodes.slice(0, i)
      if (canFollow(i)) {
        offer('gap', key + '/gap/' + i, context + ' before ' + label, false,
          value => write([...prefix, value!, ...suffix(i)]), location)
        if (child && !parallel) {
          offer('tail', key + '/tail/' + i, context + ' from ' + label + ' through end', i >= min,
            value => write(value ? [...prefix, value] : prefix), location)
        }
      }
      if (!child || !canFollow(i + 1)) continue
      if (pending(child) && (parallel || i !== end - 1)) {
        offer('step', key + '/step/' + i, context + ' only ' + label, end > min,
          value => write([...prefix, ...(value ? [value] : []), ...suffix(i + 1)]), location)
      }
      descend(child, next => write([...prefix, next, ...suffix(i + 1)]))
    }
  }

  function descend(node: Flow, write: Write) {
    const row = rows.get(node.id)
    if (!row || row.state === 'completed' || row.state === 'skipped') return
    switch (node.kind) {
      case 'call': return
      case 'sequence':
      case 'parallel':
        list(node.steps, node, node.kind, steps => write({ ...node, steps }), node.kind === 'sequence' ? 1 : 2, node.kind === 'parallel')
        return
      case 'if': {
        const test = rows.get(node.test.id)!
        if (test.task?.decision !== false) list(node.yes, node, 'then', yes => write({ ...node, yes }), 1)
        if (test.task?.decision !== true) list(node.no, node, 'else', no => write({ ...node, no }), 0)
        return
      }
      case 'repeat': {
        const rounds = row.rounds
        const index = rounds.at(-1)!
        const parents = rounds.slice(0, -1)
        const body = cycle(node, rounds)
        const amend = (start: number, end: number, steps: Flow[], test: LoopVariant['test']) => {
          if (!steps.length) invalid('invalid-plan')
          const variants = [...node.variants ?? [], { start, end, parents, steps, test: { ...test, id: randomUUID() } }]
          return write({ ...node, variants })
        }
        if (pending(body.test)) {
          list(body.steps, node, 'repeat', steps => amend(index, index, steps, body.test), 1)
        }
        if (index < node.maxIterations && rows.get(body.test.id)?.task?.decision !== true) {
          const next = cycle(node, [...parents, index + 1])
          offer('template', [node.id, 'next', ...rounds].join('/'),
            'body of #' + number.get(node.id) + ' starting at round ' + (index + 1), false,
            value => amend(index + 1, node.maxIterations, [value!], next.test),
            { parent: number.get(node.id)!, slot: 'repeat', rounds: [...parents, index + 1] })
        }
      }
    }
  }
  if (pending(plan.tree)) offer('step', 'root', 'entire unstarted plan', false, value => value!)
  descend(plan.tree, v => v)
  if (plan.tree.kind !== 'sequence') {
    offer('gap', 'append', 'after the entire plan', false, value => ({
      kind: 'sequence', id: randomUUID(), steps: [plan.tree, value!],
    }))
  }
  return result
}

export function availableEdits(plans: StoredPlan[], views: PlanView[], locked: ReadonlySet<string>) {
  const all = new Map<string, EditPosition>()
  const counters = { step: 0, tail: 0, gap: 0, template: 0 }
  for (const [i, view] of views.entries()) {
    const plan = plans.find(p => p.id === view.id)
    if (!plan) continue
    for (const where of positions(plan, view, locked)) {
      const name = where.kind + '_' + (++counters[where.kind])
      all.set(name, { ...where, label: 'plan_' + (i + 1) + ' ' + where.label })
    }
  }
  return all
}
