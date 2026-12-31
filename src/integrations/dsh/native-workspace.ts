import { warnNative } from './native-diagnostics.js'
import type { Runtime } from './runtime.js'

interface Workspace {
  readonly id: string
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

/** DSH resolves symlinks on the host. Only older registries guarantee one owner per path. */
async function matchingWorkspace(registry: WorkspaceRegistry, cwd: string): Promise<Workspace | undefined> {
  if (registry.findByMainDirectory) {
    const matches = await registry.findByMainDirectory(cwd)
    return matches.length === 1 ? matches[0] : undefined
  }
  return registry.resolveByPath?.(cwd)
}

/** Read the committed room defaults without opening rooms, acquiring agents or attaching sessions. */
export async function workspaceRooms(ctx: Host, rooms: Runtime['rooms']) {
  const registry = ctx.get('workspaceRegistry') as WorkspaceRegistry | undefined
  if (!registry) return []
  const byDirectory = new Map<string, Promise<Workspace | undefined>>()
  const rows = await Promise.all(rooms.list().map(async ({ id, name }) => {
    try {
      const { cwd } = rooms.modelScope(id)
      let match = byDirectory.get(cwd)
      if (!match) {
        match = matchingWorkspace(registry, cwd)
        byDirectory.set(cwd, match)
      }
      const workspace = await match
      if (workspace?.id && rooms.modelScope(id).cwd === cwd) return { id, name, workspaceId: workspace.id }
    } catch {
      // A missing directory or a room closing during lookup must not hide other rooms.
    }
    return undefined
  }))
  return rows.filter(row => row !== undefined)
}

/** DSH stores sidebar membership separately from the session's working directory. */
export async function joinNativeWorkspace(
  ctx: Host, cwd: string, sessionId: string, memberId?: string, logger = ctx.logger,
): Promise<boolean> {
  try {
    const registry = ctx.get('workspaceRegistry') as WorkspaceRegistry | undefined
    if (!registry) return false
    if (registry.resolveBySession?.(sessionId)) return true
    const workspace = await matchingWorkspace(registry, cwd)
    if (!workspace) return false
    if (!workspace.sessionIds?.includes(sessionId)) await workspace.attachSession(sessionId)
    return true
  } catch (error) {
    // A sidebar failure must not invalidate the session or replay a prompt.
    warnNative(logger, memberId, 'workspace-attach', error)
    return false
  }
}
