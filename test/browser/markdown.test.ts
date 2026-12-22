import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultSources } from '../../browser/src/host/sources.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { click, run, typeInto } from './harness.js'
import { mount } from './mount.js'

test('only settled replies render Markdown, including after reloading the room and opening archived history', async t => {
  const source = [
    '## 结果', '', '**通过** &amp; *待确认*', '下一行', '',
    '> 检查 `a < b`', '', '**结论：**选择**“继续”**按钮，保留 `**原文：**示例`。',
    '', '3. 第三项', '   - ~~跳过~~', '',
    '- [x] 完成', '', '| 项目 | 数量 |', '| --- | ---: |', '| **测试** | 12 |', '',
    '```ts', 'const html = "<b>**literal**</b>"', '  // 保留缩进', '```',
  ].join('\n')
  const host = createMockPanelHost({ reply: () => ({ text: source }) })
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const root = page.container
  const action = (name: string) => click(root.querySelector(`[data-action="${name}"]`)!)
  await click(root.querySelector('.sqr-chip-name')!)
  await typeInto(root.querySelector<HTMLElement>('.sqr-editor')!, '**原始请求**')
  await click(root.querySelector('.sqr-composer .sqr-button')!)
  await run(() => { while (host.advance()) { /* finish the reply */ } })
  const mine = root.querySelector('.sqr-mine .sqr-message-text')!
  assert.match(mine.textContent!, /\*\*原始请求\*\*/)
  assert.equal(mine.querySelector('strong'), null)
  const reply = root.querySelector('.sqr-message-text .sqr-markdown')!
  assert.equal(reply.querySelector('h2')?.textContent, '结果')
  assert.equal(reply.querySelector('p strong')?.textContent, '通过')
  assert.equal(reply.querySelector('p em')?.textContent, '待确认')
  assert.match(reply.querySelector('p')!.textContent!, /通过 & 待确认/)
  assert.ok(reply.querySelector('p br'))
  assert.equal(reply.querySelector('blockquote code')?.textContent, 'a < b')
  assert.deepEqual(Array.from(reply.querySelectorAll('p strong'), el => el.textContent), ['通过', '结论：', '“继续”'])
  assert.equal(reply.querySelector('blockquote + p code')?.textContent, '**原文：**示例')
  assert.equal(reply.querySelector('ol[start="3"] ul del')?.textContent, '跳过')
  assert.ok(reply.querySelector('input[type=checkbox]:disabled:checked'))
  assert.equal(reply.querySelector('thead th')?.textContent, '项目')
  assert.equal(reply.querySelector('tbody td strong')?.textContent, '测试')
  assert.equal(reply.querySelector<HTMLElement>('tbody td:last-child')?.style.textAlign, 'right')
  assert.equal(reply.querySelector('pre > code.language-ts')?.textContent, 'const html = "<b>**literal**</b>"\n  // 保留缩进')
  await action('toggle-markdown')
  assert.equal(root.querySelector('.sqr-message:not(.sqr-mine) .sqr-message-text')?.textContent, source)
  assert.equal(root.querySelector('.sqr-markdown'), null)
  await action('toggle-markdown')
  assert.equal(root.querySelector('.sqr-message-text h2')?.textContent, '结果')
  assert.equal((await host.getState('room-1')).messages.at(-1)?.text, source)

  await action('room-history')
  assert.equal(root.querySelector('.sqr-history-body h2')?.textContent, '结果')
  assert.equal(root.querySelector('[data-kind="message.user"] .sqr-markdown'), null)
  await action('history-back')
  assert.equal(root.querySelector('.sqr-message-text h2')?.textContent, '结果')
  await action('archives')
  await host.archiveRoom({ room: 'room-1' })
  await action('history-refresh')
  await action('view-archive')
  assert.equal(root.querySelector('.sqr-history-body h2')?.textContent, '结果')
  await action('history-events')
  assert.equal(root.querySelector('.sqr-history-body h2')?.textContent, '结果')
  await action('toggle-markdown')
  assert.equal(root.querySelector('[data-kind="message.final"] .sqr-history-body')?.textContent, source)
  assert.equal(page.network(), 0)
})

test('untrusted Markdown cannot inject markup, load images or navigate to non-web destinations', async t => {
  const source = [
    '<script>alert(1)</script>', '', '<img src="bad" onerror="alert(1)">', '',
    '内联 <b>原文</b> ![外部图片](https://example.org/pixel)', '',
    '[bad](javascript:alert(1)) [encoded](javascript&#58;alert) [data](data:text/html,hello)',
    '[local](/dsh-harness-room/api) [file](file:///tmp/test) [relative](//example.org)',
    '[**文档**](https://example.org/read?a=1&amp;b=2 "参考")',
  ].join('\n')
  const host = createMockPanelHost({ reply: () => ({ text: source }) })
  const member = (await host.getState('room-1')).members[0]!
  await host.say({ room: 'room-1', segments: [{ to: [member.id], text: 'test' }] })
  while (host.advance()) { /* populate the initial snapshot */ }
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const reply = page.container.querySelector('.sqr-markdown')!
  assert.equal(reply.querySelector('script, img, b, [onerror]'), null)
  assert.match(reply.textContent!, /<script>alert\(1\)<\/script>/)
  assert.match(reply.textContent!, /<b>原文<\/b> 外部图片/)
  assert.equal(reply.querySelectorAll('a').length, 1)
  const anchor = reply.querySelector('a')!
  assert.equal(anchor.href, 'https://example.org/read?a=1&b=2')
  assert.equal(anchor.title, '参考')
  assert.equal(anchor.querySelector('strong')?.textContent, '文档')
  assert.equal(anchor.target, '_blank')
  assert.equal(anchor.rel, 'noopener noreferrer')
  assert.equal(page.network(), 0)
})
