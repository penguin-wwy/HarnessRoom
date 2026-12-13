/** The editor's token model. Only a confirmed member token addresses; every other character is literal. */
import { composeSegments } from '../../../contracts/room-ui/segments.js'
import type { SegmentInput } from '../types.js'

export type EditorToken =
  | { kind: 'text'; text: string }
  | { kind: 'member'; id: string; label: string }

export const TOKEN_SELECTOR = '[data-member-id]'

/** The reserved recipient that the host expands to the roster at send time. */
export const ALL = 'all'

/** One candidate in the mention list: a room member, or the reserved `all`. */
export interface RosterEntry {
  id: string
  handle: string
  name: string
  role: string
}

/** A typed `@query` that ends at the caret. */
export interface MentionQuery {
  node: Text
  /** Offset of the `@` and of the caret. */
  start: number
  end: number
  text: string
}

// An address starts a mention only at the beginning of a text run or after a
// non-word character, so `mail@example.com` and `a_b@x` never open the list.
const MENTION = /(?:^|[^a-z0-9_])@([a-z0-9_\-\u4e00-\u9fff]*)$/i

export function mentionQuery(root: HTMLElement, selection: Selection | null): MentionQuery | null {
  const caret = caretText(root, selection)
  if (caret === null) return null
  const match = MENTION.exec(caret.node.data.slice(0, caret.offset))
  if (match === null) return null
  const text = match[1] ?? ''
  return { node: caret.node, start: caret.offset - text.length - 1, end: caret.offset, text }
}

/** Candidates whose handle, name or role contains the query. */
export function filterRoster(roster: readonly RosterEntry[], query: string): RosterEntry[] {
  const needle = query.toLowerCase()
  return roster.filter(entry => `${entry.handle} ${entry.name} ${entry.role}`.toLowerCase().includes(needle))
}

/** Remove the whole token next to a collapsed caret. Returns whether one was removed. */
export function removeAdjacentToken(root: HTMLElement, selection: Selection | null, direction: 'backward' | 'forward'): boolean {
  const caret = caretText(root, selection)
  if (caret === null) return false
  const neighbour = direction === 'backward'
    ? (caret.offset === 0 ? caret.node.previousSibling : null)
    : (caret.offset === caret.node.data.length ? caret.node.nextSibling : null)
  if (!(neighbour instanceof HTMLElement) || neighbour.dataset.memberId === undefined) return false
  neighbour.remove()
  return true
}

/** Read the ordered tokens a contentEditable root currently holds. */
export function readTokens(root: Node): EditorToken[] {
  const tokens: EditorToken[] = []
  const visit = (node: Node, leading: boolean): void => {
    if (node.nodeType === 3) {
      tokens.push({ kind: 'text', text: (node as Text).data })
      return
    }
    if (node.nodeType !== 1) return
    const element = node as HTMLElement
    const id = element.dataset.memberId
    if (id !== undefined) {
      tokens.push({ kind: 'member', id, label: element.textContent ?? '' })
      return
    }
    if (element.tagName === 'BR') {
      tokens.push({ kind: 'text', text: '\n' })
      return
    }
    // Browsers wrap each typed line in a block; a line break precedes every block but the first.
    const block = element.tagName === 'DIV' || element.tagName === 'P'
    if (block && !leading) tokens.push({ kind: 'text', text: '\n' })
    for (const child of Array.from(element.childNodes)) visit(child, false)
  }
  Array.from(root.childNodes).forEach((child, index) => visit(child, index === 0))
  return tokens
}

/** The payload: room and segments only. Unaddressed prefixes, empty segments and duplicates are dropped. */
export function toSegments(tokens: readonly EditorToken[]): SegmentInput[] {
  return composeSegments(tokens.map(token => token.kind === 'member' ? { id: token.id } : { text: token.text }))
}

/** Text before the first recipient, which the host will not receive. */
export function ignoredPrefix(tokens: readonly EditorToken[]): string {
  const index = tokens.findIndex(token => token.kind === 'member')
  if (index < 0) return ''
  return tokens.slice(0, index).map(token => token.kind === 'text' ? token.text : '').join('').trim()
}

export function hasStaleRecipient(tokens: readonly EditorToken[], memberIds: ReadonlySet<string>): boolean {
  return tokens.some(token => token.kind === 'member' && !memberIds.has(token.id))
}

export function createToken(doc: Document, id: string, handle: string): HTMLElement {
  const token = doc.createElement('span')
  token.className = 'sqr-token'
  token.contentEditable = 'false'
  token.dataset.memberId = id
  token.textContent = '@' + handle
  return token
}

export function renderTokens(doc: Document, tokens: readonly EditorToken[]): Node[] {
  return tokens.map(token => token.kind === 'text'
    ? doc.createTextNode(token.text)
    : createToken(doc, token.id, token.label.replace(/^@/, '')))
}

/** The live range of a caret that sits inside the editor. */
export function caretRange(selection: Selection | null, root: HTMLElement): Range | null {
  if (selection === null || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  return root.contains(range.commonAncestorContainer) ? range : null
}

function placeAfter(selection: Selection | null, root: HTMLElement, node: Node, offset: number): void {
  const doc = root.ownerDocument
  const caret = doc.createRange()
  caret.setStart(node, offset)
  caret.collapse(true)
  if (selection === null) return
  selection.removeAllRanges()
  selection.addRange(caret)
}

/** Insert one atomic token at the caret (or at a given range) and leave a space after it. */
export function insertToken(root: HTMLElement, token: HTMLElement, selection: Selection | null, at?: Range | null): void {
  const range = at ?? caretRange(selection, root)
  if (range !== null) {
    range.deleteContents()
    range.insertNode(token)
  } else {
    root.append(token)
  }
  const space = root.ownerDocument.createTextNode(' ')
  token.after(space)
  placeAfter(selection, root, space, 1)
}

/** Insert literal text at the caret. Paste and line breaks use this; they never create tokens. */
export function insertText(root: HTMLElement, text: string, selection: Selection | null): void {
  const range = caretRange(selection, root)
  const node = root.ownerDocument.createTextNode(text)
  if (range !== null) {
    range.deleteContents()
    range.insertNode(node)
  } else {
    root.append(node)
  }
  placeAfter(selection, root, node, text.length)
}

/** The text node and offset of a collapsed caret inside the editor. */
export function caretText(root: HTMLElement, selection: Selection | null): { node: Text; offset: number } | null {
  if (selection === null || !selection.isCollapsed || selection.rangeCount === 0) return null
  const node = selection.anchorNode
  if (node === null || node.nodeType !== 3 || !root.contains(node)) return null
  return { node: node as Text, offset: selection.anchorOffset }
}
