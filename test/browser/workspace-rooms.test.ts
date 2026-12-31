import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { FunctionComponent } from 'react'
import { createPortal } from 'react-dom'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { byText, click, createPage, loadClient, React, run, setValue, typeInto } from './harness.js'

const h = React.createElement

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

/** Render the DSH sidebar and main outlets with the shipped bundle, including HTTP and panel changes. */
async function sidebar(t: TestContext) {
  const host = createMockPanelHost({ empty: true })
  const first = (await host.createRoom({ name: 'One', cwd: '/a' })).room
  const second = (await host.createRoom({ name: 'Two', cwd: '/a' })).room
  const requests: string[] = []
  const feeds: string[] = []
  let openFeeds = 0
  const fetch = window.fetch
  const events = window.EventSource
  const items = [{ workspaceId: 'a', path: '/a' }, { workspaceId: 'b', path: '/b' }]
  const index = async () => {
    const rooms = []
    for (const { id, name } of (await host.listRooms()).rooms) {
      const cwd = (await host.getState(id)).room.cwd
      const match = items.find(item => item.path === cwd)
      if (match) rooms.push({ id, name, workspaceId: match.workspaceId })
    }
    return { version: 2, ok: true, rooms }
  }
  let load = index
  window.fetch = async (url, init) => {
    const [path, query] = String(url).split('/v2/')[1]!.split('?')
    requests.push(path!)
    const body = JSON.parse(String(init?.body ?? '{}'))
    const result = async () => {
      switch (path) {
        case 'workspace-rooms': return load()
        case 'rooms': return host.listRooms()
        case 'state': return host.getState(new URLSearchParams(query).get('room')!)
        case 'room': return host.createRoom(body)
        case 'room/cwd': return host.setRoomCwd!(body)
        case 'room/archive': return host.archiveRoom(body)
        default: throw new Error('Unexpected route ' + path)
      }
    }
    return { ok: true, status: 200, json: result } as Response
  }
  window.EventSource = class {
    onopen?: () => void
    constructor(url: string) {
      openFeeds++
      feeds.push(new URL(url, window.location.href).searchParams.get('room')!)
      queueMicrotask(() => this.onopen?.())
    }
    close() { openFeeds-- }
  } as unknown as typeof EventSource
  const page = createPage()
  const listeners = page.listeners()
  const { factory } = await loadClient()
  const entries = new Map<string, FunctionComponent<Record<string, unknown>>>()
  let selectPanel: (id: string | null) => void
  const layout = { selectPanel: (id: string) => selectPanel(id) }
  const dispose = factory(id => id === 'react' ? React : { createPortal }).apply({
    get: (name: string) => name === 'layout' ? layout : undefined,
    slots: {
      inject: (_name: string, mount: () => () => void) => mount(),
      register({ name }: { name: string }, component: FunctionComponent<Record<string, unknown>>) {
        entries.set(name, component)
        return () => entries.delete(name)
      },
    },
  })
  t.after(async () => {
    await page.unmount()
    dispose()
    window.fetch = fetch
    window.EventSource = events
    assert.equal(openFeeds, 0)
    assert.equal(page.listeners(), listeners)
  })
  const useWorkspaces = (read: (state: { items: typeof items }) => string) => read({ items })
  function Shell({ wide, search }: { wide: boolean; search: boolean }) {
    const [panel, setPanel] = React.useState<string | null>(null)
    selectPanel = setPanel
    const [expanded, setExpanded] = React.useState(true)
    return h(React.Fragment, null,
      h('div', { 'data-slot': 'sidebar' },
        h('div', { 'data-slot': 'sidebar.workspaces' },
          h('div', { 'data-sidebar-list-area': '' },
            wide && !search && h('div', { role: 'tree' }, items.map(({ workspaceId: id }) =>
              h('div', { key: id, id },
                h('div', { role: 'treeitem', 'data-row-key': 'workspace:' + id, 'aria-expanded': expanded,
                  onClick: () => setExpanded(!expanded) }, 'project ' + id),
                expanded && id === 'a' && h('div', { 'data-row-key': 'session:s', role: 'treeitem',
                  onClick: () => setPanel(null) }, 'Native')))))),
        h(entries.get('sidebar.footer.action')!, { wide, useWorkspaces })),
      panel === 'harness-room' && h(entries.get('main')!, {}))
  }
  const render = (wide = true, search = false) => page.render(h(Shell, { wide, search }))
  await render()
  const root = page.container
  const rows = (id = 'a') => [...root.querySelectorAll<HTMLElement>('#' + id + ' .sqr-workspace-room')]
  const names = (id?: string) => rows(id).map(el => el.textContent)
  return { render, rows, names, root, requests, feeds, first, second, items, index, host,
    setLoad: (next: typeof load) => { load = next },
    focus: () => run(() => { window.dispatchEvent(new window.Event('focus')) }),
    title: () => root.querySelector('h1')?.textContent, active: () => root.querySelector('.sqr-workspace-room[aria-selected=true]')?.textContent,
  }
}

test('a workspace click opens only the target feed, switches rooms, retains drafts and returns to native sessions', async t => {
  const ui = await sidebar(t)
  const { root, rows, names, requests, feeds } = ui
  assert.deepEqual(names(), ['Two', 'One'])
  assert.deepEqual(names('b'), [])
  assert.deepEqual(requests, ['workspace-rooms'])
  await click(rows()[1]!)
  assert.equal(ui.title(), 'One')
  assert.equal(ui.active(), 'One')
  assert.deepEqual(feeds, [ui.first.id])
  await typeInto(root.querySelector('.sqr-editor')!, 'local draft')
  await click(rows()[0]!)
  assert.equal(ui.title(), 'Two')
  assert.equal(ui.active(), 'Two')
  assert.equal(root.querySelector('.sqr-editor')?.textContent, '')
  await click(root.querySelectorAll('.sqr-room')[1]!)
  assert.equal(ui.active(), 'One')
  assert.equal(root.querySelector('.sqr-editor')?.textContent, 'local draft')
  await click(byText(root, 'Native'))
  assert.equal(ui.active(), undefined)
  assert.equal(ui.title(), undefined)
  await click(rows()[0]!)
  assert.equal(ui.title(), 'Two')
  assert.equal(feeds.at(-1), ui.second.id)
})

test('workspace shortcuts still switch rooms and restore the collapsed room sidebar after a remount', async t => {
  const ui = await sidebar(t)
  const { root, rows } = ui
  t.after(() => window.localStorage.removeItem('dsh.harness-room.sidebar.collapsed'))
  const hidden = () => root.querySelector<HTMLElement>('.sqr-sidebar')?.hidden
  await click(rows()[0]!)
  await click(root.querySelector('.sqr-sidebar-toggle')!)
  await click(rows()[1]!)
  assert.equal(ui.title(), 'One')
  assert.equal(hidden(), true)
  await click(byText(root, 'Native'))
  await click(rows()[0]!)
  assert.equal(ui.title(), 'Two')
  assert.equal(hidden(), true)
  await click(root.querySelector('.sqr-sidebar-toggle')!)
  assert.equal(hidden(), false)
  assert.equal(root.querySelector('.sqr-room-active')?.textContent, 'Two')
})

test('collapsing, searching, remounting and changing workspaces reconcile the rows without duplicating native items', async t => {
  const { root, render, names, items, requests } = await sidebar(t)
  const native = () => root.querySelectorAll('[data-row-key="session:s"]')
  await click(byText(root, 'project a'))
  assert.deepEqual(names(), [])
  await click(byText(root, 'project a'))
  assert.deepEqual(names(), ['Two', 'One'])
  await render(true, true)
  assert.equal(root.querySelector('.sqr-workspace-rooms'), null)
  await render()
  assert.deepEqual(names(), ['Two', 'One'])
  assert.equal(native().length, 1)
  assert.equal(requests.length, 1)
  await render(false)
  await render()
  assert.deepEqual(names(), ['Two', 'One'])
  items[0]!.path = '/other'
  await render()
  assert.deepEqual(names(), [])
  items[1]!.path = '/a'
  await render()
  assert.deepEqual(names('b'), ['Two', 'One'])
  assert.equal(native().length, 1)
})

test('saving a new room directory moves its entry, archiving removes it and creating a room adds it', async t => {
  const ui = await sidebar(t)
  const { root, rows, names } = ui
  await click(rows()[1]!)
  await click(root.querySelector('[data-action=edit-room-cwd]')!)
  await setValue(root.querySelector('[data-field=edit-cwd]')!, '/b')
  await click(root.querySelector('[data-action=save-room-cwd]')!)
  assert.deepEqual(names(), ['Two'])
  assert.deepEqual(names('b'), ['One'])
  assert.equal(ui.active(), 'One')
  await click(byText(root, '归档房间'))
  await click(root.querySelector('[data-action=confirm-remove-room]')!)
  assert.deepEqual(names('b'), [])
  await click(byText(root, '＋ 新建房间'))
  await setValue(root.querySelector('.sqr-create input')!, 'Three')
  await setValue(root.querySelector('[data-field=room-cwd]')!, '/a')
  await click(byText(root, '创建'))
  assert.deepEqual(names(), ['Three', 'Two'])
  assert.equal(ui.active(), 'Three')
})

test('a late sidebar response cannot restore stale links after a newer refresh or an access refusal', async t => {
  const ui = await sidebar(t)
  const previous = await ui.index()
  const late = deferred<typeof previous>()
  ui.setLoad(() => late.promise)
  await ui.focus()
  await ui.host.archiveRoom({ room: ui.second.id })
  ui.setLoad(ui.index)
  await ui.focus()
  assert.deepEqual(ui.names(), ['One'])
  await run(() => late.resolve(previous))
  assert.deepEqual(ui.names(), ['One'])
  ui.setLoad(async () => { throw new Error('forbidden') })
  await ui.focus()
  assert.deepEqual(ui.names(), [])
  assert.equal(ui.root.querySelectorAll('[data-row-key="session:s"]').length, 1)
})

test('ordinary refreshes keep focus and the archived-only view hides active rooms', async t => {
  const ui = await sidebar(t)
  const button = ui.rows()[1]!
  button.focus()
  await ui.focus()
  assert.equal(document.activeElement, button)
  const view = 'dsh.workspace.view.v5'
  t.after(() => window.localStorage.removeItem(view))
  window.localStorage.setItem(view, JSON.stringify({ archivedFilter: 'only' }))
  await ui.render(true, true)
  await ui.render()
  assert.equal(ui.rows().length, 0)
  window.localStorage.setItem(view, JSON.stringify({ archivedFilter: 'show' }))
  await ui.render(true, true)
  await ui.render()
  assert.deepEqual(ui.names(), ['Two', 'One'])
})

test('an archived workspace target never opens another room by default', async t => {
  const ui = await sidebar(t)
  await ui.host.archiveRoom({ room: ui.first.id })
  await click(ui.rows()[1]!)
  assert.equal(ui.title(), undefined)
  assert.deepEqual(ui.feeds, [])
  assert.deepEqual(ui.names(), ['Two'])
  await click(ui.rows()[0]!)
  assert.equal(ui.title(), 'Two')
})

test('a slow directory lookup for a newly discovered room cannot override a later click', async t => {
  const ui = await sidebar(t)
  await click(ui.rows()[0]!)
  const { room } = await ui.host.createRoom({ name: 'From another window', cwd: '/b' })
  await ui.focus()
  const list = ui.host.listRooms.bind(ui.host)
  const late = deferred<Awaited<ReturnType<typeof list>>>()
  ui.host.listRooms = () => late.promise
  await click(ui.rows('b')[0]!)
  await click(ui.rows()[1]!)
  assert.equal(ui.title(), 'One')
  ui.host.listRooms = list
  const result = await list()
  await run(() => late.resolve(result))
  assert.equal(ui.title(), 'One')
  assert(!ui.feeds.includes(room.id))
  await click(ui.rows('b')[0]!)
  assert.equal(ui.title(), room.name)
})
