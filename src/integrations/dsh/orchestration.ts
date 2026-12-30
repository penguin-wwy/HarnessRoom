import { z } from 'zod'
import type { OrchestrationView } from '../../../contracts/room-ui/v2.js'

// Only public state crosses the panel boundary. The coordinator's binding,
// session key, raw model response and private snapshots never do.
const id = z.string().min(1).max(256)
const revision = z.int().nonnegative()
const config = z.object({
  kind: z.enum(['codex', 'kimi', 'mcode', 'agy', 'dsh']), name: id.optional(),
  model: id.optional(), provider: id.optional(), reasoningEffort: id.optional(),
  planApproval: z.enum(['auto', 'review', 'strict']).optional(),
})
const task = z.object({
  taskId: id, executionId: id.nullable(), decision: z.boolean().optional(),
  phase: z.enum(['queued', 'deferred', 'dispatching', 'running', 'cancelling', 'completed',
    'cancelled', 'failed', 'interrupted', 'truncated', 'refused']),
})
const node = z.object({
  id, kind: z.enum(['call', 'sequence', 'parallel', 'if', 'repeat']),
  state: z.enum(['pending', 'ready', 'queued', 'running', 'completed', 'skipped', 'blocked']),
  rounds: z.array(z.int().positive()), parent: id.optional(),
  slot: z.enum(['sequence', 'parallel', 'if', 'then', 'else', 'repeat', 'until']).optional(),
  agent: id.optional(), memberId: id.optional(), prompt: z.string().max(32_000).optional(), task: task.optional(),
  maxIterations: z.int().positive().optional(), reason: z.enum(['judgment-missing', 'iteration-limit', 'task-stopped']).optional(),
})
const plan = z.object({
  id, revision, sourceMessageId: id, state: z.enum(['active', 'completed', 'blocked', 'cancelled', 'cancelling']),
  paused: z.boolean(), holds: z.array(id), nodes: z.array(node),
  changes: z.array(z.object({
    revision, messageId: id, added: z.array(id), removed: z.array(id),
    before: z.array(z.string()).optional(), after: z.array(z.string()).optional()
  })),
})
const review = z.object({
  text: z.string().min(1).max(128_000),
  relatedMessageIds: z.array(id).optional(),
  issues: z.array(z.object({
    code: z.enum(['incomplete-plan', 'unrequested-recipient', 'repeated-assignment', 'replaced-assignment', 'additional-round']),
    agents: z.array(id),
  })).min(1),
  steps: z.array(node.pick({ kind: true, slot: true, agent: true, prompt: true, maxIterations: true }).extend({
    depth: z.int().nonnegative().max(48),
  })),
  edit: z.object({
    planId: id, revision, removed: z.array(z.string()), kind: z.enum(['gap', 'tail', 'step', 'template']),
    scope: z.object({
      parent: z.int().positive(), slot: z.enum(['sequence', 'parallel', 'then', 'else', 'repeat']),
      node: z.int().positive().optional(), rounds: z.array(z.int().positive()),
    }).optional(),
  }).optional(),
})
const request = z.object({
  id, messageId: id, createdAt: revision,
  state: z.enum(['pending', 'running', 'waiting', 'awaiting_approval', 'rejected', 'failed', 'interrupted', 'applied', 'abandoned']),
  review: review.optional(),
  action: z.enum(['reply', 'ask_user', 'create_plan', 'update_plan', 'pause_plan']).optional(),
  responseId: id.optional(), planId: id.optional(), options: z.array(z.string()).optional(), error: id.optional(),
})
export const orchestrationView = z.object({
  enabled: z.boolean(), revision, config: config.optional(), activeConfig: config.optional(),
  status: z.enum(['off', 'configured', 'running', 'idle', 'error']), preview: z.string().max(4000).optional(),
  plans: z.array(plan), requests: z.array(request),
}) satisfies z.ZodType<OrchestrationView>
