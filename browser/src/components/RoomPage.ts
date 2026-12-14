/** The room page. It owns the selected room and its data sources; every child takes props. */
import { el, Fragment, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { createHttpHostV2, httpHost } from '../host/http.js'
import { defaultSources } from '../host/sources.js'
import { useRoomFeed } from '../state/useRoomFeed.js'
import {
  errorText, permitted, TASK_ACTIONS,
  type ContextMode, type CreateRoomInput, type FeedDelivery, type Member, type PanelSources, type RoomHostV1,
  type RoomRef, type SegmentInput,
} from '../types.js'
import { Banner } from './primitives.js'
import { RoomSidebar } from './RoomSidebar.js'
import { MemberBar } from './MemberBar.js'
import { EMPTY_FORM, memberErrorKey, MemberForm, toMemberInput, validateMember, type MemberFormState } from './MemberForm.js'
import { MessageList, type PendingTask } from './MessageList.js'
import { TextComposer } from '../composer/TextComposer.js'
import { SegmentEditor, type SegmentEditorHandle } from '../composer/SegmentEditor.js'
import type { EditorToken } from '../composer/tokens.js'
import { CSS } from '../styles.js'

interface Draft {
  text: string
  tokens: EditorToken[]
}

const EMPTY_DRAFT: Draft = { text: '', tokens: [] }

export interface RoomPageProps {
  /** v1 host for management and v1 rooms. Ignored when `sources` is given. */
  roomHost?: RoomHostV1
  /** Explicit directory and stream entries. A room's protocol is never probed. */
  sources?: PanelSources
}

export function RoomPage({ roomHost = httpHost, sources }: RoomPageProps = {}): ReactElement {
  const { useCallback, useEffect, useMemo, useRef, useState } = hooks
  const resolved = useMemo(() => sources ?? defaultSources(roomHost, createHttpHostV2()), [roomHost, sources])
  const [rooms, setRooms] = useState<RoomRef[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [clearSignal, setClearSignal] = useState(0)
  const [pendingTasks, setPendingTasks] = useState<Record<string, PendingTask>>({})
  const [pendingMembers, setPendingMembers] = useState<Record<string, 'recover' | 'reset'>>({})
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const editor = useRef<SegmentEditorHandle | null>(null)
  const stick = useRef(true)
  const sending = useRef(false)
  const directoryRequest = useRef(0)
  const inFlight = useRef(new Set<string>())

  const selected = rooms.find(room => room.id === selectedId) ?? null
  const feed = useRoomFeed(resolved, selected)
  // An action is offered only when the host declares it and allows it for this user.
  const actions = useMemo(() => TASK_ACTIONS.filter(action => permitted(resolved.controls, action)), [resolved])
  const protocol = selected?.protocol ?? 1
  const admin = resolved.admin
  const capabilities = admin.capabilities
  // The panel never offers an operation the host has not declared.
  const create = useMemo(() => ({
    protocols: capabilities?.create?.protocols ?? [1],
    contextModes: capabilities?.create?.contextModes ?? [],
  }), [capabilities])
  const canManage = (capabilities?.manage ?? [1]).includes(protocol)
  const canChangeMode = protocol === 2 && capabilities?.contextMode === true && admin.setContextMode !== undefined
  // A room's own declaration wins; an undeclared room follows the host's default.
  const archives = selected?.removal === 'archive' || (selected?.removal === undefined && capabilities?.removeRoom === 'archive')
  const state = feed.state
  const draft = (selectedId === null ? undefined : drafts[selectedId]) ?? EMPTY_DRAFT

  const refreshDirectory = useCallback(async (prefer?: string): Promise<void> => {
    const request = ++directoryRequest.current
    const list = await resolved.directory.list()
    if (request !== directoryRequest.current) return
    setRooms(list)
    setSelectedId(current => {
      const wanted = prefer ?? current
      return wanted !== null && list.some(room => room.id === wanted) ? wanted : list[0]?.id ?? null
    })
    setLoading(false)
  }, [resolved])

  useEffect(() => {
    refreshDirectory().catch((cause: unknown) => {
      setLoading(false)
      setError(errorText(cause))
    })
  }, [refreshDirectory])

  useEffect(() => {
    if (feed.removed) refreshDirectory().catch((cause: unknown) => setError(errorText(cause)))
  }, [feed.removed, refreshDirectory])

  useEffect(() => {
    if (feed.error !== null) setError(feed.error)
  }, [feed.error])

  useEffect(() => {
    const element = listRef.current
    if (element !== null && stick.current) element.scrollTop = element.scrollHeight
  }, [state.messages, state.deliveries])

  // A requested action stays marked until the host reflects a change for that task.
  useEffect(() => {
    setPendingTasks(current => {
      let changed = false
      const next: Record<string, PendingTask> = {}
      for (const [taskId, mark] of Object.entries(current)) {
        const delivery = state.deliveries.find(entry => entry.id === taskId)
        const executionId = delivery !== undefined && 'executionId' in delivery ? delivery.executionId : null
        if (delivery !== undefined && delivery.state === mark.state && executionId === mark.executionId) next[taskId] = mark
        else changed = true
      }
      return changed ? next : current
    })
  }, [state.deliveries])

  const fail = (cause: unknown): void => setError(errorText(cause))

  const createRoom = (input: CreateRoomInput): void => {
    // A host that declares nothing gets the plain v1 request.
    const request = {
      name: input.name,
      ...(capabilities?.create === undefined ? {} : { protocol: input.protocol }),
      ...(input.protocol === 1 ? { policy: input.policy ?? 'mention-only' } : {}),
      ...(input.protocol === 2 && input.contextMode !== undefined ? { contextMode: input.contextMode } : {}),
    }
    admin.createRoom(request).then(result => refreshDirectory(result.room.id)).catch(fail)
  }

  const removeRoom = (): void => {
    if (selected === null) return
    setConfirmRemove(false)
    admin.removeRoom({ room: selected.id }).then(() => refreshDirectory()).catch(fail)
  }

  const changeMode = (contextMode: ContextMode): void => {
    if (selected === null || admin.setContextMode === undefined) return
    admin.setContextMode({ room: selected.id, contextMode }).then(() => feed.reload()).catch(fail)
  }

  const addMember = (): void => {
    if (selected === null) return
    const invalid = validateMember(form, state.members)
    if (invalid !== null) {
      setFormError(t(invalid))
      return
    }
    admin.addMember(toMemberInput(form, selected.id)).then(() => {
      setForm(EMPTY_FORM)
      setFormError(null)
      setAdding(false)
      feed.reload()
    }).catch((cause: unknown) => {
      // The form stays open with its values so the refusal can be corrected.
      setFormError(t(memberErrorKey(cause) ?? '') || errorText(cause))
    })
  }

  const removeMember = (member: Member): void => {
    if (selected === null) return
    resolved.admin.removeMember({ room: selected.id, member: member.id }).then(() => feed.reload()).catch(fail)
  }

  const setDraft = (patch: Partial<Draft>): void => {
    if (selectedId === null) return
    setDrafts(current => ({ ...current, [selectedId]: { ...(current[selectedId] ?? EMPTY_DRAFT), ...patch } }))
  }

  const send = async (payload: { text: string } | { segments: SegmentInput[] }): Promise<void> => {
    if (selected === null || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      if ('segments' in payload) {
        const host = resolved.stream.v2
        if (host === undefined) throw new Error('This room speaks v2, but no v2 stream was provided.')
        // v2 never falls back to the v1 text endpoint.
        await host.say({ room: selected.id, segments: payload.segments })
        setDraft({ tokens: [] })
        setClearSignal(value => value + 1)
      } else {
        await resolved.stream.v1.say({ room: selected.id, text: payload.text })
        setDraft({ text: '' })
      }
    } catch (cause) {
      // The draft stays; a lost response is reconciled by the snapshot below.
      setError(errorText(cause))
    } finally {
      sending.current = false
      setBusy(false)
      feed.reload()
    }
  }

  const taskAction = (delivery: FeedDelivery, action: 'cancel' | 'retry'): void => {
    const controls = resolved.controls
    if (selected === null || controls === undefined || inFlight.current.has(delivery.id)) return
    const mark: PendingTask = {
      action,
      state: delivery.state,
      executionId: 'executionId' in delivery ? delivery.executionId : null,
    }
    // The request is accepted or refused; the outcome itself only arrives as an event.
    const request = action === 'cancel'
      ? controls.cancel?.({ room: selected.id, taskId: delivery.id, executionId: mark.executionId })
      : controls.retry?.({ room: selected.id, taskId: delivery.id })
    if (request === undefined) return
    inFlight.current.add(delivery.id)
    setPendingTasks(current => ({ ...current, [delivery.id]: mark }))
    request.catch((cause: unknown) => {
      setError(errorText(cause))
      setPendingTasks(current => {
        const next = { ...current }
        delete next[delivery.id]
        return next
      })
    }).finally(() => { inFlight.current.delete(delivery.id) })
  }

  const memberAction = (member: Member, action: 'recover' | 'reset'): void => {
    const controls = resolved.controls
    if (selected === null || controls === undefined || inFlight.current.has(member.id)) return
    const call = action === 'recover' ? controls.recover : controls.reset
    if (call === undefined) return
    inFlight.current.add(member.id)
    setPendingMembers(current => ({ ...current, [member.id]: action }))
    call.call(controls, { room: selected.id, memberId: member.id })
      .catch((cause: unknown) => setError(errorText(cause)))
      .finally(() => {
        inFlight.current.delete(member.id)
        setPendingMembers(current => {
          const next = { ...current }
          delete next[member.id]
          return next
        })
      })
  }

  const pick = (member: Member): void => {
    if (protocol === 2) {
      editor.current?.insertMember(member)
      return
    }
    const text = draft.text
    const gap = text === '' || text.endsWith(' ') ? '' : ' '
    setDraft({ text: `${text}${gap}@${member.handle} ` })
    inputRef.current?.focus()
  }

  const select = (id: string): void => {
    stick.current = true
    setAdding(false)
    setFormError(null)
    setConfirmRemove(false)
    setSelectedId(id)
  }

  const room = state.roomId === selectedId ? state.room : null
  const pending = loading || feed.loading || (selectedId !== null && state.roomId !== selectedId)

  return el('div', { className: 'sqr-root' },
    el('style', null, CSS),
    h(RoomSidebar, { rooms, selected: selectedId, create, onSelect: select, onCreate: createRoom }),
    el('main', { className: 'sqr-main' },
      error !== null ? h(Banner, { message: error, onDismiss: () => setError(null) }) : null,
      pending
        ? el('div', { className: 'sqr-center' }, t('loading'))
        : room === null
          ? el('div', { className: 'sqr-center' }, t('noRoom'))
          : h(Fragment, null,
            el('header', { className: 'sqr-header' },
              el('div', { className: 'sqr-header-title' },
                h('h1', { className: 'sqr-title' }, room.name),
                el('span', { className: 'sqr-subtitle' }, t('page.subtitle')),
                canChangeMode && 'contextMode' in room
                  ? el('label', { className: 'sqr-field sqr-mode' },
                    el('span', { className: 'sqr-field-label' }, t('rooms.contextMode')),
                    el('select', {
                      className: 'sqr-input',
                      value: room.contextMode,
                      onChange: event => changeMode(event.target.value as ContextMode),
                    },
                    (['full', 'group', 'direct'] as const).map(mode => el('option', { key: mode, value: mode }, t(`context.${mode}`))),
                    ))
                  : 'contextMode' in room ? el('span', { className: 'sqr-badge' }, t(`context.${room.contextMode}`)) : null,
              ),
              canManage
                ? el('div', { className: 'sqr-header-actions' },
                  el('button', {
                    type: 'button',
                    className: 'sqr-ghost-button',
                    onClick: () => { setFormError(null); setAdding(value => !value) },
                  }, `＋ ${t('members.add')}`),
                  confirmRemove
                    ? el('span', { className: 'sqr-confirm' },
                      // The legacy endpoint deletes; only a declared archive keeps history.
                      el('span', null, t(archives ? 'rooms.confirmArchive' : 'rooms.confirmDelete')),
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
                    : el('button', {
                      type: 'button',
                      className: 'sqr-ghost-button',
                      onClick: () => setConfirmRemove(true),
                    }, t(archives ? 'rooms.archive' : 'rooms.remove')),
                )
                : null,
            ),
            h(MemberBar, {
              members: state.members,
              canRemove: canManage,
              onPick: pick,
              onRemove: removeMember,
              actions,
              pending: pendingMembers,
              onRecover: member => memberAction(member, 'recover'),
              onReset: member => memberAction(member, 'reset'),
            }),
            adding && canManage
              ? h(MemberForm, {
                form,
                roomCwd: room.cwd,
                error: formError,
                onChange: next => { setFormError(null); setForm(next) },
                onSubmit: addMember,
                onCancel: () => { setAdding(false); setForm(EMPTY_FORM); setFormError(null) },
              })
              : null,
            state.connected ? null : el('div', { className: 'sqr-offline' }, t('connection.offline')),
            h(MessageList, {
              messages: state.messages,
              deliveries: state.deliveries,
              members: state.members,
              listRef,
              actions,
              pending: pendingTasks,
              onCancel: delivery => taskAction(delivery, 'cancel'),
              onRetry: delivery => taskAction(delivery, 'retry'),
              onScroll: () => {
                const element = listRef.current
                if (element !== null) {
                  stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32
                }
              },
            }),
            el('div', { className: 'sqr-composer' },
              protocol === 2
                ? h(SegmentEditor, {
                  key: selectedId ?? 'none',
                  members: state.members,
                  initialTokens: draft.tokens,
                  clearSignal,
                  busy,
                  controller: editor,
                  onChange: tokens => setDraft({ tokens }),
                  onSubmit: segments => { void send({ segments }) },
                })
                : h(TextComposer, {
                  value: draft.text,
                  busy,
                  inputRef,
                  onChange: text => setDraft({ text }),
                  onSubmit: () => { void send({ text: draft.text.trim() }) },
                }),
            ),
          ),
    ),
  )
}
