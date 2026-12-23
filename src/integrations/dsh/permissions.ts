/** Only public permission state and declared options cross the host boundary. */
import type { MemberPermissions } from '../../../contracts/room-ui/v2.js'
import { acceptsValues, listRemoteBackends, permissionState } from '../../../vendor/agent-room-runtime/index.js'

const editable = listRemoteBackends().filter(row => row.permissionFields.some(field => field.updateAt !== null))

/** A command receipt has no adapter. Its values must still belong to one supported route. */
export function permissionView(
  raw: unknown, id: string, adapter?: Record<string, unknown>,
): MemberPermissions | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const { memberId, configRevision, desired, effective, effectiveRevision, applyState, error, mismatch } = raw as Record<string, unknown>
  if (memberId !== id) return undefined
  const parsed = permissionState.safeParse({
    memberId, configRevision, desired, effective, effectiveRevision, applyState, error,
    ...(mismatch !== undefined && { mismatch }),
  })
  if (!parsed.success) return undefined
  const state = parsed.data
  const matches = editable.some(row => {
    if (adapter && (row.kind !== adapter.kind || row.transport !== adapter.transport)) return false
    if (state.mismatch && row.transport !== 'app-server') return false
    return acceptsValues(row.permissionFields, state.desired)
      && (state.effective === null || acceptsValues(row.permissionFields, state.effective))
  })
  return matches ? state : undefined
}
