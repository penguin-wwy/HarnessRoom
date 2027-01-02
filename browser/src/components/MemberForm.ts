/** Member form. Products, connections and permissions come from the Host catalog. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import {
  errorCode, errorText, type Backend, type BackendKind, type BackendTransport, type Json, type Member, type MemberInput,
  type PermissionField,
} from '../types.js'
import { ModelPicker, type LoadModels, type WatchModels } from './ModelPicker.js'
import { Field } from './primitives.js'
import { validWorkingDirectory, WorkingDirectory } from './WorkingDirectory.js'
import { FullAccessWarning } from './CodexPermissions.js'
import { AgyBypassWarning } from './AgyPermissions.js'
import { ForkPicker, type ForkDraft } from './ForkPicker.js'

export type MemberKind = BackendKind

export interface MemberFormState {
  fork?: ForkDraft
  name: string
  handle: string
  role: string
  kind: MemberKind
  transport: BackendTransport | ''
  permission: string
  additional?: Record<string, string>
  confirmedFullAccess?: boolean
  allowQuestions?: boolean
  cwd: string
  model: string
  reasoningEffort?: string
  preset: string
  provider: string
  brief: string
}

export const EMPTY_FORM: MemberFormState = {
  name: '', handle: '', role: '', kind: 'dsh', transport: '', permission: '', cwd: '', model: '', preset: '', provider: '', brief: '',
}

const PERMISSION_LABELS: Record<string, string> = {
  reject: 'permission.reject', 'read-only': 'permission.readOnly', allow: 'permission.allow',
  'workspace-write': 'permission.workspaceWrite', ask: 'permission.ask', never: 'permission.never',
  'danger-full-access': 'permission.fullAccess',
  'on-request': 'permission.onRequest',
}

/** Product labels are localized; an unknown product falls back to its wire name. */
export function kindLabel(kind: string): string {
  const key = 'kind.' + kind
  const label = t(key)
  return label === key ? kind : label
}

export function transportLabel(transport: string): string {
  const key = 'transport.' + transport
  const label = t(key)
  return label === key ? transport : label
}

export function permissionLabel(value: Json, label?: string, kind?: BackendKind): string {
  if (label !== undefined) return label
  if (kind === 'agy') {
    if (value === 'default') return t('permission.agyDefault')
    if (value === 'accept-edits') return t('permission.agyAcceptEdits')
    if (value === 'auto') return t('permission.agyAuto')
    if (value === 'plan') return t('permission.agyPlan')
    if (value === 'enabled') return t('permission.agyEnabled')
    if (value === 'reject') return t('permission.agyReject')
    if (value === 'bypassPermissions') return t('permission.agyBypass')
  }
  if (typeof value === 'string') return t(PERMISSION_LABELS[value] ?? '') || value
  return JSON.stringify(value)
}

export function availableKinds(backends: readonly Backend[]): BackendKind[] {
  const seen = new Set<BackendKind>()
  for (const backend of backends) seen.add(backend.kind)
  return [...seen]
}

export function routesForKind(backends: readonly Backend[], kind: BackendKind): readonly Backend[] {
  return backends.filter(backend => backend.kind === kind)
}

export function transportsForKind(backends: readonly Backend[], kind: BackendKind): BackendTransport[] {
  const seen = new Set<BackendTransport>()
  for (const route of routesForKind(backends, kind)) {
    if (route.transport !== undefined) seen.add(route.transport)
  }
  return [...seen]
}

/** The current route for the form, or undefined until a catalog-backed selection exists. */
export function selectedRoute(form: MemberFormState, backends: readonly Backend[]): Backend | undefined {
  const routes = routesForKind(backends, form.kind)
  if (routes.length === 0) return undefined
  if (form.transport === '') {
    return routes.length === 1 && routes[0]!.transport === undefined ? routes[0] : undefined
  }
  return routes.find(route => route.transport === form.transport)
}

/** Pick the first catalog route when the form has no valid selection yet. */
export function ensureSelection(form: MemberFormState, backends: readonly Backend[]): MemberFormState {
  if (backends.length === 0) return form
  const routes = routesForKind(backends, form.kind)
  if (routes.length > 0) {
    if (selectedRoute(form, backends) !== undefined) return form
    if (form.transport === '') {
      if (routes.length !== 1) return form
      const transport = routes[0]!.transport ?? ''
      return transport === form.transport ? form : { ...form, transport }
    }
    return selectKind(form, form.kind, backends)
  }
  return selectKind(form, backends[0]!.kind, backends)
}

/** Changing products clears every route-specific value; nothing is carried across a refusal or retarget. */
export function selectKind(form: MemberFormState, kind: BackendKind, backends: readonly Backend[]): MemberFormState {
  const routes = routesForKind(backends, kind)
  if (routes.length === 0) return form
  return {
    ...form, fork: undefined, kind, transport: routes.length === 1 ? routes[0]!.transport ?? '' : '',
    permission: '', additional: {}, confirmedFullAccess: false, allowQuestions: false, model: '', reasoningEffort: '', preset: '', provider: '',
  }
}

export function selectTransport(
  form: MemberFormState, transport: BackendTransport, backends: readonly Backend[],
): MemberFormState {
  if (!routesForKind(backends, form.kind).some(route => route.transport === transport)) return form
  return { ...form, fork: undefined, transport, permission: '', additional: {}, confirmedFullAccess: false, allowQuestions: false, model: '', reasoningEffort: '', preset: '', provider: '' }
}

function needsConsent(form: MemberFormState): boolean {
  return (form.kind === 'codex' && form.transport === 'app-server' && form.permission === 'danger-full-access') ||
    (form.kind === 'agy' && form.permission === 'bypassPermissions')
}

const HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/

/** The handle the host will derive when the field is left blank. */
export function effectiveHandle(form: MemberFormState): string {
  return (form.handle.trim() === '' ? form.name.trim() : form.handle.trim()).replace(/^@+/, '').toLowerCase()
}

export function forkKind({ kind, transport }: { kind: MemberKind; transport?: BackendTransport | '' }) {
  if (kind === 'dsh' && !transport) return kind
  if (kind === 'codex' && transport === 'app-server') return kind
  if (kind === 'agy' && transport === 'acp') return kind
  return undefined
}

/** Local checks that need no request. Returns a locale key, or null when the form can be sent. */
export function validateMember(form: MemberFormState, members: readonly Member[]): string | null {
  if (form.fork && (!form.fork.preview || !form.fork.confirmed || !forkKind(form))) return 'fork.confirm'
  if (form.name.trim() === '') return 'members.error.name'
  const handle = effectiveHandle(form)
  if (handle === 'all') return 'members.error.reserved'
  if (!HANDLE.test(handle)) return 'members.error.handle'
  if (members.some(member => member.handle === handle)) return 'members.error.duplicate'
  if (needsConsent(form) && !form.confirmedFullAccess) {
    return form.kind === 'agy' ? 'permission.confirmAgy' : 'permission.confirmFull'
  }
  if (form.kind === 'dsh' && !form.fork && !!form.provider.trim() !== !!form.model.trim()) return 'model.pair'
  return null
}

/** Turn a host refusal into an actionable hint. Unknown refusals keep the host's own sentence. */
export function memberErrorKey(cause: unknown): string | null {
  const code = errorCode(cause)
  if (code?.startsWith('fork-')) return 'fork.' + code
  if (code === 'invalid-model') return 'model.invalid'
  if (code === 'unsupported-effort') return 'model.invalidEffort'
  if (code === 'unsupported-permission') return 'members.error.permission'
  if (code === 'unsupported-backend') return 'members.error.backend'
  if (code === 'unsupported-transport') return 'members.error.transport'
  const text = `${code ?? ''} ${errorText(cause)}`.toLowerCase()
  if (/taken|duplicate|already/.test(text)) return 'members.error.duplicate'
  if (/reserved|\ball\b/.test(text)) return 'members.error.reserved'
  if (/permission/.test(text)) return 'members.error.permission'
  if (/unavailable|not found|enoent|no such|not installed|authentication/.test(text)) return 'members.error.unavailable'
  if (/transport/.test(text)) return 'members.error.transport'
  if (/backend/.test(text)) return 'members.error.backend'
  if (/handle/.test(text)) return 'members.error.handle'
  return null
}

function optional(value: string): string | undefined {
  return value.trim() === '' ? undefined : value.trim()
}

/** Only meaningful values travel; a blank optional field is omitted rather than sent as an empty string. */
export function toMemberInput(form: MemberFormState, room: string): MemberInput {
  const handle = optional(form.handle)
  const role = optional(form.role)
  const brief = optional(form.brief)
  const cwd = optional(form.cwd)
  const model = optional(form.model)
  const common = {
    room, name: form.name.trim(),
    ...(handle === undefined ? {} : { handle }),
    ...(role === undefined ? {} : { role }),
    ...(brief === undefined ? {} : { brief }),
    ...(cwd === undefined ? {} : { cwd }),
    // A blank model keeps the backend default; a private Codex alias passes through unchanged.
    ...(model === undefined ? {} : { model }),
    ...(form.reasoningEffort && { reasoningEffort: form.reasoningEffort }),
  }
  if (form.kind === 'dsh') {
    if (form.transport !== '') throw new Error('dsh does not accept a connection')
    const preset = form.fork ? undefined : optional(form.preset)
    const provider = optional(form.provider)
    return { ...common, kind: 'dsh', ...(preset === undefined ? {} : { preset }), ...(provider === undefined ? {} : { provider }) }
  }
  const permission = form.permission === '' ? undefined : form.permission
  if (form.kind === 'codex') {
    if (form.transport !== 'app-server' && form.transport !== 'cli') throw new Error('codex requires a connection')
    const options = Object.fromEntries(Object.entries(form.additional ?? {}).filter(([, value]) => value !== ''))
    if (needsConsent(form)) options.approvalPolicy ??= 'never'
    return { ...common, kind: 'codex', transport: form.transport,
      ...(form.provider.trim() && { provider: form.provider.trim() }),
      ...(form.transport === 'app-server' && form.allowQuestions && { interactions: { input: true } }),
      ...(form.transport === 'app-server' && Object.keys(options).length
        ? { permissionValues: { ...options, ...(permission && { sandbox: permission }) } }
        : permission === undefined ? {} : { permission }) }
  }
  if (form.kind === 'kimi') {
    if (form.transport !== 'acp' && form.transport !== 'cli') throw new Error('kimi requires a connection')
    return { ...common, kind: 'kimi', transport: form.transport, ...(permission === undefined ? {} : { permission }) }
  }
  if (form.transport !== 'acp' && form.transport !== 'cli') {
    throw new Error(form.kind + ' requires an explicit connection')
  }
  if (form.kind === 'agy') {
    const options = Object.fromEntries(Object.entries(form.additional ?? {}).filter(([, value]) => value !== ''))
    if (Object.keys(options).length) {
      return { ...common, kind: form.kind, transport: form.transport,
        permissionValues: { ...options, ...(permission && { permission }) } }
    }
  }
  return { ...common, kind: form.kind, transport: form.transport, ...(permission === undefined ? {} : { permission }) }
}

export interface MemberFormProps {
  form: MemberFormState
  /** Host catalog. null while the read-only capability query is loading or failed. */
  backends: readonly Backend[] | null
  capabilitiesLoading?: boolean
  capabilitiesError?: string | null
  /** Room directory used when the member leaves its working directory blank. */
  roomCwd?: string
  roomId?: string
  fullRoom?: boolean
  onCheckFork?(): void
  saving?: boolean
  loadModels?: LoadModels
  watchModels?: WatchModels
  /** Actionable hint for the last refusal; the form stays open so it can be corrected. */
  error?: string | null
  onChange(form: MemberFormState): void
  onSubmit(): void
  onCancel(): void
  onReload?(): void
}

function createPermissionField(
  kind: BackendKind, field: PermissionField, value: string, onChange: (value: string) => void,
  label = t('members.fieldPermission'),
): ReactElement {
  const defaultOption = field.defaultValue === undefined ? undefined
    : field.options.find(option => JSON.stringify(option.value) === JSON.stringify(field.defaultValue))
  const defaultLabel = field.defaultValue === undefined
    ? t('members.permissionUnset')
    : `${t('members.permissionDefault')} · ${permissionLabel(field.defaultValue, defaultOption?.label, kind)}`
  const source = field.options.find(option => option.value === value)?.source ?? field.source
  const options = field.options.filter((option): option is { value: string, label?: string } => typeof option.value === 'string')
  const hasHidden = options.length !== field.options.length
  return h(Field, { label, key: field.name },
    el('select', {
      className: 'sqr-input',
      value,
      onChange: event => onChange(event.target.value),
    },
    el('option', { value: '' }, defaultLabel),
    options.map(option => el('option', { key: option.value, value: option.value },
      permissionLabel(option.value, option.label, kind))),
    ),
    el('span', { className: 'sqr-field-note' },
      `${field.name} · ${t(source === 'native' ? 'permission.sourceNative' : 'permission.sourceLocal')}`),
    hasHidden ? el('span', { className: 'sqr-field-note' }, t('members.permissionStringOnly')) : null,
  )
}

function capabilityState(
  message: string, loading: boolean, error: string | null, onReload: (() => void) | undefined, onCancel: () => void,
): ReactElement {
  return el('div', { className: 'sqr-add' },
    el('div', { className: 'sqr-add-state' },
      el('div', { className: loading ? 'sqr-muted' : 'sqr-form-error', role: loading ? undefined : 'alert' }, message),
      !loading && error !== null ? el('div', { className: 'sqr-field-note' }, error) : null,
      el('div', { className: 'sqr-create-actions' },
        !loading && onReload !== undefined
          ? el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onReload }, t('members.capabilitiesRetry'))
          : null,
        el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onCancel }, t('rooms.cancel')),
      ),
    ),
  )
}

export function MemberForm({
  form, backends, capabilitiesLoading = false, capabilitiesError = null, roomCwd, roomId, loadModels, watchModels, error, onChange, onSubmit, onCancel, onReload,
  onCheckFork, fullRoom, saving,
}: MemberFormProps): ReactElement {
  const { useEffect } = hooks
  useEffect(() => {
    if (backends === null || backends.length === 0) return
    const next = ensureSelection(form, backends)
    if (next !== form) onChange(next)
  }, [backends, form, onChange])
  if (backends === null || backends.length === 0) {
    const loading = capabilitiesLoading || (backends === null && capabilitiesError === null)
    const message = loading
      ? t('members.capabilitiesLoading')
      : backends === null ? t('members.capabilitiesError') : t('members.capabilitiesEmpty')
    return capabilityState(message, loading, capabilitiesError, onReload, onCancel)
  }
  const kinds = availableKinds(backends)
  const route = selectedRoute(form, backends)
  const transports = transportsForKind(backends, form.kind)
  const permissionFields = route?.permissionFields.filter(field => field.onCreate) ?? []
  const danger = needsConsent(form)
  const supportsFork = !!onCheckFork && !!route && !!forkKind(route)
  const validCwd = validWorkingDirectory(form.cwd)
  const canSubmit = !saving && validCwd && route !== undefined && (!danger || form.confirmedFullAccess === true) &&
    (!form.fork || (supportsFork && !!form.fork.preview && form.fork.confirmed))
  const routeNote = route === undefined ? null : [
    route.transport === undefined ? null : transportLabel(route.transport),
    t(`backend.mode.${route.mode}`),
    t(route.streaming ? 'backend.streaming' : 'backend.resultOnly'),
  ].filter((part): part is string => part !== null).join(' · ')
  const set = (patch: Partial<MemberFormState>): void => onChange({ ...form, ...patch })
  const modelLabel = form.kind === 'codex' ? t('members.codexModel') : form.kind === 'dsh' ? t('members.modelDsh') : t('members.fieldModel')
  const modelHint = form.kind === 'codex' ? t('members.codexModelHint') : t('members.placeholderModel')
  return el('fieldset', { className: 'sqr-add', disabled: saving, 'aria-busy': saving },
    el('div', { className: 'sqr-add-grid' },
      h(Field, { label: t('members.fieldName') }, el('input', {
        className: 'sqr-input',
        value: form.name,
        placeholder: t('members.placeholderName'),
        onChange: event => set({ name: event.target.value, confirmedFullAccess: false }),
      })),
      h(Field, { label: t('members.fieldKind') },
        el('select', {
          className: 'sqr-input',
          value: form.kind,
          onChange: event => onChange(selectKind(form, event.target.value as BackendKind, backends)),
        }, kinds.map(kind => el('option', { key: kind, value: kind }, kindLabel(kind)))),
        routeNote === null ? null : el('span', { className: 'sqr-field-note' }, routeNote),
        route?.kind === 'kimi' && route.transport === 'acp' && route.shareKimiWithWeb
          ? el('span', { className: 'sqr-field-note' }, t('members.kimiWebNotice')) : null,
      ),
      transports.length > 1 ? h(Field, { label: t('members.fieldTransport') }, el('select', {
        className: 'sqr-input',
        value: form.transport,
        onChange: event => onChange(selectTransport(form, event.target.value as BackendTransport, backends)),
      },
      el('option', { value: '' }, t('members.connectionPlaceholder')),
      transports.map(transport => el('option', { key: transport, value: transport }, transportLabel(transport))))) : null,
      permissionFields.map((field,index) => index === 0
        ? createPermissionField(form.kind, field, form.permission, value => set({ permission: value, confirmedFullAccess: false }))
        : createPermissionField(form.kind, field, form.additional?.[field.name] ?? '',
          value => set({ additional: { ...form.additional, [field.name]: value }, confirmedFullAccess: false }),
          field.name === 'approvalPolicy' ? t('permission.approval') :
            field.name === 'mode' ? t('permission.agyMode') :
            field.name === 'terminalSandbox' ? t('permission.terminalSandbox') : field.name)),
      route?.interactions?.input ? el('label', { className: 'sqr-check' },
        el('input', { type: 'checkbox', checked: form.allowQuestions ?? false,
          onChange: event => set({ allowQuestions: event.target.checked }) }), t('interaction.optIn')) : null,
      h(Field, { label: t('members.fieldHandle') }, el('input', {
        className: 'sqr-input',
        value: form.handle,
        placeholder: t('members.placeholderHandle'),
        onChange: event => set({ handle: event.target.value, confirmedFullAccess: false }),
      })),
      h(Field, { label: t('members.fieldRole') }, el('input', {
        className: 'sqr-input',
        value: form.role,
        placeholder: t('members.placeholderRole'),
        onChange: event => set({ role: event.target.value }),
      })),
      h(WorkingDirectory, {
        scope: 'member', value: form.cwd, roomCwd,
        change: cwd => set({ cwd, confirmedFullAccess: false,
          ...(form.fork && { fork: { sourceId: form.fork.sourceId }, provider: '', model: '', reasoningEffort: '' }) }),
      }),
      supportsFork && onCheckFork ? h(ForkPicker, {
        draft: form.fork, full: !!fullRoom, native: form.kind === 'dsh', agy: form.kind === 'agy',
        check: validCwd ? onCheckFork : undefined,
        change: fork => set({ fork, confirmedFullAccess: false,
          ...(!fork?.preview && { provider: '', model: '', reasoningEffort: '' }) }),
      }) : null,
      form.fork && !form.fork.preview ? null : loadModels && !route ? h(Field, { label: t('members.fieldModel') },
        el('select', { className: 'sqr-input', disabled: true },
          el('option', { value: '' }, t('members.connectionPlaceholder'))))
      : loadModels && roomId && route ? h(ModelPicker, { key: [roomId, roomCwd, form.kind, form.transport, form.fork?.preview?.previewId].join('/'),
        inherited: form.fork?.preview, locked: !!form.fork && form.kind !== 'agy',
        room: roomId, kind: form.kind, transport: route.transport, value: form, load: loadModels, watch: watchModels, change: set,
      }) : h(Field, { label: modelLabel }, el('input', {
        className: 'sqr-input',
        value: form.model,
        spellCheck: false,
        autoCapitalize: 'none',
        autoComplete: 'off',
        placeholder: modelHint,
        onChange: event => set({ model: event.target.value }),
      })),
      form.kind === 'dsh' && !form.fork ? h(Field, { label: t('members.preset') }, el('input', {
        className: 'sqr-input',
        value: form.preset,
        placeholder: t('members.placeholderPreset'),
        onChange: event => set({ preset: event.target.value }),
      })) : null,
      form.kind === 'dsh' && !loadModels && !form.fork ? h(Field, { label: t('members.provider') }, el('input', {
        className: 'sqr-input',
        value: form.provider,
        placeholder: t('members.placeholderProvider'),
        onChange: event => set({ provider: event.target.value }),
      })) : null,
    ),
    el('textarea', {
      className: 'sqr-textarea sqr-brief',
      value: form.brief,
      placeholder: t('members.placeholderBrief'),
      onChange: event => set({ brief: event.target.value }),
    }),
    route?.kind === 'agy' ? el('span', { className: 'sqr-hint' },
      t(route.transport === 'acp' ? 'permission.agyAcp' : 'permission.agyCli')) : null,
    danger && form.kind === 'agy' ? h(AgyBypassWarning, {
      checked: !!form.confirmedFullAccess, onChange: confirmedFullAccess => set({ confirmedFullAccess }),
    }) : danger ? h(FullAccessWarning, {
      policy: form.additional?.approvalPolicy || 'never', checked: !!form.confirmedFullAccess,
      onChange: confirmedFullAccess => set({ confirmedFullAccess }),
    }) : null,
    error === undefined || error === null
      ? null
      : el('div', { className: 'sqr-form-error', role: 'alert' }, error),
    el('div', { className: 'sqr-create-actions' },
      el('button', { type: 'button', className: 'sqr-button', disabled: !canSubmit, onClick: onSubmit },
        t(form.fork ? saving ? 'fork.saving' : 'fork.save' : 'members.save')),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onCancel }, t('rooms.cancel')),
    ),
  )
}
