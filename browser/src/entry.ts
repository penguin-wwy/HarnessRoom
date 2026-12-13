/** Browser entry. The bundle is one classic script that registers a lazy factory. */
import { defineRoomPlugin } from './plugin.js'

interface ModuleLoader {
  load(manifest: { id: string; factory: (require: (id: string) => unknown) => unknown }): void
}

const loader = (window as Window & { __ModuleLoader__?: ModuleLoader }).__ModuleLoader__
if (loader === undefined) throw new Error('dsh-harness-room: window.__ModuleLoader__ is missing')
loader.load({ id: 'dsh-harness-room', factory: require => defineRoomPlugin(require) })
