/** jsdom page for panel tests. Real network access and real timers are forbidden here. */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import type { Root } from 'react-dom/client'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1/', pretendToBeVisual: true, runScripts: 'outside-only' })
const win = dom.window as unknown as Window & typeof globalThis

// React DOM reads these globals while it renders, so they exist before it is imported.
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement',
  'Element', 'Node', 'Text', 'Event', 'KeyboardEvent', 'MouseEvent', 'InputEvent', 'NodeFilter', 'requestAnimationFrame',
  'cancelAnimationFrame'] as const) {
  Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
}
Object.defineProperty(globalThis, 'navigator', { value: win.navigator, configurable: true })
Object.defineProperty(globalThis, 'getSelection', { value: win.getSelection.bind(win), configurable: true, writable: true })
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true, writable: true })

let intervals = 0
let listeners = 0
let network = 0
const setInterval = win.setInterval.bind(win)
const clearInterval = win.clearInterval.bind(win)
win.setInterval = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
  intervals += 1
  return setInterval(handler, ms, ...args)
}) as typeof win.setInterval
win.clearInterval = ((id?: number) => {
  intervals -= 1
  clearInterval(id)
}) as typeof win.clearInterval
const addEventListener = win.addEventListener.bind(win)
const removeEventListener = win.removeEventListener.bind(win)
win.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions) => {
  listeners += 1
  addEventListener(type, listener, options)
}) as typeof win.addEventListener
win.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: EventListenerOptions) => {
  listeners -= 1
  removeEventListener(type, listener, options)
}) as typeof win.removeEventListener
win.fetch = (() => {
  network += 1
  throw new Error('network access is forbidden in panel tests')
}) as typeof win.fetch
Object.defineProperty(globalThis, 'fetch', { value: win.fetch, configurable: true, writable: true })
class ForbiddenEventSource {
  constructor() {
    network += 1
    throw new Error('EventSource is forbidden in panel tests')
  }
}
Object.defineProperty(win, 'EventSource', { value: ForbiddenEventSource, configurable: true, writable: true })

const React = (await import('react')).default
const { act } = await import('react')
const { createRoot } = await import('react-dom/client')

export { React, act }

export interface Page {
  container: HTMLElement
  render(element: import('react').ReactElement): Promise<void>
  /** Flush pending promises and effects inside act(). */
  settle(): Promise<void>
  unmount(): Promise<void>
  intervals(): number
  listeners(): number
  network(): number
}

const flush = (): Promise<void> => new Promise(resolve => setImmediate(resolve))

export function createPage(): Page {
  const container = win.document.createElement('div')
  win.document.body.append(container)
  let root: Root | undefined
  return {
    container,
    async render(element) {
      root ??= createRoot(container)
      await act(async () => { root?.render(element) })
    },
    async settle() {
      await act(flush)
    },
    async unmount() {
      if (root !== undefined) {
        const current = root
        root = undefined
        await act(async () => { current.unmount() })
      }
      container.remove()
    },
    intervals: () => intervals,
    listeners: () => listeners,
    network: () => network,
  }
}

/** Elements whose own text nodes contain the text, innermost first. */
export function allByText(root: ParentNode, text: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter(element =>
    Array.from(element.childNodes).some(node => node.nodeType === 3 && (node.textContent ?? '').includes(text)))
}

export function byText(root: ParentNode, text: string): HTMLElement {
  const found = allByText(root, text)
  if (found.length !== 1) throw new Error(`expected one element with text ${JSON.stringify(text)}, found ${found.length}`)
  return found[0]!
}

/** Run a synchronous host step (mock frames) inside act(). */
export async function run(step: () => void): Promise<void> {
  await act(async () => {
    step()
    await flush()
  })
}

export async function click(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }))
    await flush()
  })
}

/** Two clicks before React can re-render, to check synchronous guards. */
export async function doubleClick(element: Element): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 2; i += 1) element.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }))
    await flush()
  })
}

function nativeSetter(element: Element): (value: string) => void {
  const prototype = element instanceof win.HTMLSelectElement ? win.HTMLSelectElement.prototype
    : element instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype
      : win.HTMLInputElement.prototype
  const set = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (set === undefined) throw new Error('no native value setter')
  return value => { set.call(element, value) }
}

export async function setValue(element: Element, value: string): Promise<void> {
  const event = element instanceof win.HTMLSelectElement ? 'change' : 'input'
  await act(async () => {
    nativeSetter(element)(value)
    element.dispatchEvent(new win.Event(event, { bubbles: true }))
    await flush()
  })
}

export async function keyDown(element: Element, key: string, init: KeyboardEventInit = {}): Promise<boolean> {
  let allowed = true
  await act(async () => {
    allowed = element.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
    await flush()
  })
  return allowed
}

/** Type literal text at the start or end of the editor, the way a browser would: mutate the DOM, then fire input. */
export async function typeInto(editor: HTMLElement, text: string, at: 'start' | 'end' = 'end'): Promise<void> {
  const doc = editor.ownerDocument
  const selection = doc.getSelection()
  if (selection === null) throw new Error('no selection')
  await act(async () => {
    editor.focus()
    const range = doc.createRange()
    range.selectNodeContents(editor)
    range.collapse(at === 'start')
    selection.removeAllRanges()
    selection.addRange(range)
    const node = doc.createTextNode(text)
    range.insertNode(node)
    range.setStart(node, text.length)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    editor.dispatchEvent(new win.Event('input', { bubbles: true }))
    await flush()
  })
}

/** Backspace the way a browser does it: delete one character, or let the editor remove an adjacent token. */
export async function backspace(editor: HTMLElement): Promise<void> {
  const doc = editor.ownerDocument
  const selection = doc.getSelection()
  const node = selection?.anchorNode ?? null
  if (selection !== null && node !== null && node.nodeType === 3 && selection.anchorOffset > 0) {
    const text = node as Text
    const offset = selection.anchorOffset
    await act(async () => {
      text.deleteData(offset - 1, 1)
      const range = doc.createRange()
      range.setStart(text, offset - 1)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      editor.dispatchEvent(new win.Event('input', { bubbles: true }))
      await flush()
    })
    return
  }
  await keyDown(editor, 'Backspace')
}

export function setCaret(editor: HTMLElement, node: Node, offset: number): void {
  const doc = editor.ownerDocument
  const selection = doc.getSelection()
  if (selection === null) throw new Error('no selection')
  const range = doc.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

export async function composition(editor: HTMLElement, phase: 'start' | 'end'): Promise<void> {
  await act(async () => {
    editor.dispatchEvent(new win.Event(`composition${phase}`, { bubbles: true }))
    await flush()
  })
}

export async function pasteInto(editor: HTMLElement, text: string): Promise<void> {
  const event = new win.Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: { getData(): string } }
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } })
  await act(async () => {
    editor.dispatchEvent(event)
    await flush()
  })
}

export interface ClientRegistration {
  id: string
  factory(require: (id: string) => unknown): { inject: string[]; apply(ctx: unknown): () => void }
}

/** The published entry, located from either the source tree or the compiled tests. */
function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url))
  while (!existsSync(join(dir, 'client.js'))) {
    const parent = dirname(dir)
    if (parent === dir) throw new Error('client.js not found')
    dir = parent
  }
  return dir
}

export const clientOutput = join(packageRoot(), 'client.js')

/** Evaluate the published client entry the way the host page does. */
export async function loadClient(): Promise<ClientRegistration> {
  const code = await readFile(clientOutput, 'utf8')
  const registrations: ClientRegistration[] = []
  Object.defineProperty(win, '__ModuleLoader__', {
    value: { load: (manifest: ClientRegistration) => registrations.push(manifest) },
    configurable: true,
  })
  win.eval(code)
  Reflect.deleteProperty(win, '__ModuleLoader__')
  const registration = registrations[0]
  if (registration === undefined) throw new Error('client.js registered nothing')
  return registration
}
