/** Plugin definition. The factory stays free of side effects; apply() registers and returns its cleanup. */
import { bindReact, type ReactModule } from './react.js'
import { t, useLocale, type LocaleSeat } from './locale.js'
import { RoomIcon } from './components/primitives.js'
import { RoomPage } from './components/RoomPage.js'

export interface SlotOptions {
  name: string
  id?: string
  key?: string
  order?: number
  label?: () => string
}

export interface SlotsSeat {
  inject(name: string, mount: () => () => void): () => void
  register(options: SlotOptions, component: unknown): () => void
}

export interface ClientContext {
  slots: SlotsSeat
  locale?: LocaleSeat
}

export type Require = (id: string) => unknown

export function defineRoomPlugin(require: Require): { inject: string[]; apply(ctx: ClientContext): () => void } {
  bindReact(require('react') as ReactModule)
  return {
    inject: ['slots'],
    apply(ctx) {
      const disposers: Array<() => void> = []
      disposers.push(useLocale(ctx))
      const slots = ctx.slots
      disposers.push(slots.inject('sidebar.panellist', () => slots.register({
        name: 'sidebar.panellist',
        id: 'harness-room',
        order: 35,
        label: () => t('entry.label'),
      }, RoomIcon)))
      disposers.push(slots.inject('main', () => slots.register({ name: 'main', key: 'harness-room' }, RoomPage)))
      return () => {
        for (const dispose of disposers.splice(0)) {
          try {
            dispose()
          } catch {
            // The seat already collapsed.
          }
        }
      }
    },
  }
}
