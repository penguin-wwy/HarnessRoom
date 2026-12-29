import type {
  Backend, CoordinationView, CoordinatorConfig, NodeView, OrchestrationCommand,
  OrchestrationView, PlanView
} from '../../../contracts/room-ui/v2.js'
import type { FeedState, Member, PanelSources } from '../types.js'
import { errorCode, errorText } from '../types.js'
import { el, h, hooks, Fragment, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { createRequestId } from '../request-id.js'
import { ModelPicker, modelError, type LoadModels, type WatchModels, type PickerValue } from './ModelPicker.js'
import { Field } from './primitives.js'

type Operation = OrchestrationCommand extends infer T ? T extends object
  ? Omit<T, 'room' | 'streamId' | 'requestId' | 'expectedRevision'> : never : never

type Run = (op: Operation) => Promise<boolean>
export type PlanPanelTab = 'settings' | 'plans' | null
type Props = {
  room: string
  streamId: string
  state: FeedState
  view: OrchestrationView
  admin: NonNullable<PanelSources['admin']>
  loadModels?: LoadModels
  watchModels?: WatchModels
  online: boolean
  tab: PlanPanelTab
  select(tab: PlanPanelTab): void
  reload(): void
}

const label = (id: string) => t('coord.' + id)
const backendLabels = { kimi: 'Kimi ACP', mcode: 'MiniMax ACP', agy: 'Antigravity ACP', codex: 'Codex App Server', dsh: 'DSH Native' }
const describe = (config: CoordinatorConfig) =>
  [config.name || label('name'), backendLabels[config.kind], config.model, config.reasoningEffort].filter(Boolean).join(' · ')

function friendly(code: string | undefined) {
  if (code === 'invalid-target' || code === 'stale-control' || code === 'stale-stream') return label('invalidTarget')
  if (code === 'invalid-decision') return label('invalid')
  if (code === 'interrupted' || code === 'recovery-required') return label('interrupted')
  if (code === 'budget-exhausted') return label('budget')
  if (code === 'unavailable') return label('unavailable')
  if (code === 'coordinator-disabled') return label('settingsOnly')
  if (code === 'forbidden' || code === 'unauthenticated') return t('action.denied')
  return code ? label('failed') + ' · ' + code : label('failed')
}

function settingsOf(config?: CoordinatorConfig): PickerValue {
  return { provider: config?.provider ?? '', model: config?.model ?? '', reasoningEffort: config?.reasoningEffort }
}

function Settings({ view, room, admin, loadModels, watchModels, state, run, busy, select }: Props & { run: Run; busy: boolean }): ReactElement {
  const [catalog, setCatalog] = hooks.useState<readonly Backend[] | null>(null)
  const [name, setName] = hooks.useState(view.config?.name ?? '')
  const [kind, setKind] = hooks.useState<CoordinatorConfig['kind']>(view.config?.kind ?? 'codex')
  const [settings, setSettings] = hooks.useState<PickerValue>(settingsOf(view.config))
  const [interrupt, setInterrupt] = hooks.useState(false)
  const [disabling, setDisabling] = hooks.useState(false)
  hooks.useEffect(() => {
    let live = true
    void admin.listBackends({ room }).then(({ backends }) => {
      if (!live) return
      const available = backends.filter(b => b.mode !== 'oneshot')
      setCatalog(available)
      if (!view.config && !available.some(b => b.kind === 'codex') && available[0]) setKind(available[0].kind)
    }).catch(() => { if (live) setCatalog([]) })
    return () => { live = false }
  }, [admin, room, view.config?.kind])
  const capable = catalog?.find(item => item.kind === kind)
  const mismatch = kind === 'dsh' && !!settings.provider.trim() !== !!settings.model.trim()
  const copy = (member?: Member) => {
    if (!member) return
    setKind(member.adapter.kind)
    setSettings(settingsOf({ kind: member.adapter.kind, ...member.modelSettings }))
  }
  async function save() {
    const config: CoordinatorConfig = {
      kind,
      ...(name.trim() && { name: name.trim() }),
      ...(settings.provider.trim() && { provider: settings.provider.trim() }),
      ...(settings.model.trim() && { model: settings.model.trim() }),
      ...(settings.reasoningEffort && { reasoningEffort: settings.reasoningEffort })
    }
    if (await run({ action: 'configure', config, ...(interrupt && { interrupt: true }) })) select('plans')
  }
  const members = state.members.filter(m => m.adapter.transport !== 'cli' && catalog?.some(b => b.kind === m.adapter.kind))
  return el('div', { className: 'sqr-plan-settings' },
    el('h3', null, label('setup')),
    el('p', null, label('intro')),
    catalog === null ? el('p', null, t('loading')) : !catalog.length ? el('p', { role: 'alert' }, label('noBackend')) :
      h(Fragment, null,
        h(Field, { label: label('displayName') }, el('input', {
          className: 'sqr-input', 'data-field': 'coord-name', type: 'text', value: name, maxLength: 256,
          placeholder: label('name'), disabled: busy, onChange: e => setName(e.currentTarget.value)
        })),
        members.length ? h(Field, { label: label('copy') }, el('select', {
          className: 'sqr-input', 'data-field': 'coord-copy', value: '',
          onChange: e => copy(members.find(m => m.id === e.currentTarget.value))
        },
          el('option', { value: '' }, label('custom')), members.map(m => el('option', { key: m.id, value: m.id }, '@' + m.handle + ' · ' + backendLabels[m.adapter.kind])))) : null,
        h(Field, { label: label('backend') }, el('select', {
          className: 'sqr-input', 'data-field': 'coord-backend', value: kind, disabled: busy,
          onChange: e => { setKind(e.currentTarget.value as CoordinatorConfig['kind']); setSettings(settingsOf()) }
        },
          !capable ? el('option', { value: kind, disabled: true }, backendLabels[kind] + ' · ' + label('unavailable')) : null,
          catalog.map(b => el('option', { key: b.kind, value: b.kind }, backendLabels[b.kind])))),
        capable && loadModels ? h(ModelPicker, {
          key: room + kind, room, kind,
          transport: kind === 'dsh' ? undefined : kind === 'codex' ? 'app-server' : 'acp',
          value: settings, load: loadModels, watch: watchModels, disabled: busy, change: setSettings
        }) : null,
        el('div', { className: 'sqr-plan-note' }, label('privacy'), ' ', label('access.' + kind)),
        view.status === 'running' ? el('label', { className: 'sqr-plan-interrupt' },
          el('input', { type: 'checkbox', checked: interrupt, onChange: e => setInterrupt(e.currentTarget.checked) }), label('interrupt')) : null,
        el('div', { className: 'sqr-plan-buttons' },
          el('button', {
            type: 'button', className: 'sqr-button', 'data-action': 'save-coordinator', disabled: !capable || busy || mismatch,
            onClick: () => { void save() }
          }, label(view.enabled ? 'save' : 'enable')),
          view.enabled ? el('button', {
            type: 'button', className: 'sqr-ghost-button', 'data-action': 'disable-coordinator',
            disabled: busy, onClick: () => setDisabling(true)
          }, label('disable')) : null)),
    disabling ? h(Confirm, {
      action: 'disable', text: label('disableNotice'), busy, cancel: () => setDisabling(false),
      apply: async () => { if (await run({ action: 'disable' })) select(null) }
    }) : null)
}

function Confirm({ text, action, busy, cancel, apply }: { text: string; action: string; busy: boolean; cancel(): void; apply(): void }): ReactElement {
  return el('div', { className: 'sqr-plan-confirm' },
    el('p', null, text), el('div', { className: 'sqr-plan-buttons' },
      el('button', { className: 'sqr-ghost-button', type: 'button', disabled: busy, onClick: cancel }, t('action.cancel')),
      el('button', { className: 'sqr-button', type: 'button', 'data-action': 'confirm-' + action, disabled: busy, onClick: apply }, t('action.confirm'))))
}

function sourceLabel(state: FeedState, id: string) {
  const source = state.messages.find(m => m.id === id)
  return source ? '#' + source.seq + '  ' + source.text : label('source') + ' ' + id.slice(0, 8)
}

function Step({ node, depth, state }: { node: NodeView; depth: number; state: FeedState }): ReactElement {
  const task = node.task
  const delivery = task && state.deliveries.find(d => d.id === task.taskId)
  const executionId = delivery ? delivery.executionId : task?.executionId
  let phase = node.state
  if (delivery?.state === 'running') phase = 'running'
  if (delivery?.state === 'accepted') phase = 'queued'
  if (delivery?.state === 'failed' || delivery?.state === 'cancelled') phase = 'blocked'
  if (delivery?.state === 'replied' && delivery.outcome) {
    // Only the plan knows whether a judgment produced a valid decision.
    const judgment = node.slot === 'if' || node.slot === 'until'
    if (delivery.outcome !== 'completed') phase = 'blocked'
    else if (!judgment || task?.decision !== undefined) phase = 'completed'
  }
  const part = node.slot && ['if', 'then', 'else', 'until'].includes(node.slot) ? label(node.slot) + ' · ' : ''
  const text = node.kind === 'call' ? '@' + node.agent : label(node.kind)
  const round = node.kind === 'repeat' ? '  ' + label('round') + ' ' + node.rounds.at(-1) + ' / ' + node.maxIterations : ''
  return el('li', {
    className: 'sqr-plan-step', 'data-phase': phase, 'data-node': node.id,
    style: { marginInlineStart: Math.min(depth, 5) * 12 }
  },
    el('span', { className: 'sqr-step-dot', 'aria-hidden': 'true' }),
    el('div', { className: 'sqr-step-copy' },
      el('div', { className: 'sqr-step-head' },
        el('strong', null, part, text, round),
        el('span', { className: 'sqr-phase' }, label(phase))),
      node.prompt ? el('div', { className: 'sqr-step-prompt' }, node.prompt) : null,
      task?.decision !== undefined ? el('code', null, String(task.decision)) : null,
      node.reason ? el('div', { className: 'sqr-form-error' }, label(node.reason)) : null,
      task ? el('details', { className: 'sqr-step-refs' },
        el('summary', null, 'Task · ' + task.taskId.slice(0, 8)),
        el('code', null, 'Task ' + task.taskId),
        executionId ? el('code', null, 'Execution ' + executionId) : null) : null))
}

function PlanCard({ plan, state, run, busy }: { plan: PlanView; state: FeedState; run: Run; busy: boolean }): ReactElement {
  const [stopping, setStopping] = hooks.useState(false)
  const finished = plan.state === 'completed' || plan.state === 'cancelled'
  const canChange = !finished && plan.state !== 'cancelling'
  const mode = plan.paused ? 'paused' : plan.holds.length ? 'held' : plan.state
  const depths = new Map<string, number>()
  const src = sourceLabel(state, plan.sourceMessageId)
  return el('details', { className: 'sqr-plan-card', 'data-plan': plan.id, open: !finished },
    el('summary', null,
      el('span', { className: 'sqr-plan-overline' }, label('plan') + ' · v' + plan.revision,
        el('span', { className: 'sqr-phase', 'data-phase': mode }, label(mode))),
      el('span', { className: 'sqr-plan-source', title: src }, src)),
    el('ol', { className: 'sqr-plan-steps' },
      plan.nodes.map(node => {
        const depth = node.parent ? (depths.get(node.parent) ?? 0) + 1 : 0
        depths.set(node.id, depth)
        return h(Step, { key: node.id, node, state, depth })
      })),
    plan.holds.includes('member-removed') ? el('p', { className: 'sqr-form-error' }, label('missing')) : null,
    plan.changes.map(ch => el('details', { className: 'sqr-plan-change', key: ch.revision },
      el('summary', null, label('revision') + ' ' + ch.revision + ' · +' + ch.added.length + ' / −' + ch.removed.length),
      el('p', null, sourceLabel(state, ch.messageId)),
      ch.before?.map((step, i) => el('div', { key: 'old' + i, className: 'sqr-plan-removed' }, '− ', step)),
      ch.after?.map((step, i) => el('div', { key: 'new' + i, className: 'sqr-plan-added' }, '+ ', step)))),
    canChange && !stopping ? el('div', { className: 'sqr-plan-buttons' },
      el('button', {
        type: 'button', className: 'sqr-ghost-button', 'data-action': 'plan-' + (plan.paused ? 'resume' : 'pause'),
        disabled: busy, onClick: () => { void run({ action: plan.paused ? 'resume' : 'pause', planId: plan.id }) }
      },
        label(plan.paused ? 'resume' : 'pause')),
      el('button', {
        type: 'button', className: 'sqr-ghost-button sqr-destructive', 'data-action': 'plan-cancel',
        disabled: busy, onClick: () => setStopping(true)
      }, label('stop'))) : null,
    stopping && canChange ? h(Confirm, {
      text: label('stopNotice'), action: 'plan-cancel', busy,
      cancel: () => setStopping(false), apply: () => { void run({ action: 'cancel', planId: plan.id }) }
    }) : null)
}

function Question({ request, state, view, run, busy, answer }: {
  request: CoordinationView; state: FeedState; view: OrchestrationView; run: Run; busy: boolean; answer(text: string): void
}): ReactElement {
  const [custom, setCustom] = hooks.useState('')
  const [abandon, setAbandon] = hooks.useState(false)
  const waiting = request.state === 'waiting'
  const response = state.messages.find(m => m.id === request.responseId)
  return el('div', { className: 'sqr-plan-question', 'data-coordination': request.id },
    el('strong', null, label(waiting ? 'waiting' : 'failed')),
    el('p', null, waiting ? response?.text : friendly(request.error)),
    el('div', { className: 'sqr-plan-source' }, sourceLabel(state, request.messageId)),
    view.enabled ? waiting ? h(Fragment, null,
      el('div', { className: 'sqr-plan-buttons' }, request.options?.map((opt, i) =>
        el('button', {
          key: i, type: 'button', className: 'sqr-ghost-button', 'data-action': 'coord-option', disabled: busy,
          onClick: () => answer(opt)
        }, opt))),
      el('form', {
        className: 'sqr-plan-answer', onSubmit: e => {
          e.preventDefault()
          if (!busy && custom.trim()) answer(custom.trim())
        }
      },
        el('input', {
          className: 'sqr-input', value: custom, 'aria-label': label('answer'), placeholder: label('answer'),
          onChange: e => setCustom(e.currentTarget.value), disabled: busy
        }),
        el('button', { type: 'submit', className: 'sqr-button', disabled: busy || !custom.trim() }, label('reply'))))
      : el('button', {
        'data-action': 'coord-retry', type: 'button', className: 'sqr-button', disabled: busy,
        onClick: () => { void run({ action: 'retry', coordinationId: request.id }) }
      }, label('retry'))
      : el('p', null, label('settingsOnly')),
    abandon ? h(Confirm, {
      text: label('abandonNotice'), action: 'coord-abandon', busy, cancel: () => setAbandon(false),
      apply: () => { void run({ action: 'abandon', coordinationId: request.id }) }
    }) :
      el('button', {
        type: 'button', 'data-action': 'coord-abandon', className: 'sqr-plan-link', disabled: busy,
        onClick: () => setAbandon(true)
      }, label('abandon')))
}

function unresolved(request: CoordinationView) {
  return request.state === 'waiting' || request.state === 'failed' || request.state === 'interrupted'
}

export function OrchestrationPanel(props: Props): ReactElement {
  const { room, streamId, state, admin, view, tab, select, online, reload } = props
  const [sending, setSending] = hooks.useState(false)
  const [error, setError] = hooks.useState('')
  const guard = hooks.useRef(false)
  const receipts = hooks.useRef(new Map<string, string>())
  const panel = hooks.useRef<HTMLElement | null>(null)
  const busy = sending || !online
  const pending = view.requests.filter(unresolved)
  const active = view.plans.filter(p => p.state === 'active' || p.state === 'blocked')
  const failed = view.status === 'error'
  const status = label('status_' + view.status)
  const announced = view.enabled || pending.length > 0 || active.length > 0
  hooks.useEffect(() => {
    if (tab) panel.current?.focus()
  }, [tab])
  async function perform(op: () => Promise<unknown>) {
    if (guard.current || !online) return false
    guard.current = true
    setSending(true)
    setError('')
    try { await op(); return true }
    catch (cause) {
      const code = errorCode(cause)
      setError(code === 'invalid-model' || code === 'unsupported-effort' ? modelError(cause) :
        code ? friendly(code) : errorText(cause))
      return false
    } finally {
      guard.current = false
      setSending(false)
      reload()
    }
  }
  const run: Run = op => perform(async () => {
    if (!admin.orchestrate) throw new Error(label('unavailable'))
    const requestId = createRequestId()
    const receipt = await admin.orchestrate({ ...op, room, streamId, requestId, expectedRevision: view.revision })
    if (!receipt.accepted || receipt.requestId !== requestId) throw new Error(label('failed'))
  })
  const answer = async (questionId: string, text: string) => perform(async () => {
    if (!admin.askCoordinator) throw new Error(label('unavailable'))
    const key = JSON.stringify([questionId, text])
    const requestId = receipts.current.get(key) ?? createRequestId()
    receipts.current.set(key, requestId)
    const receipt = await admin.askCoordinator({ room, requestId, questionId, text })
    if (receipt.requestId !== requestId) throw new Error(label('failed'))
    receipts.current.delete(key)
  })
  const current = view.status === 'running' ? view.activeConfig ?? view.config : view.config
  const badge = current ? describe(current) : label('name')
  return h(Fragment, null,
    announced ? el('div', { className: 'sqr-plan-bar', 'data-warning': failed || pending.length ? 'yes' : 'no' },
      el('button', { type: 'button', className: 'sqr-plan-open', 'data-action': 'show-plans', onClick: () => select('plans') },
        el('span', { className: 'sqr-plan-dot', 'aria-hidden': 'true' }),
        el('strong', { title: badge }, badge),
        el('span', null, status),
        active.length ? el('span', null, active.length + ' ' + label('activeCount')) : null,
        pending.length ? el('b', null, pending.length + ' ' + label('pendingCount')) : null,
        el('span', { className: 'sqr-plan-more' }, label('plans') + ' ›')),
      view.preview ? el('div', { className: 'sqr-plan-preview', 'data-coordinator-preview': 'true' }, view.preview) : null,
      pending.length && !tab ? el('button', { type: 'button', className: 'sqr-question-link', onClick: () => select('plans') },
        pending[0]!.state === 'waiting' ? state.messages.find(m => m.id === pending[0]!.responseId)?.text || label('waiting') :
          friendly(pending[0]!.error)) : null) : null,
    tab ? h(Fragment, null,
      el('button', { className: 'sqr-plan-backdrop', type: 'button', tabIndex: -1, 'aria-label': t('permission.close'), onClick: () => select(null) }),
      el('aside', {
        className: 'sqr-plan-side', ref: panel, tabIndex: -1, 'aria-label': label('title'),
        onKeyDown: e => { if (e.key === 'Escape') { e.stopPropagation(); select(null) } }
      },
        el('div', { className: 'sqr-plan-tabs' },
          (['plans', 'settings'] as const).map(name => el('button', {
            key: name, type: 'button', 'aria-pressed': tab === name,
            'data-action': 'tab-' + name, onClick: () => select(name)
          }, label(name))),
          el('button', {
            className: 'sqr-plan-close', type: 'button', 'data-action': 'close-plans',
            'aria-label': t('permission.close'), onClick: () => select(null)
          }, '×')),
        el('div', { className: 'sqr-plan-body' },
          error ? el('div', { role: 'alert', className: 'sqr-form-error' }, error) : null,
          !online ? el('p', { className: 'sqr-muted' }, t('connection.offline')) : null,
          view.activeConfig && view.config && describe(view.activeConfig) !== describe(view.config) ?
            el('div', { className: 'sqr-plan-note' }, label('pendingConfig'), ' · ', describe(view.config)) : null,
          tab === 'settings' ? h(Settings, { ...props, run, busy, key: JSON.stringify(view.config) }) :
            h(Fragment, null,
              pending.map(request => h(Question, { key: request.id, request, view, state, busy, run, answer: text => { void answer(request.id, text) } })),
              !view.plans.length ? el('p', { className: 'sqr-muted' }, label('empty')) : null,
              active.length && view.enabled ? el('p', { className: 'sqr-muted' }, label('editHint')) : null,
              [...view.plans].reverse().map(plan => h(PlanCard, { key: plan.id, plan, state, run, busy })),
              view.requests.length ? el('div', { className: 'sqr-plan-decisions' },
                el('h3', null, label('latest')),
                [...view.requests].reverse().filter(r => !unresolved(r)).slice(0, 16).map(r =>
                  el('details', { key: r.id }, el('summary', null,
                    el('strong', null, label(r.state === 'abandoned' ? 'abandoned' : r.action === 'ask_user' ? 'answerSent' : r.action ?? 'unknown')),
                    el('span', { className: 'sqr-plan-source' }, sourceLabel(state, r.messageId))),
                    el('p', null, state.messages.find(m => m.id === r.responseId)?.text ?? status)))) : null)
        ),
      )) : null)
}
