/** Member form. Only backend-native values are offered; nothing is mapped across products. */
import { el, h, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, errorText, type Member, type MemberInput } from '../types.js'
import { Field } from './primitives.js'

export type MemberKind = 'dsh' | 'codex' | 'kimi' | 'mcode'

export interface MemberFormState {
  name: string
  handle: string
  role: string
  kind: MemberKind
  transport: string
  permission: string
  cwd: string
  model: string
  preset: string
  provider: string
  brief: string
}

export const EMPTY_FORM: MemberFormState = {
  name: '', handle: '', role: '', kind: 'dsh', transport: 'cli', permission: '', cwd: '', model: '', preset: '', provider: '', brief: '',
}

const KIND_LABEL: Record<MemberKind, string> = {
  dsh: 'kind.dsh', codex: 'kind.codex', kimi: 'kind.kimi', mcode: 'kind.mcode',
}

/** Transport choices offered for each backend kind. */
export const TRANSPORTS: Partial<Record<MemberKind, ReadonlyArray<readonly [string, string]>>> = {
  codex: [['cli', 'transport.cli'], ['app-server', 'transport.appserver']],
  kimi: [['cli', 'transport.cli'], ['acp', 'transport.acp']],
  mcode: [['cli', 'transport.cli'], ['acp', 'transport.acp']],
}

/**
 * Permission choices for one backend and transport. An empty value keeps the
 * backend default; only an explicit choice enables auto-approval.
 */
export function permissionOptions(kind: MemberKind, transport: string): Array<readonly [string, string]> {
  if (kind === 'codex') {
    const options: Array<readonly [string, string]> = [
      ['', transport === 'app-server' ? 'permission.defaultAppServer' : 'permission.defaultSandbox'],
      ['read-only', 'permission.readOnly'],
      ['workspace-write', 'permission.workspaceWrite'],
      ['danger-full-access', 'permission.dangerFull'],
    ]
    if (transport === 'app-server') options.push(['approve-for-me', 'permission.approveForMe'])
    return options
  }
  if (kind === 'mcode' && transport !== 'acp') {
    return [['', 'permission.defaultSmart'], ['smart', 'permission.smart'], ['full', 'permission.full'], ['off', 'permission.off']]
  }
  if ((kind === 'mcode' || kind === 'kimi') && transport === 'acp') {
    return [['', 'permission.defaultDeny'], ['allow', 'permission.allow'], ['read-only', 'permission.readOnly'], ['reject', 'permission.reject']]
  }
  return []
}

/** Switching product or transport drops values the new backend cannot take. */
export function retarget(form: MemberFormState, kind: MemberKind, transport?: string): MemberFormState {
  const next = transport ?? TRANSPORTS[kind]?.[0]?.[0] ?? 'cli'
  return {
    ...form, kind, transport: next, permission: '', model: '', preset: '', provider: '',
  }
}

const HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/

/** The handle the host will derive when the field is left blank. */
export function effectiveHandle(form: MemberFormState): string {
  return (form.handle.trim() === '' ? form.name.trim() : form.handle.trim()).replace(/^@+/, '').toLowerCase()
}

/** Local checks that need no request. Returns a locale key, or null when the form can be sent. */
export function validateMember(form: MemberFormState, members: readonly Member[]): string | null {
  if (form.name.trim() === '') return 'members.error.name'
  const handle = effectiveHandle(form)
  if (handle === 'all') return 'members.error.reserved'
  if (!HANDLE.test(handle)) return 'members.error.handle'
  if (members.some(member => member.handle === handle)) return 'members.error.duplicate'
  return null
}

/** Turn a host refusal into an actionable hint. Unknown refusals keep the host's own sentence. */
export function memberErrorKey(cause: unknown): string | null {
  const code = errorCode(cause)
  const text = `${code ?? ''} ${errorText(cause)}`.toLowerCase()
  if (/taken|duplicate|already/.test(text)) return 'members.error.duplicate'
  if (/reserved|\ball\b/.test(text)) return 'members.error.reserved'
  if (/unavailable|not found|enoent|no such|not installed|authentication/.test(text)) return 'members.error.unavailable'
  if (/transport/.test(text)) return 'members.error.transport'
  if (/handle/.test(text)) return 'members.error.handle'
  return null
}

/** Only meaningful values travel; a blank optional field is omitted rather than sent as an empty string. */
export function toMemberInput(form: MemberFormState, room: string): MemberInput {
  const input: MemberInput = { room, name: form.name.trim(), kind: form.kind }
  const optional = (value: string): string | undefined => value.trim() === '' ? undefined : value.trim()
  const handle = optional(form.handle)
  const role = optional(form.role)
  const brief = optional(form.brief)
  const cwd = optional(form.cwd)
  const model = optional(form.model)
  if (handle !== undefined) input.handle = handle
  if (role !== undefined) input.role = role
  if (brief !== undefined) input.brief = brief
  if (cwd !== undefined) input.cwd = cwd
  // A blank model keeps the backend default; a private Codex alias passes through unchanged.
  if (model !== undefined) input.model = model
  if (form.kind === 'dsh') {
    const preset = optional(form.preset)
    const provider = optional(form.provider)
    if (preset !== undefined) input.preset = preset
    if (provider !== undefined) input.provider = provider
  } else {
    const transport = optional(form.transport)
    const permission = optional(form.permission)
    if (transport !== undefined) input.transport = transport as MemberInput['transport']
    // Permission values keep their backend-native name and type.
    if (permission !== undefined) input.permission = permission
  }
  return input
}

export interface MemberFormProps {
  form: MemberFormState
  /** Room directory used when the member leaves its working directory blank. */
  roomCwd?: string
  /** Actionable hint for the last refusal; the form stays open so it can be corrected. */
  error?: string | null
  onChange(form: MemberFormState): void
  onSubmit(): void
  onCancel(): void
}

export function MemberForm({ form, roomCwd, error, onChange, onSubmit, onCancel }: MemberFormProps): ReactElement {
  const transports = TRANSPORTS[form.kind] ?? []
  const permissions = permissionOptions(form.kind, form.transport)
  const set = (patch: Partial<MemberFormState>): void => onChange({ ...form, ...patch })
  return el('div', { className: 'sqr-add' },
    el('div', { className: 'sqr-add-grid' },
      h(Field, { label: t('members.fieldName') }, el('input', {
        className: 'sqr-input',
        value: form.name,
        placeholder: t('members.placeholderName'),
        onChange: event => set({ name: event.target.value }),
      })),
      h(Field, { label: t('members.fieldKind') }, el('select', {
        className: 'sqr-input',
        value: form.kind,
        onChange: event => onChange(retarget(form, event.target.value as MemberKind)),
      },
      (Object.keys(KIND_LABEL) as MemberKind[]).map(kind => el('option', { key: kind, value: kind }, t(KIND_LABEL[kind]))),
      )),
      transports.length === 0 ? null : h(Field, { label: t('members.fieldTransport') }, el('select', {
        className: 'sqr-input',
        value: form.transport,
        onChange: event => onChange(retarget(form, form.kind, event.target.value)),
      },
      transports.map(([value, key]) => el('option', { key: value, value }, t(key))),
      )),
      permissions.length === 0 ? null : h(Field, { label: t('members.fieldPermission') }, el('select', {
        className: 'sqr-input',
        value: form.permission,
        onChange: event => set({ permission: event.target.value }),
      },
      permissions.map(([value, key]) => el('option', { key: value, value }, t(key))),
      )),
      h(Field, { label: t('members.fieldHandle') }, el('input', {
        className: 'sqr-input',
        value: form.handle,
        placeholder: t('members.placeholderHandle'),
        onChange: event => set({ handle: event.target.value }),
      })),
      h(Field, { label: t('members.fieldRole') }, el('input', {
        className: 'sqr-input',
        value: form.role,
        placeholder: t('members.placeholderRole'),
        onChange: event => set({ role: event.target.value }),
      })),
      h(Field, { label: t('members.fieldCwd') }, el('input', {
        className: 'sqr-input',
        value: form.cwd,
        placeholder: roomCwd === undefined ? t('members.placeholderCwd') : `${t('members.cwdHint')}${roomCwd}`,
        onChange: event => set({ cwd: event.target.value }),
      })),
      h(Field, { label: t(form.kind === 'codex' ? 'members.codexModel' : form.kind === 'dsh' ? 'members.modelDsh' : 'members.fieldModel') }, el('input', {
        className: 'sqr-input',
        value: form.model,
        spellCheck: false,
        autoCapitalize: 'none',
        autoComplete: 'off',
        placeholder: t(form.kind === 'codex' ? 'members.codexModelHint' : 'members.placeholderModel'),
        onChange: event => set({ model: event.target.value }),
      })),
      form.kind === 'dsh' ? h(Field, { label: t('members.preset') }, el('input', {
        className: 'sqr-input',
        value: form.preset,
        placeholder: t('members.placeholderPreset'),
        onChange: event => set({ preset: event.target.value }),
      })) : null,
      form.kind === 'dsh' ? h(Field, { label: t('members.provider') }, el('input', {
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
    error === undefined || error === null
      ? null
      : el('div', { className: 'sqr-form-error', role: 'alert' }, error),
    el('div', { className: 'sqr-create-actions' },
      el('button', { type: 'button', className: 'sqr-button', onClick: onSubmit }, t('members.save')),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onCancel }, t('rooms.cancel')),
    ),
  )
}
