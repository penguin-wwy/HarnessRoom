/** One per plugin mount. The sidebar can be used before the main panel exists. */
export class RoomNavigation {
  private pending?: string
  private select?: (id: string) => void
  current: string | null = null
  highlight?: (id: string | null) => void
  refresh?: () => void

  open(id: string) {
    this.pending = id
    this.select?.(id)
  }

  takePending() {
    const id = this.pending
    this.pending = undefined
    return id
  }

  connect(select: (id: string) => void) {
    this.select = select
    if (this.pending !== undefined) select(this.pending)
    return () => { this.select = undefined }
  }

  show(id: string | null) {
    this.current = id
    this.highlight?.(id)
  }
}
