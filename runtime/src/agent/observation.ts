import type { AgentUpdate, ExecutionSnapshot } from '../contracts/agent.js'
import { reportedModel } from '../contracts/model.js'
import type { Progress, ConnectionState } from '../contracts/observation.js'

/** One reducer for wire, adapter and room. Counters are cumulative snapshots. */
export function observe(s: ExecutionSnapshot, update: AgentUpdate, at: number): void {
  s.lastActivityAt = Math.max(s.lastActivityAt, at)
  switch (update.name) {
    case 'task.started': break
    case 'activity.changed':
      s.activity = update.activity
      if (s.activity === 'retrying') s.retry = update.retry ?? { observedAt: at }
      else delete s.retry
      break
    case 'interaction.changed': {
      const cards = s.interactions ??= []
      const item = structuredClone(update.interaction)
      if (item.taskId !== s.taskId || item.executionId !== s.executionId || item.memberId !== s.memberId) break
      const index = cards.findIndex(row => row.interactionId === item.interactionId)
      if (index >= 0 && cards[index]!.revision < item.revision) cards[index] = item
      else if (index < 0 && item.state === 'pending') {
        if (cards.length >= 8) {
          const closed = cards.findIndex(card => card.state === 'resolved' || card.state === 'expired')
          if (closed < 0) break
          cards.splice(closed,1)
        }
        cards.push(item)
      }
      break
    }
    case 'tool.changed': {
      const tools = s.tools ??= []
      const index = tools.findIndex(row => row.toolCallId === update.tool.toolCallId)
      if (index >= 0) tools[index] = update.tool
      else if (tools.length < 16) tools.push(update.tool)
      else s.toolsOmitted = (s.toolsOmitted ?? 0) + 1
      break
    }
    case 'file.changed': {
      const files = s.files ??= []
      const index = files.findIndex(row => row.relativePath === update.file.relativePath)
      if (index >= 0) files[index] = update.file
      else if (files.length < 50) files.push(update.file)
      else s.filesOmitted = (s.filesOmitted ?? 0) + 1
      break
    }
    case 'usage.updated': s.usage = update.usage; break
    case 'model.reported': s.modelInfo = reportedModel(update.model, update.reasoningEffort); break
    case 'text.delta': s.preview = (s.preview + update.text).slice(-4000); break
    case 'text.replace': s.preview = update.text.slice(-4000); break
  }
}

export function progressOf(s: ExecutionSnapshot, connection: ConnectionState, live: boolean): Progress {
  const { activity, tools, toolsOmitted, retry } = s
  const waiting = s.interactions?.find(card => card.blocking && card.state === 'pending')
  return { activity: waiting ? waiting.kind === 'approval' ? 'waiting_approval' : 'waiting_input' : activity, connection, observedAt: s.lastActivityAt || s.startedAt, lastActivityAt: s.lastActivityAt || null,
    freshness: live && connection !== 'disconnected' && connection !== 'unresponsive' ? 'live' : 'last_known',
    ...(!waiting && activity === 'retrying' && { retry: retry ?? { observedAt: s.lastActivityAt } }),
    ...(tools && { tools }), ...(toolsOmitted && { toolsOmitted }) }
}
