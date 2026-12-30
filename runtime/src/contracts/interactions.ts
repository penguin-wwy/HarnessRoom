import { z } from 'zod'
import { mutationTarget, type Mutation } from './controls.js'

export interface InteractionRef {
  memberId: string
  taskId: string
  executionId: string
  interactionId: string
}
export type Question = { questionId: string; prompt: string } & (
  | { format: 'choice'; options: Array<{ id: string; label: string }> }
  | { format: 'text'; maxLength: number }
)
export type Answer = { questionId: string } & (
  | { optionId: string; text?: never }
  | { text: string; optionId?: never }
)
export type Prompt = { title: string; blocking: boolean } & (
  | { kind: 'approval'; scope: string; options: Array<'allow_once' | 'deny'> }
  | { kind: 'input'; questions: Question[] }
)
export type Decision =
  | { kind: 'approval'; decision: 'allow_once' | 'deny' }
  | { kind: 'input'; answers: Answer[] }
export type Interaction = InteractionRef & Prompt & {
  revision: number
  state: 'pending' | 'submitting' | 'submitted' | 'resolved' | 'expired' | 'unknown'
  openedAt: number
  allowedActions: 'respond'[]
}
export type ResponseInput = Mutation & InteractionRef & Decision


const id = z.string().min(1).max(256)
const label = z.string().min(1).max(512)
// A command is a single approval scope, including every line and chained operation.
export const MAX_APPROVAL_SCOPE = 65_536
const question = z.discriminatedUnion('format', [
  z.strictObject({ questionId: id, prompt: label, format: z.literal('choice'),
    options: z.array(z.strictObject({ id, label })).min(1).max(12) }),
  z.strictObject({ questionId: id, prompt: label, format: z.literal('text'), maxLength: z.int().positive().max(2000) }),
])
const answer = z.union([
  z.strictObject({ questionId: id, optionId: id }),
  z.strictObject({ questionId: id, text: z.string().min(1).max(2000) }),
])
const ref = { memberId: id, taskId: id, executionId: id, interactionId: id }
const option = z.enum(['allow_once', 'deny'])
const card = {
  ...ref, title: label, blocking: z.boolean(), openedAt: z.int().nonnegative(), revision: z.int().nonnegative(),
  state: z.enum(['pending','submitting','submitted','resolved','expired','unknown']),
  allowedActions: z.array(z.literal('respond')).max(1),
}
export const interaction = z.discriminatedUnion('kind', [
  z.strictObject({ ...card, kind: z.literal('approval'), scope: z.string().min(1).max(MAX_APPROVAL_SCOPE), options: z.array(option).min(1).max(2) }),
  z.strictObject({ ...card, kind: z.literal('input'), questions: z.array(question).min(1).max(8) }),
]) satisfies z.ZodType<Interaction>
export const decision = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('approval'), decision: option }),
  z.strictObject({ kind: z.literal('input'), answers: z.array(answer).min(1).max(8) }),
]) satisfies z.ZodType<Decision>
export const responseInput = z.discriminatedUnion('kind', [
  z.strictObject({ ...mutationTarget, ...ref, kind: z.literal('approval'), decision: option }),
  z.strictObject({ ...mutationTarget, ...ref, kind: z.literal('input'), answers: z.array(answer).min(1).max(8) }),
]) satisfies z.ZodType<ResponseInput>

export function validAnswer(card: Interaction, input: Decision): boolean {
  if (card.kind === 'approval') return input.kind === 'approval' && card.options.includes(input.decision)
  if (input.kind !== 'input' || input.answers.length !== card.questions.length) return false
  return card.questions.every(q => {
    const rows = input.answers.filter(a => a.questionId === q.questionId)
    const a = rows[0]
    if (!a || rows.length !== 1) return false
    return q.format === 'text' ? !!a.text?.trim() && a.text.length <= q.maxLength
      : q.options.some(o => o.id === a.optionId)
  })
}
