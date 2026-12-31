/** Stable refusal codes with sentences that are safe to show. A backend sentence never passes. */

const SAFE: Record<string, string> = {
  'invalid-request': 'the request is malformed',
  forbidden: 'this caller may not do that',
  'unknown-room': 'this room does not exist',
  'member-removed': 'the member has left this room',
  'unknown-member': 'no such member in this room',
  'ambiguous-member': 'more than one member matches; use its id',
  'unknown-recipient': 'a recipient is no longer in this room',
  'missing-recipient': 'a segment addresses nobody in this room',
  'missing-address': 'the message addresses no member',
  'invalid-segment': 'a segment is empty or malformed',
  'message-too-long': 'the message exceeds the room limit',
  'invalid-message': 'the message is empty or malformed',
  'ambiguous-all': 'all cannot be combined with member ids',
  'invalid-member': 'the member definition is not valid for this room',
  'fork-not-found': 'no accessible, non-archived conversation matches this ID',
  'fork-workspace': 'use the original working directory for this member',
  'fork-no-turn': 'the source needs a completed turn before it can be forked',
  'fork-provider': 'the source provider is unavailable or changed',
  'fork-permissions': 'the new thread did not confirm the selected permissions',
  'fork-changed': 'the fork point could not be verified. Check the source again',
  'fork-unavailable': 'check the selected backend connection and version',
  'fork-expired': 'check the source conversation again',
  'fork-uncertain': 'check the room and source client for a new branch before trying again',
  'invalid-handle': 'a handle is 1-32 characters of a-z, 0-9, "-" or "_"',
  'invalid-room': 'the room definition is not valid',
  'invalid-workspace': 'supply an absolute working directory',
  'workspace-unavailable': 'the working directory does not exist or is inaccessible',
  'invalid-mode': 'the context mode is not supported',
  'invalid-history-range': 'sinceSeq and limit are out of range',
  'invalid-wait': 'the wait timeout is out of range',
  'unsupported-protocol': 'this room does not speak v2',
  'unsupported-backend': 'this backend is not available in a v2 room',
  'queue-full': 'the member queue is full',
  'delegation-disabled': 'this request allows direct replies only',
  'missing-delegation': 'use /delegate @handle task on its own line with a known recipient',
  'budget-exhausted': 'this reply tree may not trigger more work',
  'stale-execution': 'the execution this call belonged to has ended',
  'stale-page': 'History changed. Refresh the first page.',
  'stale-stream': 'the room has reopened. Refresh before continuing',
  'stale-control': 'the task or member has changed. Review its current state',
  'request-conflict': 'this request ID already names another operation',
  'not-cancellable': 'this task cannot be cancelled',
  'interaction-expired': 'this request is no longer active',
  'interaction-handled': 'this request already has a decision',
  'unsupported-action': 'the action is unavailable for this target',
  'stale-configuration': 'settings have changed. Refresh the room before editing again',
  'invalid-history-policy': 'only full rooms support history limits. Supply positive integer limits or leave both unset',
  'not-retryable': 'this task cannot be retried',
  'unknown-task': 'this task does not exist',
  'input-changed': 'the original input can no longer be reconstructed',
  'member-busy': 'the member is busy',
  'recovery-required': 'the member must recover first',
  'recovery-unconfirmed': 'the interrupted conversation could not be verified',
  'no-interrupted-task': 'the member has no interrupted task',
  'unknown-control': 'this control is not supported',
  'room-closing': 'the room is closing',
  'directory-closed': 'the room directory is closed',
  'duplicate-room': 'a room with this id already exists',
  'duplicate-member': 'a member with this id already exists',
  'storage-failed': 'room storage is unavailable',
  'writer-busy': 'another host is using the room directory. Stop it before reopening this directory',
  'unsupported-sqlite': 'this Node installation lacks required SQLite support. Check the environment before retrying',
  'unsafe-path': 'check ownership, permissions and file types in the room directory',
  'missing-database': 'the selected room database is missing. Restore a verified backup into a new directory',
  'unknown-database': 'this room database needs a compatible host',
  'invalid-record': 'the saved room data failed validation. Check the source before retrying',
  'migration-required': 'this JSON directory requires an explicit offline migration before SQLite can be selected',
  'migration-conflict': 'the selected room store conflicts with the directory. Check the active store',
  'backup-directory': 'restore this backup into a new directory before opening rooms',
  'binding-owner-mismatch': 'the saved binding belongs to another host',
  'invalid-configuration': 'the saved member configuration is invalid; check its directory, transport and model',
  'unsupported-transport': 'this backend does not support the selected transport',
  'invalid-model': 'choose a provider and a matching model ID',
  'unsupported-effort': 'this model has no confirmed support for the selected reasoning effort',
  'model-provider-locked': 'the current Codex session is bound to its provider. Reset the conversation before changing providers',
  'unsupported-permission': 'this backend does not support the selected permission',
  'external-override': 'the shared backend cannot apply per-member launch overrides; remove them',
  'unmatched-profile': 'the saved launch configuration does not match exactly one approved profile; align it with a profile or remove the override',
  'binding-mismatch': 'the saved binding does not match the current identity or configuration; restore it or start a new session',
  'binding-key-required': 'the saved session has no matching identity binding; restore its original identity or start a new session',
}

export function codeOf(cause: unknown): string | undefined {
  const code = (typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined)
  return typeof code === 'string' ? code : undefined
}

/** A refusal for the client: the stable code, plus a sentence that carries no backend detail. */
export function refusal(cause: unknown): { code: string; message: string } {
  const code = codeOf(cause)
  if (code !== undefined && Object.hasOwn(SAFE, code)) return { code, message: SAFE[code]! }
  return { code: 'internal', message: 'the room could not process the request' }
}

/** The HTTP status for one refusal code. */
export function statusOf(code: string): number {
  if (code === 'fork-unavailable') return 503
  if (code === 'fork-not-found') return 404
  if (code.startsWith('fork-')) return 409
  if (code === 'forbidden') return 403
  if (code === 'member-removed' || code === 'unknown-room' || code === 'unknown-member' || code === 'unknown-task') return 404
  if (code === 'internal') return 500
  if (['interaction-expired', 'interaction-handled', 'stale-stream', 'stale-page', 'stale-control', 'request-conflict', 'input-changed', 'not-cancellable', 'no-interrupted-task'].includes(code)) return 409
  if (code === 'queue-full' || code === 'budget-exhausted' || code === 'stale-execution' || code === 'stale-configuration' || code === 'not-retryable'
    || code === 'member-busy' || code === 'recovery-required' || code === 'recovery-unconfirmed' || code === 'room-closing'
    || code === 'unsupported-protocol' || code === 'storage-failed' || code === 'duplicate-room' || code === 'duplicate-member') return 409
  return 400
}
