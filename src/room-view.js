/** Host projection for contracts/room-ui/v1.d.ts. Only export UI fields. */
export const UI_VERSION = 1

export function memberView(member) {
  const { id, roomId, name, handle, role, brief, status, lastError, createdAt } = member
  const adapter = {}
  for (const key of ['kind', 'transport', 'model', 'provider', 'preset', 'permission']) {
    if (member.adapter[key] !== undefined) adapter[key] = member.adapter[key]
  }
  return { id, roomId, name, handle, role, brief, status, lastError, createdAt, adapter, modelInfo: member.modelInfo ?? null }
}

export function snapshotView(state) {
  const { rooms, room, members, messages, deliveries } = state
  return { rooms, room, members: members.map(memberView), messages, deliveries }
}
