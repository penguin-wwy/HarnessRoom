import type { Message, NodeView, OrchestrationView, PanelHost, PlanView } from './v2.js'

/** No timers or transport. IDs deliberately distinguish an idle future node from a queued task. */
export type PlanExample = 'rules' | 'initial' | 'fixing' | 'review' | 'approval' | 'question' | 'inserted' | 'recovery'

export function mockOrchestration(phase: PlanExample): OrchestrationView {
  if (phase === 'rules') return { enabled: false, status: 'off', revision: 0, plans: [], requests: [] }
  const ready = phase === 'initial'
  const fixing = phase === 'fixing'
  const inserted = phase === 'inserted'
  const question = phase === 'question'
  const recovering = phase === 'recovery'
  const nodes: NodeView[] = [
    { id: 'N1', kind: 'sequence', rounds: [], state: ready ? 'ready' : question ? 'completed' : 'running' },
    {
      id: 'N2', parent: 'N1', slot: 'sequence', kind: 'call', agent: 'dev', memberId: 'm1', rounds: [],
      prompt: '修复 S3', state: ready ? 'ready' : fixing ? 'running' : 'completed',
      ...(!ready && { task: { taskId: 'T1', executionId: 'E1', phase: fixing ? 'running' : 'completed' } })
    },
  ]
  if (inserted) nodes.push({
    id: 'N4', parent: 'N1', slot: 'sequence', kind: 'call', rounds: [],
    agent: 'tester', memberId: 'm3', state: 'running', prompt: '执行回归测试',
    task: { taskId: 'T3', executionId: 'E3', phase: 'running' }
  })
  nodes.push({
    id: inserted ? 'N5' : 'N3', parent: 'N1', slot: 'sequence', kind: 'call', rounds: [],
    agent: 'review', memberId: 'm2', prompt: '复审本次修复',
    state: question ? 'completed' : phase === 'review' ? 'queued' : 'pending',
    ...((question || phase === 'review') && {
      task: {
        taskId: 'T2', executionId: question ? 'E2' : null,
        phase: question ? 'completed' : 'queued'
      }
    })
  })
  const plan: PlanView = {
    id: 'P1', revision: inserted ? 2 : 1, sourceMessageId: 'M1',
    paused: false, holds: recovering ? ['Q2'] : [], nodes, state: question ? 'completed' : 'active',
    changes: inserted ? [{ revision: 2, messageId: 'M3', added: ['N4', 'N5'], removed: ['N3'] }] : []
  }
  const view: OrchestrationView = {
    revision: 3, enabled: true, status: recovering ? 'error' : 'idle',
    config: { kind: 'codex', name: '项目管家', model: 'gpt-6.3-astra', reasoningEffort: 'high' },
    requests: [{ id: 'Q1', messageId: 'M1', responseId: 'M2', action: 'create_plan', planId: 'P1', state: 'applied', createdAt: 1 }],
    plans: [plan]
  }
  if (question) view.requests.push({
    id: 'Q2', messageId: 'M4', responseId: 'M5', action: 'ask_user',
    state: 'waiting', options: ['再修一轮', '到此结束'], createdAt: 2
  })
  if (phase === 'approval') {
    plan.holds.push('Q2')
    view.requests.push({
      id: 'Q2', messageId: 'M3', action: 'update_plan', state: 'awaiting_approval', createdAt: 2,
      review: {
        text: '建议将复审改为回归测试。',
        issues: [{ code: 'incomplete-plan', agents: ['review'] }],
        edit: { planId: 'P1', revision: 1, kind: 'tail', scope: { parent: 1, slot: 'sequence', node: 3, rounds: [] },
          removed: ['@review 复审本次修复'] },
        steps: [{ kind: 'call', depth: 0, agent: 'tester', prompt: '执行回归测试' }]
      }
    })
  }
  if (recovering) view.requests.push({ id: 'Q2', messageId: 'M3', state: 'interrupted', error: 'interrupted', createdAt: 2 })
  return view
}

/** Opt-in fixture for the panel preview. It never talks to a model or a room service. */
export function withOrchestration<T extends PanelHost>(host: T, example: PlanExample): T {
  const snapshots = new Map<string, { view: OrchestrationView; messages: Message[] }>()
  const get = host.getState.bind(host)
  host.getState = async id => {
    const original = await get(id)
    if (original.room.contextMode === 'direct') return original
    let row = snapshots.get(id)
    if (!row) {
      const view = mockOrchestration(example)
      const roles = original.members
      const aliases = [roles[1], roles[0], roles[2]]
      for (const node of view.plans.flatMap(p => p.nodes)) {
        const target = node.memberId && aliases[Number(node.memberId.slice(1)) - 1]
        if (target) { node.agent = target.handle; node.memberId = target.id }
      }
      const review = view.requests.find(q => q.review)?.review
      if (review?.edit && aliases[1] && aliases[2]) {
        review.issues[0]!.agents = [aliases[1].handle]
        review.edit.removed = ['@' + aliases[1].handle + ' 复审本次修复']
        review.steps[0]!.agent = aliases[2].handle
      }
      const notes = [
        '请先修复 S3 的缓存失效问题，完成后再独立复审一次。',
        '我会先安排修复，等变更说明发布后再启动复审。',
        example === 'inserted' ? '复审之前请加一轮回归测试。' : '已修复缓存失效问题，变更和测试说明已发布。',
        '复审发现两项边界条件仍未覆盖，建议补充修复。',
        '是否让开发成员再修复一轮，然后重新复审？',
      ]
      const count = example === 'rules' ? 0 : example === 'question' ? 5 : ['initial', 'fixing'].includes(example) ? 2 : 3
      const messages = notes.slice(0, count).map((text, i): Message => {
        const member = i === 2 && example !== 'inserted' ? aliases[0] : i === 3 ? aliases[1] : undefined
        const coordinator = i === 1 || i === 4
        return {
          id: 'M' + (i + 1), seq: i + 1, text, kind: 'chat', source: null, segments: [], hop: 0,
          createdAt: new Date(Date.UTC(2026, 11, 25, 10, 32 + i)).toISOString(),
          ...(coordinator && { coordinator: true }),
          from: member ? { kind: 'member', id: member.id, name: member.name, handle: member.handle, role: member.role } :
            coordinator ? {
              kind: 'system', name: view.config?.name ?? 'Coordinator',
              ...(view.config?.model && { modelInfo: {
                model: view.config.model, reasoningEffort: view.config.reasoningEffort ?? null, source: 'reported' as const
              } })
            } : { kind: 'human', name: 'User' }
        }
      })
      row = { view, messages }
      snapshots.set(id, row)
    }
    const mock = structuredClone(row)
    return {
      ...original, capabilities: { ...original.capabilities, actions: original.capabilities?.actions ?? [], orchestration: true },
      messages: [...mock.messages, ...original.messages.map(m => ({ ...m, seq: m.seq + mock.messages.length }))],
      orchestration: mock.view
    }
  }
  function find(room: string) {
    const row = snapshots.get(room)
    if (!row) throw new Error('unknown-room')
    return row
  }
  host.orchestrate = async input => {
    const { view } = find(input.room)
    if (input.expectedRevision !== view.revision) throw new Error('stale-control')
    if (input.action === 'configure') {
      view.enabled = true
      view.config = input.config
      view.status = 'configured'
    } else if (input.action === 'disable') {
      view.enabled = false
      view.status = 'off'
      delete view.config
    } else if ('planId' in input) {
      const plan = view.plans.find(p => p.id === input.planId)!
      if (input.action === 'cancel') plan.state = 'cancelled'
      else plan.paused = input.action === 'pause'
    } else {
      const q = view.requests.find(r => r.id === input.coordinationId)!
      if (input.action === 'approve' || input.action === 'reject') {
        if (!q.review) throw new Error('stale-control')
        const plan = view.plans.find(p => p.id === q.review?.edit?.planId)
        if (plan) {
          plan.holds = plan.holds.filter(id => id !== q.id)
          if (input.action === 'approve') {
            plan.revision++
            const step = q.review.steps[0]!
            plan.nodes.splice(-1, 1, { id: 'N4', parent: 'N1', slot: 'sequence', kind: 'call',
              rounds: [], agent: step.agent, prompt: step.prompt, state: 'pending' })
          }
        }
        q.state = input.action === 'approve' ? 'applied' : 'rejected'
        delete q.review
      } else {
        q.state = input.action === 'abandon' ? 'abandoned' : 'pending'
        view.status = input.action === 'abandon' ? 'idle' : 'running'
      }
    }
    view.revision++
    return { version: 2, ok: true, accepted: true, requestId: input.requestId }
  }
  host.askCoordinator = async input => {
    const { view, messages } = find(input.room)
    const message: Message = {
      id: 'M' + (messages.length + 1), seq: messages.length + 1, text: input.text, kind: 'chat',
      from: { kind: 'human', name: 'User' }, source: null, segments: [], hop: 0, createdAt: new Date().toISOString()
    }
    messages.push(message)
    if (input.questionId) view.requests.find(r => r.id === input.questionId)!.state = 'applied'
    view.revision++
    return { version: 2, ok: true, message, requestId: input.requestId }
  }
  return host
}
