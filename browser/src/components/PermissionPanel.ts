/** Member settings. Only the room feed can confirm that a change took effect. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import {
  errorCode, type Backend, type Json, type Member, type MemberPermissions,
  type PermissionField, type PermissionValues, type RoomAdmin, type Update,
} from '../types.js'
import { Field } from './primitives.js'
import { FullAccessWarning, PermissionConflict } from './CodexPermissions.js'
import { AgyBypassWarning } from './AgyPermissions.js'
import { kindLabel, permissionLabel, transportLabel } from './MemberForm.js'

interface Props {
  member: Member
  state: MemberPermissions
  backends: readonly Backend[] | null
  capabilitiesError: string | null
  onUpdate: RoomAdmin['setPermissions']
  onRefresh(): void
  onRetry(): void
  onClose(): void
}

export function permissionStatus(state: MemberPermissions): string {
  if (state.mismatch) return t('permission.mismatch')
  if (state.applyState === 'unknown' && !state.error && state.configRevision === 0) return t('permission.unconfirmed')
  return t('permission.' + state.applyState)
}

function optionText(kind: Backend['kind'], value: Json, label?: string): string {
  const display = permissionLabel(value, label, kind)
  return typeof value === 'string' && display !== value ? `${display} (${value})` : display
}

function fieldName(kind: Backend['kind'], field: PermissionField): string {
  if (kind === 'agy' && field.name === 'permission') return t('permission.approval')
  if (kind === 'agy' && field.name === 'mode') return t('permission.agyMode')
  if (kind === 'agy' && field.name === 'terminalSandbox') return t('permission.terminalSandbox')
  return field.name
}

function describe(kind: Backend['kind'], field: PermissionField, values: PermissionValues | null, desired: boolean): string {
  if (values === null) return t('permission.unconfirmed')
  const value = Object.hasOwn(values, field.name) ? values[field.name] : desired ? field.defaultValue : undefined
  if (value === undefined) return t(desired ? 'permission.inherited' : 'permission.unconfirmed')
  const option = field.options.find(row => JSON.stringify(row.value) === JSON.stringify(value))
  const label = optionText(kind, value, option?.label)
  return desired && !Object.hasOwn(values, field.name) ? t('permission.inherited') + ' · ' + label : label
}

function refusal(code: string): string {
  switch (code) {
    case 'stale-configuration': return t('permission.conflict')
    case 'member-busy': return t('permission.busy')
    case 'forbidden': return t('permission.denied')
    case 'unsupported-permission': return t('members.error.permission')
    case 'unknown-member': return t('permission.removed')
    case 'recovery-required': return t('permission.recovery')
    default: return t('permission.failed')
  }
}

export function PermissionPanel(props: Props): ReactElement {
  const { member, state, backends, onRefresh, onUpdate } = props
  const { useRef, useState, useEffect } = hooks
  const [choice, setChoice] = useState<{ revision: number; values: PermissionValues; confirmed?: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState<number | null>(null)
  const live = useRef(true)
  const inFlight = useRef(false)
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])

  const route = backends?.find(row => row.kind === member.adapter.kind && row.transport === member.adapter.transport)
  const fields = route?.permissionFields.filter(field => field.updateAt !== null)
  const changed = choice !== null && choice.revision !== state.configRevision
  const draft = changed ? null : choice
  const values = { ...state.desired, ...draft?.values }
  const danger = route?.transport === 'app-server' && values.sandbox === 'danger-full-access'
  const agyBypass = route?.kind === 'agy' && values.permission === 'bypassPermissions'
  const canSave = draft !== null && (!(danger || agyBypass) || draft.confirmed === true)
  const syncing = submitted !== null && state.configRevision < submitted
  const disabled = saving || syncing
  const title = [`@${member.handle}`, kindLabel(member.adapter.kind),
    member.adapter.transport && transportLabel(member.adapter.transport)].filter(Boolean).join(' · ')

  function select(field: PermissionField, index: string) {
    setError(null)
    const next = { ...draft?.values }
    const option = index === '' ? undefined : field.options[Number(index)]
    if (option) next[field.name] = option.value
    else delete next[field.name]
    setChoice(Object.keys(next).length ? { revision: state.configRevision, values: next } : null)
  }

  const submit = async (action: Update['action']): Promise<void> => {
    if (!fields?.length || inFlight.current || disabled || state.memberId !== member.id) return
    const target = { room: member.roomId, memberId: member.id, expectedRevision: state.configRevision }
    let update: Update
    if (action === 'reset') update = { ...target, action }
    else {
      if (!canSave) return
      update = { ...target, action, values: danger ? { approvalPolicy: 'never', ...values } : values }
    }
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const { permissions } = await onUpdate(update)
      if (!live.current) return
      if (permissions.memberId !== member.id || permissions.configRevision <= target.expectedRevision) {
        throw new Error('invalid permission receipt')
      }
      setChoice(null)
      setSubmitted(permissions.configRevision)
      onRefresh()
    } catch (cause) {
      if (!live.current) return
      const code = errorCode(cause) || 'unknown'
      setError(code)
      if (code === 'stale-configuration') setChoice(null)
      onRefresh()
    } finally {
      inFlight.current = false
      if (live.current) setSaving(false)
    }
  }

  const alert = error ? refusal(error) : changed && !saving ? t('permission.conflict') : null
  const fallback = props.capabilitiesError !== null ? t('members.capabilitiesError')
    : backends === null ? t('members.capabilitiesLoading') : t('permission.readOnlyRoute')
  return el('section', { className: 'sqr-permissions', 'aria-label': t('members.fieldPermission') + ' ' + title },
    el('div', { className: 'sqr-permission-head' },
      el('strong', null, title),
      el('span', { role: 'status', 'data-state': state.applyState, className: 'sqr-permission-status' }, permissionStatus(state)),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: props.onClose, 'data-action': 'close-permissions' }, t('permission.close')),
    ),
    !fields?.length ? el('div', { className: 'sqr-permission-actions' },
      el('span', { role: props.capabilitiesError ? 'alert' : 'status' }, fallback),
      props.capabilitiesError === null ? null
        : el('button', { type: 'button', className: 'sqr-ghost-button', onClick: props.onRetry }, t('members.capabilitiesRetry')))
      : el('div', { className: 'sqr-permission-body' },
        el('div', { className: 'sqr-permission-values' },
          el('div', { 'data-value': 'desired' },
            el('span', { className: 'sqr-field-label' }, t('permission.desired') + ' · v' + state.configRevision),
            fields.map(field => el('strong', { key: field.name }, fields.length > 1 ? fieldName(member.adapter.kind, field) + ' · ' : '',
              describe(member.adapter.kind, field, state.desired, true)))),
          el('div', { 'data-value': 'effective' },
            el('span', { className: 'sqr-field-label' }, t('permission.effective'),
              state.effectiveRevision === null ? null : ' · v' + state.effectiveRevision),
            fields.map(field => el('strong', { key: field.name }, fields.length > 1 ? fieldName(member.adapter.kind, field) + ' · ' : '',
              describe(member.adapter.kind, field, state.effective, false)))),
        ),
        state.mismatch ? h(PermissionConflict, { mismatch: state.mismatch, blocked: !!state.error,
          interrupted: !!member.control?.interruptedTaskId })
          : state.error ? el('div', { className: 'sqr-form-error', role: 'alert' },
          t(state.applyState === 'rejected' ? 'permission.refusedHint' : 'permission.unknownHint')) : null,
        agyBypass && draft ? h(AgyBypassWarning, {
          checked: !!draft.confirmed, disabled, onChange: confirmed => setChoice({ ...draft, confirmed }),
        }) : danger && draft ? h(FullAccessWarning, {
          policy: String(values.approvalPolicy ?? 'never'), checked: !!draft.confirmed, disabled,
          onChange: confirmed => setChoice({ ...draft, confirmed }),
        }) : null,
        el('div', { className: 'sqr-permission-actions' },
          fields.map(field => {
            const index = field.options.findIndex(o => JSON.stringify(o.value) === JSON.stringify(draft?.values[field.name]))
            const source = field.options.find(o => o.value === values[field.name])?.source ?? field.source
            const name = fieldName(member.adapter.kind, field)
            return h(Field, { key: field.name,
              label: name + ' · ' + t(source === 'native' ? 'permission.sourceNative' : 'permission.sourceLocal') },
              el('select', {
                className: 'sqr-input', 'data-permission': field.name, value: index < 0 ? '' : String(index), disabled,
                onChange: event => select(field, event.target.value),
              },
              el('option', { value: '' }, t('permission.choose')),
              field.options.map((option, i) => el('option', { key: i, value: String(i) },
                optionText(member.adapter.kind, option.value, option.label)))))
          }),
          el('button', { type: 'button', className: 'sqr-button', 'data-action': 'save-permissions',
            disabled: disabled || !canSave, onClick: () => { void submit('set') } },
          t(saving ? 'permission.saving' : 'permission.save')),
          el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'reset-permissions',
            disabled, onClick: () => { void submit('reset') } }, t(fields.length > 1 ? 'permission.restoreAll' : 'permission.restore')),
        ),
        el('span', { className: 'sqr-hint' }, route?.kind === 'agy'
          ? t(route.transport === 'acp' ? 'permission.agyChange' : 'permission.agyCli')
          : t('permission.' + fields[0]!.updateAt)),
        syncing ? el('div', { role: 'status' }, t('permission.syncing'), ' ',
          el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onRefresh }, t('members.capabilitiesRetry'))) : null,
        alert === null ? null : el('div', { className: 'sqr-form-error', role: 'alert' }, alert),
      ),
  )
}
