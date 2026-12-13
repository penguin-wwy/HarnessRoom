import { composeSegments, planMessage } from '../../contracts/room-ui/segments.js'
import { createMockRoomHostV2 } from '../../contracts/room-ui/mock-v2.js'
import { examples, scriptedReply } from '../../contracts/room-ui/scenarios-v2.js'

const $ = id => document.getElementById(id)
const editor = $('editor')
const list = $('list')
const modes = {
  full: '全量 · 补充此前未读的有效消息，省略自己的原生会话已有回复。',
  group: '聚合 · 共用收件人的问题和回复组内共享。转交后结果回到原组。',
  direct: '独立 · 仅注入直接寻址片段，不展开其他人的回答或转交前缀。',
}
const labels = { accepted: '排队', running: '运行中', replied: '已回复', failed: '失败', cancelled: '取消' }
let host, mode, members, roster, segments, inputs, turns = []
let range, options, index

function element(tag, text, cls = '') {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}

function chip(id) {
  const el = element('span', '@' + roster.find(m => m.id === id).handle, 'chip')
  el.contentEditable = 'false'
  el.dataset.id = id
  return el
}

function hide() {
  range = null
  list.hidden = true
  editor.removeAttribute('aria-activedescendant')
}

function updateDraft() {
  const tokens = []
  function read(node) {
    if (node.nodeType === 3) tokens.push({ text: node.data })
    else if (node.dataset?.id) tokens.push({ id: node.dataset.id })
    else {
      if (['DIV', 'BR'].includes(node.tagName)) tokens.push({ text: '\n' })
      node.childNodes.forEach(read)
    }
  }
  editor.childNodes.forEach(read)
  segments = composeSegments(tokens)
  $('send').disabled = !segments.length || !list.hidden
  const first = tokens.findIndex(t => t.id)
  const ignored = tokens.slice(0, first < 0 ? tokens.length : first).some(t => t.text.trim())
  $('notice').classList.toggle('warn', ignored)
  $('notice').textContent = ignored ? '首个收件人之前的文字不发送。' :
    '↑ ↓ 选择，Enter 或 Tab 补全。只有蓝色标签可以寻址。'
  $('payload').textContent = JSON.stringify({ room: host.roomId, segments }, null, 2)
  const groups = segments.length ? planMessage(segments, members, mode, null, 'draft').groups : []
  const tasks = groups.reduce((total, g) => total + g.recipients.length, 0)
  $('count').textContent = segments.length + ' 段 · ' + groups.length + ' 组 · ' + tasks + ' 个任务'
}

function insert(id) {
  editor.focus()
  const selection = getSelection()
  const caret = range ?? (editor.contains(selection.anchorNode) ? selection.getRangeAt(0) : null)
  const label = chip(id)
  if (caret) {
    caret.deleteContents()
    caret.insertNode(label)
  } else editor.append(label)
  const space = document.createTextNode(' ')
  label.after(space)
  selection.collapse(space, 1)
  hide()
  updateDraft()
}

function optionButton(member) {
  const b = element('button', '@' + member.handle)
  b.onmousedown = e => e.preventDefault()
  b.onclick = () => insert(member.id)
  return b
}

function showOptions() {
  list.hidden = false
  list.replaceChildren(...options.map((m, i) => {
    const button = optionButton(m)
    button.append(element('small', m.role))
    button.id = 'option-' + m.id
    button.setAttribute('role', 'option')
    button.setAttribute('aria-selected', String(i === index))
    if (i === index) {
      button.className = 'selected'
      editor.setAttribute('aria-activedescendant', button.id)
    }
    return button
  }))
}

function refresh() {
  hide()
  const selection = getSelection()
  const node = selection.anchorNode
  if (selection.isCollapsed && node?.nodeType === 3 && editor.contains(node)) {
    const match = node.data.slice(0, selection.anchorOffset).match(/(?:^|[^a-z0-9_])@([a-z0-9_\-\u4e00-\u9fff]*)$/i)
    if (match) {
      options = roster.filter(m => (m.handle + ' ' + m.role).includes(match[1].toLowerCase()))
      if (options.length) {
        index = 0
        range = selection.getRangeAt(0).cloneRange()
        range.setStart(node, selection.anchorOffset - match[1].length - 1)
        showOptions()
      }
    }
  }
  updateDraft()
}

editor.oninput = e => { if (!e.isComposing) refresh() }
editor.oncompositionend = refresh
editor.onclick = refresh
editor.ondrop = e => e.preventDefault()
editor.onpaste = e => {
  e.preventDefault()
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
}
editor.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) return
  if (!list.hidden) {
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      index = (index + (e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length
      showOptions()
      return
    }
    if (['Enter', 'Tab'].includes(e.key)) {
      e.preventDefault()
      insert(options[index].id)
      return
    }
    if (['Escape', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      hide()
      updateDraft()
      return
    }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    $('send').click()
  }
}

function inspect() {
  const current = inputs.find(input => input.taskId === $('inspect').value)
  for (const button of $('receipts').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.task === current?.taskId))
  }
  const box = $('input')
  if (!current) {
    box.textContent = '等待任务开始'
    return
  }
  const author = from => from === 'human' ? '用户' : '@' + from
  const history = current.history.map(m => '#' + m.seq + ' ' + author(m.from) + '　' + m.text).join('\n')
  box.replaceChildren(element('strong', '增量历史'), history || '无',
    element('strong', '当前请求 · ' + author(current.request.from)), current.request.texts.join('\n'),
    element('strong', '逻辑会话（模拟）'), current.sessionKey)
}

async function paint(focus) {
  const { messages, deliveries } = await host.getState(host.roomId)
  inputs = host.inspect()
  const selected = focus ?? $('inspect').value
  $('log').replaceChildren()
  $('receipts').replaceChildren()
  $('inspect').replaceChildren()
  const origins = new Map()
  for (const message of messages) {
    const line = element('div', '', 'line')
    const name = message.from.kind === 'human' ? '用户' : message.from.name
    line.append(element('b', '#' + message.seq + '　' + name))
    const info = message.from.modelInfo
    if (info) {
      line.append(' ', element('span', info.model, 'badge'))
      if (info.reasoningEffort) line.append(element('span', info.reasoningEffort, 'badge replied'))
    }
    if (message.source) line.append(element('small', '　回复 ' + origins.get(message.source.groupId)))
    line.append('\n' + message.text)
    $('log').append(line)
    const tasks = deliveries.filter(d => d.messageId === message.id)
    const groupIds = [...new Set(tasks.map(d => d.groupId))]
    for (const task of tasks) {
      const group = '#' + task.seq + ' G' + (groupIds.indexOf(task.groupId) + 1)
      origins.set(task.groupId, group)
      const ref = group + ' · @' + task.handle
      const refs = task.segmentIds.map(id => 'S' + (message.segments.findIndex(s => s.id === id) + 1)).join(' + ')
      const detail = element('div', '', 'line')
      const button = element('button', ref + ' · ' + refs)
      button.dataset.task = task.id
      button.disabled = !task.executionId
      button.onclick = () => { $('inspect').value = task.id; inspect() }
      detail.append(button, ' ', element('span', labels[task.state], 'badge ' + task.state))
      if (task.partial) detail.append(' ' + task.partial)
      $('receipts').append(detail)
      if (task.executionId) $('inspect').add(new Option(ref + ' · ' + refs, task.id))
    }
  }
  if (!messages.length) $('log').textContent = '暂无消息'
  if (inputs.length) $('inspect').value = inputs.some(i => i.taskId === selected) ? selected : inputs.at(-1).taskId
  $('inspect').disabled = !inputs.length
  $('advance').disabled = $('finish').disabled = !deliveries.some(d => ['accepted', 'running'].includes(d.state))
  inspect()
}

function finish() {
  while (host.advance()) { /* all fixture turns are bounded */ }
}

async function replay(nextMode, nextTurns) {
  mode = nextMode
  turns = nextTurns.slice()
  host = createMockRoomHostV2({ mode, reply: scriptedReply })
  members = (await host.getState(host.roomId)).members
  roster = [{ id: 'all', handle: 'all', role: '所有人' }, ...members]
  $('chips').replaceChildren(...roster.map(optionButton))
  $('explain').textContent = modes[mode]
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  }
  for (const batch of turns) {
    await host.say({ room: host.roomId, segments: batch })
    finish()
  }
  hide()
  editor.replaceChildren()
  updateDraft()
  const records = host.inspect()
  const focus = records.find(r => ['优先测试 Codex 的结果', '请测试性能'].includes(r.request.texts[0]))
  await paint(focus?.taskId ?? records.at(-1)?.taskId ?? '')
}

$('inspect').onchange = inspect
$('send').onclick = async () => {
  const batch = segments
  await host.say({ room: host.roomId, segments: batch })
  turns.push(batch)
  editor.replaceChildren()
  hide()
  updateDraft()
  await paint()
}
$('advance').onclick = () => { host.advance(); paint(host.inspect().at(-1)?.taskId) }
$('finish').onclick = () => { finish(); paint(host.inspect().at(-1)?.taskId) }
$('reset').onclick = () => replay(mode, [])
$('play').onclick = () => replay(mode, examples[$('example').value])
$('example').onchange = $('play').onclick
for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => replay(button.dataset.mode, turns)
replay('group', examples.progress)
