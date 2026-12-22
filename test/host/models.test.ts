import test from 'node:test'
import assert from 'node:assert/strict'
import type { ModelCatalog, ModelSelection, Member, Snapshot } from '../../contracts/room-ui/v2.js'
import { RoomApplication } from '../../src/integrations/dsh/application.js'
import { nativeCatalog } from '../../src/integrations/dsh/model-catalog.js'
import { fakeContext } from './fakes.js'
import { mountHost } from './mount.js'

const local = { provider: 'local', model: 'chat' }
const alternate = { provider: 'team', model: 'chat', reasoningEffort: 'deep' }

function withModels(fake: ReturnType<typeof fakeContext>) {
  const get = fake.ctx.get.bind(fake.ctx)
  const agents = get('agents') as { create(input: { agentOptions: ModelSelection }): Promise<{ agent: { model: unknown } }> }
  const create = agents.create.bind(agents)
  const selected: ModelSelection[] = []
  const resolved: ModelSelection[] = []
  const state = { writes: 0, queries: 0, reject: false, unavailable: false }
  agents.create = async input => {
    const result = await create(input)
    let value = { ...input.agentOptions }
    result.agent.model = {
      current: () => ({ ...value, token: 'PRIVATE' }),
      select(route: ModelSelection) {
        selected.push(route)
        if (!state.reject) value = route
      },
    }
    return result
  }
  fake.ctx.get = name => {
    if (name === 'agentDefaultModel') return {
      currentSelection: () => local, saveSelection() { state.writes++ },
    }
    if (name === 'llm') return { resolveCallConfig: async (route: ModelSelection) => { resolved.push(route) } }
    if (name !== 'modelController') return get(name)
    return { catalog: async () => {
      state.queries++
      if (state.unavailable) throw new Error('PRIVATE_URL')
      return {
        default: { ...local, apiKey: 'PRIVATE_KEY' }, failures: [{ id: 'fail', message: 'PRIVATE_FAILURE' }],
        groups: ['local', 'team'].map((id, index) => ({
          id, baseURL: 'https://PRIVATE', name: index ? 'Team' : 'Local',
          models: [{ id: 'chat', name: 'Chat', raw: 'PRIVATE', reasoning: {
            efforts: [{ id: index ? 'deep' : 'low', name: index ? 'Deep' : 'Low', description: 'PRIVATE' }],
            defaultEffort: index ? 'deep' : 'low',
          } }],
        })),
      }
    } }
  }
  return { state, selected, resolved }
}

test('owner sees a scoped native catalog without starting an agent or exposing provider configuration', async t => {
  const { fake, request, dir, plugin } = await mountHost(t)
  const { state } = withModels(fake)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Catalog', cwd: dir })).room.id
  const query = { room, kind: 'dsh' }
  const app = new RoomApplication(plugin.runtime)
  await assert.rejects(app.listModels({ agent: {} }, query), /forbidden/)
  for (const url of ['/v2/models', '/v2/member/model']) {
    assert.equal((await request('POST', url, query, '203.0.113.1')).status, 403)
    assert.equal((await request('POST', url, { ...query, profileRef: 'PRIVATE' })).status, 403)
    assert.equal((await request('POST', url + '?room=' + room, query)).status, 400)
  }
  assert.equal((await request('POST', '/v2/models', { ...query, cwd: dir })).status, 400)
  assert.equal((await request('POST', '/v2/models', { ...query, room: 'gone' })).status, 404)
  assert.equal(state.queries, 0)
  const result = await request('POST', '/v2/models', query)
  const catalog = result.payload.catalog as ModelCatalog
  assert.equal(result.status, 200)
  assert.equal(catalog.status, 'partial')
  assert.equal(catalog.provider, 'local')
  assert.equal(catalog.defaultModel, 'chat')
  assert.deepEqual(catalog.providers.map(p => p.id), ['local', 'team'])
  assert.deepEqual(catalog.models[0]?.efforts, [{ id: 'low', label: 'Low' }])
  assert.doesNotMatch(JSON.stringify(result.payload), /PRIVATE|failure|apiKey|baseURL|description/)
  const other = (await request('POST', '/v2/models', { ...query, provider: 'team' })).payload.catalog as ModelCatalog
  assert.equal(other.models[0]?.defaultEffort, 'deep')
  assert.equal(other.defaultModel, undefined)
  state.unavailable = true
  const offline = await request('POST', '/v2/models', query)
  assert.equal((offline.payload.catalog as ModelCatalog).status, 'unavailable')
  assert.doesNotMatch(JSON.stringify(offline), /PRIVATE/)
  assert.equal(fake.dsh.creates + fake.dsh.followups + state.writes, 0)
  assert.deepEqual(plugin.runtime.servers(), [])
})

test('native selection changes only that member on its next task and keeps the old reply and deployment default', async t => {
  const { fake, request, dir, plugin } = await mountHost(t)
  const { state, selected, resolved } = withModels(fake)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Native', cwd: dir })).room.id
  const feed = await request('GET', '/v2/events?room=' + room)
  t.after(() => feed.close())
  const input = { room, kind: 'dsh', name: 'dev' }
  assert.equal((await request('POST', '/v2/member', { ...input, provider: 'team' })).payload.code, 'invalid-model')
  assert.equal((await request('POST', '/v2/member', { ...input, ...local, reasoningEffort: 'deep' })).payload.code, 'unsupported-effort')
  const created = await request('POST', '/v2/member', { ...input, ...local, reasoningEffort: 'low' })
  const member = created.payload.member as Member
  assert.deepEqual(member.modelSettings, { revision: 0, ...local, reasoningEffort: 'low' })
  const send = async () => {
    const live = plugin.runtime.rooms.open(room)
    await live.send('@dev go')
    await live.waitForIdle()
    return (await request('GET', '/v2/state?room=' + room)).payload as unknown as Snapshot
  }
  const first = await send()
  const update = { room, memberId: member.id, expectedRevision: 0, ...alternate }
  const app = new RoomApplication(plugin.runtime)
  await assert.rejects(app.setModel({ agent: {} }, update), /forbidden/)
  const edited = await request('POST', '/v2/member/model', update)
  assert.equal(edited.status, 200)
  assert.deepEqual(edited.payload.settings, { revision: 1, ...alternate })
  const last = feed.events.filter(e => e.type === 'member').at(-1)
  assert.deepEqual(last?.member.modelSettings, edited.payload.settings)
  assert.equal((await request('POST', '/v2/member/model', update)).status, 409)
  assert.equal(fake.dsh.followups, 1)
  assert.equal(selected.length, 0)
  const second = await send()
  assert.deepEqual(selected, [alternate])
  assert.deepEqual(resolved, [alternate])
  assert.equal(fake.dsh.creates, 1)
  assert.deepEqual(first.messages[1], second.messages[1])
  assert.deepEqual(second.members[0]?.modelInfo, { model: 'chat', reasoningEffort: 'deep', source: 'reported' })
  assert.doesNotMatch(JSON.stringify(fake.dsh.inputs), /reasoningEffort|team|PRIVATE/)
  assert.doesNotMatch(JSON.stringify(second), /PRIVATE/)
  state.reject = true
  assert.equal((await request('POST', '/v2/member/model', {
    room, memberId: member.id, expectedRevision: 1,
  })).status, 200)
  const refused = await send()
  assert.equal(refused.deliveries.at(-1)?.error, 'unsupported')
  assert.equal(fake.dsh.followups, 2)
  assert.equal(state.writes, 0)
})

test('older native registries can list models with partial reasoning metadata and coalesce concurrent reads', async () => {
  const { ctx } = fakeContext()
  const original = ctx.get.bind(ctx)
  let reads = 0
  ctx.get = name => name === 'llm' ? {
    listProviders: () => [{ id: 'default-provider', name: 'Local' }],
    listModels: async () => { reads++; return [{ id: 'ok' }, { id: 'unknown' }] },
    resolveModelInfo: async (_provider: string, id: string) => {
      if (id !== 'ok') throw new Error('PRIVATE')
      return { reasoning: { efforts: [{ id: 'off', name: 'Off' }] } }
    },
  } : original(name)
  const query = nativeCatalog(ctx)
  const [first, second] = await Promise.all([query({ kind: 'dsh', room: 'one' }), query({ kind: 'dsh', room: 'one' })])
  assert.equal(reads, 1)
  assert.deepEqual(first, second)
  assert.equal(first.status, 'partial')
  assert.deepEqual(first.models.map(m => m.efforts.map(e => e.id)), [['off'], []])
  assert.doesNotMatch(JSON.stringify(first), /PRIVATE/)
})

test('DSH registry changes send a cursor-free invalidation with no provider identity or extra queries', async t => {
  const { fake, request, dir, plugin } = await mountHost(t)
  const { state } = withModels(fake)
  const room = (await plugin.runtime.application.createRoom({ kind: 'human' }, { name: 'Catalog', cwd: dir })).room.id
  const feed = await request('GET', '/v2/events?room=' + room)
  fake.emit('llm/adapters-updated')
  fake.emit('llm/models-updated', 'PRIVATE_PROVIDER')
  assert.deepEqual(feed.hints, Array(2).fill('event: models-changed\ndata: {}\n\n'))
  assert.deepEqual(feed.events, [])
  assert.equal(state.queries, 0)
  feed.close()
  fake.emit('llm/models-updated', 'PRIVATE_PROVIDER')
  assert.equal(feed.hints.length, 2)
})
