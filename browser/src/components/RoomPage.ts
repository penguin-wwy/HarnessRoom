/** The room page. It owns the selected room and its data sources; every child takes props. */
import { createRequestId } from '../request-id.js'
import { el, Fragment, h, hooks, type ReactElement } from '../react.js'
import { t, useLocaleUpdates } from '../locale.js'
import type { RoomTools, ToolFailure, ToolScope } from '../host/right-sidebar.js'
import type { FileLinks } from '../host/room-files.js'
import type { RoomNavigation } from '../state/roomNavigation.js'
import { useRoomFeed } from '../state/useRoomFeed.js'
import {
  errorCode, errorText, permitted, TASK_ACTIONS,
  type Backend, type ContextMode, type DirectoryCapabilities, type CreateRoomInput, type FeedDelivery, type Member, type PanelSources,
  type RoomRef, type SegmentInput,
} from '../types.js'
import { Banner, SidebarIcon } from './primitives.js'
import { Environment } from './Environment.js'
import { HistoryPolicyEditor, historySummary } from './HistoryPolicy.js'
import { WorkingDirectoryEditor } from './WorkingDirectory.js'
import { RoomSidebar, useRoomSidebar } from './RoomSidebar.js'
import { HistoryPanel, type HistorySelection } from './HistoryPanel.js'
import { QueueReview } from './QueueReview.js'
import { ModelPanel } from './ModelPicker.js'
import { MemberBar } from './MemberBar.js'
import { PermissionPanel } from './PermissionPanel.js'
import {
  EMPTY_FORM, ensureSelection, forkKind, memberErrorKey, MemberForm, selectedRoute, toMemberInput, validateMember,
  type MemberFormState,
} from './MemberForm.js'
import { MessageList, type PendingTask } from './MessageList.js'
import { OrchestrationPanel, type PlanPanelTab } from './OrchestrationPanel.js'
import { SegmentEditor, type SegmentEditorHandle } from '../composer/SegmentEditor.js'
import type { EditorToken } from '../composer/tokens.js'
import { CSS } from '../styles.js'

interface Draft {
  tokens: EditorToken[]
  singleRound: boolean
  clearSignal: number
}

const emptyDraft: Draft = { tokens: [], singleRound: false, clearSignal: 0 }

/** Keep host messages verbatim and resolve plugin notices in the current language. */
function useNotice() {
  const [notice, setNotice] = hooks.useState<string | { key: string } | null>(null)
  return [notice && typeof notice === 'object' ? t(notice.key) : notice, setNotice] as const
}

export interface RoomPageProps {
  sources: PanelSources
  navigation?: RoomNavigation
  tools?: RoomTools
}

export function RoomPage({ sources: resolved, navigation, tools }: RoomPageProps): ReactElement {
  useLocaleUpdates()
  const { useCallback, useEffect, useMemo, useRef, useState } = hooks
  const sidebar = useRoomSidebar()
  const sidebarOpener = sidebar.collapsed ? sidebar.toggle : null
  const [reading, setReading] = useState<HistorySelection|null>(null)
  const [planTab, setPlanTab] = useState<PlanPanelTab>(null)
  const [models, setModels] = useState<{ list: boolean; update: boolean } | undefined>()
  const [modelMember, setModelMember] = useState<string | null>(null)
  const [canCheck, setCanCheck] = useState(false)
  const [hasLimits, setHasLimits] = useState(false)
  const [hasRoomCwd, setHasRoomCwd] = useState(false)
  const [editingCwd, setEditingCwd] = useState(false)
  const [forkSupport, setForkSupport] = useState<DirectoryCapabilities['memberFork']>()
  const [savingMember, setSavingMember] = useState(false)
  const memberRequest = useRef<number | null>(null)
  const [editingLimits, setEditingLimits] = useState(false)
  const [canRead, setCanRead] = useState(false)
  const [rooms, setRooms] = useState<RoomRef[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useNotice()
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM)
  const [formError, setFormError] = useNotice()
  const [backends, setBackends] = useState<readonly Backend[] | null>(null)
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(false)
  const [capabilitiesError, setCapabilitiesError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [pendingTasks, setPendingTasks] = useState<Record<string, PendingTask>>({})
  const [pendingMembers, setPendingMembers] = useState<Record<string, 'recover' | 'reset'>>({})
  const editor = useRef<SegmentEditorHandle | null>(null)
  const sending = useRef(false)
  const sendIds = useRef(new Map<string,{ value:string; requestId:string }>())
  const directoryRequest = useRef(0)
  const capabilityRequest = useRef(0)
  const inFlight = useRef(new Map<string, string>())

  const selected = rooms.find(room => room.id === selectedId) ?? null
  const feed = useRoomFeed(resolved, reading ? null : selected)
  // An action is offered only when the host declares it and allows it for this user.
  const { streamId, allowed } = feed.state
  const actions = useMemo(() => TASK_ACTIONS.filter(action => feed.synchronized && streamId &&
    allowed?.includes(action) && permitted(resolved.controls, action)), [allowed, feed.synchronized, resolved, streamId])
  useEffect(() => {
    setPendingMembers({})
    setPendingTasks({})
    const current = inFlight.current
    return () => current.clear()
  }, [selectedId, streamId])
  const admin = resolved.admin
  const updatePermissions = admin?.setPermissions?.bind(admin)
  const watchModels = useMemo(() => admin?.onModelsChanged?.bind(admin), [admin])
  const loadModels = useMemo(() => models?.list ? admin?.listModels?.bind(admin) : undefined, [admin, models?.list])
  const updateModel = models?.update && feed.synchronized ? admin?.setModel?.bind(admin) : undefined
  const modelTarget = feed.state.members.find(m => m.id === modelMember && m.roomId === selectedId)
  const canManage = admin !== undefined
  const saveLimits = hasLimits ? admin?.setHistoryPolicy?.bind(admin) : undefined
  const saveCwd = hasRoomCwd ? admin?.setRoomCwd?.bind(admin) : undefined
  const state = feed.state
  const room = state.roomId === selectedId ? state.room : null
  const toolScope = useMemo<ToolScope | undefined>(() => {
    if (reading) return reading.kind === 'room' && !reading.archived && reading.cwd
      ? { id: reading.room, cwd: reading.cwd, history: true } : undefined
    return room?.cwd ? { id: room.id, cwd: room.cwd } : undefined
  }, [reading, room?.id, room?.cwd])
  hooks.useLayoutEffect(() => { tools?.sync(toolScope) }, [tools, toolScope])
  const failTools = useCallback((reason: ToolFailure) => {
    setError({ key: reason === 'timeout' ? 'rooms.toolsTimeout' : reason === 'preview' ? 'rooms.previewFailed' : 'rooms.toolsFailed' })
  }, [setError])
  const files = useMemo<FileLinks | undefined>(() => {
    if (!tools?.canPreview || !toolScope || (!toolScope.history && !feed.synchronized)) return
    return { cwd: toolScope.cwd, open: file => { void tools.open(toolScope, failTools, file) } }
  }, [tools, toolScope, feed.synchronized, failTools])
  const orchestration = admin?.orchestrate && admin.askCoordinator && streamId ? state.orchestration : undefined
  const editingMember = state.members.find(member => member.id === editing && member.roomId === selectedId)
  const draft = (selectedId === null ? undefined : drafts[selectedId]) ?? emptyDraft

  const refreshDirectory = useCallback(async (prefer?: string): Promise<void> => {
    const request = ++directoryRequest.current
    const list = await resolved.directory.list()
    if (request !== directoryRequest.current) return
    // Resolve a workspace click before the first feed is opened, including clicks during loading.
    const target = navigation?.takePending() ?? prefer
    if (target && !list.some(room => room.id === target)) navigation?.refresh?.()
    setRooms(list)
    const features = resolved.directory.capabilities?.()
    setCanCheck(features?.diagnostics === true)
    setHasLimits(features?.historyPolicy === true)
    setHasRoomCwd(features?.roomCwd === true)
    setForkSupport(features?.memberFork)
    setModels(features?.models)
    const history = features?.history
    const available = !!(resolved.history && history?.archives && history.timeline)
    setCanRead(available)
    if (!available || target) setReading(null)
    setSelectedId(current => {
      const wanted = target ?? current
      if (wanted !== null && list.some(room => room.id === wanted)) return wanted
      return target ? null : list[0]?.id ?? null
    })
    setLoading(false)
  }, [resolved, navigation])

  useEffect(() => {
    refreshDirectory().catch((cause: unknown) => {
      setLoading(false)
      const code = errorCode(cause)
      if (code && ['writer-busy', 'unsupported-sqlite', 'missing-database'].includes(code)) {
        setError({ key: 'startup.' + code })
      } else if (code && ['storage-failed', 'invalid-record', 'unknown-database', 'unsafe-path', 'migration-conflict'].includes(code)) {
        setError({ key: 'startup.invalid-store' })
      } else setError(errorText(cause))
    })
    return () => { directoryRequest.current++ }
  }, [refreshDirectory])

  useEffect(() => {
    if (feed.error !== null) setError(feed.error)
  }, [feed.error])

  // The member form and its capability query belong to one selected room.
  useEffect(() => {
    capabilityRequest.current += 1
    setAdding(false)
    setEditing(null)
    setEditingLimits(false)
    setEditingCwd(false)
    setModelMember(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setBackends(null)
    setCapabilitiesError(null)
    setCapabilitiesLoading(false)
  }, [selectedId])

  // A confirmation or fork preview made in another workspace is no longer valid.
  const previousRoom = useRef(room)
  useEffect(() => {
    const previous = previousRoom.current
    previousRoom.current = room
    if (!room || previous?.id !== room.id || previous.cwd === room.cwd || !adding || form.cwd.trim()) return
    setForm(current => ({ ...current, confirmedFullAccess: false,
      ...(current.fork && { fork: { sourceId: current.fork.sourceId }, provider: '', model: '', reasoningEffort: '' }) }))
    setFormError({ key: 'rooms.cwdReview' })
  }, [room, adding, form.cwd])

  useEffect(() => { setPlanTab(null) }, [selectedId, streamId])

  // A requested action stays marked until the host reflects a change for that task.
  useEffect(() => {
    setPendingTasks(current => {
      let changed = false
      const next: Record<string, PendingTask> = {}
      for (const [taskId, mark] of Object.entries(current)) {
        const delivery = state.deliveries.find(entry => entry.id === taskId)
        const executionId = delivery?.executionId ?? null
        if (delivery !== undefined && delivery.state === mark.state && executionId === mark.executionId && delivery.control?.revision === mark.revision) next[taskId] = mark
        else changed = true
      }
      return changed ? next : current
    })
  }, [state.deliveries])

  const fail = (cause: unknown): void => setError(errorCode(cause) === 'recovery-required'
    ? { key: 'action.verifyFirst' } : errorText(cause))

  const loadCapabilities = useCallback(async (roomId: string): Promise<void> => {
    const request = ++capabilityRequest.current
    setBackends(null)
    setCapabilitiesError(null)
    setCapabilitiesLoading(true)
    try {
      if (admin === undefined || typeof admin.listBackends !== 'function') {
        throw Object.assign(new Error('backend capabilities are unavailable'), { code: 'internal' })
      }
      const result = await admin.listBackends({ room: roomId })
      if (request !== capabilityRequest.current) return
      setBackends(result.backends)
      setForm(current => ensureSelection(current, result.backends))
    } catch (cause) {
      if (request !== capabilityRequest.current) return
      setCapabilitiesError(errorText(cause))
    } finally {
      if (request === capabilityRequest.current) setCapabilitiesLoading(false)
    }
  }, [admin])

  const closeForm = useCallback((): void => {
    capabilityRequest.current += 1
    setPlanTab(null)
    setAdding(false)
    setEditing(null)
    setEditingLimits(false)
    setEditingCwd(false)
    setModelMember(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setBackends(null)
    setCapabilitiesError(null)
    setCapabilitiesLoading(false)
  }, [])

  const openForm = (): void => {
    setPlanTab(null)
    if (adding) {
      closeForm()
      return
    }
    if (selected === null) return
    setEditing(null)
    setEditingLimits(false)
    setEditingCwd(false)
    setModelMember(null)
    setForm(EMPTY_FORM)
    setSavingMember(false)
    setFormError(null)
    setAdding(true)
    void loadCapabilities(selected.id)
  }

  const openModel = (member: Member): void => {
    if (!loadModels || !updateModel || selected?.id !== member.roomId) return
    closeForm()
    if (modelMember !== member.id) setModelMember(member.id)
  }

  const openPermissions = (member: Member): void => {
    if (selected?.id !== member.roomId || !member.permissions) return
    closeForm()
    if (editing === member.id) return
    setEditing(member.id)
    void loadCapabilities(member.roomId)
  }

  const createRoom = async (input: CreateRoomInput): Promise<boolean> => {
    if (!admin) return false
    try {
      const { room } = await admin.createRoom(input)
      await refreshDirectory(room.id).catch(fail)
      return true
    } catch (cause) {
      fail(cause)
      return false
    }
  }

  const removeRoom = (): void => {
    if (selected === null) return
    setConfirmRemove(false)
    admin?.archiveRoom({ room: selected.id }).then(() => refreshDirectory()).catch(fail)
  }

  const changeMode = (contextMode: ContextMode): void => {
    if (selected === null || admin?.setContextMode === undefined) return
    admin.setContextMode({ room: selected.id, contextMode }).then(() => feed.reload()).catch(fail)
  }

  const forkBackend = forkKind(form)
  const canFork = !!admin?.previewMemberFork && !!admin.addForkedMember && !!forkBackend && !!forkSupport?.[forkBackend]
  const checkFork = async (): Promise<void> => {
    if (!canFork || !selected || !admin?.previewMemberFork || !form.fork || form.fork.checking) return
    const sourceId = form.fork.sourceId.trim()
    const native = form.kind === 'dsh'
    const invalidId = native ? 'fork.invalidSession' : form.kind === 'agy' ? 'fork.invalidAgy' : 'fork.invalid'
    const format = native ? /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,255}$/ : /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
    if (!format.test(sourceId)) {
      setFormError({ key: invalidId })
      return
    }
    const pending = { sourceId, checking: true }
    setFormError(null)
    setForm({ ...form, fork: pending, provider: '', model: '', reasoningEffort: '' })
    try {
      const common = { room: selected.id, ...(form.cwd.trim() && { cwd: form.cwd.trim() }) }
      const { preview } = await admin.previewMemberFork(native
        ? { ...common, kind: 'dsh', sessionId: sourceId }
        : form.kind === 'agy' ? { ...common, kind: 'agy', transport: 'acp', sessionId: sourceId }
        : { ...common, kind: 'codex', transport: 'app-server', threadId: sourceId })
      // Editing the ID, directory, route or selected room invalidates this particular read.
      setForm(current => current.fork !== pending ? current : { ...current, provider: current.kind === 'agy' ? '' : preview.provider,
        fork: { sourceId, preview } })
    } catch (cause) {
      const errorKey = errorCode(cause) === 'invalid-request' ? invalidId : memberErrorKey(cause) ?? 'fork.fork-unavailable'
      setForm(current => current.fork !== pending ? current : { ...current, fork: { sourceId, errorKey } })
    }
  }

  const addMember = async (): Promise<void> => {
    if (selected === null || admin === undefined || backends === null) return
    if (selectedRoute(form, backends) === undefined) {
      setFormError({ key: 'members.error.backend' })
      return
    }
    const invalid = validateMember(form, state.members)
    if (invalid !== null) {
      setFormError({ key: invalid })
      return
    }
    const request = capabilityRequest.current
    if (memberRequest.current === request) return
    memberRequest.current = request
    setSavingMember(true)
    try {
      const input = toMemberInput(form, selected.id)
      if (form.fork) {
        if (!canFork || !admin.addForkedMember || !form.fork.preview || !form.fork.confirmed ||
            forkKind(input) !== forkBackend) {
          setFormError({ key: 'fork.fork-expired' })
          return
        }
        const fork = {
          previewId: form.fork.preview.previewId, history: form.fork.includeEarlier ? 'room' : 'since-join', confirmed: true,
        } as const
        await admin.addForkedMember(input.kind === 'dsh'
          ? { ...input, preset: undefined, fork }
          : input.kind === 'agy' ? { ...input, kind: 'agy', transport: 'acp', provider: undefined, fork }
          : { ...input, kind: 'codex', transport: 'app-server', fork })
      } else await admin.addMember(saveCwd && room && !input.cwd ? { ...input, expectedCwd: room.cwd } : input)
      if (request === capabilityRequest.current) closeForm()
      feed.reload()
    } catch (cause) {
      if (request !== capabilityRequest.current) return
      if (!form.fork && errorCode(cause) === 'stale-configuration') {
        setForm(current => ({ ...current, confirmedFullAccess: false }))
        setFormError({ key: 'rooms.cwdReview' })
        feed.reload()
        return
      }
      if (form.fork) {
        setForm({ ...form, fork: { sourceId: form.fork.sourceId }, model: '', provider: '', reasoningEffort: '' })
        feed.reload()
      }
      const key = memberErrorKey(cause) ?? (form.fork ? 'fork.fork-uncertain' : undefined)
      setFormError(key ? { key } : errorText(cause))
    } finally {
      if (memberRequest.current === request) memberRequest.current = null
      if (request === capabilityRequest.current) setSavingMember(false)
    }
  }

  const removeMember = (member: Member): void => {
    if (selected === null) return
    admin?.removeMember({ room: selected.id, member: member.id }).then(() => feed.reload()).catch(fail)
  }

  const updateDraft = (change: Partial<Pick<Draft, 'tokens' | 'singleRound'>>): void => {
    if (selectedId !== null) setDrafts(current => ({ ...current,
      [selectedId]: { ...(current[selectedId] ?? emptyDraft), ...change },
    }))
  }

  const send = async (segments: SegmentInput[], question?: string): Promise<void> => {
    if (selected === null || sending.current) return
    if (question && (!admin?.askCoordinator || !orchestration?.enabled)) return
    const room = selected.id
    const { singleRound } = draft
    let requestId: string | undefined
    const clear = () => {
      sendIds.current.delete(room)
      // A receipt may arrive after switching rooms or editing a newer draft.
      setDrafts(current => {
        const latest = current[room]
        if (!latest || latest.singleRound !== singleRound || JSON.stringify(latest.tokens) !== JSON.stringify(draft.tokens)) return current
        return { ...current, [room]: { ...emptyDraft, clearSignal: latest.clearSignal + 1 } }
      })
    }
    sending.current = true
    setBusy(true)
    try {
      if (state.sendReceipts && resolved.stream.getSendReceipt) {
        const value = JSON.stringify([segments, singleRound, question])
        const previous = sendIds.current.get(room)
        requestId = previous?.value === value ? previous.requestId : createRequestId()
        sendIds.current.set(room, { value, requestId })
      }
      const reply = question && admin?.askCoordinator
        ? await admin.askCoordinator({ room, text: question, requestId: requestId ?? createRequestId(), singleRound })
        : await resolved.stream.say({
          room, segments, ...(singleRound && { singleRound }),
          ...(requestId && { requestId })
        })
      if (requestId && reply.requestId !== requestId) throw new Error('Missing message receipt')
      clear()
    } catch (cause) {
      if (requestId && resolved.stream.getSendReceipt && !errorCode(cause)) {
        const receipt = await resolved.stream.getSendReceipt({ room, requestId }).catch(() => undefined)
        if (receipt?.known && receipt.requestId === requestId) {
          clear()
          return
        }
      }
      // With an uncertain result keep the ID for an explicit retry of this exact draft.
      setError(errorText(cause))
    } finally {
      sending.current = false
      setBusy(false)
      feed.reload()
    }
  }

  const controlError = (cause: unknown): void => {
    const code = errorCode(cause)
    if (code && ['stale-control', 'stale-execution', 'stale-stream', 'request-conflict'].includes(code)) {
      setError({ key: 'action.changed' })
    } else if (code === 'forbidden' || code === 'unauthenticated') setError({ key: 'action.denied' })
    else if (code === 'recovery-unconfirmed') setError({ key: 'action.unconfirmed' })
    else fail(cause)
  }

  const taskAction = async (delivery: FeedDelivery, action: 'cancel' | 'retry'): Promise<void> => {
    const method = resolved.controls?.[action]
    const target = delivery.control
    const key = 'task:' + delivery.id
    if (!streamId || selected?.id !== delivery.roomId || !method || !actions.includes(action) ||
        !target?.allowedActions.includes(action) || inFlight.current.has(key)) return
    const requestId = createRequestId()
    inFlight.current.set(key, requestId)
    setPendingTasks(current => ({ ...current, [delivery.id]: { requestId, revision: target.revision,
      action, state: delivery.state, executionId: delivery.executionId } }))
    try {
      await method.call(resolved.controls, { room: delivery.roomId, streamId, requestId, taskId: delivery.id,
        executionId: delivery.executionId, expectedRevision: target.revision })
    } catch (cause) {
      if (inFlight.current.get(key) !== requestId) return
      controlError(cause)
      setPendingTasks(current => {
        if (current[delivery.id]?.requestId !== requestId) return current
        const next = { ...current }
        delete next[delivery.id]
        return next
      })
    } finally {
      if (inFlight.current.get(key) === requestId) {
        inFlight.current.delete(key)
        feed.reload()
      }
    }
  }

  const memberAction = async (member: Member, action: 'recover' | 'reset'): Promise<void> => {
    const method = resolved.controls?.[action]
    const target = member.control
    const key = 'member:' + member.id
    if (!streamId || selected?.id !== member.roomId || !method || !actions.includes(action) ||
        !target?.allowedActions.includes(action) || inFlight.current.has(key)) return
    const requestId = createRequestId()
    inFlight.current.set(key, requestId)
    setPendingMembers(current => ({ ...current, [member.id]: action }))
    try {
      await method.call(resolved.controls, { room: member.roomId, streamId, requestId, memberId: member.id,
        interruptedTaskId: target.interruptedTaskId, expectedRevision: target.revision })
    } catch (cause) {
      if (inFlight.current.get(key) === requestId) controlError(cause)
    } finally {
      if (inFlight.current.get(key) === requestId) {
        inFlight.current.delete(key)
        setPendingMembers(current => {
          const next = { ...current }
          delete next[member.id]
          return next
        })
        feed.reload()
      }
    }
  }

  const pick = (member: Member): void => {
    editor.current?.insertMember(member)
  }

  const navigate = (target: HistorySelection | null) => {
    closeForm()
    setError(null)
    setConfirmRemove(false)
    setReading(target)
  }

  const select = useCallback((id: string): void => {
    // A later click supersedes a workspace selection still waiting for the directory.
    navigation?.takePending()
    setReading(null)
    closeForm()
    setConfirmRemove(false)
    setSelectedId(id)
  }, [closeForm, navigation])

  useEffect(() => {
    if (loading || !navigation) return
    return navigation.connect(id => {
      setError(null)
      if (rooms.some(room => room.id === id)) select(id)
      else {
        // Another window may have created or archived the requested room.
        void refreshDirectory().catch(cause => setError(errorText(cause)))
      }
    })
  }, [loading, navigation, rooms, select, refreshDirectory])

  useEffect(() => {
    navigation?.show(reading ? null : selectedId)
    return () => navigation?.show(null)
  }, [navigation, reading, selectedId])

  const denied = (key: string) => {
    directoryRequest.current++
    setRooms([])
    setSelectedId(null)
    setReading(null)
    setCanRead(false)
    setCanCheck(false)
    setHasLimits(false)
    setEditingLimits(false)
    setHasRoomCwd(false)
    setEditingCwd(false)
    setModels(undefined)
    setModelMember(null)
    setError({ key })
  }

  const pending = loading || feed.loading || (selectedId !== null && state.roomId !== selectedId)

  return el('div', { className: 'sqr-root' },
    el('style', null, CSS),
    h(RoomSidebar, {
      sidebar, rooms, selected: reading ? null : selectedId, canCreate: canManage, canLimitHistory: hasLimits,
      onSelect: select, onCreate: createRoom,
      environment: canCheck && resolved.checkEnvironment ? h(Environment, {
        check: resolved.checkEnvironment,
        denied: () => denied('action.denied'),
      }) : undefined,
      readingArchives:reading?.kind==='archives'||reading?.kind==='room'&&reading.archived,
      onArchives:canRead?()=>navigate({kind:'archives'}):undefined }),
    el('main', { className: 'sqr-main' },
      error !== null ? h(Banner, { message: error, onDismiss: () => setError(null) }) : null,
      reading && resolved.history && canRead
        ? h(HistoryPanel, {
          key: reading.kind === 'archives' ? 'archives' : reading.room,
          host: resolved.history, selection: reading, navigate, sidebarOpener, files,
          denied: () => denied('history.denied') })
        : pending || room === null
          ? h(Fragment, null, sidebarOpener, el('div', { className: 'sqr-center' }, t(pending ? 'loading' : 'noRoom')))
          : h(Fragment, null,
            el('header', { className: 'sqr-header' },
              sidebarOpener,
              el('div', { className: 'sqr-header-title' },
                h('h1', { className: 'sqr-title' }, room.name),
                room.cwd ? el('span', { className: 'sqr-room-cwd', title: room.cwd },
                  t('rooms.cwd'), el('span', { dir: 'rtl' }, el('bdi', { dir: 'ltr' }, room.cwd)),
                  saveCwd ? el('button', { type: 'button', className: 'sqr-cwd-trigger', 'data-action': 'edit-room-cwd',
                    'aria-label': t('rooms.editCwd'), title: t('rooms.editCwd'), 'aria-expanded': editingCwd,
                    disabled: !feed.synchronized, onClick: () => { closeForm(); setEditingCwd(!editingCwd) },
                  }, t('rooms.edit')) : null)
                  : el('span', { className: 'sqr-subtitle' }, t('page.subtitle')),
                admin?.setContextMode !== undefined
                  ? el('label', { className: 'sqr-field sqr-mode' },
                    el('span', { className: 'sqr-field-label' }, t('rooms.contextMode')),
                    el('select', {
                      className: 'sqr-input',
                      value: room.contextMode,
                      onChange: event => changeMode(event.target.value as ContextMode),
                    },
                    (['full', 'group', 'direct'] as const).map(mode => el('option', { key: mode, value: mode }, t(`context.${mode}`))),
                    ))
                  : el('span', { className: 'sqr-badge' }, t(`context.${room.contextMode}`)),
                room.contextMode === 'full' && saveLimits && room.historyPolicy && room.historyRevision !== undefined
                  ? el('button', { type: 'button', className: 'sqr-limit-summary', 'data-action': 'edit-history-policy',
                    'aria-expanded': editingLimits, disabled: !feed.synchronized,
                    onClick: () => { closeForm(); setEditingLimits(!editingLimits) },
                  }, historySummary(room.historyPolicy), el('span', { 'aria-hidden': true }, editingLimits ? ' ▴' : ' ▾'))
                  : null,
              ),
              canManage || canRead
                ? el('div', { className: 'sqr-header-actions' },
                    orchestration ? el('button', {
                      type: 'button', className: 'sqr-ghost-button sqr-plan-trigger', 'data-action': 'toggle-plans',
                      'aria-expanded': planTab !== null,
                      onClick: () => { closeForm(); setPlanTab(planTab ? null : orchestration.enabled ? 'plans' : 'settings') },
                    }, el('svg', {
                      viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, stroke: 'currentColor',
                      strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round'
                    },
                      el('rect', { x: 1.5, y: 1.5, width: 4, height: 4, rx: 1 }),
                      el('path', { d: 'M3.5 6v5a1 1 0 0 0 1 1h5M6 3.5h6' }),
                      el('rect', { x: 10, y: 10, width: 4.5, height: 4, rx: 1 })),
                      t(orchestration.enabled ? 'coord.plans' : 'coord.setup')) : null,
                  canManage ? el('button', {
                    type: 'button',
                    className: 'sqr-ghost-button',
                    onClick: openForm,
                  }, `＋ ${t('members.add')}`) : null,
                  canRead ? el('button',{type:'button',className:'sqr-ghost-button','data-action':'room-history',
                    onClick:()=>navigate({kind:'room',room:room.id,name:room.name,cwd:room.cwd,archived:false})},t('history.title')) : null,
                  canManage && confirmRemove
                    ? el('span', { className: 'sqr-confirm' },
                      el('span', null, t('rooms.confirmArchive')),
                      el('button', {
                        type: 'button',
                        className: 'sqr-action',
                        'data-action': 'confirm-remove-room',
                        onClick: removeRoom,
                      }, t('action.confirm')),
                      el('button', {
                        type: 'button',
                        className: 'sqr-action',
                        'data-action': 'cancel-remove-room',
                        onClick: () => setConfirmRemove(false),
                      }, t('action.cancel')))
                    : canManage ? el('button', {
                      type: 'button',
                      className: 'sqr-ghost-button',
                      onClick: () => setConfirmRemove(true),
                    }, t('rooms.archive')) : null,
                )
                : null,
              tools && room.cwd ? h(OpenTools, { tools, room, disabled: !feed.synchronized, fail: failTools }) : null,
            ),
            editingCwd && saveCwd ? h(WorkingDirectoryEditor, {
              key: ['cwd', room.id, streamId].join('/'), room: room.id, cwd: room.cwd,
              save: saveCwd, online: feed.synchronized, close: closeForm, reload: feed.reload,
            }) : null,
            editingLimits && feed.synchronized && saveLimits && room.contextMode === 'full' &&
              room.historyPolicy && room.historyRevision !== undefined ? h(HistoryPolicyEditor, {
                key: ['history-policy', room.id, streamId].join('/'), room: room.id, policy: room.historyPolicy, revision: room.historyRevision,
                save: saveLimits, close: closeForm, reload: feed.reload,
              }) : null,
            h(MemberBar, {
              key: 'members-' + (streamId ?? room.id),
              members: state.members,
              canRemove: canManage,
              editing,
              onPermissions: updatePermissions ? openPermissions : undefined,
              modelMember,
              onModel: loadModels && updateModel ? openModel : undefined,
              onPick: pick,
              onRemove: removeMember,
              actions,
              pending: pendingMembers,
              onRecover: member => memberAction(member, 'recover'),
              onReset: member => memberAction(member, 'reset'),
            }),
            feed.synchronized && state.continueQueue && resolved.continueQueue && streamId
              ? state.members.filter(m=>m.control?.recovery).map(member=>h(QueueReview,{
                key:[streamId,member.id,member.control!.revision].join('/'),member,state,
                submit:resolved.continueQueue!,reload:feed.reload,fail:controlError,
              })) : null,
            modelTarget?.modelSettings && loadModels && updateModel ? h(ModelPanel, {
              key: [streamId, modelTarget.id].join('/'), member: modelTarget, settings: modelTarget.modelSettings,
              load: loadModels, watch: watchModels, save: updateModel, close: closeForm, reload: feed.reload,
            }) : null,
            editingMember?.permissions && updatePermissions
              ? h(PermissionPanel, {
                key: editingMember.id, member: editingMember, state: editingMember.permissions,
                backends, capabilitiesError, onClose: closeForm,
                onRetry: () => { void loadCapabilities(room.id) },
                onRefresh: feed.reload, onUpdate: updatePermissions,
              })
              : null,
            adding && canManage
              ? h(MemberForm, {
                form,
                backends,
                capabilitiesLoading,
                capabilitiesError,
                roomCwd: room.cwd, roomId: room.id, loadModels, watchModels,
                onCheckFork: canFork ? checkFork : undefined, fullRoom: room.contextMode === 'full', saving: savingMember,
                error: formError,
                onChange: next => { setFormError(null); setForm(next) },
                onSubmit: addMember,
                onCancel: closeForm,
                onReload: selected === null ? undefined : () => { void loadCapabilities(selected.id) },
              })
              : null,
            state.connected ? null : el('div', { className: 'sqr-offline' }, t('connection.offline')),
            orchestration && admin && streamId ? h(OrchestrationPanel, {
              key: ['orchestration', room.id, streamId].join('/'), room: room.id, streamId, state, view: orchestration, admin, loadModels, watchModels,
              online: feed.synchronized, tab: planTab, select: tab => { closeForm(); setPlanTab(tab) }, reload: feed.reload,
            }) : null,
            h(MessageList, {
              files,
              key: ['messages', room.id, streamId].join('/'),
              monitor: { streamId, history:canRead?(taskId:string)=>navigate({kind:'room',room:room.id,name:room.name,cwd:room.cwd,archived:false,taskId}):undefined,
                serverTime: state.serverTime, online: feed.synchronized,
                respond: feed.synchronized && allowed?.includes('respond') ? resolved.respond : undefined,
                reload: feed.reload,
                inspect: feed.synchronized && allowed?.includes('inspect') ? resolved.inspect : undefined },
              messages: state.messages,
              deliveries: state.deliveries,
              members: state.members,
              actions,
              pending: pendingTasks,
              onCancel: delivery => taskAction(delivery, 'cancel'),
              onRetry: delivery => taskAction(delivery, 'retry'),
            }),
            el('div', { className: 'sqr-composer' },
              h(SegmentEditor, {
                key: selectedId ?? 'none',
                members: state.members,
                initialTokens: draft.tokens,
                clearSignal: draft.clearSignal,
                singleRound: draft.singleRound,
                supportsSingleRound: state.singleRound === true,
                onSingleRoundChange: singleRound => updateDraft({ singleRound }),
                busy,
                controller: editor,
                onChange: tokens => updateDraft({ tokens }),
                onSubmit: segments => { void send(segments) },
                  onAsk: orchestration?.enabled ? text => { void send([], text) } : undefined,
              }),
            ),
          ),
    ),
  )
}

function OpenTools({ tools, room, disabled, fail }: {
  tools: RoomTools; room: { id: string; cwd: string }; disabled: boolean; fail(reason: ToolFailure): void
}) {
  const { busy, sessionId } = hooks.useSyncExternalStore(tools.subscribe, tools.snapshot)
  if (sessionId) return null
  return el('button', {
    type: 'button', className: 'sqr-tools-open', disabled: busy || disabled,
    'aria-label': t('rooms.openTools'), 'aria-busy': busy, 'aria-expanded': false, title: t('rooms.toolsHint') + ' · ' + room.cwd,
    onClick: () => { void tools.open({ id: room.id, cwd: room.cwd }, fail) },
  }, h(SidebarIcon, { side: 'right', collapsed: true }))
}
