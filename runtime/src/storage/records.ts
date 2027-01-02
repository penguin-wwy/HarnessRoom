import { isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { z } from 'zod'
import { historyPolicy } from '../contracts/history-policy.js'
import { nativeFailure } from '../contracts/native-failure.js'
import { effortId } from '../contracts/models.js'
import type { StoredTask } from '../contracts/journal.js'
import type { MemberOptions, Message } from '../contracts/room.js'
import type { RoomRecord } from '../contracts/storage.js'
import { acceptsValues, permissionMismatch, permissionState } from '../contracts/permissions.js'
import { agyModes, resolveRemoteBackend, supportedSelection, terminalSandboxes } from '../contracts/configuration.js'
import { profileRef, transport } from '../contracts/ipc.js'
import { assignment, planningState } from '../orchestration/records.js'
import { forkOrigin, forkIntent, nativeSessionId, threadId } from '../contracts/fork.js'

const id = z.string().min(1).max(256)
const kind = z.enum(['codex', 'kimi', 'mcode', 'agy', 'dsh'])
const cwd = z.string().min(1).max(4096).refine(isAbsolute)
const handle = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{0,31}$/).refine(h => h !== 'all')
const stamp = z.string().min(1)
const seq = z.int().nonnegative()
const selection = z.object({ model: id, reasoningEffort: id.nullable(), source: z.enum(['configured', 'reported']) })

export const memberOptions = z.strictObject({
  kind, handle, name: z.string().trim().min(1).max(256).optional(), role: z.string().max(256).optional(),
  brief: z.string().max(4000).optional(), model: z.string().trim().max(256).optional(), cwd: cwd.optional(),
  transport: transport.optional(), approvalPolicy: z.enum(['never','on-request']).optional(),
  mode: z.enum(agyModes).optional(),
  terminalSandbox: z.enum(terminalSandboxes).optional(),
  interactions: z.strictObject({ input: z.boolean() }).optional(),
  reasoningEffort: effortId.optional(), provider: id.optional(), preset: id.optional(), permission: id.optional(),
  profileRef: profileRef.optional(),
}).refine(config => {
  if (config.kind === 'dsh') return config.transport === undefined && config.profileRef === undefined &&
    !config.interactions && !config.approvalPolicy && !config.mode && !config.terminalSandbox
  return config.preset === undefined && supportedSelection({ ...config, kind: config.kind, modelProvider: config.provider })
}) satisfies z.ZodType<MemberOptions>

const from = z.union([
  z.object({ kind: z.literal('human'), name: z.string() }),
  z.object({ kind: z.literal('system'), name: z.string(), modelInfo: selection.optional() }),
  z.object({ kind: z.literal('member'), id, handle: id, name: z.string(), role: z.string(), modelInfo: selection.optional() }),
])
const message = z.object({
  coordinator: z.literal(true).optional(),
  id, seq: seq.positive(), kind: z.enum(['chat', 'system']), from, text: z.string(),
  segments: z.array(z.object({
    id, groupId: id, recipients: z.array(id), labels: z.array(z.string()), to: z.array(id), text: z.string(),
  })),
  source: z.object({
    messageId: id, groupId: id, taskId: id, executionId: id, segmentIds: z.array(id), returnAudienceIds: z.array(id),
  }).nullable(),
  hop: seq, createdAt: stamp, singleRound: z.literal(true).optional(), delegationBlocked: z.literal(true).optional(),
}) satisfies z.ZodType<Message>

const pending = z.object({
  id, roomId: id, memberId: id, messageId: id, seq: seq.positive(), handle, name: z.string(), role: z.string(),
  groupId: id, segmentIds: z.array(id), returnAudienceIds: z.array(id), executionId: id,
  state: z.enum(['running', 'failed']), outcome: z.literal('interrupted').optional(), partial: z.literal(''),
  historyTruncated: z.literal(true).optional(),
  error: z.literal('interrupted').nullable(), startedAt: seq.nullable(), completedAt: seq.nullable(), replyMessageId: z.null(),
})
const outcome = z.enum(['completed','cancelled','failed','interrupted','truncated','refused'])
const failure = z.enum(['unavailable','invalid_request','input_too_large','authentication_required','resume_failed','rejected',
  'session_busy','native_preparation_failed',
  'backend_failure','tool_permission_denied','tool_approval_unavailable','empty_response','unsupported','permission_mismatch','busy','disposed','interrupted','workspace_unavailable','member_removing','queue_full'])
const storedTask = z.strictObject({
  assignment: assignment.optional(),
  delivery: pending.extend({
    executionId: id.nullable(), state: z.enum(['accepted','running','replied','cancelled','failed']),
    outcome: outcome.optional(), error: failure.nullable(), replyMessageId: id.nullable(),
    permissionMismatch: permissionMismatch.optional(),
    nativeFailure: nativeFailure.optional(),
  }).strict(),
  root: id.optional(), ticket: seq, revision: seq,
  attempts: z.array(z.strictObject({
    executionId: id, startedAt: seq, completedAt: seq, outcome, error: failure.nullable(),
    nativeFailure: nativeFailure.optional(),
  })),
  phase: z.enum(['prepared','intent','accepted','busy','cancelling','settled','interrupted','released']).optional(),
  after: seq.optional(), historyPolicy: historyPolicy.optional(), peerIds: z.array(id).optional(), needsPeers: z.boolean().optional(),
  retiredInput: z.boolean().optional(),
}) satisfies z.ZodType<StoredTask>

export function validateTask(payload: string): StoredTask {
  const checked = storedTask.safeParse(JSON.parse(payload))
  if (!checked.success) throw new Error('Invalid task record')
  return checked.data
}

const binding = z.strictObject({
  roomId: id, owner: id,
  bindingKey: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  memberId: id, kind, cwd, sessionId: id.optional(), kimiWebShared: z.boolean().optional(), firstTurnPending: z.boolean(), interruptedExecutionId: id.optional(),
})
const record = z.strictObject({
  pendingFork: forkIntent.optional(),
  orchestration: planningState.optional(),
  room: z.strictObject({ id, name: z.string().trim().min(1), cwd, nextSeq: seq.positive(),
    contextMode: z.enum(['full', 'group', 'direct']), createdAt: stamp,
    historyPolicy: historyPolicy.optional(), historyRevision: seq.optional(),
  }).refine(room => room.contextMode === 'full' || (room.historyPolicy === undefined && room.historyRevision === undefined)),
  members: z.array(z.strictObject({
    fork: forkOrigin.optional(),
    id, createdAt: stamp, options: memberOptions, modelRevision: seq.optional(), lastSeq: seq, peerIds: z.array(id).optional(),
    instructionVersion: seq.optional(), explicitDelegation: z.literal(true).optional(), paused: z.boolean(),
    binding: binding.optional(), pending: pending.optional(), permissions: permissionState.optional(),
  })),
  messages: z.array(message), cursor: seq, queueLimit: seq.positive(), archivedAt: stamp.optional(),
}) satisfies z.ZodType<RoomRecord>

export function validateRecord(input: unknown): RoomRecord {
  const checked = record.safeParse(input)
  if (!checked.success) throw new Error('Invalid room record')
  const data = checked.data
  let previous = 0
  const ids = new Map<string, number>()
  for (const m of data.messages) {
    if (m.seq <= previous || m.seq >= data.room.nextSeq || ids.has(m.id)) throw new Error('Invalid message order')
    previous = m.seq
    ids.set(m.id, m.seq)
  }
  const members = new Set<string>()
  const handles = new Set<string>()
  for (const member of data.members) {
    const { binding, pending, options, permissions } = member
    if (member.fork) {
      if (!binding?.sessionId) throw new Error('Invalid fork binding')
      if ('kind' in member.fork && member.fork.kind === 'agy') {
        if (options.kind !== 'agy' || options.transport !== 'acp' || !binding.bindingKey ||
            !threadId.safeParse(binding.sessionId).success || member.fork.source === binding.sessionId.toLowerCase()) {
          throw new Error('Invalid Antigravity fork binding')
        }
      } else if ('kind' in member.fork) {
        if (options.kind !== 'dsh' || options.transport || options.permission || binding.bindingKey ||
            !nativeSessionId.safeParse(binding.sessionId).success || member.fork.source === binding.sessionId) {
          throw new Error('Invalid native fork binding')
        }
      } else if (options.kind !== 'codex' || options.transport !== 'app-server' ||
          !threadId.safeParse(binding.sessionId).success || member.fork.source === binding.sessionId.toLowerCase() ||
          !binding.bindingKey || binding.firstTurnPending) throw new Error('Invalid fork binding')
    }
    if (permissions) {
      if (options.kind === 'dsh' || permissions.memberId !== member.id) throw new Error('Invalid permission owner')
      const fields = resolveRemoteBackend({ kind: options.kind, transport: options.transport }).permissionFields
      if (!fields.length || !acceptsValues(fields, permissions.desired) ||
          (permissions.effective && !acceptsValues(fields, permissions.effective)) ||
          (permissions.applyState === 'applied' && (permissions.desired[fields[0]!.name] !== options.permission ||
            permissions.desired.mode !== options.mode ||
            permissions.desired.approvalPolicy !== options.approvalPolicy ||
            permissions.desired.terminalSandbox !== options.terminalSandbox))) {
        throw new Error('Invalid permission state')
      }
    }
    if (members.has(member.id) || handles.has(options.handle) || member.lastSeq >= data.room.nextSeq) {
      throw new Error('Invalid member record')
    }
    members.add(member.id)
    handles.add(options.handle)
    if (binding && (binding.roomId !== data.room.id || binding.memberId !== member.id || binding.cwd !== (options.cwd ?? data.room.cwd)
        || binding.kind !== options.kind || data.archivedAt ||
        (binding.kimiWebShared !== undefined && (!binding.sessionId || options.kind !== 'kimi' || options.transport === 'cli')))) {
      throw new Error('Invalid member binding')
    }
    if (binding?.interruptedExecutionId !== pending?.executionId || (pending &&
        (pending.memberId !== member.id || pending.roomId !== data.room.id || ids.get(pending.messageId) !== pending.seq))) {
      throw new Error('Invalid execution fence')
    }
  }
  return data
}

/** Detect a changed host/profile without writing environment values or credentials. */
export function bindingOwner(options: MemberOptions, identityRef = ''): string {
  const home = options.kind === 'codex' ? process.env.CODEX_HOME :
    options.kind === 'kimi' ? process.env.KIMI_CODE_HOME :
    options.kind === 'mcode' ? [process.env.MINIMAX_DATA_DIR, process.env.MINIMAX_PROFILE] : undefined
  return createHash('sha256').update(JSON.stringify([
    identityRef, process.getuid?.(), homedir(), home, options.kind,
  ])).digest('hex')
}
