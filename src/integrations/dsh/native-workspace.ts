import { warnNative } from './native-diagnostics.js'

interface WorkspaceRegistry {
  resolveByPath?(cwd: string): Promise<{
    sessionIds?: readonly string[]
    attachSession(id: string): Promise<void>
  } | undefined>
}

interface Host {
  get(name: string): unknown
  logger?: { warn(...args: unknown[]): void }
}

/** DSH stores sidebar membership separately from the session's working directory.
 * Let the host resolve canonical paths and validate the persisted session header. */
export async function joinNativeWorkspace(
  ctx: Host, cwd: string, sessionId: string, memberId?: string, logger = ctx.logger,
): Promise<boolean> {
  try {
    const registry = ctx.get('workspaceRegistry') as WorkspaceRegistry | undefined
    const workspace = await registry?.resolveByPath?.(cwd)
    if (!workspace) return false
    if (!workspace.sessionIds?.includes(sessionId)) await workspace.attachSession(sessionId)
    return true
  } catch (error) {
    // A sidebar failure must not invalidate the session or replay a prompt.
    warnNative(logger, memberId, 'workspace-attach', error)
    return false
  }
}
