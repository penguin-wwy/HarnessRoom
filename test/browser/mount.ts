/** Mount the published panel with explicit sources, through the real client entry. */
import { createPage, loadClient, React, type Page } from './harness.js'
import type { PanelSources } from '../../browser/src/types.js'

export interface Mounted {
  page: Page
  entries: Array<{ name: string; id?: string; key?: string; label?: () => string; component: unknown }>
  dispose(): void
}

/** Count live subscriptions; a released panel must leave none. */
export function instrument<T extends object>(host: T): { host: T; active(): number } {
  // The two protocols have different event types; the wrapper only counts calls.
  type Loose = (room: string, onEvent: (event: any) => void, onConnection: (connected: boolean) => void) => () => void
  const source = host as { subscribe: Loose }
  const subscribe = source.subscribe.bind(source)
  let active = 0
  source.subscribe = (room, onEvent, onConnection) => {
    active += 1
    const off = subscribe(room, onEvent, onConnection)
    return () => {
      active -= 1
      off()
    }
  }
  return { host, active: () => active }
}

export async function mount(sources: PanelSources): Promise<Mounted> {
  const registration = await loadClient()
  const plugin = registration.factory(id => {
    if (id === 'react') return React
    throw new Error('unexpected dependency ' + id)
  })
  const entries: Mounted['entries'] = []
  const slots = {
    inject(_name: string, mountSlot: () => () => void) {
      const dispose = mountSlot()
      return () => dispose()
    },
    register(options: { name: string; id?: string; key?: string; label?: () => string }, component: unknown) {
      const entry = { ...options, component }
      entries.push(entry)
      return () => { entries.splice(entries.indexOf(entry), 1) }
    },
  }
  const dispose = plugin.apply({ slots })
  const main = entries.find(entry => entry.name === 'main')
  if (main === undefined) throw new Error('main slot was not registered')
  const page = createPage()
  await page.render(React.createElement(main.component as React.FunctionComponent<{ sources: PanelSources }>, { sources }))
  return { page, entries, dispose }
}
