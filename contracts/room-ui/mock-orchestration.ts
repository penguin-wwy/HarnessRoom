import type { NodeView, OrchestrationView, PlanView } from './v2.js'

/** No timers or transport. IDs deliberately distinguish an idle future node from a queued task. */
export type PlanExample = 'rules' | 'initial' | 'fixing' | 'review' | 'question' | 'inserted' | 'recovery'

export function mockOrchestration(phase: PlanExample): OrchestrationView {
  if (phase === 'rules') return { enabled:false, status:'off', revision:0, plans:[], requests:[] }
  const ready = phase === 'initial'
  const fixing = phase === 'fixing'
  const inserted = phase === 'inserted'
  const question = phase === 'question'
  const recovering = phase === 'recovery'
  const nodes: NodeView[] = [
    { id:'N1', kind:'sequence', rounds:[], state:ready ? 'ready' : question ? 'completed' : 'running' },
    { id:'N2', parent:'N1', slot:'sequence', kind:'call', agent:'dev', memberId:'m1', rounds:[],
      prompt:'修复 S3', state:ready ? 'ready' : fixing ? 'running' : 'completed',
      ...(!ready && {task:{ taskId:'T1', executionId:'E1', phase:fixing ? 'running' : 'completed' }}) },
  ]
  if (inserted) nodes.push({ id:'N4', parent:'N1', slot:'sequence', kind:'call', rounds:[],
    agent:'tester', memberId:'m3', state:'running', prompt:'执行回归测试',
    task:{taskId:'T3', executionId:'E3', phase:'running'} })
  nodes.push({ id:inserted ? 'N5':'N3', parent:'N1', slot:'sequence', kind:'call', rounds:[],
    agent:'review', memberId:'m2', prompt:'复审本次修复',
    state:question ? 'completed' : phase === 'review' ? 'queued' : 'pending',
    ...((question || phase === 'review') && { task:{ taskId:'T2', executionId:question ? 'E2' : null,
      phase:question ? 'completed' : 'queued' } }) })
  const plan: PlanView = { id:'P1', revision:inserted ? 2 : 1, sourceMessageId:'M1',
    paused:false, holds:recovering ? ['Q2'] : [], nodes, state:question ? 'completed':'active',
    changes:inserted ? [{revision:2, messageId:'M3', added:['N4','N5'], removed:['N3']}] : [] }
  const view: OrchestrationView = { revision:3, enabled:true, config:{kind:'codex'}, status:recovering ? 'error' : 'idle',
    requests:[{id:'Q1', messageId:'M1', responseId:'M2', action:'create_plan', planId:'P1', state:'applied', createdAt:1}],
    plans:[plan] }
  if (question) view.requests.push({id:'Q2',messageId:'M4',responseId:'M5', action:'ask_user',
    state:'waiting', options:['再修一轮','到此结束'], createdAt:2 })
  if (recovering) view.requests.push({id:'Q2',messageId:'M3',state:'interrupted',error:'interrupted',createdAt:2})
  return view
}
