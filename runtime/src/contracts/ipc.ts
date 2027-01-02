import { z } from 'zod'
import { forkOperation, forkResult } from './fork.js'
import { effortId, modelId, modelCatalog, selection } from './models.js'
import { interaction, decision } from './interactions.js'
import { permissionMismatch, permissionValues } from './permissions.js'
import { agyModes, supportedSelection, terminalSandboxes } from './configuration.js'
import type { RemoteAgentSpec, AgentUpdate, ExecutionRequest, ExecutionResult, ExecutionSnapshot, FailureCode, ModelInfo, WorkerStats } from './agent.js'

import { activity, detailFields, file, observationFields, retry, tool, usage } from './observation.js'

export const version = 4
const id = z.string().min(1).max(256)
const modelInfo = z.strictObject({
  model: id, reasoningEffort: id.nullable(), source: z.enum(['configured', 'reported']),
}) satisfies z.ZodType<ModelInfo>
const text = z.string().max(256_000)
export const kind = z.enum(['kimi', 'codex', 'mcode', 'agy'])
export const mode = z.enum(['persistent', 'oneshot'])
export const transport = z.enum(['acp', 'app-server', 'cli'])
export const profileRef = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/)
export const spec = z.strictObject({
  memberId: id, kind, transport: transport.optional(), cwd: z.string().min(1).max(4096),
  approvalPolicy: z.enum(['never','on-request']).optional(), interactions: z.strictObject({ input: z.boolean() }).optional(),
  permission: id.optional(), mode: z.enum(agyModes).optional(), terminalSandbox: z.enum(terminalSandboxes).optional(), profileRef: profileRef.optional(),
  modelProvider: modelId.optional(), reasoningEffort: effortId.optional(), shareKimiWithWeb: z.literal(true).optional(),
  instructions: z.string().max(16_000).optional(), model: z.string().trim().max(256).transform(s => s || undefined).optional(),
}).refine(supportedSelection) satisfies z.ZodType<RemoteAgentSpec>
export const request = z.strictObject({
  // The response/delta bound is independent of the room's input history policy.
  taskId: id, executionId: id, input: z.string().min(1), selection: selection.optional(),
}) satisfies z.ZodType<ExecutionRequest>
const code = z.enum(['unavailable', 'invalid_request', 'input_too_large', 'authentication_required', 'resume_failed',
  'session_busy', 'native_preparation_failed',
  'rejected', 'backend_failure', 'tool_permission_denied', 'tool_approval_unavailable', 'empty_response', 'unsupported', 'permission_mismatch', 'busy', 'disposed']) satisfies z.ZodType<FailureCode>
export const result = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('completed'), text, modelInfo: modelInfo.optional() }),
  z.strictObject({ status: z.literal('failed'), code, permissionMismatch: permissionMismatch.optional() }),
  z.strictObject({ status: z.literal('cancelled') }),
  z.strictObject({ status: z.literal('interrupted') }),
  z.strictObject({ status: z.literal('truncated'), text, reason: z.enum(['max_tokens', 'max_turn_requests']), modelInfo: modelInfo.optional() }),
  z.strictObject({ status: z.literal('refused'), text, modelInfo: modelInfo.optional() }),
]) satisfies z.ZodType<ExecutionResult>

const update = z.union([
  z.strictObject({ name: z.literal('task.started') }),
  z.strictObject({ name: z.literal('activity.changed'), activity, retry: retry.optional() }),
  z.strictObject({ name: z.literal('tool.changed'), tool }),
  z.strictObject({ name: z.literal('file.changed'), file }),
  z.strictObject({ name: z.literal('usage.updated'), usage }),
  z.strictObject({ name: z.literal('model.reported'), model: id.nullable(), reasoningEffort: id.nullable(),
    scope: z.enum(['session', 'turn']).optional() }),
  z.strictObject({ name: z.enum(['text.delta', 'text.replace']), text }),
]) satisfies z.ZodType<AgentUpdate>
const target = { memberId: id, sessionGeneration: id }
const run = { ...target, executionId: id }
const snapshot = z.strictObject({
  taskId: id, executionId: id, memberId: id, sequence: z.int().nonnegative(),
  status: z.enum(['running', 'cancelling', 'settled']), ...observationFields, ...detailFields,
  startedAt: z.int(), lastActivityAt: z.int(), preview: z.string().max(4000),
  modelInfo: modelInfo.optional(), interactions: z.array(interaction).max(8).optional(),
}) satisfies z.ZodType<ExecutionSnapshot>
const binding = { spec, sessionGeneration: id, resumeId: id.optional(), firstTurnPending: z.boolean().optional() }
const command = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('server.initialize'), kind, mode }),
  z.strictObject({ method: z.literal('server.ping') }),
  z.strictObject({ method: z.literal('server.status') }),
  z.strictObject({ method: z.literal('server.fork'), operation: forkOperation }),
  z.strictObject({ method: z.literal('server.models'), cwd: z.string().min(1).max(4096), scope: id,
    memberId: id.optional(), profileRef: profileRef.optional(), model: modelId.optional(), discover: z.boolean() }),
  z.strictObject({ method: z.literal('server.shutdown') }),
  z.strictObject({ method: z.literal('session.ensure'), ...binding }),
  z.strictObject({ method: z.literal('session.configure'), ...binding, configRevision: z.int().positive(), values: permissionValues }),
  z.strictObject({ method: z.literal('session.recover'), ...binding, resumeId: id, executionId: id }),
  z.strictObject({ method: z.literal('session.dispose'), ...target }),
  z.strictObject({ method: z.literal('task.execute'), ...binding, request }),
  z.strictObject({ method: z.literal('interaction.respond'), ...run, taskId: id, interactionId: id, answer: decision }),
  z.strictObject({ method: z.literal('task.cancel'), ...run }),
  z.strictObject({ method: z.literal('task.snapshot'), ...run }),
  z.strictObject({ method: z.literal('task.ack'), ...run }),
])
const count = z.int().nonnegative()
const stats = z.strictObject({
  sessions: count, running: count, awaitingAck: count, retiredExecutions: count, retiredBindings: count,
  heapUsedBytes: count,
}) satisfies z.ZodType<WorkerStats>
const response = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('stats'), stats }),
  z.strictObject({ status: z.literal('models'), catalog: modelCatalog }),
  z.strictObject({ status: z.literal('fork'), result: forkResult }),
  z.strictObject({ status: z.literal('ready'), kind, mode, pid: z.int().positive(), capabilities: z.array(z.enum(['observation','interaction','turn-reference'])) }),
  z.strictObject({ status: z.literal('ok') }),
  z.strictObject({ status: z.literal('configured'), ...target, configRevision: z.int().positive(),
    effective: permissionValues.nullable(), sessionId: id.optional() }),
  z.strictObject({ status: z.literal('interaction'), state: z.enum(['submitted','unknown','expired']) }),
  z.strictObject({ status: z.literal('accepted') }),
  z.strictObject({ status: z.literal('busy') }),
  z.strictObject({ status: z.literal('rejected'), code, permissionMismatch: permissionMismatch.optional() }),
  z.strictObject({ status: z.literal('snapshot'), snapshot: snapshot.nullable() }),
])
const header = { version: z.literal(version), serverGeneration: id }
const lease = { ...header, leaseId: z.uuid() }
export const processGrant = z.strictObject({ ...lease, type: z.literal('process.grant'), allowed: z.boolean() })
export const incoming = z.strictObject({ ...header, type: z.literal('request'), requestId: id, command })
export const outgoing = z.discriminatedUnion('type', [
  z.strictObject({ ...lease, type: z.literal('process.claim'), pid: z.int().min(2).max(2_147_483_647) }),
  z.strictObject({ ...lease, type: z.literal('process.release') }),
  z.strictObject({ ...header, type: z.literal('response'), requestId: id, response }),
  z.strictObject({ ...header, type: z.literal('session.bound'), ...target, sessionId: id,
    permission: id.optional(), approvalPolicy: id.optional(), mode: z.enum(agyModes).optional(),
    terminalSandbox: z.enum(terminalSandboxes).optional(), kimiWebShared: z.boolean().optional() }),
  z.strictObject({ ...header, type: z.literal('session.model'), ...target, sessionId: id, modelInfo: modelInfo.nullable() }),
  z.strictObject({ ...header, type: z.literal('turn.reference'), ...run, taskId: id, turn: id }),
  z.strictObject({ ...header, type: z.literal('session.prompted'), ...target, sessionId: id }),
  z.strictObject({ ...header, type: z.literal('event'), ...run, taskId: id, sequence: z.int().positive(), observedAt: z.int().nonnegative().optional(), update }),
  z.strictObject({ ...header, type: z.literal('interaction'), ...run, taskId: id, sequence: z.int().positive(),
    observedAt: z.int().nonnegative(), update: z.strictObject({ name: z.literal('interaction.changed'), interaction }) }),
  z.strictObject({ ...header, type: z.literal('task.result'), ...run, taskId: id, sequence: z.int().positive(), result }),
])
export type Command = z.infer<typeof command>
export type Response = z.infer<typeof response>
export type Incoming = z.infer<typeof incoming>
export type Outgoing = z.infer<typeof outgoing>
export type ProcessNotice = Extract<Outgoing, { type: 'process.claim' | 'process.release' }>
export type Notice = Exclude<Outgoing, ProcessNotice | { type: 'response' }>
