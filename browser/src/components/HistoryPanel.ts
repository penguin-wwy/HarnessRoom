import { el, h, hooks, type ReactElement } from '../react.js'
import { language, t } from '../locale.js'
import type { FileLinks } from '../host/room-files.js'
import { coordinatorLabel, RoundBadge } from './primitives.js'
import { useMessageBody } from './ReplyMarkdown.js'
import { errorCode, type HistoryEntry, type HistoryHost, type HistoryRoom, type TimelineQuery } from '../types.js'

export type HistorySelection = { kind: 'archives' } |
  { kind: 'room'; room: string; name: string; archived: boolean; cwd?: string; taskId?: string }

interface Props {
  host: HistoryHost
  files?: FileLinks
  selection: HistorySelection
  sidebarOpener: ReactElement | null
  navigate(next: HistorySelection | null): void
  denied(): void
}
type Filter = Pick<TimelineQuery, 'taskId' | 'rootMessageId'>
type Page = { entries: HistoryEntry[]; archives: HistoryRoom[]; through?: number; next?: string }

const empty = (): Page => ({ entries: [], archives: [] })
const short = (id: string) => id.slice(0, 8)

function Entry({ row, filter, choose, messages, files }: {
  row: HistoryEntry; messages: boolean; filter: Filter; files?: FileLinks; choose(next: Filter): void
}): ReactElement {
  const m = row.message
  const memberMessage = row.kind === 'message.final' || row.kind === 'message.transfer' || row.kind === 'message.coordinator' ||
    (row.kind === 'message.legacy' && !!row.memberId)
  const body = useMessageBody(m?.text, memberMessage, files)
  const task = row.taskId
  const root = row.rootMessageId
  const execution = row.executionId
  const refs = [
    ['rootId', root], ['messageId', row.messageId], ['trigger', m?.replyTo],
    ['taskId', task ?? m?.legacySource?.taskId], ['runId', execution ?? m?.legacySource?.executionId],
    ['member', row.memberId], ['group', row.groupId], ['interaction', row.interactionId],
  ].filter((item): item is [string, string] => !!item[1])
  const warning = ['execution.interrupted', 'execution.failed', 'interaction.unknown', 'task.full', 'ack.detached'].includes(row.kind)
  const at = m?.createdAt ?? row.recordedAt
  const actor = row.kind === 'message.coordinator' ? coordinatorLabel(m?.sender)
    : m?.sender === 'User' ? t('chat.you') : m?.sender ?? row.memberName
  const link = !!m || row.kind === 'task.queued' || row.kind === 'task.retry' || row.kind === 'task.full'
  return el('li', { className: 'sqr-history-row' + (m ? ' sqr-history-message' : '') + (warning ? ' sqr-history-warning' : ''),
    'data-event': String(row.roomEventSeq), 'data-kind': row.kind },
    el('div', { className: 'sqr-history-line' },
      el('span', { className: 'sqr-history-seq' }, messages && m ? '#' + m.seq : t('history.event') + ' ' + row.roomEventSeq),
      actor ? el('strong', null, actor) : null,
      el('span', { className: 'sqr-history-kind' }, t('timeline.' + row.kind)),
      !messages && m ? el('span', { className: 'sqr-badge' }, t('history.messageId') + ' #' + m.seq) : null,
      m?.replySeq ? el('span', { className: 'sqr-badge' }, t('history.trigger') + ' #' + m.replySeq) : null,
      m ? h(RoundBadge, { message: m }) : null,
      row.plan ? el('span', { className: 'sqr-badge', title: row.plan.planId + ' · ' + row.plan.nodeId },
        t('coord.plan') + ' ' + short(row.plan.planId) + ' · v' + row.plan.revision + ' · ' + short(row.plan.nodeId),
        row.plan.rounds.length ? ' · ' + t('coord.round') + ' ' + row.plan.rounds.join('.') : '') : null,
      m?.model ? el('span', { className: 'sqr-badge' }, [m.model, m.reasoningEffort].filter(Boolean).join(' · ')) : null,
      el('time', { dateTime: at }, new Date(at).toLocaleString(language())),
      body.toggle),
    row.trigger ? el('div', { className: 'sqr-history-trigger', dir: 'auto' },
      el('strong', null, '#' + row.trigger.seq + ' '), row.trigger.text) : null,
    m ? el('div', { className: 'sqr-history-body', dir: 'auto' }, body.content) : null,
    el('div', { className: 'sqr-history-line sqr-history-actions' },
      execution ? el('code', { title: execution }, t('history.runId') + ' ' + short(execution)) : null,
      link && task && filter.taskId !== task ? el('button', { type: 'button', className: 'sqr-action', 'data-action': 'filter-task',
        onClick: () => choose({ taskId: task }) }, t('history.task') + ' ' + short(task)) : null,
      link && root && filter.rootMessageId !== root ? el('button', { type: 'button', className: 'sqr-action', 'data-action': 'filter-thread',
        onClick: () => choose({ rootMessageId: root }) }, t('history.root')) : null,
      row.detail === 'legacy' ? el('span', { className: 'sqr-muted' }, t('history.legacy')) : null),
    refs.length ? el('details', { className: 'sqr-history-links' },
      el('summary', null, t('history.details')),
      el('dl', null, refs.flatMap(([label, value]) => [
        el('dt', { key: label }, t('history.' + label)), el('dd', { key: 'v-' + label }, value),
      ])),
      row.detail ? el('div', null, t('history.' + row.detail)) : null) : null,
  )
}

/** No composer, member actions, SSE or implicit execution path is mounted by this component. */
export function HistoryPanel({ host, selection, files, sidebarOpener, navigate, denied }: Props): ReactElement {
  const { useState, useEffect, useRef } = hooks
  const room = selection.kind === 'room' ? selection.room : null
  const initialTask = selection.kind === 'room' ? selection.taskId : undefined
  const [view, setView] = useState<'events' | 'messages'>(initialTask ? 'events' : 'messages')
  const [filter, setFilter] = useState<Filter>(initialTask ? { taskId: initialTask } : {})
  const [page, setPage] = useState<Page>(empty)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const epoch = useRef(0)
  const list = useRef<HTMLDivElement | null>(null)
  const request = async (next?: string) => {
    const generation = ++epoch.current
    setLoading(true)
    setError(null)
    if (!next) {
      setPage(empty())
      if (list.current) list.current.scrollTop = 0
    }
    try {
      if (room) {
        const result = await host.getTimeline({ room, view, ...filter, ...(next && { page: next }) })
        if (generation !== epoch.current) return
        const prior = next ? page.entries : []
        if (result.room !== room || (next && result.through !== page.through)) throw new Error('Changed history scope')
        let last = prior.at(-1)?.roomEventSeq ?? 0
        for (const entry of result.items) {
          if (!Number.isSafeInteger(entry.roomEventSeq) || entry.roomEventSeq <= last || entry.roomEventSeq > result.through ||
              (filter.taskId && filter.taskId !== entry.taskId) || (filter.rootMessageId && filter.rootMessageId !== entry.rootMessageId) ||
              (view === 'messages' && !entry.message)) throw new Error('Invalid history page')
          last = entry.roomEventSeq
        }
        setPage({ archives: [], entries: [...prior, ...result.items], through: result.through, next: result.next })
      } else {
        const result = await host.listArchives(next ? { page: next } : {})
        if (generation !== epoch.current) return
        setPage({ archives: [...(next ? page.archives : []), ...result.rooms], entries: [], next: result.next })
      }
    } catch (cause) {
      if (generation !== epoch.current) return
      const code = errorCode(cause)
      if (code === 'unauthenticated' || code === 'forbidden') {
        setPage(empty())
        denied()
        return
      }
      setError(code === 'stale-page' ? 'history.stale' : 'history.failed')
    } finally {
      if (generation === epoch.current) setLoading(false)
    }
  }
  useEffect(() => {
    void request()
    return () => { epoch.current++ }
  }, [host, room, view, filter, refresh])
  function choose(next: Filter) {
    setView('events')
    setFilter(next)
  }
  const archived = selection.kind === 'room' && selection.archived
  return el('section', { className: 'sqr-history', 'aria-busy': loading },
    el('header', { className: 'sqr-header' },
      sidebarOpener,
      el('div', { className: 'sqr-header-title' },
        el('h1', { className: 'sqr-title' }, selection.kind === 'room' ? selection.name : t('history.list'),
          ' ', el('span', { className: 'sqr-badge' }, t('history.readOnly'))),
        el('div', { className: 'sqr-muted' }, t('history.scope'))),
      el('div', { className: 'sqr-actions' },
        el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'history-refresh',
          onClick: () => setRefresh(n => n + 1) }, t('monitor.refresh')),
        el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'history-back',
          onClick: () => navigate(archived ? { kind: 'archives' } : null) }, t(archived ? 'history.list' : 'history.back')))),
    room ? el('div', { className: 'sqr-history-toolbar' },
      ...(['messages', 'events'] as const).map(v => el('button', { key: v, type: 'button', className: 'sqr-ghost-button',
        'aria-pressed': view === v, 'data-action': 'history-' + v, onClick: () => setView(v) }, t('history.' + v))),
      filter.taskId || filter.rootMessageId ? el('button', { type: 'button', className: 'sqr-action',
        'data-action': 'history-clear', onClick: () => setFilter({}) }, t('history.clear') + ' · ' +
        t(filter.taskId ? 'history.taskId' : 'history.rootId') + ' ' + short((filter.taskId ?? filter.rootMessageId)!)) : null,
      page.through !== undefined ? el('small', { className: 'sqr-muted' }, t('history.until') + ' ' + page.through) : null) : null,
    el('div', { className: 'sqr-history-scroll', ref: list },
      room ? el('ol', { className: 'sqr-history-list' }, page.entries.map(row => h(Entry, {
        key: row.roomEventSeq, row, filter, choose, files, messages: view === 'messages' })))
        : page.archives.map(item => el('button', { key: item.id, type: 'button', className: 'sqr-archive-row',
          'data-action': 'view-archive', onClick: () => navigate({ kind: 'room', archived: true, room: item.id, name: item.name }) },
          el('strong', null, item.name), el('time', { dateTime: item.archivedAt }, new Date(item.archivedAt).toLocaleString(language())))),
      error ? el('div', { className: 'sqr-banner', role: 'alert' }, t(error)) : null,
      loading ? el('div', { className: 'sqr-empty', role: 'status' }, t('loading')) :
        !error && !page.entries.length && !page.archives.length ? el('div', { className: 'sqr-empty' }, t(room ? 'history.empty' : 'history.none')) : null,
      page.next && !error ? el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'history-more', disabled: loading,
        onClick: () => { void request(page.next) } }, t('history.more')) : null),
  )
}
