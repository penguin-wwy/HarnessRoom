/** F3.2: explicit addressing. Only confirmed tokens address; everything else stays literal. */
import { backspace, click, composition, doubleClick, keyDown, pasteInto, run, setCaret, typeInto } from './harness.js'
import test from 'node:test'
import { uuidV4, withoutRandomUUID } from './request-id.js'
import assert from 'node:assert/strict'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'
import { createStaticDirectory } from '../../browser/src/host/sources.js'
import type { RoomHostV2 } from '../../browser/src/types.js'
import { coded, controlled } from './fakes.js'
import { mount } from './mount.js'

type MockV2 = RoomHostV2 & { roomId: string; advance(): boolean }

async function open() {
  const mock = createMockRoomHostV2({ reply: scriptedReply }) as MockV2
  const control = controlled(mock)
  const other = createMockRoomHostV2({ roomId: 'room-2', name: 'Other', roster: [] })
  const feed = (id: string) => id === other.roomId ? other : control.host
  const { page } = await mount({
    directory: createStaticDirectory([
      { id: mock.roomId, name: 'Compiler', protocol: 2, contextMode: 'group' },
      { id: other.roomId, name: 'Other', protocol: 2, contextMode: 'group' },
    ]),
    stream: {
      getState: id => feed(id).getState(id),
      getHistory: (id, since) => feed(id).getHistory(id, since),
      say: input => feed(input.room).say(input),
      subscribe: (id, event, connected) => feed(id).subscribe(id, event, connected),
    },
  })
  const container = page.container
  const editor = (): HTMLElement => container.querySelector<HTMLElement>('.sqr-editor')!
  return {
    mock, control, page,
    editor,
    handles: () => Array.from(container.querySelectorAll('.sqr-option-handle')).map(node => node.textContent),
    active: () => container.querySelector('.sqr-option[aria-selected="true"] .sqr-option-handle')?.textContent,
    tokens: () => Array.from(editor().querySelectorAll<HTMLElement>('.sqr-token')).map(node => node.dataset.memberId),
    send: () => container.querySelector<HTMLButtonElement>('.sqr-composer .sqr-button')!,
    once: () => container.querySelector<HTMLInputElement>('.sqr-single-round input')!,
    hint: () => container.querySelector('.sqr-hint')?.textContent,
    // The receipt label is its first text node; the execution ID follows in its own element.
    receipts: () => Array.from(container.querySelectorAll('.sqr-receipt')).map(node => node.childNodes[0]?.textContent),
    banner: () => container.querySelector('.sqr-banner')?.textContent ?? null,
  }
}

test('the documented example sends one prefix-free request and yields two groups and three receipts', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor } = ui
  await typeInto(editor(), '这句忽略')
  await typeInto(editor(), '@ki')
  assert.deepEqual(ui.handles(), ['@kimi'])
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '@co')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '查日志')
  await typeInto(editor(), '@codex')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '补测试')
  assert.equal(ui.hint(), '首个收件人之前的文字不会发送：「这句忽略」')
  assert.deepEqual(ui.tokens(), ['m1', 'm2', 'm2'])
  assert.equal(ui.control.sent.length, 0, 'confirming a candidate never sends')

  await click(ui.send())
  assert.deepEqual(ui.control.sent, [{
    room: 'room-1',
    segments: [{ to: ['m1', 'm2'], text: '查日志' }, { to: ['m2'], text: '补测试' }],
  }])
  assert.deepEqual(Object.keys(ui.control.sent[0]!), ['room', 'segments'])

  await run(() => { while (ui.mock.advance()) { /* play every frame */ } })
  assert.deepEqual(ui.receipts(), ['@kimi 已回复', '@codex 已回复', '@codex 已回复'])
  const state = await ui.mock.getState(ui.mock.roomId)
  const codex = state.deliveries.filter(delivery => delivery.memberId === 'm2')
  assert.equal(codex.length, 2)
  assert.notEqual(codex[0]?.id, codex[1]?.id)
  assert.notEqual(codex[0]?.groupId, codex[1]?.groupId)
  assert.equal(ui.page.network(), 0)
})

test('emails, code, pasted tags and unconfirmed text add no recipient; a deleted token leaves none', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor } = ui
  await typeInto(editor(), 'mail@example.com ')
  assert.deepEqual(ui.handles(), [], 'an email address opens no candidate list')
  await pasteInto(editor(), '<@m1> const x = "@kimi"')
  assert.deepEqual(ui.tokens(), [], 'pasted text never creates a recipient')
  assert.equal(editor().textContent?.includes('<@m1>'), true)

  await typeInto(editor(), ' @kimi')
  assert.deepEqual(ui.handles(), ['@kimi'])
  assert.equal(ui.send().disabled, true, 'unconfirmed text is not a valid segment')
  await keyDown(editor(), 'Enter')
  assert.deepEqual(ui.tokens(), ['m1'])
  assert.equal(ui.control.sent.length, 0)

  // The token is one unit: the trailing space goes first, then the whole token.
  await backspace(editor())
  await backspace(editor())
  assert.deepEqual(ui.tokens(), [])
  assert.equal(ui.send().disabled, true)
  await keyDown(editor(), 'Enter')
  assert.equal(ui.control.sent.length, 0, 'no request without a valid segment')
  assert.equal(ui.hint(), '没有可发送的正文。')
})

test('a removed or recreated member never rebinds an old token and a stale recipient rejects the whole message', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control, page } = ui
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '查日志')
  assert.deepEqual(ui.tokens(), ['m1'])

  // The member leaves; another one takes the same handle with a new ID.
  const state = await ui.mock.getState(ui.mock.roomId)
  const kimi = state.members.find(member => member.handle === 'kimi')!
  control.replaceRoster([...state.members.filter(member => member.id !== 'm1'), { ...kimi, id: 'm9' }])
  const rooms = page.container.querySelectorAll('.sqr-room')
  await click(rooms[1]!)
  await click(rooms[0]!)
  assert.deepEqual(ui.tokens(), ['m1'], 'the draft keeps its original recipient')
  const stale = editor().querySelector<HTMLElement>('.sqr-token')!
  assert.equal(stale.classList.contains('sqr-token-stale'), true)
  assert.equal(stale.textContent, '@kimi')
  assert.equal(ui.hint(), '有收件人已不在房间，删除该标签后才能发送。', 'the warning is visible before sending')

  await click(ui.send())
  assert.equal(control.sent.length, 0, 'nothing is sent with a stale recipient')
  assert.equal(ui.hint(), '有收件人已不在房间，删除该标签后才能发送。')
  const refused = await control.host.getState(ui.mock.roomId)
  assert.equal(refused.messages.length, 0)
  assert.equal(refused.deliveries.length, 0)

  // The draft can be corrected: drop the old token, pick the new member.
  setCaret(editor(), stale.nextSibling!, 1)
  await backspace(editor())
  await backspace(editor())
  assert.deepEqual(ui.tokens(), [])
  await typeInto(editor(), '@kimi', 'start')
  await keyDown(editor(), 'Enter')
  assert.deepEqual(ui.tokens(), ['m9'])
  await click(ui.send())
  assert.deepEqual(control.sent, [{ room: 'room-1', segments: [{ to: ['m9'], text: '查日志' }] }])

  // A structured request that still carries the stale ID is refused as a whole.
  await assert.rejects(control.host.say({ room: ui.mock.roomId, segments: [{ to: ['m1'], text: '查日志' }] }), { code: 'unknown-recipient' })
  const after = await control.host.getState(ui.mock.roomId)
  assert.equal(after.messages.length, 1, 'the refused request added no second message')
  assert.equal(after.deliveries.length, 1)
})

test('a refused v2 send keeps the draft, adds no message and never resends', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control } = ui
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '查日志')
  control.failSay(coded('unknown-recipient'))
  await click(ui.send())
  assert.equal(control.sent.length, 1)
  assert.equal(ui.banner()?.includes('unknown-recipient'), true)
  assert.deepEqual(ui.tokens(), ['m1'], 'the draft survives a refusal')
  const state = await ui.mock.getState(ui.mock.roomId)
  assert.equal(state.messages.length, 0)
  assert.equal(state.deliveries.length, 0)
})

test('@all travels as ["all"] and a structured request cannot mix it with member IDs', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control } = ui
  await typeInto(editor(), '@all')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '汇报进度')
  assert.deepEqual(ui.tokens(), ['all', 'm1'])
  await click(ui.send())
  assert.deepEqual(control.sent, [{ room: 'room-1', segments: [{ to: ['all'], text: '汇报进度' }] }])
  await run(() => { while (ui.mock.advance()) { /* play every frame */ } })
  assert.deepEqual(ui.receipts(), ['@kimi 已回复', '@codex 已回复', '@tester 已回复'], 'the host expanded the roster')

  const before = await ui.mock.getState(ui.mock.roomId)
  await assert.rejects(control.host.say({ room: ui.mock.roomId, segments: [{ to: ['all', 'm1'], text: 'x' }] }), { code: 'ambiguous-all' })
  const after = await ui.mock.getState(ui.mock.roomId)
  assert.equal(after.messages.length, before.messages.length)
  assert.equal(after.deliveries.length, before.deliveries.length)
})

test('arrows, Tab, Escape and the mouse drive the list; composition never sends and line breaks stay in the body', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, page } = ui
  await typeInto(editor(), '@')
  assert.deepEqual(ui.handles(), ['@all', '@kimi', '@codex', '@tester'])
  await keyDown(editor(), 'ArrowDown')
  assert.equal(ui.active(), '@kimi')
  await keyDown(editor(), 'Tab')
  assert.deepEqual(ui.tokens(), ['m1'])
  assert.equal(ui.control.sent.length, 0)

  await typeInto(editor(), ' @co')
  assert.deepEqual(ui.handles(), ['@codex'])
  await keyDown(editor(), 'Escape')
  assert.deepEqual(ui.handles(), [])
  assert.equal(editor().textContent?.includes('@co'), true, 'an abandoned query stays literal')

  await typeInto(editor(), ' @')
  await click(page.container.querySelectorAll('.sqr-option')[3]!)
  assert.deepEqual(ui.tokens(), ['m1', 'm3'])

  await composition(editor(), 'start')
  await typeInto(editor(), ' 你好')
  await keyDown(editor(), 'Enter')
  assert.equal(ui.control.sent.length, 0, 'an input method owns Enter')
  await composition(editor(), 'end')
  await keyDown(editor(), 'Enter', { shiftKey: true })
  await typeInto(editor(), '第二行')
  await keyDown(editor(), 'Enter')
  assert.deepEqual(ui.control.sent, [{
    room: 'room-1',
    segments: [{ to: ['m1'], text: '@co' }, { to: ['m3'], text: '你好\n第二行' }],
  }])
})

test('a pending send ignores repeated clicks and a lost response is reconciled by a snapshot', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control, page } = ui
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '查日志')
  const before = control.snapshots()
  control.holdSay()
  await doubleClick(ui.send())
  await keyDown(editor(), 'Enter')
  assert.equal(control.sent.length, 1, 'one request per draft')
  assert.equal(ui.send().disabled, true)
  assert.equal(ui.send().textContent, '发送中…')

  control.releaseSay(new Error('network down'))
  await page.settle()
  assert.equal(ui.banner()?.includes('network down'), true)
  assert.deepEqual(ui.tokens(), ['m1'], 'the draft is kept')
  assert.ok(control.snapshots() > before, 'the room is re-read before any retry')
  assert.equal(control.sent.length, 1, 'nothing is resent automatically')

  await click(ui.send())
  assert.equal(control.sent.length, 2, 'only the user retries')
})

test('HTTP send recovers from ID generation failure and retries the draft with a UUID v4', async t => {
  withoutRandomUUID(t)
  t.mock.method(window.crypto, 'getRandomValues', () => { throw new Error('Random source unavailable') }, { times: 1 })
  const mock = createMockRoomHostV2() as MockV2
  const ids: string[] = []
  const { page } = await mount({
    directory: createStaticDirectory([{ id: mock.roomId, name: 'Review', protocol: 2, contextMode: 'group' }]),
    stream: {
      ...mock,
      async getState(room) {
        return { ...await mock.getState(room), capabilities: { actions: [], sendReceipts: true } }
      },
      async say(input) {
        ids.push(input.requestId ?? '')
        return { ...await mock.say(input), requestId: input.requestId }
      },
      async getSendReceipt({ requestId }) {
        return { version: 2, ok: true, requestId, known: false }
      },
    },
  })
  t.after(() => page.unmount())
  const editor = () => page.container.querySelector<HTMLElement>('.sqr-editor')!
  const submit = () => page.container.querySelector<HTMLButtonElement>('.sqr-composer .sqr-button')!
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), 'review')
  const label = submit().textContent
  await click(submit())
  assert.match(page.container.textContent!, /Random source unavailable/)
  assert.equal(ids.length, 0)
  assert.equal(submit().disabled, false)
  await click(submit())
  await page.settle()
  assert.equal(ids.length, 1)
  assert.match(ids[0]!, uuidV4)
  assert.equal(editor().textContent, '')
  assert.equal(submit().textContent, label)
})

test('a lost durable send looks up the receipt and preserves the request identity until confirmed',async t=>{
  const mock = createMockRoomHostV2({reply:scriptedReply}) as MockV2
  const ids:string[]=[]
  const reads:string[]=[]
  const {page}=await mount({
    directory:createStaticDirectory([{id:mock.roomId,name:'Review',protocol:2,contextMode:'group'}]),
    stream:{
      ...mock,
      async getState(room){
        const state=await mock.getState(room)
        return {...state,capabilities:{actions:[],sendReceipts:true}}
      },
      async say(input){
        assert(input.requestId)
        ids.push(input.requestId)
        throw new Error('lost')
      },
      async getSendReceipt({requestId}){
        reads.push(requestId)
        return reads.length===1 ? {version:2,ok:true,requestId,known:false}
          : {version:2,ok:true,requestId,known:true,seq:1,messageId:'one'}
      },
    },
  })
  t.after(()=>page.unmount())
  const editor=()=>page.container.querySelector<HTMLElement>('.sqr-editor')!
  await typeInto(editor(),'@kimi')
  await keyDown(editor(),'Enter')
  await typeInto(editor(),'review')
  const submit=()=>page.container.querySelector<HTMLButtonElement>('.sqr-composer .sqr-button')!
  await click(submit())
  await page.settle()
  assert.equal(ids.length,1)
  assert.equal(reads.length,1)
  assert.ok(editor().textContent?.includes('review'))
  await click(submit())
  await page.settle()
  assert.equal(ids.length,2)
  assert.equal(ids[0],ids[1])
  assert.deepEqual(reads,ids)
  assert.equal(editor().textContent?.includes('review'),false)
})

test('one round belongs to one room draft, survives rejection and resets after an accepted send', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control, page, once } = ui
  assert.equal(once().checked, false)
  await typeInto(editor(), '@codex')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '讨论缓存优化')
  await click(once())
  assert.match(ui.hint()!, /不能转交/)
  const rooms = page.container.querySelectorAll('.sqr-room')
  await click(rooms[1]!)
  assert.equal(once().checked, false)
  await click(rooms[0]!)
  assert.equal(once().checked, true)
  control.failSay(coded('unknown-recipient'))
  await click(ui.send())
  assert.equal(once().checked, true)
  assert.deepEqual(ui.tokens(), ['m2'])
  control.failSay(null)
  await keyDown(editor(), 'Enter')
  const expected = { room: 'room-1', segments: [{ to: ['m2'], text: '讨论缓存优化' }], singleRound: true }
  assert.deepEqual(control.sent, [expected, expected])
  assert.equal(once().checked, false)
  assert.deepEqual(ui.tokens(), [])
  await run(() => { while (ui.mock.advance()) { /* complete the direct reply */ } })
  assert.deepEqual(ui.receipts(), ['@codex 已回复'])
  assert.deepEqual(Array.from(page.container.querySelectorAll('.sqr-message-meta .sqr-badge'), node => node.textContent),
    ['仅本轮回复', '未转交'])

  await typeInto(editor(), '@codex')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '讨论缓存优化')
  await click(ui.send())
  assert.equal(Object.hasOwn(control.sent[2]!, 'singleRound'), false)
  await run(() => { while (ui.mock.advance()) { /* normal delegation resumes */ } })
  assert.deepEqual(ui.receipts(), ['@codex 已回复', '@codex 已回复', '@tester 已回复'])
})

test('a stale checked draft cannot silently downgrade on a host with no singleRound capability', async t => {
  const ui = await open()
  t.after(() => ui.page.unmount())
  const { editor, control, page, once } = ui
  await typeInto(editor(), '@kimi')
  await keyDown(editor(), 'Enter')
  await typeInto(editor(), '查日志')
  await click(once())
  control.replaceRoster((await ui.mock.getState(ui.mock.roomId)).members)
  const rooms = page.container.querySelectorAll('.sqr-room')
  await click(rooms[1]!)
  await click(rooms[0]!)
  assert.equal(once().checked, true)
  assert.match(ui.hint()!, /不支持仅本轮回复/)
  assert.equal(ui.send().disabled, true)
  await keyDown(editor(), 'Enter')
  assert.equal(control.sent.length, 0)
  await click(once())
  assert.equal(once(), null)
  await click(ui.send())
  assert.deepEqual(control.sent, [{ room: 'room-1', segments: [{ to: ['m1'], text: '查日志' }] }])
})

test('changing the round setting changes the request ID and a confirmed receipt clears only the exact draft', async t => {
  const mock = createMockRoomHostV2() as MockV2
  const ids: string[] = []
  let confirm: (() => void) | undefined
  const { page } = await mount({
    directory: createStaticDirectory([{ id: mock.roomId, name: 'Review', protocol: 2, contextMode: 'group' }]),
    stream: {
      ...mock,
      async getState(room) {
        return { ...await mock.getState(room), capabilities: { actions: [], sendReceipts: true, singleRound: true } }
      },
      async say(input) {
        assert(input.requestId)
        ids.push(input.requestId)
        throw new Error('lost')
      },
      async getSendReceipt({ requestId }) {
        if (ids.length < 3) return { version: 2, ok: true, requestId, known: false }
        if (ids.length === 4) await new Promise<void>(resolve => { confirm = resolve })
        return { version: 2, ok: true, requestId, known: true, seq: 1, messageId: 'one' }
      },
    },
  })
  t.after(() => page.unmount())
  const editor = () => page.container.querySelector<HTMLElement>('.sqr-editor')!
  const once = () => page.container.querySelector<HTMLInputElement>('.sqr-single-round input')!
  const submit = () => page.container.querySelector<HTMLButtonElement>('.sqr-composer .sqr-button')!
  const fill = async () => {
    await typeInto(editor(), '@kimi')
    await keyDown(editor(), 'Enter')
    await typeInto(editor(), 'test')
  }
  await fill()
  await click(submit())
  await click(once())
  await click(submit())
  assert.notEqual(ids[0], ids[1])
  assert.equal(once().checked, true)
  await click(submit())
  assert.equal(ids[1], ids[2])
  assert.equal(once().checked, false)
  assert.equal(editor().textContent, '')
  await fill()
  await click(once())
  await click(submit())
  assert.equal(once().disabled, true)
  await typeInto(editor(), ' continue')
  assert.ok(confirm)
  await run(confirm)
  assert.match(editor().textContent!, /continue/)
  assert.equal(once().checked, true)
})
