/** The published client entry: built from browser/src, one sidebar entry and one main panel per mount. */
import { readFile } from 'node:fs/promises'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildClient } from '../../scripts/build-client.js'
import { clientOutput, loadClient, React } from './harness.js'

interface Entry { name: string; id?: string; key?: string; order?: number; label?: () => string; component: unknown }

function fakeSlots() {
  const entries: Entry[] = []
  return {
    entries,
    inject(_name: string, mount: () => () => void) {
      const dispose = mount()
      return () => dispose()
    },
    register(options: Omit<Entry, 'component'>, component: unknown) {
      const entry = { ...options, component }
      entries.push(entry)
      return () => { entries.splice(entries.indexOf(entry), 1) }
    },
  }
}

async function plugin() {
  const registration = await loadClient()
  assert.equal(registration.id, 'dsh-harness-room')
  return registration.factory(id => {
    if (id === 'react') return React
    throw new Error('unexpected dependency ' + id)
  })
}

test('client.js matches a fresh build of browser/src', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'client-build-'))
  try {
    const outfile = join(dir, 'client.js')
    await buildClient(outfile)
    assert.equal(await readFile(outfile, 'utf8'), await readFile(clientOutput, 'utf8'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('one mount registers one sidebar entry and one main panel, and a remount does not duplicate them', async () => {
  const { inject, apply } = await plugin()
  assert.equal(inject.length, 1)
  assert.equal(inject[0], 'slots')
  const slots = fakeSlots()
  const dispose = apply({ slots })
  const sidebar = () => slots.entries.filter(entry => entry.name === 'sidebar.panellist' && entry.id === 'harness-room')
  const main = () => slots.entries.filter(entry => entry.name === 'main' && entry.key === 'harness-room')
  assert.equal(sidebar().length, 1)
  assert.equal(main().length, 1)
  assert.equal(sidebar()[0]?.order, 35)
  assert.equal(typeof main()[0]?.component, 'function')
  // No locale seat: the entry still reads Chinese.
  assert.equal(sidebar()[0]?.label?.(), '小队群聊')

  dispose()
  dispose()
  assert.equal(slots.entries.length, 0)
  apply({ slots })
  assert.equal(sidebar().length, 1)
  assert.equal(main().length, 1)
})

test('the locale seat switches copy and the disposer restores the fallback', async () => {
  const { apply } = await plugin()
  const slots = fakeSlots()
  let bound = false
  const locale = {
    register: () => () => { bound = false },
    bind: () => {
      bound = true
      return (key: string) => (key === 'entry.label' ? 'Squad rooms' : undefined)
    },
  }
  const dispose = apply({ slots, locale })
  assert.equal(bound, true)
  assert.equal(slots.entries.find(entry => entry.name === 'sidebar.panellist')?.label?.(), 'Squad rooms')
  dispose()
  assert.equal(bound, false)
  apply({ slots })
  assert.equal(slots.entries.find(entry => entry.name === 'sidebar.panellist')?.label?.(), '小队群聊')
})

test('a host without React DOM keeps the ordinary room entry and panel', async () => {
  const { apply } = await plugin()
  const slots = fakeSlots()
  const dispose = apply({ slots, get: () => ({ selectPanel() {} }) })
  assert.deepEqual(slots.entries.map(entry => entry.name), ['sidebar.panellist', 'main'])
  dispose()
  assert.equal(slots.entries.length, 0)
})
