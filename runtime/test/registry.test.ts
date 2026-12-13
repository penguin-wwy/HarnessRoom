import test from 'node:test'
import assert from 'node:assert/strict'
import { AdapterRegistry, serverKey, type AgentAdapter, type AgentSpec } from '../src/index.js'

const member: AgentSpec = { memberId: 'a', kind: 'kimi', cwd: process.cwd() }

function stub(memberId: string, dispose: () => Promise<void>): AgentAdapter {
  return {
    memberId, status: 'created', dispose,
    async connect() {},
    async disconnect() {}, async reconnect() {}, async reset() {},
    async recover() { return false },
    async execute({ input }) { return { status: 'completed', text: input } },
    async cancel() { return false },
    async snapshot() { return null },
    async ack() {},
    subscribe() { return () => {} },
  }
}

test('standalone host registers distinct members without initializing a backend', async () => {
  const registry = new AdapterRegistry(spec => stub(spec.memberId, async () => {}))
  const first = registry.register(member)
  const second = registry.register({ ...member, memberId: 'b' })
  assert.notEqual(first, second)
  assert.equal(first, registry.get('a'))
  assert.equal(serverKey(member.kind), 'kimi:persistent')
  assert.throws(() => registry.register(member), /already registered/)
  assert.throws(() => registry.register({ ...member, cwd: '.' }), /absolute/)
  await registry.dispose()
  assert.throws(() => registry.register(member), /closed/)
})

test('removal is idempotent and shutdown drains every member on cleanup failure', async () => {
  const closed: string[] = []
  const registry = new AdapterRegistry(({ memberId }) => stub(memberId, async () => {
    closed.push(memberId)
    if (memberId === 'b') throw new Error('test error')
  }))
  for (const memberId of ['a', 'b', 'c']) registry.register({ ...member, memberId })
  const first = registry.remove('a')
  assert.throws(() => registry.get('a'), /Unknown/)
  assert.equal(first, registry.remove('a'))
  assert.throws(() => registry.register(member), /already registered/)
  const closing = registry.dispose()
  assert.equal(closing, registry.dispose())
  await assert.rejects(closing, AggregateError)
  assert.deepEqual(closed.sort(), ['a', 'b', 'c'])
})
