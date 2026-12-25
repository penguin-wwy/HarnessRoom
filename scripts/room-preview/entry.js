// Standalone test page only. Mount the same main slot as the DSH plugin.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.ts'
import { withOrchestration } from '../../contracts/room-ui/mock-orchestration.ts'
import { todayBackends } from '../../contracts/room-ui/m4-catalog.ts'
import { defaultSources } from '../../browser/src/host/sources.ts'
import { scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'

const catalog = new URLSearchParams(location.search).get('catalog') === 'persistent'
  ? todayBackends.filter(row => row.mode !== 'oneshot') : todayBackends
const host = createMockPanelHost({ reply: scriptedReply, backends: catalog })
const example = new URLSearchParams(location.search).get('plans')
if (example) withOrchestration(host,example)
const sources = defaultSources(host)
window.__preview = { host }
const step = () => host.advance()
document.getElementById('advance').onclick = step
document.getElementById('finish').onclick = () => {
  while (step()) { /* flush scripted events */ }
}
document.getElementById('reset').onclick = () => location.reload()
document.getElementById('theme').onclick = () => {
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
}
window.__ModuleLoader__ = {
  load({ factory }) {
    const plugin = factory(name => {
      if (name === 'react') return React
      throw new Error('Unexpected preview dependency: ' + name)
    })
    plugin.apply({
      slots: {
        inject: (_name, mount) => mount(),
        register({ name }, Component) {
          if (name !== 'main') return () => {}
          const root = createRoot(document.getElementById('root'))
          root.render(React.createElement(Component, { sources }))
          return () => root.unmount()
        },
      },
    })
  },
}
