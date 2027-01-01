import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { FunctionComponent } from 'react'
import { createPortal } from 'react-dom'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { byText, click, createPage, doubleClick, loadClient, React, run, setValue, typeInto } from './harness.js'

const h = React.createElement
const roomPanel = 'harness-room'
type Target = { cwd: string; sessionId: string }
type Summary = { cwd: string; blank: boolean; running: boolean }
interface ShellOptions {
  supported?: boolean; startInChat?: boolean; overlay?: boolean; delayedMount?: boolean
  reply?: string; preview?: boolean
}

/** Exercise the published entry with the three DSH outlets and an independently mounted tool session. */
async function shell(t: TestContext, options: ShellOptions = {}) {
  let { supported = true } = options
  const host = createMockPanelHost({ empty: true, reply: () => ({ text: options.reply ?? '' }) })
  const one = (await host.createRoom({ name: 'One', cwd: '/one' })).room
  const two = (await host.createRoom({ name: 'Two', cwd: '/two' })).room
  if (options.reply) {
    const { member } = await host.addMember({ room: two.id, name: 'Dev', kind: 'codex', transport: 'app-server' })
    await host.say({ room: two.id, segments: [{ to: [member.id], text: '[user](./not-a-link.md)' }] })
    while (host.advance()) { /* Render a previously stored reply. */ }
  }
  const page = createPage()
  const listeners = page.listeners()
  const { fetch, EventSource, requestAnimationFrame, cancelAnimationFrame } = window
  const feeds: string[] = []
  let active = 0
  window.fetch = async (url, init) => {
    const [path, query] = String(url).split('/v2/')[1]!.split('?')
    const json = () => {
      if (path === 'rooms') return host.listRooms()
      if (path === 'state') return host.getState(new URLSearchParams(query).get('room')!)
      if (path === 'timeline') {
        const params = new URLSearchParams(query)
        return host.getTimeline!({ room: params.get('room')!, view: params.get('view') === 'messages' ? 'messages' : 'events' })
      }
      if (path === 'archives') return host.listArchives!({})
      if (path === 'room/cwd') return host.setRoomCwd!(JSON.parse(String(init?.body)))
      throw new Error('Unexpected route ' + path)
    }
    return { ok: true, status: 200, json } as Response
  }
  window.EventSource = class {
    onopen?: () => void
    constructor(url: string) {
      active++
      feeds.push(new URL(url, window.location.href).searchParams.get('room')!)
      queueMicrotask(() => this.onopen?.())
    }
    close() { active-- }
  } as unknown as typeof EventSource
  let next = 0
  const frames = new Map<number, FrameRequestCallback>()
  window.requestAnimationFrame = fn => { frames.set(++next, fn); return next }
  window.cancelAnimationFrame = id => { frames.delete(id) }
  const frame = () => run(() => {
    const pending = [...frames.values()]
    frames.clear()
    for (const fn of pending) fn(0)
  })

  let panel: string | null = options.startInChat ? null : roomPanel
  let hero = true
  let refresh: () => void
  let navigation = new window.AbortController()
  let current = 'ordinary'
  let mounted: string | undefined
  const mountChanges = new Set<() => void>()
  const panelChanges = new Set<() => void>()
  function mountSession(id?: string) {
    mounted = id
    for (const notify of mountChanges) notify()
  }
  const changes = new Set<() => void>()
  const created: Target[] = []
  const opened: string[] = []
  const toggles: string[] = []
  const previews: Array<{ session: string; address: string; line?: number }> = []
  const expanded = new Set<string>()
  const byId: Record<string, Summary> = { ordinary: { cwd: '/two', blank: true, running: false } }
  const layout = {
    panelInfo: { getSnapshot: () => ({ activePanelId: panel }) },
    beginNavigation() {
      navigation.abort()
      navigation = new window.AbortController()
      return navigation.signal
    },
    selectPanel(id: string | null) {
      navigation.abort()
      panel = id
      if (!options.delayedMount || id !== null) mountSession(id === null ? current : undefined)
      for (const notify of panelChanges) notify()
      refresh()
    },
  }
  const create = async ({ cwd, sessionId }: Target) => {
    byId[sessionId] = { cwd, blank: true, running: false }
    return sessionId
  }
  const services = {
    layout,
    sessions: {
      list: {
        getSnapshot: () => ({ byId }),
        subscribe(fn: () => void) { changes.add(fn); return () => changes.delete(fn) },
      },
      create: (target: Target) => { created.push(target); return create(target) },
    },
    uiWorkspace: {
      openSession(id: string) { opened.push(id); current = id; layout.selectPanel(null) },
    },
    sidebarRight: {
      mounted: {
        getSnapshot: () => mounted,
        subscribe(fn: () => void) { mountChanges.add(fn); return () => mountChanges.delete(fn) },
      },
      isExpanded: () => expanded.has(current),
      openResource: options.preview === false ? undefined : (address: string, placement?: { params: { line: number } }) => {
        previews.push({ session: current, address, line: placement?.params.line })
      },
      toggleExpanded() {
        toggles.push(current)
        if (!expanded.delete(current)) expanded.add(current)
      },
    },
  }
  const entries = new Map<string, FunctionComponent<Record<string, unknown>>>()
  const { factory } = await loadClient()
  const dispose = factory(id => id === 'react' ? React : { createPortal }).apply({
    get(name: keyof typeof services) {
      if (!supported && name === 'sidebarRight') throw new Error('missing service')
      return services[name]
    },
    slots: {
      inject: (_name: string, mount: () => () => void) => mount(),
      spec: (name: string) => ({ kind: name === 'conversation.hero.frame' ? 'hoc' : 'list' }),
      register({ name }: { name: string }, component: FunctionComponent<Record<string, unknown>>) {
        entries.set(name, component)
        return () => entries.delete(name)
      },
    },
  })
  t.after(async () => {
    await page.unmount()
    dispose()
    Object.assign(window, { fetch, EventSource, requestAnimationFrame, cancelAnimationFrame })
    window.localStorage.clear()
    assert.equal(entries.size, 0)
    assert.equal(active, 0)
    assert.equal(changes.size, 0)
    assert.equal(mountChanges.size, 0)
    assert.equal(panelChanges.size, 0)
    assert.equal(page.listeners(), listeners)
  })
  // DSH can keep the overlay mounted and update only subscribers of usePanelInfo.
  const Overlay = React.memo(entries.get('shell.overlay')!)
  const subscribePanel = (notify: () => void) => {
    panelChanges.add(notify)
    return () => { panelChanges.delete(notify) }
  }
  const usePanelInfo = (read: (info: { activePanelId: string | null }) => string | null) =>
    React.useSyncExternalStore(subscribePanel, () => read(layout.panelInfo.getSnapshot()))
  function Shell() {
    refresh = React.useReducer((n: number) => n + 1, 0)[1]
    const Frame = entries.get('conversation.hero.frame')!
    return h(React.Fragment, null,
      panel === roomPanel ? h(entries.get('main')!, {}) : h(Frame, { hero }, h('input', { id: 'ordinary' })),
      h(Frame, { hero: false }, h('input', { id: 'embedded' })),
      options.overlay !== false && h(Overlay, { usePanelInfo }))
  }
  await page.render(h(Shell))
  const root = page.container
  const button = () => root.querySelector<HTMLButtonElement>('.sqr-tools-open')
  const editor = () => root.querySelector<HTMLElement>('.sqr-editor')
  const open = async () => { await click(button()!); await frame() }
  const panelSelect = (id: string | null) => run(() => layout.selectPanel(id))
  const setHero = (blank: boolean) => run(() => { hero = blank; refresh() })
  return { root, button, editor, open, frame, panelSelect, created, opened, toggles, services, one, two, previews, host,
    byId, changes, feeds, create, setHero, panel: () => panel, mountChanges,
    enableServices: () => { supported = true }, setMounted: (id?: string) => run(() => mountSession(id)) }
}

const report = '[完整实验报告](./report/README.md) · [交互性能图](./report/performance.html) · [复现文档](./docs/stack.md)'

test('existing Markdown file links open the room sidebar on demand and reuse its session without resetting chat', async t => {
  const { root, editor, frame, created, opened, previews, feeds, two, toggles, services } = await shell(t, { reply: report })
  const links = [...root.querySelectorAll<HTMLButtonElement>('.sqr-file-link')]
  assert.deepEqual(links.map(link => link.textContent), ['完整实验报告', '交互性能图', '复现文档'])
  assert.equal(links[0]!.title, '/two/report/README.md')
  assert.equal(root.querySelector('.sqr-mine button.sqr-file-link, .sqr-markdown a'), null)
  assert.deepEqual(created, [])
  const composer = editor()!
  await typeInto(composer, 'keep my draft')
  await click(links[0]!)
  assert.equal(previews.length, 0)
  await frame()
  const session = opened[0]!
  const prefix = 'dsh-resource://file/session/' + session + '//two/'
  assert.deepEqual(previews, [{ session, address: prefix + 'report/README.md', line: undefined }])
  await click(links[1]!)
  services.sidebarRight.toggleExpanded()
  await click(links[2]!)
  assert.deepEqual(previews.map(p => p.address), ['report/README.md', 'report/performance.html', 'docs/stack.md'].map(p => prefix + p))
  assert.equal(created.length, 1)
  assert.deepEqual(toggles, [session, session, session])
  assert.deepEqual(feeds, [two.id])
  assert.ok(composer === editor())
  assert.equal(composer.textContent, 'keep my draft')
  await click(root.querySelector('[data-action="toggle-markdown"]')!)
  assert.equal(root.querySelector('.sqr-message:not(.sqr-mine) .sqr-message-text')?.textContent, report)
})

test('a pending sidebar opens only the latest file and cannot deliver a path to an unrelated session', async t => {
  const { root, frame, opened, previews, setMounted, created } = await shell(t, { reply: report, delayedMount: true })
  await run(() => {
    byText(root, '完整实验报告').click()
    byText(root, '交互性能图').click()
  })
  await setMounted('ordinary')
  await frame()
  assert.equal(previews.length, 0)
  await setMounted(opened[0])
  await frame()
  assert.equal(created.length, 1)
  assert.equal(previews.length, 1)
  assert.equal(previews[0]!.session, opened[0])
  assert.match(previews[0]!.address, /performance\.html$/)
})

test('switching rooms before the preview frame cancels the file request', async t => {
  const { root, frame, previews, panel } = await shell(t, { reply: report })
  await click(byText(root, '复现文档'))
  await click(byText(root, 'One'))
  await frame()
  assert.deepEqual(previews, [])
  assert.equal(panel(), roomPanel)
  assert.equal(root.querySelector('.sqr-file-link'), null)
})

test('live history uses its own room directory and archived history never borrows it', async t => {
  const { root, frame, previews, feeds, host, two, panel } = await shell(t, { reply: report })
  const action = (name: string) => click(root.querySelector('[data-action="' + name + '"]')!)
  await action('room-history')
  await click(byText(root, '交互性能图'))
  await frame()
  assert.match(previews[0]!.address, /\/\/two\/report\/performance\.html$/)
  assert.deepEqual(feeds, [two.id])
  assert.ok(root.querySelector('.sqr-history-body'))
  await action('history-back')
  assert.equal(panel(), roomPanel)
  await action('archives')
  await host.archiveRoom({ room: two.id })
  await action('history-refresh')
  await action('view-archive')
  assert.ok(root.querySelector('.sqr-history-body .sqr-markdown'))
  assert.equal(root.querySelector('.sqr-file-link'), null)
})

test('preview failures can be retried in the same room session', async t => {
  const { root, frame, previews, services, created } = await shell(t, { reply: report })
  const open = services.sidebarRight.openResource
  services.sidebarRight.openResource = () => { throw new Error('no handler') }
  await click(byText(root, '完整实验报告'))
  await frame()
  assert.match(root.querySelector('.sqr-banner')!.textContent, /预览文件/)
  services.sidebarRight.openResource = open
  await click(root.querySelector('.sqr-banner-close')!)
  await click(byText(root, '复现文档'))
  assert.equal(previews.length, 1)
  assert.equal(created.length, 1)
})

test('a host without file previews still has the sidebar button and original Markdown', async t => {
  const { root, open, toggles, created } = await shell(t, { reply: report, preview: false })
  assert.equal(root.querySelector('.sqr-file-link, .sqr-markdown a'), null)
  assert.equal(root.querySelector('.sqr-markdown')?.textContent, '完整实验报告 · 交互性能图 · 复现文档')
  assert.equal(created.length, 0)
  await open()
  assert.equal(toggles.length, 1)
})

test('only local file targets become preview buttons, including formatted and nested labels', async t => {
  const reply = [
    '[unsafe](javascript:alert) [encoded](java%73cript%3Aalert) [numeric](javascript:1)',
    '[protocol](//example.org/app.md) [file](file:///two/private) [escape](../other.txt)',
    '[route](/dsh-harness-room/api) [data](data:text/html,hi) [web](https://example.org)',
    '![pixel](./pixel.png) `[code](./code.ts)`', '',
    '| Path |', '| --- |', '| [**example**](./docs/read%20me.ts#L12-L14) |', '',
    '- [other](/two/src/main.ts:22:4)',
  ].join('\n')
  const { root, opened, previews, frame, created } = await shell(t, { reply })
  const markdown = root.querySelector('.sqr-markdown')!
  assert.equal(created.length, 0)
  assert.equal(markdown.querySelector('img, script'), null)
  assert.equal(markdown.querySelectorAll('a').length, 1)
  assert.equal(markdown.querySelector('a')?.href, 'https://example.org/')
  assert.deepEqual([...markdown.querySelectorAll('button')].map(node => node.textContent), ['example', 'other'])
  await click(markdown.querySelector('td button strong')!)
  await frame()
  await click(markdown.querySelector('li button')!)
  const session = opened[0]!
  const prefix = 'dsh-resource://file/session/' + session + '//two/'
  assert.deepEqual(previews, [
    { session, address: prefix + 'docs/read%20me.ts', line: 12 },
    { session, address: prefix + 'src/main.ts', line: 22 },
  ])
})

test('tools use only the room directory, preserve the live composer and yield to native conversations', async t => {
  const { root, button, editor, frame, panelSelect, created, opened, toggles, feeds, two, open } = await shell(t)
  const composer = editor()!
  const embedded = root.querySelector('#embedded')
  const transcript = root.querySelector<HTMLElement>('.sqr-messages')!
  // Chromium clears a scroller when the shell moves it between outlets.
  let savedParent = transcript.closest('.sqr-room-mount')
  let position = 720
  Object.defineProperty(transcript, 'scrollTop', {
    get: () => savedParent === transcript.closest('.sqr-room-mount') ? position : 0,
    set: (top: number) => { savedParent = transcript.closest('.sqr-room-mount'); position = top },
  })
  await typeInto(composer, 'unsent text')
  assert.equal(created.length, 0)
  assert.equal(button()?.getAttribute('aria-label'), '打开右侧边栏')
  assert.match(button()!.title, /\/two$/)
  await doubleClick(button()!)
  assert.equal(created.length, 1)
  const id = opened[0]!
  assert.match(id, /^room-tools-/)
  assert.deepEqual({ ...created[0] }, { sessionId: id, cwd: '/two' })
  assert.equal(toggles.length, 0)
  await frame()
  assert.deepEqual(toggles, [id])
  assert.equal(button(), null)
  assert.equal(root.querySelector('#embedded'), embedded)
  assert.equal(root.querySelector('#ordinary'), null)
  assert.equal(editor(), composer)
  assert.equal(composer.textContent, 'unsent text')
  assert.equal(transcript.scrollTop, 720)
  assert.deepEqual(feeds, [two.id])
  await click(root.querySelector('.sqr-sidebar-toggle')!)
  await click(root.querySelector('.sqr-sidebar-toggle')!)
  assert.equal(editor(), composer)
  await panelSelect(null)
  assert.ok(root.querySelector('#ordinary'))
  assert.equal(root.querySelector('.sqr-root'), null)
  await panelSelect(roomPanel)
  await open()
  assert.deepEqual(opened, [id, id])
  assert.deepEqual(toggles, [id], 'leave an already expanded sidebar open')
})

test('switching rooms or editing the room directory detaches the previous native tools', async t => {
  const { root, editor, open, panel, created, opened } = await shell(t)
  await typeInto(editor()!, 'Two draft')
  await open()
  await click(byText(root, 'One'))
  assert.equal(panel(), roomPanel)
  assert.equal(root.querySelector('h1')?.textContent, 'One')
  await open()
  await click(root.querySelector('[data-action=edit-room-cwd]')!)
  await setValue(root.querySelector('[data-field=edit-cwd]')!, '/two')
  await click(root.querySelector('[data-action=save-room-cwd]')!)
  assert.equal(panel(), roomPanel)
  await open()
  assert.deepEqual(created.map(item => item.cwd), ['/two', '/one', '/two'])
  assert.equal(new Set(opened).size, 3, 'different rooms at the same path keep independent tabs')
  await click(byText(root, 'Two'))
  assert.equal(editor()?.textContent, 'Two draft')
  await open()
  assert.equal(opened[3], opened[0])
})

test('a late tool request cannot navigate back after a room switch or native selection', async t => {
  const { root, button, services, created, create, opened, panelSelect, one, two } = await shell(t)
  let resolve!: (id: string) => void
  services.sessions.create = target => {
    created.push(target)
    return new Promise(done => { resolve = done })
  }
  await doubleClick(button()!)
  assert.equal(created.length, 1)
  assert.equal(button()?.disabled, true)
  await click(byText(root, 'One'))
  assert.equal(button()?.disabled, false)
  await run(() => { void create(created[0]!).then(resolve) })
  await click(button()!)
  await panelSelect(null)
  await run(() => { void create(created[1]!).then(resolve) })
  assert.deepEqual(opened, [])
  assert.ok(root.querySelector('#ordinary'))
  for (const room of [one, two]) assert.equal(window.localStorage.getItem('dsh.harness-room.tools.' + room.id), null)
})

test('a refusal, unrelated session or failed expansion restores the room and allows a retry', async t => {
  const { services, create, byId, opened, root, button, editor, panel, open } = await shell(t)
  const composer = editor()!
  await typeInto(composer, 'keep this draft')
  const failed = async () => {
    await open()
    assert.equal(panel(), roomPanel)
    assert.equal(editor(), composer)
    assert.equal(editor()?.textContent, 'keep this draft')
    assert.equal(button()?.disabled, false)
    assert.match(root.querySelector('.sqr-banner')!.textContent, /无法打开右侧边栏/)
    await click(root.querySelector('.sqr-banner-close')!)
  }
  services.sessions.create = async () => { throw new Error('refused') }
  await failed()
  services.sessions.create = async () => 'ordinary'
  await failed()
  services.sessions.create = async target => create({ ...target, cwd: '/different' })
  await failed()
  services.sessions.create = async target => {
    const id = await create(target)
    byId[id]!.blank = false
    return id
  }
  await failed()
  assert.equal(opened.length, 0)
  services.sessions.create = create
  const toggle = services.sidebarRight.toggleExpanded
  services.sidebarRight.toggleExpanded = () => { throw new Error('no surface') }
  await failed()
  services.sidebarRight.toggleExpanded = toggle
  await open()
  assert.equal(panel(), null)
  assert.equal(editor(), composer)
})

test('a tool session used for a regular turn elsewhere is released and never adopted again', async t => {
  const { open, opened, byId, changes, panel } = await shell(t)
  await open()
  byId[opened[0]!]!.running = true
  await run(() => { for (const notify of changes) notify() })
  assert.equal(panel(), roomPanel)
  assert.equal(changes.size, 0)
  await open()
  assert.notEqual(opened[1], opened[0])
})

test('a host without the right sidebar keeps the ordinary room and conversation views', async t => {
  const { root, button, editor, panelSelect, created } = await shell(t, { supported: false })
  assert.ok(editor())
  assert.equal(button(), null)
  assert.equal(root.querySelectorAll('.sqr-root').length, 1)
  await panelSelect(null)
  assert.ok(root.querySelector('#ordinary'))
  assert.equal(created.length, 0)
})

test('a persistent overlay retries late services on panel selection and opens exactly one feed', async t => {
  const { enableServices, panelSelect, editor, button, open, opened, toggles, feeds, two } =
    await shell(t, { supported: false, startInChat: true })
  assert.equal(feeds.length, 0)
  enableServices()
  await panelSelect(roomPanel)
  assert.ok(editor(), 'the room must render when tools arrive after the shell')
  assert.ok(button())
  await open()
  assert.deepEqual(toggles, opened)
  assert.deepEqual(feeds, [two.id])
})

test('a registered overlay that has not mounted cannot leave an empty room outlet', async t => {
  const { root, editor, button, feeds, two } = await shell(t, { overlay: false })
  assert.ok(editor())
  assert.equal(root.querySelectorAll('.sqr-root').length, 1)
  assert.equal(button(), null)
  assert.deepEqual(feeds, [two.id])
})

test('the right sidebar can mount after the native frame without another shell render', async t => {
  const { root, editor, open, opened, toggles, frame, setMounted, mountChanges, panelSelect, feeds, two, services } =
    await shell(t, { delayedMount: true })
  let watchingAtOpen = false
  const select = services.uiWorkspace.openSession
  services.uiWorkspace.openSession = id => {
    watchingAtOpen = mountChanges.size === 1
    select(id)
  }
  const original = editor()!
  await typeInto(original, 'before the host is ready')
  await open()
  assert.ok(watchingAtOpen)
  assert.equal(toggles.length, 0)
  await setMounted('ordinary')
  assert.ok(root.querySelector('#ordinary'))
  await setMounted(opened[0])
  assert.ok(editor() === original, 'the original room composer should replace the native one after mounting')
  await frame()
  assert.deepEqual(toggles, [opened[0]])
  assert.equal(original.textContent, 'before the host is ready')
  assert.deepEqual(feeds, [two.id])
  assert.equal(mountChanges.size, 1)
  await panelSelect(null)
  assert.equal(mountChanges.size, 0)
})

test('a missing native mount times out back into the same room and allows a retry', async t => {
  const { root, editor, open, opened, panel, changes, mountChanges, setMounted, frame, toggles } =
    await shell(t, { delayedMount: true })
  const timers = new Map<number, () => void>()
  t.mock.method(window, 'setTimeout', (fn: () => void, ms: number) => { timers.set(ms, fn); return ms })
  t.mock.method(window, 'clearTimeout', (id: number) => { timers.delete(id) })
  const original = editor()!
  await typeInto(original, 'keep on timeout')
  await open()
  await run(timers.get(5000)!)
  assert.equal(panel(), roomPanel)
  assert.ok(editor() === original)
  assert.equal(original.textContent, 'keep on timeout')
  assert.match(root.querySelector('.sqr-banner')!.textContent, /打开右侧边栏超时/)
  assert.equal(changes.size + mountChanges.size + timers.size, 0)
  await click(root.querySelector('.sqr-banner-close')!)
  await open()
  await setMounted(opened[1])
  await frame()
  assert.deepEqual(toggles, [opened[1]])
  assert.equal(timers.size, 0)
})

test('switching away after mounting but before the first frame cancels expansion immediately', async t => {
  const { root, button, frame, setMounted, opened, toggles, changes, mountChanges } = await shell(t)
  await click(button()!)
  assert.equal(opened.length, 1)
  await setMounted('ordinary')
  assert.ok(root.querySelector('#ordinary'))
  assert.equal(changes.size, 0)
  assert.equal(mountChanges.size, 0)
  await setMounted(opened[0])
  await frame()
  assert.equal(toggles.length, 0)
  assert.equal(root.querySelector('.sqr-root'), null)
})

test('navigation cancels the pending mount even if the old session appears later', async t => {
  const { root, open, panelSelect, setMounted, opened, toggles, changes, mountChanges, frame } =
    await shell(t, { delayedMount: true })
  await open()
  assert.equal(mountChanges.size, 1)
  await panelSelect(null)
  assert.equal(mountChanges.size + changes.size, 0)
  await setMounted(opened[0])
  await frame()
  assert.ok(root.querySelector('#ordinary'))
  assert.equal(toggles.length, 0)
})

test('synchronous hosts without a mount subscription still open the sidebar from its snapshot', async t => {
  const { services, open, opened, toggles, editor } = await shell(t)
  Reflect.deleteProperty(services.sidebarRight.mounted, 'subscribe')
  const original = editor()
  await open()
  assert.equal(opened.length, 1)
  assert.deepEqual(toggles, opened)
  assert.ok(editor() === original)
})

test('ordinary DSH conversations keep the same focused composer on the first turn', async t => {
  const { root, panelSelect, setHero, created } = await shell(t)
  await panelSelect(null)
  const input = root.querySelector<HTMLInputElement>('#ordinary')!
  await run(() => input.focus())
  await setValue(input, 'ordinary chat')
  await setHero(false)
  assert.equal(root.querySelector('#ordinary'), input)
  assert.equal(input.value, 'ordinary chat')
  assert.equal(document.activeElement, input)
  assert.equal(created.length, 0)
})
