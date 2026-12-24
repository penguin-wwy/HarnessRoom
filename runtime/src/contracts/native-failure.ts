import { z } from 'zod'

/** Only closed categories may enter task storage or the room feed. */
export const nativeFailure = z.discriminatedUnion('stage', [
  z.strictObject({ stage: z.literal('session-open'), reason: z.enum([
    'persistence-unavailable', 'session-missing', 'session-unreadable', 'open-failed', 'binding-mismatch',
  ]) }),
  z.strictObject({ stage: z.literal('session-write-owner'), reason: z.enum(['writer-active', 'ownership-lost']) }),
  z.strictObject({ stage: z.literal('agent-register'), reason: z.enum([
    'registry-unavailable', 'agent-already-registered', 'registration-failed',
  ]) }),
  z.strictObject({ stage: z.literal('preset-mount'), reason: z.enum(['preset-unavailable', 'preset-mismatch', 'mount-failed']) }),
  z.strictObject({ stage: z.literal('model-resolve'), reason: z.enum(['route-incomplete', 'resolve-failed']) }),
  z.strictObject({ stage: z.literal('model-select'), reason: z.enum(['select-unsupported', 'select-failed', 'selection-mismatch']) }),
  z.strictObject({ stage: z.literal('session-init'), reason: z.enum(['agent-running', 'initialization-failed']) }),
])

export type NativeFailure = z.infer<typeof nativeFailure>
