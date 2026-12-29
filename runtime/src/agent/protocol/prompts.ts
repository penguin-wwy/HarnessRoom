import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { lstatSync, realpathSync } from 'node:fs'
import { workspaceKey } from '../../workspace.js'
import { fields, type Fields, type IncomingRequest } from '../transport/json-rpc.js'
import type { Interactions } from '../server/interactions.js'
import type { Question } from '../../contracts/interactions.js'

/** Send only non-secret, bounded plain text. Never fall back to an unfiltered payload. */
function label(value: unknown, limit = 320): string | undefined {
  if (typeof value !== 'string' || !value.trim() || value.length > limit ||
      /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:bearer\s|api[_ -]?key|password|secret|credential|private[_ -]?key|access[_ -]?token|密码|密钥|口令|凭证|令牌)|(?:^|\s)\/(?:Users|home|private|etc|var)\//i.test(value)) return
  return value
}

function inside(cwd: string, raw: unknown, creating = false): string | undefined {
  if (typeof raw !== 'string' || !raw || raw.length > 4096 || /[\\\x00-\x1f]/.test(raw)) return
  if (raw.split(sep).includes('..')) return
  const target = resolve(cwd,raw)
  const name = relative(cwd,target)
  if (isAbsolute(name) || !name || name.split(sep).some(part => !part || part.startsWith('.'))) return
  try {
    const canonical = realpathSync(cwd)
    const entry = lstatSync(target, { throwIfNoEntry: false })
    if (entry ? !entry.isFile() : !creating) return
    const actual = entry ? realpathSync(target) : resolve(realpathSync(dirname(target)),name.split(sep).at(-1)!)
    if (relative(canonical, actual) !== name) return
    return label(name.split(sep).join('/'),160)
  } catch { return }
}

export function acpApproval(port: Interactions, native: IncomingRequest, call: Fields,
  options: Fields[], cwd: string, fallback: unknown, title = 'Kimi ACP'): unknown {
  const once = options.filter(o => o.kind === 'allow_once')
  const grant = once[0]?.optionId
  const deny = options.find(o => o.kind === 'reject_once')?.optionId
  if (typeof grant !== 'string' || !grant || once.length !== 1 ||
      options.filter(o => o.optionId === grant).length !== 1 ||
      (call.kind !== 'read' && call.kind !== 'edit') || !Array.isArray(call.locations) ||
      !call.locations.length || call.locations.length > 4) return fallback
  const paths = call.locations.map(location => {
    const raw = fields(location).path
    if (typeof raw !== 'string') return
    const local = inside(cwd, raw)
    if (local || !isAbsolute(raw)) return local
    // Kimi may ask only outside its immediate cwd. Name a target under the same
    // worktree explicitly. A different worktree or an ambiguous link is refused.
    try {
      const canonical = realpathSync(cwd)
      const direct = inside(canonical,raw)
      if (direct) return direct
      const root = workspaceKey(canonical)
      if (root === canonical || workspaceKey(dirname(raw)) !== root) return
      // Preserve the caller's spelling of the root (e.g. macOS /var vs /private/var).
      // Do not canonicalize the leaf or any intervening link to make it pass.
      const alias = resolve(cwd, ...relative(root,canonical).split(sep).map(() => '..'))
      const target = inside(root,raw) ?? (realpathSync(alias) === root ? inside(alias,raw) : undefined)
      if (!target) return
      return 'Git worktree root / ' + target + ' (outside member directory)'
    } catch { return }
  })
  if (paths.some(path => !path)) return fallback
  return port.offer(native, { kind: 'approval', blocking: true, title,
    scope: (call.kind === 'read' ? 'Read' : 'Edit') + ' · ' + paths.join(', '), options: ['allow_once','deny'] },
    choice => {
      const optionId = choice.kind === 'approval' && choice.decision === 'allow_once' ? grant : deny
      if (typeof optionId !== 'string' || !optionId || options.filter(o => o.optionId === optionId).length !== 1) return fallback
      return { outcome: { outcome: 'selected', optionId } }
    }, fallback)
}

export function codexQuestion(port: Interactions, native: IncomingRequest, params: Fields): unknown {
  const fallback = { answers: {} }
  if (!Array.isArray(params.questions) || params.questions.length < 1 || params.questions.length > 8 ||
      typeof params.isBlocking !== 'boolean') return fallback
  const keys = new Map<string,string>()
  const questions: Question[] = []
  const choices = new Map<string,string>()
  for (const item of params.questions) {
    const q = fields(item)
    const prompt = label(q.question)
    if (q.isSecret || !prompt || !label(q.header) || typeof q.id !== 'string' || !q.id ||
        q.id.length > 256 || [...keys.values()].includes(q.id)) return fallback
    const questionId = 'q' + (questions.length + 1)
    keys.set(questionId,q.id)
    if (Array.isArray(q.options) && q.options.length) {
      if (q.options.length > 12) return fallback
      const options: Array<{id:string; label:string}> = []
      for (const option of q.options) {
        const text = label(fields(option).label,150)
        if (!text || options.some(o => o.label === text)) return fallback
        const id = questionId + '-o' + (options.length + 1)
        choices.set(id,text)
        options.push({id,label:text})
      }
      questions.push({ questionId, prompt, format: 'choice', options })
    } else if (q.options == null || Array.isArray(q.options)) {
      questions.push({ questionId, prompt, format: 'text', maxLength: 2000 })
    } else return fallback
  }
  return port.offer(native, { kind: 'input', title: 'Codex', blocking: params.isBlocking, questions },
    decision => decision.kind !== 'input' ? fallback : {
      answers: Object.fromEntries(decision.answers.map(a => [keys.get(a.questionId)!, {
        answers: [a.optionId ? choices.get(a.optionId)! : a.text],
      }])),
    }, fallback)
}

/** An exact scope is required before offering a single approval. */
export function codexApproval(port: Interactions, native: IncomingRequest, params: Fields, method: string,
  cwd: string, files?: string[]): unknown {
  const fallback = { decision:'decline' }
  if (params.networkApprovalContext || params.proposedNetworkPolicyAmendments || params.grantRoot ||
      params.proposedExecpolicyAmendment || params.environmentId) return fallback
  let scope: string
  if (method === 'item/commandExecution/requestApproval') {
    // Only fully understood read operations can be summarized without publishing raw command lines.
    if (params.cwd !== cwd || typeof params.command !== 'string') return fallback
    const descriptions = new Map([['pwd','Show the workspace path'],['git status','Check Git working tree status'],
      ['git status --short','Check Git working tree status (short)']])
    const action = descriptions.get(params.command)
    if (!action) return fallback
    scope = action
  } else {
    if (method !== 'item/fileChange/requestApproval' || !files?.length || files.length > 4) return fallback
    const names = files.map(path => inside(cwd,path,true))
    if (names.some(name=>!name)) return fallback
    scope = 'File changes · ' + names.join(', ')
  }
  return port.offer(native, { kind: 'approval', title: 'Codex', blocking: true, scope, options:['allow_once','deny'] },
    choice => ({ decision: choice.kind === 'approval' && choice.decision === 'allow_once' ? 'accept' : 'decline' }), fallback)
}
