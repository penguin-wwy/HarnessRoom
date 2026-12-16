/** Member settings. Only the room feed can confirm that a change took effect. */
import { el, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import {
  errorCode, type Backend, type Json, type Member, type MemberPermissions,
  type PermissionField, type PermissionValues, type RoomAdmin, type Update,
} from '../types.js'
import { Field } from './primitives.js'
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
  if (state.applyState === 'unknown' && !state.error && state.configRevision === 0) return t('permission.unconfirmed')
  return t('permission.' + state.applyState)
}

function optionText(value: Json, label?: string): string {
  const display = permissionLabel(value, label)
  return typeof value === 'string' && display !== value ? `${display} (${value})` : display
}

function describe(field: PermissionField, values: PermissionValues | null): string {
  if (values === null) return t('permission.unconfirmed')
  const value = values[field.name]
  if (value === undefined) return t('permission.inherited')
  const option = field.options.find(row => JSON.stringify(row.value) === JSON.stringify(value))
  return optionText(value, option?.label)
}

function refusal(cause: unknown): string {
  switch (errorCode(cause)) {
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
  const [choice, setChoice] = useState<{ revision: number; index: number } | null>(null)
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
  const [fieldName,setFieldName] = useState<string | null>(null)
  const field = fields?.find(row => row.name === fieldName) ?? fields?.[0]
  const changed = choice !== null && choice.revision !== state.configRevision
  const selected = changed || choice === null ? undefined : field?.options[choice.index]
  const syncing = submitted !== null && state.configRevision < submitted
  const disabled = saving || syncing
  const title = [`@${member.handle}`, kindLabel(member.adapter.kind),
    member.adapter.transport && transportLabel(member.adapter.transport)].filter(Boolean).join(' · ')

  const submit = async (action: Update['action']): Promise<void> => {
    if (!field || inFlight.current || disabled || state.memberId !== member.id) return
    const target = { room: member.roomId, memberId: member.id, expectedRevision: state.configRevision }
    let update: Update
    if (action === 'reset') update = { ...target, action }
    else {
      if (!selected) return
      // The option index stays in the DOM. The wire receives the exact native JSON value.
      update = { ...target, action, values: { ...state.desired, [field.name]: selected.value } }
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
      setError(refusal(cause))
      if (errorCode(cause) === 'stale-configuration') setChoice(null)
      onRefresh()
    } finally {
      inFlight.current = false
      if (live.current) setSaving(false)
    }
  }

  const alert = error ?? (changed && !saving ? t('permission.conflict') : null)
  const fallback = props.capabilitiesError !== null ? t('members.capabilitiesError')
    : backends === null ? t('members.capabilitiesLoading') : t('permission.readOnlyRoute')
  return el('section', { className: 'sqr-permissions', 'aria-label': t('members.fieldPermission') + ' ' + title },
    el('div', { className: 'sqr-permission-head' },
      el('strong', null, title),
      el('span', { role: 'status', 'data-state': state.applyState, className: 'sqr-permission-status' }, permissionStatus(state)),
      el('button', { type: 'button', className: 'sqr-ghost-button', onClick: props.onClose, 'data-action': 'close-permissions' }, t('permission.close')),
    ),
    !field ? el('div', { className: 'sqr-permission-actions' },
      el('span', { role: props.capabilitiesError ? 'alert' : 'status' }, fallback),
      props.capabilitiesError === null ? null
        : el('button', { type: 'button', className: 'sqr-ghost-button', onClick: props.onRetry }, t('members.capabilitiesRetry')))
      : el('div', { className: 'sqr-permission-body' },
        fields && fields.length > 1 ? el('div',{className:'sqr-actions'},
          fields.map(item=>el('button',{type:'button', key:item.name,
            className:'sqr-ghost-button', 'aria-pressed':item===field, disabled,
            onClick:()=>{ setFieldName(item.name); setChoice(null); setError(null) } },item.name))) : null,
        el('div', { className: 'sqr-permission-values' },
          el('div', { 'data-value': 'desired' },
            el('span', { className: 'sqr-field-label' }, t('permission.desired') + ' · v' + state.configRevision),
            el('strong', null, describe(field, state.desired))),
          el('div', { 'data-value': 'effective' },
            el('span', { className: 'sqr-field-label' }, t('permission.effective'),
              state.effectiveRevision === null ? null : ' · v' + state.effectiveRevision),
            el('strong', null, describe(field, state.effective))),
        ),
        state.error ? el('div', { className: 'sqr-form-error', role: 'alert' },
          t(state.applyState === 'rejected' ? 'permission.refusedHint' : 'permission.unknownHint')) : null,
        el('div', { className: 'sqr-permission-actions' },
          h(Field, { label: field.name + ' · ' + t(field.source === 'native' ? 'permission.sourceNative' : 'permission.sourceLocal') },
            el('select', {
              className: 'sqr-input', value: selected && choice ? String(choice.index) : '', disabled,
              onChange: event => {
                setError(null)
                setChoice(event.target.value === '' ? null : { revision: state.configRevision, index: Number(event.target.value) })
              },
            },
            el('option', { value: '' }, t('permission.choose')),
            field.options.map((option, index) => el('option', { key: index, value: String(index) }, optionText(option.value, option.label))))),
          el('button', { type: 'button', className: 'sqr-button', 'data-action': 'save-permissions',
            disabled: disabled || !selected, onClick: () => { void submit('set') } },
          t(saving ? 'permission.saving' : 'permission.save')),
          el('button', { type: 'button', className: 'sqr-ghost-button', 'data-action': 'reset-permissions',
            disabled, onClick: () => { void submit('reset') } }, t(fields && fields.length > 1 ? 'permission.restoreAll' : 'permission.restore')),
        ),
        el('span', { className: 'sqr-hint' }, t('permission.' + field.updateAt)),
        syncing ? el('div', { role: 'status' }, t('permission.syncing'), ' ',
          el('button', { type: 'button', className: 'sqr-ghost-button', onClick: onRefresh }, t('members.capabilitiesRetry'))) : null,
        alert === null ? null : el('div', { className: 'sqr-form-error', role: 'alert' }, alert),
      ),
  )
}
