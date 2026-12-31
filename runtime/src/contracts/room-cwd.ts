import { isAbsolute } from 'node:path'
import { z } from 'zod'

/** Compare against the stored spelling, even if the old directory no longer exists. */
export const roomCwdUpdate = z.strictObject({
  room: z.string().min(1).max(256),
  expectedCwd: z.string().min(1).max(4096),
  cwd: z.string().trim().min(1).max(4096).refine(value => isAbsolute(value) && !value.includes('\0')),
})
export type RoomCwdUpdate = z.infer<typeof roomCwdUpdate>
