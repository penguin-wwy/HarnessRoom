/** The room page. It owns the selected room and its data sources; every child takes props. */
import { el, Fragment, h, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { httpHost } from '../host/http.js'
import { defaultSources } from '../host/sources.js'
import { useRoomFeed } from '../state/useRoomFeed.js'
import { errorText, type Member, type PanelSources, type RoomHostV1, type RoomRef, type SegmentInput } from '../types.js'
import { Banner } from './primitives.js'
import { RoomSidebar } from './RoomSidebar.js'
import { MemberBar } from './MemberBar.js'
import { EMPTY_FORM, MemberForm, toMemberInput, type MemberFormState } from './MemberForm.js'
import { MessageList } from './MessageList.js'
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
  const resolved = useMemo(() => sources ?? defaultSources(roomHost), [roomHost, sources])
  const [rooms, setRooms] = useState<RoomRef[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [clearSignal, setClearSignal] = useState(0)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const editor = useRef<SegmentEditorHandle | null>(null)
  const stick = useRef(true)
  const sending = useRef(false)
  const directoryRequest = useRef(0)

  const selected = rooms.find(room => room.id === selectedId) ?? null
  const feed = useRoomFeed(resolved, selected)
  const protocol = selected?.protocol ?? 1
  // v2 declares no management methods; the panel never offers an action the host lacks.
  const canManage = protocol === 1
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

  const fail = (cause: unknown): void => setError(errorText(cause))

  const createRoom = (name: string): void => {
    resolved.admin.createRoom({ name })
      .then(result => refreshDirectory(result.room.id))
      .catch(fail)
  }

  const removeRoom = (): void => {
    if (selected === null) return
    resolved.admin.removeRoom({ room: selected.id }).then(() => refreshDirectory()).catch(fail)
  }

  const addMember = (): void => {
    if (selected === null || form.name.trim() === '') return
    resolved.admin.addMember(toMemberInput(form, selected.id)).then(() => {
      setForm(EMPTY_FORM)
      setAdding(false)
      feed.reload()
    }).catch(fail)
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
    setSelectedId(id)
  }

  const room = state.roomId === selectedId ? state.room : null
  const pending = loading || feed.loading || (selectedId !== null && state.roomId !== selectedId)

  return el('div', { className: 'sqr-root' },
    el('style', null, CSS),
    h(RoomSidebar, {
      rooms,
      selected: selectedId,
      canCreate: resolved.admin.createRoom !== undefined,
      onSelect: select,
      onCreate: createRoom,
    }),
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
                'contextMode' in room ? el('span', { className: 'sqr-badge' }, t(`context.${room.contextMode}`)) : null,
              ),
              canManage
                ? el('div', { className: 'sqr-header-actions' },
                  el('button', {
                    type: 'button',
                    className: 'sqr-ghost-button',
                    onClick: () => setAdding(value => !value),
                  }, `＋ ${t('members.add')}`),
                  el('button', { type: 'button', className: 'sqr-ghost-button', onClick: removeRoom }, t('rooms.remove')),
                )
                : null,
            ),
            h(MemberBar, { members: state.members, canRemove: canManage, onPick: pick, onRemove: removeMember }),
            adding && canManage
              ? h(MemberForm, {
                form,
                onChange: setForm,
                onSubmit: addMember,
                onCancel: () => { setAdding(false); setForm(EMPTY_FORM) },
              })
              : null,
            state.connected ? null : el('div', { className: 'sqr-offline' }, t('connection.offline')),
            h(MessageList, {
              messages: state.messages,
              deliveries: state.deliveries,
              members: state.members,
              listRef,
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
