// Standalone test page only. Mount the same main slot as the DSH plugin.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createMockRoomHost } from '../../contracts/room-ui/mock.js'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'

const v1 = createMockRoomHost()
const v2 = createMockRoomHostV2({ mode: 'group', reply: scriptedReply })

// A long private model ID, to check that labels stay readable.
void v1.getState(null).then(async state => {
  const release = state.rooms.find(room => room.name === 'Release review')
  if (release === undefined) return
  await v1.addMember({ room: release.id, name: 'Long', kind: 'codex', transport: 'app-server',
    model: 'private-deployment/very-long-model-identifier-with-version-2026-12-13' })
})

// A room directory stand-in: the protocol of each room is declared, never probed.
const sources = {
  directory: {
    async list() {
      const state = await v1.getState(null)
      return [
        { id: v2.roomId, name: 'Compiler', protocol: 2 },
        ...state.rooms.map(room => ({ id: room.id, name: room.name, protocol: 1 })),
      ]
    },
  },
  admin: v1,
  stream: { v1, v2 },
}

function Preview({ Component }) {
  const [version, setVersion] = React.useState('v2')
  React.useEffect(() => {
    for (const button of document.querySelectorAll('[data-version]')) {
      button.setAttribute('aria-pressed', String(button.dataset.version === version))
    }
  }, [version])
  window.__preview = { host: version === 'v1' ? v1 : v2, setVersion }
  return React.createElement(Component, version === 'v1' ? { roomHost: v1 } : { sources })
}

// Step whichever mock rooms have pending frames, so the page works for either protocol.
const step = () => v1.advance() || v2.advance()
document.getElementById('advance').onclick = step
document.getElementById('finish').onclick = () => {
  while (step()) { /* flush scripted events */ }
}
document.getElementById('reset').onclick = () => location.reload()
document.getElementById('theme').onclick = () => {
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
}
for (const button of document.querySelectorAll('[data-version]')) {
  button.onclick = () => window.__preview.setVersion(button.dataset.version)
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
          root.render(React.createElement(Preview, { Component }))
          return () => root.unmount()
        },
      },
    })
  },
}
