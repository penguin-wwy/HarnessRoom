import test from 'node:test'
import assert from 'node:assert/strict'
import { mockOrchestration } from '../../contracts/room-ui/mock-orchestration.js'

test('S3 public examples distinguish proposed calls from assigned and running tasks', () => {
  assert.equal(mockOrchestration('rules').enabled, false)
  const fixing = mockOrchestration('fixing').plans[0]!
  assert.equal(fixing.nodes[1]?.task?.executionId, 'E1')
  assert.equal(fixing.nodes[2]?.task, undefined)
  const review = mockOrchestration('review').plans[0]!.nodes[2]!.task!
  assert.equal(review.executionId, null)
  assert.equal(review.taskId, 'T2')
  assert.deepEqual(mockOrchestration('inserted').plans[0]?.changes[0]?.removed, ['N3'])
  assert.equal(mockOrchestration('question').requests[1]?.state, 'waiting')
  assert.deepEqual(mockOrchestration('recovery').plans[0]?.holds, ['Q2'])
})
