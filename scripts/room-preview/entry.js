// Standalone test page only. Mount the same main slot as the DSH plugin.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createMockRoomHost } from '../../contracts/room-ui/mock.js'

const roomHost = createMockRoomHost()
document.getElementById('advance').onclick = () => roomHost.advance()
document.getElementById('finish').onclick = () => {
  while (roomHost.advance()) { /* flush scripted events */ }
}
document.getElementById('reset').onclick = () => location.reload()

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
          root.render(React.createElement(Component, { roomHost }))
          return () => root.unmount()
        },
      },
    })
  },
}
