import { z } from 'zod'
import { effortId, modelId } from './models.js'

const id = z.string().trim().min(1).max(256)
const directory = z.string().trim().min(1).max(4096)
export const threadId = z.uuid().transform(value => value.toLowerCase())
export const nativeSessionId = id.regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/)

/** Only the owner supplies a source ID, never a native target or a history payload. */
export const forkPreviewInput = z.discriminatedUnion('kind', [
  z.strictObject({ room: id, kind: z.literal('codex'), transport: z.literal('app-server'),
    threadId: z.string().trim().pipe(threadId), cwd: directory.optional() }),
  z.strictObject({ room: id, kind: z.literal('agy'), transport: z.literal('acp'),
    sessionId: z.string().trim().pipe(threadId), cwd: directory.optional() }),
  z.strictObject({ room: id, kind: z.literal('dsh'), sessionId: nativeSessionId, cwd: directory.optional() }),
])
export type ForkPreviewInput = z.infer<typeof forkPreviewInput>
export const forkChoice = z.strictObject({
  previewId: z.uuid(), history: z.enum(['since-join', 'room']), confirmed: z.literal(true),
})
export type ForkChoice = z.infer<typeof forkChoice>

const metadata = {
  provider: modelId, model: modelId.optional(), reasoningEffort: effortId.optional(),
  completedAt: z.int().positive(), active: z.boolean(),
}
export const forkPreview = z.strictObject({
  previewId: z.uuid(), ...metadata, preset: modelId.optional(),
  expiresAt: z.int().positive(), checkPrevious: z.literal(true).optional(),
})
export type ForkPreview = z.infer<typeof forkPreview>

/** Private cut and provenance. Only the new thread may become a member binding. */
export const forkPoint = z.strictObject({ threadId, turnId: id, ...metadata })
export type ForkPoint = z.infer<typeof forkPoint>
const codexOrigin = z.strictObject({
  previewId: z.uuid(), source: threadId, turn: id, completedAt: z.int().positive(),
})
const nativeCut = {
  source: nativeSessionId, seq: z.int().nonnegative(), turn: z.int().nonnegative(),
  completedAt: z.int().positive(),
}
export const nativeForkPoint = z.strictObject({
  ...metadata, ...nativeCut, cwd: directory, createdAt: z.int().nonnegative(),
  model: modelId, preset: modelId.optional(),
})
export type NativeForkPoint = z.infer<typeof nativeForkPoint>
const nativeOrigin = z.strictObject({ kind: z.literal('dsh'), previewId: z.uuid(), ...nativeCut })
export type NativeForkOrigin = z.infer<typeof nativeOrigin>
// Keep the exact RFC 3339 value so a sub-millisecond change also invalidates the preview.
const updatedAt = z.iso.datetime({ offset: true }).max(64).refine(value => Date.parse(value) > 0)
export const agyPoint = z.strictObject({ sessionId: threadId, updatedAt })
export type AgyPoint = z.infer<typeof agyPoint>
const agyOrigin = z.strictObject({ kind: z.literal('agy'), previewId: z.uuid(), source: threadId, updatedAt })
export const forkOrigin = z.union([codexOrigin, nativeOrigin, agyOrigin])
export type ForkOrigin = z.infer<typeof forkOrigin>
export const forkIntent = z.union([
  agyOrigin.extend({ target: threadId.optional() }),
  codexOrigin.extend({ target: threadId.optional() }),
  nativeOrigin.extend({ target: nativeSessionId.optional() }),
]).refine(value => value.target !== value.source)
export type ForkIntent = z.infer<typeof forkIntent>

/** Host capability for native sessions. Never crosses remote Worker IPC. */
export interface NativeForkDriver {
  available(): boolean
  preview(sessionId: string, cwd: string): Promise<NativeForkPoint>
  create(point: NativeForkPoint): Promise<string>
}

export const forkOperation = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('agy-preview'), cwd: directory, sessionId: threadId }),
  z.strictObject({ action: z.literal('agy-create'), cwd: directory, point: agyPoint }),
  z.strictObject({ action: z.literal('preview'), cwd: directory, threadId }),
  z.strictObject({
    action: z.literal('create'), previewId: z.uuid(), cwd: directory, point: forkPoint,
    model: modelId.optional(), effort: effortId.optional(), input: z.boolean(),
    sandbox: z.enum(['read-only', 'workspace-write', 'danger-full-access']),
    approvalPolicy: z.enum(['never', 'on-request']),
  }),
  z.strictObject({ action: z.literal('initialize'), previewId: z.uuid(), target: threadId,
    instructions: z.string().min(1).max(16_000) }),
  z.strictObject({ action: z.literal('release'), previewId: z.uuid() }),
])
export type ForkOperation = z.infer<typeof forkOperation>
export function isAgyFork(op: ForkOperation): op is Extract<ForkOperation, { action: 'agy-preview' | 'agy-create' }> {
  return op.action === 'agy-preview' || op.action === 'agy-create'
}

export const forkFailure = z.enum([
  'fork-unavailable', 'fork-not-found', 'fork-workspace', 'fork-no-turn', 'fork-changed',
  'fork-permissions', 'fork-provider', 'fork-expired', 'fork-uncertain',
])
export type ForkFailure = z.infer<typeof forkFailure>
export const forkResult = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('agy-preview'), point: agyPoint }),
  z.strictObject({ type: z.literal('preview'), point: forkPoint }),
  z.strictObject({ type: z.literal('created'), target: threadId }),
  z.strictObject({ type: z.literal('done') }),
  z.strictObject({ type: z.literal('failed'), code: forkFailure }),
])
export type ForkResult = z.infer<typeof forkResult>
