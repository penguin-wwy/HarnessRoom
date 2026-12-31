import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, type BackendKind, type BackendTransport, type ModelCatalog, type ModelChoice,
  type ModelSettings, type ModelUpdate, type RoomAdmin, type Member } from '../types.js'
import { Field } from './primitives.js'

export interface PickerValue {
  provider: string
  model: string
  reasoningEffort?: string
}
export type LoadModels = NonNullable<RoomAdmin['listModels']>
export type WatchModels = RoomAdmin['onModelsChanged']
type Props = {
  room: string
  kind: BackendKind
  transport?: BackendTransport
  memberId?: string
  locked?: boolean
  inherited?: { model?: string; reasoningEffort?: string }
  disabled?: boolean
  value: PickerValue
  load: LoadModels
  watch?: WatchModels
  change(value: PickerValue): void
}

const option = (entry: ModelChoice) => el('option', { key: entry.id, value: entry.id, title: entry.id },
  entry.label.toLowerCase() === entry.id.toLowerCase() ? entry.label : entry.label + ' · ' + entry.id)

export function modelError(code: string) {
  switch (code) {
    case 'invalid-model': return t('model.invalid')
    case 'unsupported-effort': return t('model.invalidEffort')
    case 'model-provider-locked': return t('model.locked')
    case 'stale-configuration': return t('model.stale')
    case 'member-busy': return t('model.busy')
    case 'recovery-required': return t('action.verifyFirst')
    case 'forbidden':
    case 'unauthenticated': return t('action.denied')
    default: return t('model.failed')
  }
}

/** Never carry options across a room, backend, identity, provider or dependent ACP selection. */
export function ModelPicker({ room, kind, transport, memberId, value, locked, inherited, disabled, load, watch, change }: Props): ReactElement {
  const { useState, useEffect } = hooks
  const acp = kind === 'kimi' || kind === 'mcode' || kind === 'agy'
  const [discover, setDiscover] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [custom, setCustom] = useState(false)
  const [customProvider, setCustomProvider] = useState(false)
  const [selectedAcp, setSelectedAcp] = useState(value.model)
  // Selecting a model pins the route already on screen. Only an explicit provider change requires a new list.
  const [provider, setProvider] = useState(value.provider)
  useEffect(() => {
    if (kind !== 'dsh' || !watch) return
    return watch(() => {
      // The deployment default may have changed since this model was chosen.
      setProvider(customProvider ? '' : value.provider)
      setRefresh(n => n + 1)
    })
  }, [kind, watch, customProvider, value.provider])
  const target = acp ? selectedAcp : ''
  const key = JSON.stringify([room, kind, transport, memberId, provider, target, discover, refresh])
  const [result, setResult] = useState<{ key: string; catalog?: ModelCatalog; error?: string } | null>(null)
  useEffect(() => {
    let active = true
    void load({ room, kind, ...(transport && { transport }), ...(memberId && { memberId }),
      ...(provider && { provider }), ...(target && { model: target }), ...(acp && discover && { discover: true }) })
      .then(({ catalog }) => { if (active) setResult({ key, catalog }) })
      .catch(error => { if (active) setResult({ key, error: errorCode(error) || 'unknown' }) })
    return () => { active = false }
  }, [key, load, room, kind, transport, memberId, provider, target, acp, discover])
  const current = result?.key === key ? result : undefined
  const catalog = current?.catalog
  const loading = !current
  const providers = catalog?.providers ?? []
  const models = catalog?.models ?? []
  const exact = models.find(item => item.id === value.model)
  const labels = models.filter(item => item.label === value.model && item.id.toLowerCase() === value.model.toLowerCase())
  const selected = exact ?? (kind === 'codex' && catalog?.status === 'ready' && labels.length === 1 ? labels[0] : undefined)
  const needsProbe = acp && catalog?.status === 'not-loaded'
  const waiting = loading || needsProbe
  const manual = custom || customProvider || (!waiting && !models.length)
  const manualProvider = customProvider || (!loading && (!providers.length || (!!value.provider &&
    !providers.some(p => p.id === value.provider))))
  const incomplete = kind === 'dsh' && !inherited && !!value.provider.trim() !== !!value.model.trim()
  const defaultModel = inherited?.model ?? catalog?.defaultModel
  const active = !manual && !incomplete && (selected || (!value.model && models.find(m => m.id === defaultModel)))
  const efforts = active ? active.efforts : []
  const sameModel = inherited && (!value.model || value.model === inherited.model)
  const defaultEffort = (sameModel ? inherited.reasoningEffort : undefined) ?? (active ? active.defaultEffort : undefined)
  const empty = t('model.default')
  const idLabel = kind === 'codex' ? t('members.codexModel') : kind === 'dsh' ? t('members.modelDsh') : t('members.fieldModel')
  const status = loading ? t('model.loading') : current.error ? modelError(current.error) :
    (catalog?.status === 'authentication_required' ? t('model.login') : needsProbe ? t('model.probeHint')
      : catalog?.status === 'unavailable' ? t('model.unavailable') : catalog?.status === 'partial' ? t('model.partial') : '')
  function chooseModel(id: string) {
    setCustom(false)
    if (acp) {
      setSelectedAcp(id)
      if (models.length && (transport !== 'cli' || kind !== 'kimi')) setDiscover(true)
    }
    const pin = kind === 'dsh' || (kind === 'codex' && !locked)
    let nextProvider = value.provider
    if (id && pin) nextProvider ||= catalog?.provider ?? ''
    if (kind === 'dsh' && !id && !locked) { setProvider(''); nextProvider = '' }
    change({ provider: nextProvider, model: id, reasoningEffort: '' })
  }
  return el('div', { className: 'sqr-model-picker', 'aria-busy': loading },
    el('div', { className: 'sqr-model-fields' },
      kind === 'dsh' || kind === 'codex' && (providers.length || value.provider) ? h(Field, {
        label: t('members.provider'),
      }, manualProvider && kind === 'dsh' && !locked ? el('input', {
        className: 'sqr-input', value: value.provider, disabled, 'data-field': 'provider-id',
        placeholder: t('members.placeholderProvider'), autoComplete: 'off', spellCheck: false,
        onChange: e => {
          setCustomProvider(true)
          setProvider('')
          change({ provider: e.target.value, model: '', reasoningEffort: '' })
        },
      }) : el('select', {
        className: 'sqr-input', value: value.provider, disabled: disabled || locked || loading, 'data-field': 'provider',
        onChange: e => {
          setCustom(false)
          setProvider(e.target.value)
          change({ provider: e.target.value, model: '', reasoningEffort: '' })
        },
      },
      el('option', { value: '' }, empty + (catalog?.defaultProvider ? ' · ' + catalog.defaultProvider : '')),
      value.provider && !providers.some(p => p.id === value.provider)
        ? el('option', { value: value.provider }, value.provider) : null, ...providers.map(option))) : null,
      manual ? h(Field, { label: idLabel }, el('input', {
        className: 'sqr-input', value: value.model, 'data-field': 'model-id', spellCheck: false, autoCapitalize: 'none',
        autoComplete: 'off', disabled, placeholder: t(kind === 'codex' ? 'members.codexModelHint' : 'members.placeholderModel'),
        onChange: e => { setCustom(true); change({ provider: value.provider, model: e.target.value, reasoningEffort: '' }) },
      })) : h(Field, { label: t('members.fieldModel') }, el('select', {
        className: 'sqr-input', 'data-field': 'model', value: selected?.id ?? value.model, disabled: disabled || waiting,
        title: selected?.id,
        onChange: e => chooseModel(e.target.value),
      }, el('option', { value: '' }, loading ? t('model.loading') :
        (inherited?.model ? t('fork.inherit') : empty) + (defaultModel ? ' · ' + defaultModel : '')),
      !selected && value.model ? el('option', { value: value.model },
        value.model + (waiting ? '' : ' · ' + t('model.unverified'))) : null,
      ...models.map(option))),
      kind === 'kimi' && transport === 'cli' ? null : h(Field, { label: t('model.effort') }, el('select', {
        className: 'sqr-input', 'data-field': 'effort', disabled: disabled || loading || !efforts.length && !value.reasoningEffort,
        value: value.reasoningEffort ?? '', onChange: e => change({
          provider: value.provider, model: selected?.id ?? value.model, reasoningEffort: e.target.value,
        }),
      }, el('option', { value: '' }, waiting ? t('model.waiting') :
        sameModel && inherited.reasoningEffort ? t('fork.inherit') + ' · ' + inherited.reasoningEffort :
        efforts.length ? empty + (defaultEffort ? ' · ' + defaultEffort : '') : t('model.unknown')),
      value.reasoningEffort && !efforts.some(option => option.id === value.reasoningEffort)
        ? el('option', { value: value.reasoningEffort }, value.reasoningEffort + ' · ' + t('model.unverified')) : null,
      ...efforts.map(option)))),
    el('div', { className: 'sqr-model-meta' },
      status ? el('span', { className: 'sqr-field-note', role: 'status' }, status) : null,
      incomplete ? el('span', { className: 'sqr-field-note' }, t('model.pair')) : null,
      manual && value.model ? el('span', { className: 'sqr-field-note' }, t('model.unverified')) : null,
      locked ? el('span', { className: 'sqr-field-note' }, t(inherited ? 'fork.locked' : 'model.locked')) : null,
      el('button', { type: 'button', className: 'sqr-action', 'data-action': 'load-models', disabled: disabled || loading,
        onClick: () => {
          if (acp) { setSelectedAcp(value.model.trim()); setDiscover(true); setCustom(false) }
          else setProvider(customProvider ? '' : value.provider)
          setRefresh(n => n + 1)
        } },
        t(acp && !discover ? 'model.load' : 'model.refresh')),
      models.length || needsProbe ? el('button', { type: 'button', className: 'sqr-action', 'data-action': 'toggle-custom-model', disabled,
        onClick: () => {
          if (manual) {
            setCustomProvider(false)
            if (customProvider) {
              setProvider('')
              change({ provider: '', model: '', reasoningEffort: '' })
            }
            else if (selected) chooseModel(selected.id)
            else change({ provider: value.provider, model: value.model, reasoningEffort: '' })
            setCustom(false)
          } else {
            setCustom(true)
            change({ provider: value.provider || (kind === 'dsh' && catalog?.provider) || '',
              model: selected?.id ?? value.model, reasoningEffort: '' })
          }
        } }, t(manual ? 'model.fromList' : 'model.custom')) : null,
      kind === 'dsh' && providers.length && !customProvider && !locked ? el('button', {
        type: 'button', className: 'sqr-action', 'data-action': 'custom-provider', disabled,
        onClick: () => { setProvider(''); setCustomProvider(true); setCustom(true); change({ provider: '', model: '', reasoningEffort: '' }) },
      }, t('model.customProvider')) : null))
}

interface EditProps {
  member: Member
  settings: ModelSettings
  load: LoadModels
  watch?: WatchModels
  save(input: ModelUpdate): Promise<unknown>
  close(): void
  reload(): void
}

export function ModelPanel({ member, settings, load, watch, save, close, reload }: EditProps): ReactElement {
  const { useState, useRef, useEffect } = hooks
  const [initial] = useState(settings)
  const [value, change] = useState<PickerValue>({ provider: initial.provider ?? '', model: initial.model ?? '',
    reasoningEffort: initial.reasoningEffort ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  const sent = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const stale = settings.revision !== initial.revision
  const alert = stale ? t('model.stale') : error && modelError(error)
  const incomplete = member.adapter.kind === 'dsh' && !!value.provider.trim() !== !!value.model.trim()
  async function submit() {
    if (stale || incomplete || sent.current || !alive.current) return
    sent.current = true
    setBusy(true)
    setError(null)
    const provider = value.provider.trim()
    const model = value.model.trim()
    try {
      await save({ room: member.roomId, memberId: member.id, expectedRevision: initial.revision,
        ...(model && { model }), ...(provider && { provider }),
        ...(value.reasoningEffort && { reasoningEffort: value.reasoningEffort }) })
      if (alive.current) close()
    } catch (cause) {
      if (alive.current) setError(errorCode(cause) || 'unknown')
    } finally {
      if (alive.current) { setBusy(false); sent.current = false; reload() }
    }
  }
  return el('section', { className: 'sqr-permissions sqr-model-panel' },
    el('div', { className: 'sqr-permission-head' },
      el('strong', null, '@' + member.handle + ' · ' + t('members.fieldModel')),
      el('span', { className: 'sqr-muted' }, t('model.next')),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: close, 'data-action': 'close-model' }, t('permission.close'))),
    h(ModelPicker, { room: member.roomId, memberId: member.id, kind: member.adapter.kind, transport: member.adapter.transport,
      load, watch, value, change, disabled: busy || stale, locked: settings.providerLocked }),
    alert ? el('div', { role: 'alert', className: 'sqr-form-error' }, alert) : null,
    el('div', { className: 'sqr-actions' },
      el('button', { type: 'button', className: 'sqr-button', 'data-action': 'save-model', disabled: busy || stale || incomplete,
        onClick: () => { void submit() } }, t('model.save'))))
}
