import test from 'node:test'
import assert from 'node:assert/strict'
import { planSchema, coordinatorDecision, type Plan } from '../src/index.js'
import { bindPlan, definition, evaluate, occurrence, type TaskFact } from '../src/orchestration/engine.js'
import { decisionPreview, parseCoordinatorReply, parseJudgment } from '../src/orchestration/output.js'

const a = { agent: 'dev', prompt: '修复 S3' }
const b = { agent: 'review', prompt: '复审修复结果' }
const c = { agent: 'test', prompt: '跑回归测试' }
const roster = new Map([['dev', 'A'], ['review', 'B'], ['test', 'C']])

function scenario(plan: Plan) {
  let index = 0
  const tree = bindPlan(plan, roster, () => 'n' + (++index))
  assert.deepEqual(definition(tree), plan)
  const facts = new Map<string, TaskFact>()
  const read = () => evaluate(tree, facts)
  const names = () => read().ready.map(r => r.call.agent)
  function take(agent: string, phase: TaskFact['phase'] = 'completed', decision?: boolean) {
    const ready = read().ready.find(r => r.call.agent === agent)
    assert.ok(ready)
    const key = occurrence(ready.call.id, ready.rounds)
    assert.equal(facts.has(key), false)
    facts.set(key, { taskId: 'T' + facts.size, executionId: 'E' + facts.size, phase, decision })
    return key
  }
  return { tree, facts, read, take, names }
}

test('S01. S3 has no review task until the original developer finishes', () => {
  const s = scenario({ sequence: [a, b] })
  assert.deepEqual(s.names(), ['dev'])
  assert.equal(s.read().nodes[2]?.state, 'pending')
  const first = s.take('dev', 'running')
  assert.deepEqual(s.names(), [])
  s.facts.get(first)!.phase = 'completed'
  assert.deepEqual(s.names(), ['review'])
  s.take('review')
  const snapshot = s.read()
  assert.equal(snapshot.state, 'completed')
  assert.deepEqual(snapshot.ready, [])
  assert.deepEqual(s.read(), snapshot)
  assert.equal(s.facts.size, 2)
})

test('S02. Reverse arrival, retry and replay release the join only once', () => {
  const s = scenario({ sequence: [{ parallel: [b, c] }, a] })
  assert.deepEqual(s.names(), ['review', 'test'])
  s.take('test')
  const failed = s.take('review', 'failed')
  assert.deepEqual(s.names(), [])
  assert.equal(s.read().state, 'blocked')
  s.facts.set(failed, { ...s.facts.get(failed)!, phase: 'completed', executionId: 'retry' })
  assert.deepEqual(s.names(), ['dev'])
  s.take('dev', 'queued')
  assert.deepEqual(s.names(), [])
  assert.equal(s.facts.size, 3)
})

test('S03. if uses only a successful boolean, false selects else or falls through', () => {
  for (const phase of ['completed', 'truncated', 'interrupted', 'failed', 'refused', 'cancelled'] as const) {
    const s = scenario({ if: b, then: [a], else: [c] })
    s.take('review', phase, phase === 'completed' ? undefined : false)
    assert.deepEqual(s.names(), [])
    assert.equal(s.read().state, 'blocked')
  }
  const s = scenario({ if: b, then: [a], else: [c] })
  s.take('review', 'completed', false)
  assert.deepEqual(s.names(), ['test'])
  assert.equal(s.read().nodes.find(n => n.slot === 'then')?.state, 'skipped')
  const fall = scenario({ sequence: [{ if: b, then: [a] }, c] })
  fall.take('review', 'completed', false)
  assert.deepEqual(fall.names(), ['test'])
  const accepted = scenario({ if: b, then: [a], else: [c] })
  accepted.take('review', 'completed', true)
  assert.deepEqual(accepted.names(), ['dev'])
})

test('S04. repeats distinguish retrying a task from entering the next round', () => {
  const s = scenario({ repeat: [a], until: b, maxIterations: 2 })
  const first = s.take('dev', 'failed')
  s.facts.set(first, { ...s.facts.get(first)!, phase: 'completed', executionId: 'retry' })
  s.take('review', 'completed', false)
  const second = s.take('dev')
  assert.notEqual(first, second)
  assert.deepEqual(s.read().ready[0]!.rounds, [2])
  assert.equal(s.read().ready[0]!.judgment, true)
  s.take('review', 'completed', true)
  assert.equal(s.read().state, 'completed')
  assert.equal(s.facts.size, 4)
  const exhausted = scenario({ sequence: [{ repeat: [a], until: b, maxIterations: 1 }, c] })
  exhausted.take('dev')
  exhausted.take('review', 'completed', false)
  assert.equal(exhausted.read().nodes[1]?.reason, 'iteration-limit')
  assert.deepEqual(exhausted.names(), [])
})

test('nested controls do not activate skipped loops or alias repeated calls', () => {
  const s = scenario({ repeat: [{ parallel: [{ if: c, then: [{ repeat: [a], until: b, maxIterations: 2 }] }, a] }], until: b, maxIterations: 2 })
  s.take('test', 'completed', false)
  assert.deepEqual(s.names(), ['dev'])
  s.take('dev')
  s.take('review', 'completed', false)
  s.take('test', 'completed', true)
  assert.deepEqual(s.read().ready.map(r => r.rounds), [[2, 1], [2]])
  s.take('dev')
  s.take('review', 'completed', false)
  assert.deepEqual(s.read().ready.map(r => r.rounds), [[2, 2], [2]])
  s.take('dev')
  s.take('review', 'completed', true)
  s.take('dev')
  s.take('review', 'completed', true)
  assert.equal(s.read().state, 'completed')
})

test('plan schema is strict even in branches not taken; invalid identities fail binding', () => {
  const invalid = [{ agent: 'all', prompt: 'x' }, { ...a, prompt: ' ' }, { ...b, permission: 'allow' },
  { parallel: [a] }, { sequence: [] }, [a], { if: 'true', then: [b] }, { if: b, then: [a], else: [] },
  { if: b, then: [a], else: [{ ...b, taskId: 'spoof' }] }, { repeat: [], until: b, maxIterations: 1 },
  { repeat: [a], until: b }, { repeat: [a], until: b, maxIterations: 0 }, { repeat: [a], until: b, maxIterations: 1.5 },
  { repeat: [a], until: { parallel: [a, b] }, maxIterations: 1 }, { sequence: [a], parallel: [a, b] },
  { kind: 'review', member: 'dev' }, { steps: [a], goal: 'old DAG' }]
  for (const value of invalid) assert.equal(planSchema.safeParse(value).success, false)
  assert.throws(() => scenario({ if: b, then: [a], else: [{ ...b, agent: 'missing' }] }), /unknown-recipient/)
  let nested: Plan = a
  for (let i = 0; i < 2000; i++) nested = { sequence: [nested] }
  assert.equal(planSchema.safeParse(nested).success, false)
})

test('judgment accepts only one final boolean outside a code sample', () => {
  assert.deepEqual(parseJudgment('body\r\n{"decision":false}\n'), { text: 'body', decision: false })
  assert.equal(parseJudgment('{"decision":true}').decision, true)
  for (const line of ['{"decision":"true"}', '{"decision":false,"other":true}',
    '{"decision":true}\nmore', '{"decision":false}\n{"decision":true}',
    '```json\n{"decision":true}\n```', '~~~\n{"decision":false}', '{"decision":true,"decision":false}']) {
    assert.equal(parseJudgment(line).decision, undefined, line)
  }
})

test('coordinator output cannot select unauthorized fields or multiple actions', () => {
  const wrap = (value: string) => 'message\n\n```decision\n' + value + '\n```'
  const replies = [{ action: 'reply' }, { action: 'ask_user', options: ['Yes', 'No'] }, { action: 'ask_user' },
  { action: 'create_plan', plan: { sequence: [a, b] } }, { action: 'update_plan', replace: 'tail_1', plan: c },
  { action: 'update_plan', remove: 'tail_1' }, { action: 'pause_plan', target: 'plan_1' }]
  for (const reply of replies) {
    const raw = wrap(JSON.stringify(reply))
    assert.deepEqual(parseCoordinatorReply(raw), { text: 'message', decision: reply })
    for (let i = 0; i <= raw.length; i++) assert.ok('message\n\n'.startsWith(decisionPreview(raw.slice(0, i))))
  }
  for (const value of [{ action: 'reply', approved: true }, { action: 'ask_user', options: ['only'] },
  { action: 'create_plan', plan: a, memberId: 'spoof' }, { action: 'update_plan', replace: 'x', remove: 'y', plan: a },
  { action: 'pause_plan' }, { action: 'cancel_task' }, { action: 'reply', plan: a }, { decision: true }]) {
    assert.equal(coordinatorDecision.safeParse(value).success, false)
  }
  const valid = wrap('{"action":"reply"}')
  for (const text of ['hello', valid + ' bad', valid.slice(0, -1), valid + '\n' + valid,
    '````text\n' + valid + '\n````', wrap('{"action":"ask_user","action":"reply"}'),
    wrap('{"action":"ask_user","ac\\u0074ion":"reply"}')]) {
    assert.equal(parseCoordinatorReply(text), undefined, text)
  }
})
