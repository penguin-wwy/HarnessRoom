import { allByText, click, run, typeInto } from './harness.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import type { RoomHostV2 } from '../../browser/src/types.js'
import { instrument, mount } from './mount.js'

type MockV2 = RoomHostV2 & { roomId: string; advance(): boolean; inspect(): unknown[] }

test('explicit segments reach only the selected room feed', async () => {
  const v2 = createMockRoomHostV2({ reply: scriptedReply }) as MockV2
  const sent: unknown[] = []
  const say = v2.say.bind(v2)
  v2.say = async input => {
    sent.push(structuredClone(input))
    return say(input)
  }
  const { host, active } = instrument(v2)
  const { page } = await mount({
    directory: createStaticDirectory([{ id: v2.roomId, name: 'Compiler', protocol: 2, contextMode: 'group' }]),
    stream: host,
  })
  try {
    assert.equal(page.container.querySelector('.sqr-title')?.textContent, 'Compiler')
    assert.equal(page.container.querySelector('.sqr-badge')?.textContent, '聚合')
    assert.equal(allByText(page.container, '＋ 添加成员').length, 0, 'v2 declares no member management')
    assert.equal(allByText(page.container, '删除房间').length, 0, 'v2 declares no room removal')
    assert.equal(page.container.querySelectorAll('.sqr-chip').length, 3)
    assert.equal(page.intervals(), 0, 'v2 uses its cursor instead of polling')

    const editor = page.container.querySelector<HTMLElement>('.sqr-editor')!
    assert.match(editor.getAttribute('aria-label') ?? '', /输入 @ 选择收件人/)
    const pick = (handle: string): Promise<void> => {
      const chip = Array.from(page.container.querySelectorAll<HTMLElement>('.sqr-chip-name'))
        .find(element => element.textContent?.includes('@' + handle))
      if (chip === undefined) throw new Error('no chip for ' + handle)
      return click(chip)
    }
    await typeInto(editor, '这句忽略')
    await pick('kimi')
    await pick('codex')
    await typeInto(editor, '查日志')
    assert.equal(page.container.querySelector('.sqr-hint')?.textContent, '首个收件人之前的文字不会发送：「这句忽略」')
    await pick('codex')
    await typeInto(editor, '补测试')
    assert.deepEqual(Array.from(editor.querySelectorAll('.sqr-token')).map(token => token.textContent),
      ['@kimi', '@codex', '@codex'])

    await click(page.container.querySelector('.sqr-composer .sqr-button')!)
    assert.deepEqual(sent, [{ room: 'room-1', segments: [{ to: ['m1', 'm2'], text: '查日志' }, { to: ['m2'], text: '补测试' }] }])
    assert.equal(editor.childNodes.length, 0, 'the editor is empty after a committed send')
    assert.equal(page.container.querySelector('.sqr-hint')?.textContent?.includes('输入 @'), true)
    assert.equal(page.container.querySelector('.sqr-mine .sqr-message-text')?.textContent?.includes('查日志'), true)

    await run(() => { while (v2.advance()) { /* play every frame */ } })
    const receipts = Array.from(page.container.querySelectorAll('.sqr-receipt')).map(node => node.childNodes[0]?.textContent)
    assert.deepEqual(receipts, ['@kimi 已回复', '@codex 已回复', '@codex 已回复'])
    assert.equal(page.container.querySelectorAll('.sqr-mine .sqr-receipt').length, 3)
    assert.equal(page.network(), 0)
  } finally {
    await page.unmount()
  }
  assert.equal(active(), 0)
  assert.equal(page.intervals(), 0)
  assert.equal(page.listeners(), 0)
})
