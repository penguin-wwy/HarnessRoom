import { warnNative } from './native-diagnostics.js'

interface Workspace {
  sessionIds?: readonly string[]
  attachSession(id: string): Promise<void>
}

interface WorkspaceRegistry {
  resolveByPath?(cwd: string): Promise<Workspace | undefined>
  resolveBySession?(sessionId: string): Workspace | undefined
  findByMainDirectory?(cwd: string): Promise<readonly Workspace[]>
}

interface Host {
  get(name: string): unknown
  logger?: { warn(...args: unknown[]): void }
}

/** DSH stores sidebar membership separately from the session's working directory. */
export async function joinNativeWorkspace(
  ctx: Host, cwd: string, sessionId: string, memberId?: string, logger = ctx.logger,
): Promise<boolean> {
  try {
    const registry = ctx.get('workspaceRegistry') as WorkspaceRegistry | undefined
    if (registry?.resolveBySession?.(sessionId)) return true
    // DSH 0.4 can have multiple workspaces with the same main directory.
    // Only older registries guarantee a unique owner for a path.
    let workspace: Workspace | undefined
    if (registry?.findByMainDirectory) {
      const matches = await registry.findByMainDirectory(cwd)
      if (matches.length !== 1) return false
      workspace = matches[0]
    } else {
      workspace = await registry?.resolveByPath?.(cwd)
    }
    if (!workspace) return false
    if (!workspace.sessionIds?.includes(sessionId)) await workspace.attachSession(sessionId)
    return true
  } catch (error) {
    // A sidebar failure must not invalidate the session or replay a prompt.
    warnNative(logger, memberId, 'workspace-attach', error)
    return false
  }
}
