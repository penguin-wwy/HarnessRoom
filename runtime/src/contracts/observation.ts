import { z } from 'zod'
import type { Outcome } from './controls.js'

export type Activity = 'initializing' | 'restoring' | 'requesting_model' | 'generating' | 'executing_tool'
  | 'retrying' | 'waiting_approval' | 'waiting_input' | 'compacting' | 'unknown'
export type ConnectionState = 'connecting' | 'connected' | 'unresponsive' | 'disconnected' | 'recovering' | 'unknown'
export interface BackendRetry {
  observedAt: number
  attempt?: number
  maxAttempts?: number
  nextRetryAt?: number
  reason?: 'rate_limited' | 'backend_unavailable' | 'other'
}
export interface ToolSummary {
  toolCallId: string
  category: 'read' | 'write' | 'command' | 'other'
  state: 'running' | 'waiting' | 'completed' | 'failed'
}
export interface FileSummary {
  relativePath: string
  change: 'create' | 'modify' | 'delete'
  added?: number
  removed?: number
}
export interface Usage {
  scope: 'execution' | 'session'
  unit: 'tokens'
  input?: number
  output?: number
}
export interface Telemetry {
  retry?: BackendRetry
  tools?: ToolSummary[]
  toolsOmitted?: number
  files?: FileSummary[]
  filesOmitted?: number
  usage?: Usage
}
export interface Progress extends Pick<Telemetry, 'retry' | 'tools' | 'toolsOmitted'> {
  connection: ConnectionState
  activity: Activity
  lastActivityAt: number | null
  observedAt: number
  freshness: 'live' | 'last_known'
}
export interface TaskQuery {
  room: string
  streamId: string
  taskId: string
  executionId: string | null
}
export interface TaskDetail extends TaskQuery, Pick<Telemetry, 'files' | 'filesOmitted' | 'usage'> {
  revision: number
  attempts: Array<{ executionId: string; startedAt: number; completedAt: number; outcome: Outcome; error: string | null }>
  attemptsOmitted: number
  progress?: Progress
}

const count = z.int().nonnegative()
const id = z.string().min(1).max(256)
export const taskQuery = z.strictObject({ room: id, streamId: id, taskId: id, executionId: id.nullable() }) satisfies z.ZodType<TaskQuery>
export const connection = z.enum(['connecting','connected','unresponsive','disconnected','recovering','unknown'])
export const activity = z.enum(['initializing','restoring','requesting_model','generating','executing_tool',
  'retrying','waiting_approval','waiting_input','compacting','unknown'])
export const retry = z.strictObject({
  observedAt: count, attempt: count.optional(), maxAttempts: count.optional(), nextRetryAt: count.optional(),
  reason: z.enum(['rate_limited','backend_unavailable','other']).optional(),
}) satisfies z.ZodType<BackendRetry>
export const tool = z.strictObject({
  toolCallId: id, category: z.enum(['read','write','command','other']),
  state: z.enum(['running','waiting','completed','failed']),
}) satisfies z.ZodType<ToolSummary>
export const file = z.strictObject({
  relativePath: z.string().min(1).max(512).refine(p => !/[\x00-\x1f:\\]/.test(p) && p.split('/').every(part =>
    part && part !== '..' && part !== '.' && !/^\.env(?:\.|$)|^\.git$|^\.ssh$/.test(part))),
  change: z.enum(['create','modify','delete']), added: count.optional(), removed: count.optional(),
}) satisfies z.ZodType<FileSummary>
export const usage = z.strictObject({
  scope: z.enum(['execution','session']), unit: z.literal('tokens'), input: count.optional(), output: count.optional(),
}).refine(row => row.input !== undefined || row.output !== undefined) satisfies z.ZodType<Usage>

export const observationFields = {
  activity, retry: retry.optional(), tools: z.array(tool).max(16).optional(), toolsOmitted: count.optional(),
}
export const detailFields = {
  files: z.array(file).max(50).optional(), filesOmitted: count.optional(), usage: usage.optional(),
}
export const progress = z.object({
  ...observationFields, connection, lastActivityAt: count.nullable(), observedAt: count,
  freshness: z.enum(['live','last_known']),
}).refine(row => (row.activity === 'retrying') === !!row.retry) satisfies z.ZodType<Progress>
