/** Member form. Only backend-native permission values are offered; nothing is mapped across products. */
import { el, h, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import type { MemberInput } from '../types.js'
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
  brief: string
}

export const EMPTY_FORM: MemberFormState = {
  name: '', handle: '', role: '', kind: 'dsh', transport: 'cli', permission: '', cwd: '', model: '', brief: '',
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
  return { ...form, kind, transport: next, permission: '', model: '' }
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
  if (model !== undefined) input.model = model
  if (form.kind !== 'dsh') {
    const transport = optional(form.transport)
    const permission = optional(form.permission)
    if (transport !== undefined) input.transport = transport as MemberInput['transport']
    if (permission !== undefined) input.permission = permission
  }
  return input
}

export interface MemberFormProps {
  form: MemberFormState
  onChange(form: MemberFormState): void
  onSubmit(): void
  onCancel(): void
}

export function MemberForm({ form, onChange, onSubmit, onCancel }: MemberFormProps): ReactElement {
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
        placeholder: t('members.placeholderCwd'),
        onChange: event => set({ cwd: event.target.value }),
      })),
      h(Field, { label: t(form.kind === 'codex' ? 'members.codexModel' : 'members.fieldModel') }, el('input', {
        className: 'sqr-input',
        value: form.model,
        spellCheck: false,
        autoCapitalize: 'none',
        autoComplete: 'off',
        placeholder: t(form.kind === 'codex' ? 'members.codexModelHint' : 'members.placeholderModel'),
        onChange: event => set({ model: event.target.value }),
      })),
    ),
    el('textarea', {
      className: 'sqr-textarea sqr-brief',
      value: form.brief,
      placeholder: t('members.placeholderBrief'),
      onChange: event => set({ brief: event.target.value }),
    }),
    el('div', { className: 'sqr-create-actions' },
      el('button', { type: 'button', className: 'sqr-button', onClick: onSubmit }, t('members.save')),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onCancel }, t('rooms.cancel')),
    ),
  )
}
