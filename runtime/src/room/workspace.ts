import { lstatSync, realpathSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Host-private advisory grouping. Each linked worktree has its own .git file. */
export function workspaceKey(cwd: string): string {
  const directory = realpathSync(cwd)
  if (!statSync(directory).isDirectory()) throw new Error('workspace-unavailable')
  for (let cursor = directory; ; cursor = dirname(cursor)) {
    const marker = lstatSync(join(cursor,'.git'), { throwIfNoEntry: false })
    if (marker?.isDirectory() || marker?.isFile()) return cursor
    if (dirname(cursor) === cursor) return directory
  }
}
