import { createMockRoomHostV2 } from './mock-v2.js'

/** @typedef {import('./v2.js').SegmentInput} SegmentInput */
/** @typedef {import('./v2.js').ContextMode} ContextMode */
/** @type {Record<string, SegmentInput[][]>} */
export const examples = {
  progress: [
    [{ to: ['m1', 'm2'], text: '你们当前进度' }],
    [{ to: ['m1'], text: '优先测试 Codex 的结果' }],
    [{ to: ['m3'], text: '挂一个定时任务' }],
  ],
  merge: [[
    { to: ['m2'], text: '实现缓存模块' },
    { to: ['m1'], text: '检查接口设计' },
    { to: ['m2'], text: '增加单元测试' },
  ]],
  overlap: [[
    { to: ['m2', 'm1'], text: '讨论 LLVM 优化' },
    { to: ['m2', 'm3'], text: '讨论 CUDA 优化' },
  ]],
  all: [
    [{ to: ['m1', 'm2'], text: '讨论缓存策略' }],
    [{ to: ['all'], text: '向所有人汇报进度' }],
    [{ to: ['m2'], text: '单独跟进' }],
    [{ to: ['m3'], text: '继续测试' }],
  ],
  handoff: [
    [{ to: ['m1', 'm2'], text: '讨论缓存优化' }],
    [{ to: ['m1'], text: '检查性能结果' }],
    [{ to: ['m2'], text: '整理结论' }],
  ],
}

/** @param {import('./v2.js').MockInput} input @returns {import('./v2.js').MockReply} */
export function scriptedReply({ memberId, request }) {
  const prompt = request.texts.join(' / ')
  if (prompt === '你们当前进度') return { text: memberId === 'm1' ? 'AAA' : 'BBB' }
  if (prompt === '讨论缓存优化' && memberId === 'm2') {
    return { text: '我建议 LRU，', segments: [{ to: ['m3'], text: '请测试性能' }] }
  }
  if (prompt === '请测试性能') return { text: '性能提升 15%' }
  return { text: '已处理：' + prompt }
}

/** @param {ContextMode} mode @param {SegmentInput[][]} turns */
export async function recordExample(mode, turns) {
  const host = createMockRoomHostV2({ mode, reply: scriptedReply })
  const initial = await host.getState(host.roomId)
  /** @type {import('./v2.js').RoomEvent[]} */
  const events = []
  const stop = host.subscribe(host.roomId, event => events.push(event), () => {})
  for (const segments of turns) {
    await host.say({ room: host.roomId, segments })
    while (host.advance()) { /* finish before the next user message */ }
  }
  stop()
  return { initial, events, final: await host.getState(host.roomId), mockInputs: host.inspect() }
}

export async function scenariosV2() {
  /** @type {Record<string, Awaited<ReturnType<typeof recordExample>>>} */
  const captures = {}
  for (const mode of /** @type {const} */ (['full', 'group', 'direct'])) {
    for (const [name, turns] of Object.entries(examples)) {
      captures[mode + '-' + name] = await recordExample(mode, turns)
    }
  }
  return captures
}
