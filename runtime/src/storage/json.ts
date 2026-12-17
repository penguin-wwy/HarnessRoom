import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import type { RoomRecord, RoomStore } from '../contracts/storage.js'
import { validateRecord } from './records.js'
import { guard } from './guard.js'

const envelope = z.strictObject({ version: z.literal(2), rooms: z.array(z.unknown()) })

/** A single host owns this file. */
export class JsonRoomStore implements RoomStore {
  readonly file: string
  private readonly records = new Map<string, RoomRecord>()
  private closed = false
  private readonly release: () => void

  constructor(directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    this.file = join(directory, 'runtime-v2.json')
    this.release = guard(directory, 'json')
    try { this.read() } catch (error) {
      this.release()
      throw error
    }
  }

  private read() {
    let bytes: string
    try {
      bytes = readFileSync(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw new Error('Room store unavailable')
    }
    try {
      for (const item of envelope.parse(JSON.parse(bytes)).rooms) {
        const record = validateRecord(item)
        if (this.records.has(record.room.id)) throw new Error('Duplicate room')
        this.records.set(record.room.id, record)
      }
    } catch {
      throw new Error('Invalid room store')
    }
  }

  load(): RoomRecord[] {
    if (this.closed) throw new Error('Room store closed')
    return structuredClone([...this.records.values()])
  }

  save(record: RoomRecord): void {
    if (this.closed) throw new Error('Room store closed')
    const data = validateRecord(record)
    const rooms = [...this.records.values()].filter(r => r.room.id !== data.room.id)
    rooms.push(data)
    const temp = this.file + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(temp, JSON.stringify({ version: 2, rooms }), { mode: 0o600, flag: 'wx' })
      renameSync(temp, this.file)
    } catch {
      try { unlinkSync(temp) } catch { /* Nothing to roll back. */ }
      throw new Error('Room store write failed')
    }
    this.records.set(data.room.id, data)
  }

  close(): void {
    if (!this.closed) this.release()
    this.closed = true
    this.records.clear()
  }
}
