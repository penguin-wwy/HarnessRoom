import { el, hooks, type ReactElement } from '../react.js'
import { language, t } from '../locale.js'
import type { FeedDelivery, PanelSources, Progress, TaskDetail } from '../types.js'

export interface Monitor {
  streamId?: string
  serverTime?: number
  inspect?: PanelSources['inspect']
  respond?: PanelSources['respond']
  reload?(): void
  online?: boolean
  history?(taskId: string): void
}
export interface Display extends Monitor { now: number }

/** One presentation clock per visible room. No network polling. */
export function useClock(serverTime: number | undefined, live: boolean): number {
  const anchor = hooks.useMemo(() => ({ at: window.performance.now(), value: serverTime ?? Date.now() }), [serverTime])
  const [, tick] = hooks.useState(0)
  hooks.useEffect(() => {
    if (!live) return
    const timer = window.setInterval(() => tick(n => n + 1), 1000)
    return () => window.clearInterval(timer)
  }, [live])
  return anchor.value + window.performance.now() - anchor.at
}

function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0')
}

export function progressText(entry: FeedDelivery, now: number): string {
  if (entry.state === 'accepted') {
    const reason = entry.control?.waitReason
    return reason ? t('wait.' + reason) : ''
  }
  const p = entry.progress
  if (!p || entry.state !== 'running' || entry.control?.phase === 'cancelling') return ''
  const parts: string[] = []
  if (p.connection !== 'connected' && p.connection !== 'unknown') parts.push(t('connection.' + p.connection))
  const activity = p.activity
  if (activity === 'retrying') {
    const retry = p.retry
    const duration = retry?.nextRetryAt
    const remaining = duration === undefined ? null : Math.max(0, Math.ceil((duration - now) / 1000))
    if (remaining === 0) parts.push(t('monitor.waiting'))
    else {
      parts.push(t('monitor.retrying'))
      if (retry?.attempt !== undefined) parts.push('#' + retry.attempt + (retry.maxAttempts ? '/' + retry.maxAttempts : ''))
      if (remaining !== null) parts.push(remaining + 's')
    }
  } else {
    if (activity !== 'unknown') parts.push(t('monitor.' + activity))
    const last = p.lastActivityAt ?? entry.startedAt
    if (last !== null && now - last >= 120000 && !activity.startsWith('waiting_')) parts.push(t('monitor.silent'))
  }
  if (entry.startedAt !== null) parts.push(elapsed(now - entry.startedAt))
  return parts.join(' · ')
}

function signalText(signal: Progress, active: boolean): string {
  const last = signal.lastActivityAt
  return [t('monitor.' + signal.freshness), ...(active ? [t('connection.' + signal.connection)] : []),
    last ? t('monitor.last') + ' ' + new Date(last).toLocaleTimeString(language()) : t('monitor.noActivity')].join(' · ')
}

export function nativeHint(failure: NonNullable<FeedDelivery['nativeFailure']>): ReactElement {
  return el('span', { className: 'sqr-native-failure', 'data-native-stage': failure.stage },
    el('strong', null, t('native.beforeTurn')), ' · ', el('code', null, failure.stage),
    el('span', null, t('native.' + failure.reason)))
}

export function Inspection({ entry, display }: { entry: FeedDelivery; display: Display }): ReactElement | null {
  const { useState, useEffect } = hooks
  const [detail,setDetail] = useState<TaskDetail | null>(null)
  const [failed,setFailed] = useState(false)
  const [request,setRequest] = useState(0)
  const { streamId, inspect } = display
  const { roomId: room, id: taskId, executionId, control } = entry
  const revision = control?.revision
  useEffect(() => {
    if (!streamId || !inspect || revision === undefined) return
    let active = true
    setFailed(false)
    setDetail(null)
    inspect({ room, streamId, taskId, executionId }).then(({ detail: value }) => {
      if (!active) return
      if (value.room !== room || value.streamId !== streamId || value.taskId !== taskId ||
          value.executionId !== executionId || value.revision !== revision) setFailed(true)
      else setDetail(value)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [request,room,streamId,taskId,executionId,revision,inspect])
  if (!inspect || !streamId || revision === undefined) return null
  const active = entry.state === 'running'
  const p = entry.progress ?? detail?.progress
  const usage = detail?.usage
  return el('span', { className: 'sqr-inspection', 'data-detail': taskId },
    el('span', { className: 'sqr-between' },
      el('strong', null, t('monitor.task') + ' · ' + taskId.slice(0,8)),
      el('button',{ type:'button',className:'sqr-action',onClick:()=>setRequest(n=>n+1) },t('monitor.refresh'))),
    display.history ? el('button',{type:'button',className:'sqr-action','data-action':'task-history',
      onClick:()=>display.history?.(taskId)},t('history.events')) : null,
    failed ? el('span',{ role:'alert' },t('monitor.unavailable')) : !detail ? t('loading') : null,
    p ? el('span', null, signalText(p,active)) : null,
    entry.startedAt !== null ? el('span',null,t('monitor.start') + ' ' + new Date(entry.startedAt).toLocaleTimeString(language())) : null,
    p?.tools?.map(tool => {
      const incomplete = !active && (tool.state === 'running' || tool.state === 'waiting')
      return el('span',{ key:tool.toolCallId }, t('tool.' + tool.category) + ' · ' +
        t(incomplete ? 'tool.unconfirmed' : 'tool.' + tool.state) + ' · ' + tool.toolCallId.slice(0,8))
    }),
    detail?.files?.map(file => el('span',{ key:file.relativePath },
      t('file.'+file.change) + ' · ' + file.relativePath,
      file.added === undefined ? null : ' +' + file.added, file.removed === undefined ? null : ' −' + file.removed)),
    usage ? el('span',null,t('monitor.'+usage.scope)+' · Tokens ↑ '+(usage.input??'—')+' ↓ '+(usage.output??'—')) : null,
    detail?.attempts.map(row => {
      const duration = Math.max(0, row.completedAt - row.startedAt)
      return el('span', { key: row.executionId, title: row.executionId },
        row.executionId.slice(0, 8) + ' · ' + t('outcome.' + row.outcome) + ' · ',
        duration < 1000 ? duration + ' ms' : elapsed(duration),
        row.nativeFailure ? nativeHint(row.nativeFailure) : null)
    }),
    p?.toolsOmitted || detail?.filesOmitted || detail?.attemptsOmitted
      ? el('span',{ className:'sqr-muted' },t('monitor.omitted')) : null,
  )
}
