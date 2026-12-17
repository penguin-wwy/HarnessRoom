import type { RoomCaller } from '../contracts/application.js'
import type { ArchiveQuery, HistoryHost, TimelineQuery } from '../contracts/history.js'
import { StorageConnection } from './transport.js'
import { requireStorage } from './files.js'

export interface Viewer { principal: string; scope?: readonly string[] }

function viewer(caller: RoomCaller, room?: string): Viewer {
  requireStorage(caller?.kind === 'human' && caller.permissions?.includes('read') &&
    caller.permissions.includes('history') && typeof caller.principalId === 'string' && caller.principalId.trim(), 'forbidden')
  requireStorage(!room || !caller.roomIds || caller.roomIds.includes(room), 'forbidden')
  return { principal: caller.principalId, scope: caller.roomIds }
}

/** Separate read-only connection. Does not construct a runtime or reconcile any execution. */
export class HistoryReader {
  private readonly connection = new StorageConnection()
  private readonly ready: Promise<void>

  constructor(directory: string) {
    this.ready = this.connection.request('readOnly', { directory })
    void this.ready.catch(() => {})
  }

  async listArchives(caller: RoomCaller, input: ArchiveQuery) {
    const access = viewer(caller)
    await this.ready
    return this.connection.request('archives',{access,input})
  }
  async getTimeline(caller: RoomCaller, input: TimelineQuery) {
    const access = viewer(caller,input?.room)
    await this.ready
    return this.connection.request('timeline',{access,input})
  }

  async opened() { await this.ready }
  close() { return this.connection.close() }
}

export async function openHistory(directory: string, caller: RoomCaller): Promise<HistoryHost & {close():Promise<void>}> {
  viewer(caller)
  const reader = new HistoryReader(directory)
  try { await reader.opened() }
  catch (error) { await reader.close().catch(() => {}); throw error }
  return {
    listArchives: query => reader.listArchives(caller,query),
    getTimeline: query => reader.getTimeline(caller,query),
    close: () => reader.close(),
  }
}
