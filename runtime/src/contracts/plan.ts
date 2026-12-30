import { z } from 'zod'

const reference = z.string().regex(/^\S+$/).max(256)
const call = z.strictObject({
  agent: z.string().regex(/^(?!all$)[a-z0-9][a-z0-9_-]{0,31}$/),
  prompt: z.string().regex(/\S/).max(32_000),
})

export type PlanCall = z.infer<typeof call>
export type Plan =
  | PlanCall
  | { sequence: Plan[] }
  | { parallel: Plan[] }
  | { if: PlanCall; then: Plan[]; else?: Plan[] }
  | { repeat: Plan[]; until: PlanCall; maxIterations: number }

// Check the depth before recursive parsing, including invalid/unexpected fields.
// These are structural limits. A repeat never expands into maxIterations copies.
function bounded(input: unknown) {
  const stack = [{ item: input, depth: 0 }]
  let nodes = 0
  let chars = 0
  while (stack.length) {
    const { item, depth } = stack.pop()!
    if (typeof item === 'string') {
      chars += item.length
      if (chars > 128_000) return false
    }
    if (!item || typeof item !== 'object') continue
    if (depth > 48 || ++nodes > 512) return false
    const children = Object.values(item) as unknown[]
    if (children.length > 256) return false
    for (const child of children) stack.push({ item: child, depth: depth + 1 })
  }
  return true
}

const steps = z.array(z.lazy((): z.ZodType<Plan> => node)).min(1)
const node: z.ZodType<Plan> = z.union([
  call,
  z.strictObject({ sequence: steps }),
  z.strictObject({ parallel: steps.min(2) }),
  z.strictObject({ if: call, then: steps, else: steps.optional() }),
  z.strictObject({ repeat: steps, until: call, maxIterations: z.int().positive() }),
])

export const planSchema = z.unknown().refine(bounded, 'plan-too-large').pipe(node)
const update = z.literal('update_plan')
export const planDecision = z.union([
  z.strictObject({ action: z.literal('create_plan'), plan: planSchema }),
  z.strictObject({ action: update, replace: reference, plan: planSchema }),
  z.strictObject({ action: update, remove: reference }),
])
export const coordinatorDecision = z.union([
  z.strictObject({ action: z.literal('reply') }),
  z.strictObject({
    action: z.literal('ask_user'),
    options: z.array(z.string().regex(/\S/).max(512)).min(2).max(12).optional()
  }),
  planDecision,
  z.strictObject({ action: z.literal('pause_plan'), target: reference }),
])
export type CoordinatorDecision = z.infer<typeof coordinatorDecision>
