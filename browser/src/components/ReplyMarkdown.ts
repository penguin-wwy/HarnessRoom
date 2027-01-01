import { decodeHTMLStrict } from 'entities/decode'
import { Hooks, Lexer, Tokenizer, type MarkedToken, type Token, type Tokens } from 'marked'
import { resolveRoomFile, type FileLinks } from '../host/room-files.js'
import { t } from '../locale.js'
import { el, hooks, type ReactElement, type ReactNode } from '../react.js'

const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

// CJK prose commonly omits spaces around bold punctuation, e.g. **结论：**通过
// and 选择**“继续”**按钮. Change only delimiter boundaries, never the source.
const cjk = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/u
const closing = new RegExp(String.raw`([\p{P}\p{S}]\*\*)(${cjk.source})`, 'gu')

class ReplyHooks extends Hooks {
  override emStrongMask(mask: string): string {
    // Keep UTF-16 offsets aligned with the original even for supplementary characters.
    return mask.replace(closing, (_, end: string, next: string) => end + ' '.repeat(next.length))
  }
}

class ReplyTokenizer extends Tokenizer {
  override emStrong(src: string, mask: string, previous = '') {
    return super.emStrong(src, mask, src.startsWith('**') && cjk.test(previous) ? '' : previous)
  }
}

function tableRow(cells: Tokens.TableCell[], key: number, files?: FileLinks): ReactElement {
  return el('tr', { key }, cells.map((cell, index) => el(cell.header ? 'th' : 'td', {
    key: index, style: { textAlign: cell.align ?? 'start' },
  }, renderTokens(cell.tokens, files))))
}

function link(token: Tokens.Link, key: number, files?: FileLinks): ReactNode {
  const label = renderTokens(token.tokens)
  const href = token.autolink ? token.href : decodeHTMLStrict(token.href)
  if (files) {
    const file = resolveRoomFile(files.cwd, href)
    if (file) return el('button', {
      key, type: 'button', className: 'sqr-file-link', 'data-action': 'open-file',
      title: file.path + (file.line ? ':' + file.line : ''), onClick: () => files.open(file),
    }, label)
  }
  try {
    const url = new URL(href)
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return el('a', { key, href: url.href, target: '_blank', rel: 'noopener noreferrer',
        title: token.title ? decodeHTMLStrict(token.title) : undefined }, label)
    }
  } catch {
    // Relative paths in a reply are not routes in the DSH web app.
  }
  return label
}

/** Only built-in tokens are enabled. Never inject model HTML or load remote images. */
function renderTokens(tokens: Token[], files?: FileLinks): ReactNode[] {
  const children = (items: Token[]) => renderTokens(items, files)
  return (tokens as MarkedToken[]).map((token, key) => {
    switch (token.type) {
      case 'space':
      case 'def': return null
      case 'text': return token.tokens ? children(token.tokens) : decodeHTMLStrict(token.text)
      case 'escape': return token.text
      case 'html': return token.block ? el('div', { key, className: 'sqr-literal' }, token.text) : token.text
      case 'image': return token.text || token.raw
      case 'link': return link(token, key, files)
      case 'br':
      case 'hr': return el(token.type, { key })
      case 'heading': return el(headings[token.depth - 1]!, { key }, children(token.tokens))
      case 'paragraph': return el('p', { key }, children(token.tokens))
      case 'blockquote':
      case 'strong':
      case 'em':
      case 'del': return el(token.type, { key }, children(token.tokens))
      case 'codespan': return el('code', { key }, token.text)
      case 'code': {
        const lang = token.lang?.split(/\s+/, 1)[0]
        return el('pre', { key, dir: 'ltr' },
          el('code', { className: lang && 'language-' + lang }, token.text))
      }
      case 'list': return token.ordered
        ? el('ol', { key, start: typeof token.start === 'number' ? token.start : undefined }, children(token.items))
        : el('ul', { key }, children(token.items))
      case 'list_item': return el('li', { key }, children(token.tokens))
      case 'checkbox': return el('input', { key, type: 'checkbox', disabled: true, checked: token.checked })
      case 'table': return el('div', { key, className: 'sqr-table-scroll' },
        el('table', null, el('thead', null, tableRow(token.header, 0, files)),
          el('tbody', null, token.rows.map((row, index) => tableRow(row, index, files)))))
    }
  })
}

function formatReply(text: string, files?: FileLinks): ReactElement | null {
  try {
    const tokens = Lexer.lex(text, {
      gfm: true, breaks: true,
      ...(text.includes('**') && cjk.test(text) && { hooks: new ReplyHooks(), tokenizer: new ReplyTokenizer() }),
    })
    // A plain paragraph needs neither Markdown chrome nor a source toggle.
    const first = tokens[0]
    if (tokens.length === 1 && first?.type === 'paragraph' && first.tokens?.length === 1 &&
      first.tokens[0]?.type === 'text' && decodeHTMLStrict(first.tokens[0].text) === text) return null
    const content = renderTokens(tokens, files)
    return content.some(node => node !== null) ? el('div', { className: 'sqr-markdown' }, content) : null
  } catch {
    // A malformed or deeply nested reply should never take down the room.
    return null
  }
}

/** Keep the original text available without reparsing it on every progress tick. */
export function useMessageBody(text: string | undefined, member: boolean, files?: FileLinks) {
  const [source, setSource] = hooks.useState(false)
  const formatted = hooks.useMemo(() => member && text ? formatReply(text, files) : null, [member, text, files])
  return {
    content: source || !formatted ? text : formatted,
    toggle: formatted && el('button', {
      type: 'button', className: 'sqr-md-toggle', 'data-action': 'toggle-markdown',
      onClick: () => setSource(value => !value),
    }, t(source ? 'chat.preview' : 'chat.source')),
  }
}
