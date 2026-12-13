import type { ExecutionRef } from '../contracts/application.js'
import type { RoomEvent, SegmentInput } from '../contracts/room.js'
import type { RoomService } from './service.js'

/** Trusted host port bound to one room. HTTP and tool callers never receive this object. */
export class RoomFeed {
  readonly id: string
  private readonly room: RoomService

  constructor(room: RoomService) {
    this.id = room.id
    this.room = room
  }

  getState() { return this.room.getState(this.id) }
  getHistory(since = 0) { return this.room.getHistory(this.id, since) }
  say(segments: SegmentInput[]) { return this.room.say({ room: this.id, segments }) }
  subscribe(listener: (event: RoomEvent) => void, connection?: (connected: boolean) => void) {
    return this.room.subscribe(this.id, listener, connection)
  }

  parse(text: string) { return this.room.parse(text) }
  rosterFor(memberId: string) { return this.room.rosterFor(memberId) }
  historyFor(memberId: string, since = 0, limit = 50) { return this.room.historyFor(memberId, since, limit) }
  sayAs(memberId: string, segments: SegmentInput[], binding: ExecutionRef) {
    return this.room.sayAs(memberId, segments, binding)
  }
}
