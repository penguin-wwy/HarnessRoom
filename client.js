window.__ModuleLoader__.load({
  id: 'dsh-harness-room',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NAMESPACE = 'dsh-harness-room'
    const API = 'dsh-harness-room/api'

    const ZH = {
      'entry.label': '小队群聊',
      'page.title': '小队群聊',
      'page.subtitle': '把不同后端放进同一个房间，用 @ 点名让谁回复',
      'rooms.title': '房间',
      'rooms.empty': '还没有房间',
      'rooms.emptyHint': '建一个房间，再加入 DSH、Codex、Kimi 或 MiniMax 成员。',
      'rooms.new': '新建房间',
      'rooms.namePlaceholder': '房间名字，例如 发布评审',
      'rooms.create': '创建',
      'rooms.cancel': '取消',
      'rooms.remove': '删除房间',
      'members.title': '成员',
      'members.add': '添加成员',
      'members.empty': '还没有成员',
      'members.emptyHint': '先加一个成员，它才能真正回复。',
      'members.remove': '移除',
      'members.placeholderName': '名字，例如 Codex',
      'members.placeholderHandle': 'handle（可空，默认取名字）',
      'members.placeholderRole': '角色，例如 实现 / 评审',
      'members.placeholderCwd': '工作目录（可空，默认用房间目录）',
      'members.placeholderModel': '模型（可空）',
      'members.codexModel': '模型 ID（可自定义）',
      'members.codexModelHint': '可填私有模型 ID，留空继承 Codex 默认值',
      'model.configured': '已配置，后端未确认',
      'model.reasoning': '推理强度',
      'members.placeholderBrief': '角色说明：职责、边界、输出要求',
      'members.save': '加入房间',
      'members.fieldName': '名字',
      'members.fieldKind': '后端',
      'members.fieldHandle': 'Handle',
      'members.fieldRole': '角色',
      'members.fieldCwd': '工作目录',
      'members.fieldModel': '模型',
      'members.fieldTransport': '连接方式',
      'transport.cli': 'CLI（每轮一次）',
      'transport.acp': 'ACP（长连接）',
      'transport.appserver': 'App server（持久线程）',
      'delivery.accepted': '已受理',
      'delivery.running': '运行中',
      'delivery.replied': '已回复',
      'delivery.failed': '失败',
      'delivery.cancelled': '已取消',
      'delivery.streaming': '正在回复…',
      'members.fieldPermission': '权限',
      'permission.defaultDeny': '默认（拒绝工具请求）',
      'permission.defaultSandbox': '默认（Codex 配置）',
      'permission.defaultAppServer': '默认（workspace-write，不审批）',
      'permission.defaultSmart': '默认（smart）',
      'permission.allow': '自动允许工具',
      'permission.readOnly': '只读',
      'permission.reject': '拒绝工具',
      'permission.workspaceWrite': 'workspace-write',
      'permission.dangerFull': 'danger-full-access',
      'permission.smart': 'smart',
      'permission.full': 'full',
      'permission.off': 'off',
      'permission.approveForMe': '自动审批（approve-for-me）',
      'composer.placeholder': '发消息；@成员 让它回复，例如 @codex 看下这个测试',
      'composer.send': '发送',
      'composer.sending': '发送中…',
      'composer.hint': 'Enter 发送，Shift+Enter 换行。点击成员名可以插入 @handle。',
      'banner.error': '出错了',
      'banner.dismiss': '知道了',
      'chat.empty': '房间还没有消息。发一条 @成员 的消息开始。',
      'chat.you': '我',
      'chat.system': '系统',
      'chat.memberFailed': '运行失败',
      'loading': '正在读取房间…',
      'retry': '重试',
      'noRoom': '先选一个房间，或新建一个。',
      'kind.dsh': 'DSH',
      'kind.codex': 'Codex',
      'kind.kimi': 'Kimi Code',
      'kind.mcode': 'MiniMax Code',
      'status.idle': '空闲',
      'status.running': '运行中',
      'status.error': '失败',
    }

    const EN = {
      'entry.label': 'Squad rooms',
      'page.title': 'Squad rooms',
      'page.subtitle': 'One room for different backends; @-mention the members that should answer',
      'rooms.title': 'Rooms',
      'rooms.empty': 'No rooms yet',
      'rooms.emptyHint': 'Create a room, then add DSH, Codex, Kimi or MiniMax members.',
      'rooms.new': 'New room',
      'rooms.namePlaceholder': 'Room name, such as release review',
      'rooms.create': 'Create',
      'rooms.cancel': 'Cancel',
      'rooms.remove': 'Delete room',
      'members.title': 'Members',
      'members.add': 'Add member',
      'members.empty': 'No members yet',
      'members.emptyHint': 'Add at least one member before chatting.',
      'members.remove': 'Remove',
      'members.placeholderName': 'Name, such as Codex',
      'members.placeholderHandle': 'Handle (optional, defaults to the name)',
      'members.placeholderRole': 'Role, such as implementer or reviewer',
      'members.placeholderCwd': 'Working directory (optional)',
      'members.placeholderModel': 'Model (optional)',
      'members.placeholderBrief': 'Role card: responsibilities, boundaries, output expectations',
      'members.save': 'Join room',
      'members.fieldName': 'Name',
      'members.fieldKind': 'Backend',
      'members.fieldHandle': 'Handle',
      'members.fieldRole': 'Role',
      'members.fieldCwd': 'Working directory',
      'members.fieldModel': 'Model',
      'members.codexModel': 'Model ID (custom allowed)',
      'members.codexModelHint': 'Enter any model ID or leave blank for the Codex default',
      'model.configured': 'Configured, unconfirmed',
      'model.reasoning': 'Reasoning effort',
      'members.fieldTransport': 'Transport',
      'transport.cli': 'CLI (per turn)',
      'transport.acp': 'ACP (long-lived)',
      'transport.appserver': 'App server (persistent thread)',
      'delivery.accepted': 'accepted',
      'delivery.running': 'running',
      'delivery.replied': 'replied',
      'delivery.failed': 'failed',
      'delivery.cancelled': 'cancelled',
      'delivery.streaming': 'replying…',
      'members.fieldPermission': 'Permission',
      'permission.defaultDeny': 'Default (deny tool requests)',
      'permission.defaultSandbox': 'Default (Codex config)',
      'permission.defaultAppServer': 'Default (workspace-write, no approvals)',
      'permission.defaultSmart': 'Default (smart)',
      'permission.allow': 'Auto-allow tools',
      'permission.readOnly': 'Read-only',
      'permission.reject': 'Reject tools',
      'permission.workspaceWrite': 'workspace-write',
      'permission.dangerFull': 'danger-full-access',
      'permission.smart': 'smart',
      'permission.full': 'full',
      'permission.off': 'off',
      'permission.approveForMe': 'Auto-approve (approve-for-me)',
      'composer.placeholder': 'Message the room; @member wakes it, such as @codex check this test',
      'composer.send': 'Send',
      'composer.sending': 'Sending…',
      'composer.hint': 'Enter sends, Shift+Enter adds a line. Click a member name to insert @handle.',
      'banner.error': 'Something went wrong',
      'banner.dismiss': 'Dismiss',
      'chat.empty': 'No messages yet. Mention a member to start.',
      'chat.you': 'You',
      'chat.system': 'System',
      'chat.memberFailed': 'Run failed',
      'loading': 'Loading rooms…',
      'retry': 'Retry',
      'noRoom': 'Select a room, or create one.',
      'kind.dsh': 'DSH',
      'kind.codex': 'Codex',
      'kind.kimi': 'Kimi Code',
      'kind.mcode': 'MiniMax Code',
      'status.idle': 'idle',
      'status.running': 'running',
      'status.error': 'failed',
    }

    let translate = (key) => ZH[key] ?? key

    /** Register this plugin's dictionaries and bind the active one. */
    function useLocale(ctx) {
      try {
        const locale = ctx.locale
        if (locale === undefined) return () => {}
        const dispose = locale.register(NAMESPACE, { zh: ZH, en: EN })
        try {
          const bound = locale.bind(NAMESPACE)
          translate = (key) => {
            try {
              return bound(key) ?? ZH[key] ?? key
            } catch {
              return ZH[key] ?? key
            }
          }
        } catch {
          translate = (key) => ZH[key] ?? key
        }
        return () => {
          translate = (key) => ZH[key] ?? key
          dispose()
        }
      } catch {
        return () => {}
      }
    }

    const t = (key) => translate(key)

    /** One JSON API call; a refusal throws its bounded sentence. */
    async function api(path, init) {
      const response = await fetch(`${API}${path}`, {
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        ...init,
      })
      let body
      try {
        body = await response.json()
      } catch {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!response.ok || body?.ok === false) {
        throw Object.assign(new Error(body?.error ?? `HTTP ${response.status}`), { code: body?.code })
      }
      return body
    }

    const post = (path, input) => api(path, { method: 'POST', body: JSON.stringify(input) })

    /** @type {import('./contracts/room-ui/v1.js').RoomHost} */
    const httpHost = {
      getState: room => api(room == null ? '/state' : `/state?room=${encodeURIComponent(room)}`),
      getHistory: (room, since = 0) => api(`/history?room=${encodeURIComponent(room)}&since=${since}`),
      createRoom: input => post('/room', input),
      removeRoom: input => post('/room/remove', input),
      addMember: input => post('/member', input),
      removeMember: input => post('/member/remove', input),
      say: input => post('/say', input),
      subscribe(room, onEvent, onConnection) {
        if (typeof EventSource === 'undefined') return () => {}
        const source = new EventSource(`${API}/events?room=${encodeURIComponent(room)}`)
        source.onopen = () => onConnection(true)
        source.onerror = () => onConnection(false)
        source.onmessage = (event) => {
          let payload
          try {
            payload = JSON.parse(event.data)
          } catch {
            return
          }
          onEvent(payload)
        }
        return () => source.close()
      },
    }

    /** The sidebar glyph: two speech bubbles with member dots. */
    function RoomIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block' },
      },
      h('path', {
        d: 'M5.5 13.2a4 4 0 0 1 4-4h10.2a4 4 0 0 1 4 4v4.4a4 4 0 0 1-4 4h-5.1l-4.4 3v-3h-.7a4 4 0 0 1-4-4v-4.4Z',
        fill: 'currentColor',
        opacity: 0.92,
      }),
      h('path', {
        d: 'M21.5 21.6a3.4 3.4 0 0 1 3.4-3.4h2.4a3.4 3.4 0 0 1 3.4 3.4v3a3.4 3.4 0 0 1-3.4 3.4h-.6v2.6l-3.6-2.6h-1.2a3.4 3.4 0 0 1-3.4-3.4v-3Z',
        fill: 'currentColor',
        opacity: 0.45,
      }),
      h('circle', { cx: 12, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
      h('circle', { cx: 16.6, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
      h('circle', { cx: 21.2, cy: 15.4, r: 1.35, fill: 'var(--dsw-alias-bg-base)' }),
      )
    }

    const KIND_LABEL = {
      dsh: 'kind.dsh',
      codex: 'kind.codex',
      kimi: 'kind.kimi',
      mcode: 'kind.mcode',
    }

    /** Transport choices offered for each backend kind. */
    const TRANSPORTS = {
      codex: [['cli', 'transport.cli'], ['app-server', 'transport.appserver']],
      kimi: [['cli', 'transport.cli'], ['acp', 'transport.acp']],
      mcode: [['cli', 'transport.cli'], ['acp', 'transport.acp']],
    }

    /**
     * Permission choices for one backend and transport. An empty value keeps
     * the backend default; only an explicit choice enables auto-approval.
     */
    function permissionOptions(kind, transport) {
      if (kind === 'codex') {
        const options = [
          ['', transport === 'app-server' ? 'permission.defaultAppServer' : 'permission.defaultSandbox'],
          ['read-only', 'permission.readOnly'],
          ['workspace-write', 'permission.workspaceWrite'],
          ['danger-full-access', 'permission.dangerFull'],
        ]
        if (transport === 'app-server') options.push(['approve-for-me', 'permission.approveForMe'])
        return options
      }
      if (kind === 'mcode' && transport !== 'acp') {
        return [
          ['', 'permission.defaultSmart'],
          ['smart', 'permission.smart'],
          ['full', 'permission.full'],
          ['off', 'permission.off'],
        ]
      }
      if ((kind === 'mcode' || kind === 'kimi') && transport === 'acp') {
        return [
          ['', 'permission.defaultDeny'],
          ['allow', 'permission.allow'],
          ['read-only', 'permission.readOnly'],
          ['reject', 'permission.reject'],
        ]
      }
      return []
    }

    const EMPTY_FORM = {
      name: '',
      handle: '',
      role: '',
      kind: 'dsh',
      transport: 'cli',
      permission: '',
      cwd: '',
      model: '',
      preset: '',
      brief: '',
    }

    /** One small labelled input. */
    function Field({ label, children }) {
      return h('label', { className: 'sqr-field' },
        h('span', { className: 'sqr-field-label' }, label),
        children)
    }

    /** The room page. */
    function RoomPage({ roomHost = httpHost } = {}) {
      const [rooms, setRooms] = useState([])
      const [selected, setSelected] = useState(null)
      const [room, setRoom] = useState(null)
      const [members, setMembers] = useState([])
      const [messages, setMessages] = useState([])
      const [deliveries, setDeliveries] = useState([])
      const [streaming, setStreaming] = useState(false)
      const [draft, setDraft] = useState('')
      const [error, setError] = useState(null)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [creating, setCreating] = useState(false)
      const [newName, setNewName] = useState('')
      const [adding, setAdding] = useState(false)
      const [form, setForm] = useState(EMPTY_FORM)
      const listRef = useRef(null)
      const draftRef = useRef(null)
      const loadRef = useRef(0)
      const stickRef = useRef(true)

      const load = useCallback(async (roomId) => {
        const requestId = ++loadRef.current
        const state = await roomHost.getState(roomId)
        if (requestId !== loadRef.current) return
        setRooms(state.rooms ?? [])
        setRoom(state.room ?? null)
        setSelected(state.room?.id ?? null)
        setMembers(state.members ?? [])
        setMessages(state.messages ?? [])
        setDeliveries(state.deliveries ?? [])
        setLoading(false)
      }, [roomHost])

      useEffect(() => {
        load(null).catch((cause) => {
          setLoading(false)
          setError(cause.message)
        })
      }, [load])

      useEffect(() => {
        if (selected === null) return undefined
        const period = streaming ? 15000 : 2500
        const timer = setInterval(() => {
          load(selected).catch(() => {})
        }, period)
        return () => clearInterval(timer)
      }, [selected, load, streaming])

      useEffect(() => {
        if (selected === null) return undefined
        let active = true
        const unsubscribe = roomHost.subscribe(selected, payload => {
          if (!active || (payload.roomId != null && payload.roomId !== selected)) return
          if (payload.type === 'message') {
            const incoming = payload.message
            setMessages((current) => current.some(entry => entry.id === incoming.id) ? current : [...current, incoming])
          } else if (payload.type === 'delivery') {
            const incoming = payload.delivery
            setDeliveries((current) => {
              const next = current.filter(entry => entry.id !== incoming.id)
              next.push(incoming)
              return next
            })
          } else if (payload.type === 'delta') {
            setDeliveries((current) => current.map(entry => entry.id === payload.deliveryId && entry.state === 'running'
              ? { ...entry, partial: `${entry.partial ?? ''}${payload.text}`.slice(-4000) }
              : entry))
          } else if (payload.type === 'member') {
            setMembers((current) => current.map(entry => entry.id === payload.memberId
              ? { ...entry, status: payload.status, lastError: payload.lastError ?? null, modelInfo: payload.modelInfo ?? null }
              : entry))
          } else if (payload.type === 'room-removed' && payload.roomId === selected) {
            setSelected(null)
            stickRef.current = true
            load(null).catch((cause) => setError(cause.message))
          }
        }, connected => {
          if (!active) return
          setStreaming(connected)
          if (connected) load(selected).catch(() => {})
        })
        return () => {
          active = false
          unsubscribe()
          setStreaming(false)
        }
      }, [selected, load, roomHost])

      useEffect(() => {
        const element = listRef.current
        if (element !== null && stickRef.current) element.scrollTop = element.scrollHeight
      }, [messages, deliveries])

      const createRoom = async () => {
        const name = newName.trim()
        if (name === '') return
        try {
          const result = await roomHost.createRoom({ name })
          setNewName('')
          setCreating(false)
          stickRef.current = true
          await load(result.room.id)
        } catch (cause) {
          setError(cause.message)
        }
      }

      const removeRoom = async () => {
        if (room === null) return
        try {
          await roomHost.removeRoom({ room: room.id })
          stickRef.current = true
          await load(null)
        } catch (cause) {
          setError(cause.message)
        }
      }

      const addMember = async () => {
        if (room === null || form.name.trim() === '') return
        try {
          const payload = { room: room.id, ...form, name: form.name.trim() }
          if (form.kind === 'dsh') {
            delete payload.transport
            delete payload.permission
          }
          if (payload.permission === '') delete payload.permission
          await roomHost.addMember(payload)
          setForm(EMPTY_FORM)
          setAdding(false)
          await load(room.id)
        } catch (cause) {
          setError(cause.message)
        }
      }

      const removeMember = async (member) => {
        if (room === null) return
        try {
          await roomHost.removeMember({ room: room.id, member: member.id })
          await load(room.id)
        } catch (cause) {
          setError(cause.message)
        }
      }

      const send = async () => {
        const text = draft.trim()
        if (text === '' || room === null || busy) return
        setBusy(true)
        try {
          await roomHost.say({ room: room.id, text })
          setDraft('')
          await load(room.id)
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      const insertMention = (member) => {
        setDraft((current) => `${current}${current === '' || current.endsWith(' ') ? '' : ' '}@${member.handle} `)
        if (draftRef.current !== null) draftRef.current.focus()
      }

      const onComposerKeyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          void send()
        }
      }

      const modelTags = info => {
        if (!info?.model) return null
        const configured = info.source === 'configured'
        const title = configured ? `${info.model} · ${t('model.configured')}` : info.model
        return h('span', { className: 'sqr-tags' },
          h('span', { className: 'sqr-model' + (configured ? ' sqr-configured' : ''), title }, info.model),
          info.reasoningEffort ? h('span', {
            className: 'sqr-effort',
            title: `${t('model.reasoning')} · ${info.reasoningEffort}`,
          }, info.reasoningEffort) : null,
        )
      }

      const memberLabel = ({ name, handle }) => name && name.toLowerCase() !== handle
        ? `${name} @${handle}` : `@${handle}`

      const renderMember = (member) => h('span', {
        className: 'sqr-chip',
        key: member.id,
        title: `${member.name} · ${member.adapter?.kind ?? 'dsh'}${member.adapter?.transport === undefined ? '' : ` · ${member.adapter.transport}`}${member.adapter?.permission === undefined ? '' : ` · ${member.adapter.permission}`}`,
      },
        h('button', {
          type: 'button',
          className: 'sqr-chip-name',
          onClick: () => insertMention(member),
          title: `@${member.handle}`,
        },
        h('span', { className: `sqr-dot sqr-dot-${member.status ?? 'idle'}` }),
        h('span', null, memberLabel(member)),
        modelTags(member.modelInfo),
        member.role === '' ? null : h('span', { className: 'sqr-chip-role' }, member.role),
        ),
        h('button', {
          type: 'button',
          className: 'sqr-chip-remove',
          onClick: () => { void removeMember(member) },
          title: t('members.remove'),
          'aria-label': `${t('members.remove')} @${member.handle}`,
        }, '×'),
      )

      const renderMessage = (message) => {
        const system = message.from?.kind === 'system'
        const mine = message.from?.kind === 'human'
        const label = mine ? t('chat.you') : system ? t('chat.system') : memberLabel(message.from)
        return h('div', {
          key: message.id,
          className: `sqr-message ${mine ? 'sqr-mine' : ''} ${system ? 'sqr-system' : ''}`,
        },
        h('div', { className: 'sqr-message-meta' },
          h('span', { className: 'sqr-message-from' }, label),
          modelTags(message.from?.modelInfo),
          message.from?.role ? h('span', { className: 'sqr-message-role' }, message.from.role) : null,
          h('span', { className: 'sqr-message-time' }, new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
        ),
        h('div', { className: 'sqr-message-text' }, message.text),
        renderReceipts(message),
        )
      }

      const renderReceipts = (message) => {
        const receipts = deliveries.filter(entry => entry.messageId === message.id)
        if (receipts.length === 0) return null
        return h('div', { className: 'sqr-receipts' },
          receipts.map(entry => h('span', {
            key: entry.id,
            className: `sqr-receipt sqr-receipt-${entry.state}`,
            title: entry.error ?? '',
          },
          `@${entry.handle} ${t(`delivery.${entry.state}`)}`,
          entry.error ? ` · ${entry.error}` : null,
          )))
      }

      const renderStream = (entry) => h('div', { key: `stream-${entry.id}`, className: 'sqr-message sqr-stream' },
        h('div', { className: 'sqr-message-meta' },
          h('span', { className: 'sqr-message-from' }, memberLabel(entry)),
          modelTags(members.find(member => member.id === entry.memberId)?.modelInfo),
          entry.role ? h('span', { className: 'sqr-message-role' }, entry.role) : null,
          h('span', { className: 'sqr-message-time' }, t('delivery.streaming')),
        ),
        h('div', { className: 'sqr-message-text' }, (entry.partial ?? '') || t('delivery.streaming')),
      )

      return h('div', { className: 'sqr-root' },
        h('style', null, CSS),
        h('aside', { className: 'sqr-sidebar' },
          h('div', { className: 'sqr-sidebar-head' },
            h('span', { className: 'sqr-sidebar-title' }, t('rooms.title')),
            h('button', {
              type: 'button',
              className: 'sqr-ghost-button',
              onClick: () => setCreating((value) => !value),
            }, `＋ ${t('rooms.new')}`),
          ),
          creating ? h('div', { className: 'sqr-create' },
            h('input', {
              className: 'sqr-input',
              value: newName,
              placeholder: t('rooms.namePlaceholder'),
              onChange: (event) => setNewName(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') void createRoom() },
              autoFocus: true,
            }),
            h('div', { className: 'sqr-create-actions' },
              h('button', { type: 'button', className: 'sqr-button', onClick: () => { void createRoom() } }, t('rooms.create')),
              h('button', { type: 'button', className: 'sqr-ghost-button', onClick: () => { setCreating(false); setNewName('') } }, t('rooms.cancel')),
            ),
          ) : null,
          h('div', { className: 'sqr-room-list' },
            rooms.length === 0
              ? h('div', { className: 'sqr-empty' }, t('rooms.empty'), h('br'), h('span', { className: 'sqr-muted' }, t('rooms.emptyHint')))
              : rooms.map((entry) => h('button', {
                key: entry.id,
                type: 'button',
                className: `sqr-room ${entry.id === selected ? 'sqr-room-active' : ''}`,
                onClick: () => {
                  stickRef.current = true
                  load(entry.id).catch((cause) => setError(cause.message))
                },
              }, entry.name)),
          ),
        ),
        h('main', { className: 'sqr-main' },
          error !== null ? h('div', { className: 'sqr-banner' },
            h('span', null, `${t('banner.error')}: ${error}`),
            h('button', { type: 'button', className: 'sqr-banner-close', onClick: () => setError(null) }, t('banner.dismiss')),
          ) : null,
          loading
            ? h('div', { className: 'sqr-center' }, t('loading'))
            : room === null
              ? h('div', { className: 'sqr-center' }, t('noRoom'))
              : h(React.Fragment, null,
                h('header', { className: 'sqr-header' },
                  h('div', { className: 'sqr-header-title' },
                    h('h1', { className: 'sqr-title' }, room.name),
                    h('span', { className: 'sqr-subtitle' }, t('page.subtitle')),
                  ),
                  h('div', { className: 'sqr-header-actions' },
                    h('button', { type: 'button', className: 'sqr-ghost-button', onClick: () => setAdding((value) => !value) }, `＋ ${t('members.add')}`),
                    h('button', { type: 'button', className: 'sqr-ghost-button', onClick: () => { void removeRoom() } }, t('rooms.remove')),
                  ),
                ),
                h('div', { className: 'sqr-members' },
                  h('span', { className: 'sqr-members-title' }, t('members.title')),
                  members.length === 0
                    ? h('span', { className: 'sqr-muted' }, `${t('members.empty')} — ${t('members.emptyHint')}`)
                    : members.map(renderMember),
                ),
                adding ? h('div', { className: 'sqr-add' },
                  h('div', { className: 'sqr-add-grid' },
                    h(Field, { label: t('members.fieldName') }, h('input', {
                      className: 'sqr-input',
                      value: form.name,
                      placeholder: t('members.placeholderName'),
                      onChange: (event) => setForm({ ...form, name: event.target.value }),
                    })),
                    h(Field, { label: t('members.fieldKind') }, h('select', {
                      className: 'sqr-input',
                      value: form.kind,
                      onChange: (event) => {
                        const kind = event.target.value
                        const options = TRANSPORTS[kind] ?? []
                        setForm({ ...form, kind, model: '', transport: options[0]?.[0] ?? 'cli', permission: '' })
                      },
                    },
                    h('option', { value: 'dsh' }, t(KIND_LABEL.dsh)),
                    h('option', { value: 'codex' }, t(KIND_LABEL.codex)),
                    h('option', { value: 'kimi' }, t(KIND_LABEL.kimi)),
                    h('option', { value: 'mcode' }, t(KIND_LABEL.mcode)),
                    )),
                    (TRANSPORTS[form.kind] ?? []).length === 0 ? null : h(Field, { label: t('members.fieldTransport') }, h('select', {
                      className: 'sqr-input',
                      value: form.transport,
                      onChange: (event) => setForm({ ...form, transport: event.target.value, permission: '' }),
                    },
                    ...(TRANSPORTS[form.kind] ?? []).map(([value, key]) => h('option', { key: value, value }, t(key))),
                    )),
                    permissionOptions(form.kind, form.transport).length === 0 ? null : h(Field, { label: t('members.fieldPermission') }, h('select', {
                      className: 'sqr-input',
                      value: form.permission,
                      onChange: (event) => setForm({ ...form, permission: event.target.value }),
                    },
                    ...permissionOptions(form.kind, form.transport).map(([value, key]) => h('option', { key, value }, t(key))),
                    )),
                    h(Field, { label: t('members.fieldHandle') }, h('input', {
                      className: 'sqr-input',
                      value: form.handle,
                      placeholder: t('members.placeholderHandle'),
                      onChange: (event) => setForm({ ...form, handle: event.target.value }),
                    })),
                    h(Field, { label: t('members.fieldRole') }, h('input', {
                      className: 'sqr-input',
                      value: form.role,
                      placeholder: t('members.placeholderRole'),
                      onChange: (event) => setForm({ ...form, role: event.target.value }),
                    })),
                    h(Field, { label: t('members.fieldCwd') }, h('input', {
                      className: 'sqr-input',
                      value: form.cwd,
                      placeholder: t('members.placeholderCwd'),
                      onChange: (event) => setForm({ ...form, cwd: event.target.value }),
                    })),
                    h(Field, { label: t(form.kind === 'codex' ? 'members.codexModel' : 'members.fieldModel') }, h('input', {
                      className: 'sqr-input',
                      value: form.model,
                      spellCheck: false,
                      autoCapitalize: 'none',
                      autoComplete: 'off',
                      placeholder: t(form.kind === 'codex' ? 'members.codexModelHint' : 'members.placeholderModel'),
                      onChange: (event) => setForm({ ...form, model: event.target.value }),
                    })),
                  ),
                  h('textarea', {
                    className: 'sqr-textarea sqr-brief',
                    value: form.brief,
                    placeholder: t('members.placeholderBrief'),
                    onChange: (event) => setForm({ ...form, brief: event.target.value }),
                  }),
                  h('div', { className: 'sqr-create-actions' },
                    h('button', { type: 'button', className: 'sqr-button', onClick: () => { void addMember() } }, t('members.save')),
                    h('button', { type: 'button', className: 'sqr-ghost-button', onClick: () => { setAdding(false); setForm(EMPTY_FORM) } }, t('rooms.cancel')),
                  ),
                ) : null,
                h('div', {
                  className: 'sqr-messages',
                  ref: listRef,
                  onScroll: () => {
                    const element = listRef.current
                    if (element !== null) {
                      stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32
                    }
                  },
                },
                  messages.length === 0
                    ? h('div', { className: 'sqr-center sqr-muted' }, t('chat.empty'))
                    : messages.map(renderMessage),
                  deliveries.filter(entry => entry.state === 'running').map(renderStream),
                ),
                h('div', { className: 'sqr-composer' },
                  h('textarea', {
                    ref: draftRef,
                    className: 'sqr-textarea',
                    value: draft,
                    placeholder: t('composer.placeholder'),
                    onChange: (event) => setDraft(event.target.value),
                    onKeyDown: onComposerKeyDown,
                  }),
                  h('div', { className: 'sqr-composer-actions' },
                    h('span', { className: 'sqr-hint' }, t('composer.hint')),
                    h('button', {
                      type: 'button',
                      className: 'sqr-button',
                      disabled: busy || draft.trim() === '',
                      onClick: () => { void send() },
                    }, busy ? t('composer.sending') : t('composer.send')),
                  ),
                ),
              ),
        ),
      )
    }

    const CSS = `
    .sqr-root { display: flex; height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
    .sqr-sidebar { width: 220px; flex: 0 0 220px; display: flex; flex-direction: column; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)); min-height: 0; }
    .sqr-sidebar-head { display: flex; align-items: center; justify-content: space-between; padding: 12px; gap: 8px; }
    .sqr-sidebar-title { font-weight: 600; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
    .sqr-create { padding: 0 12px 8px; display: flex; flex-direction: column; gap: 8px; }
    .sqr-create-actions { display: flex; gap: 8px; }
    .sqr-room-list { flex: 1; overflow-y: auto; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 2px; min-height: 0; }
    .sqr-room { text-align: left; border: 1px solid transparent; background: transparent; color: inherit; padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; }
    .sqr-room:hover { background: var(--dsw-alias-bg-layer-2); }
    .sqr-room-active { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
    .sqr-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
    .sqr-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 10px 16px 0; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); }
    .sqr-banner-close { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; }
    .sqr-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 8px; }
    .sqr-header-title { min-width: 0; }
    .sqr-title { margin: 0; font-size: 16px; font-weight: 600; }
    .sqr-subtitle { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
    .sqr-header-actions { display: flex; gap: 8px; flex: 0 0 auto; }
    .sqr-members { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
    .sqr-members-title { font-size: 12px; color: var(--dsw-alias-label-secondary); margin-right: 2px; }
    .sqr-chip { display: inline-flex; align-items: center; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
    .sqr-chip-name { display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: inherit; font: inherit; padding: 4px 4px 4px 8px; cursor: pointer; }
    .sqr-chip { max-width: 100%; }
    .sqr-chip-name { min-width: 0; flex-wrap: wrap; overflow-wrap: anywhere; }
    .sqr-tags { display: inline-flex; min-width: 0; max-width: 100%; align-items: center; gap: 4px; vertical-align: middle; }
    .sqr-model, .sqr-effort { border-radius: 5px; font-size: 11px; font-weight: 500; padding: 2px 6px; line-height: 1.35; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .sqr-model { max-width: 21ch; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, currentColor 9%, transparent); }
    .sqr-effort { max-width: 13ch; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
    .sqr-configured { color: var(--dsw-alias-label-secondary); outline: 1px dashed currentColor; outline-offset: -1px; }
    .sqr-chip-role { color: var(--dsw-alias-label-secondary); font-size: 11px; }
    .sqr-chip-remove { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; padding: 2px 8px 2px 4px; cursor: pointer; }
    .sqr-chip-remove:hover { color: var(--dsw-alias-state-error-primary); }
    .sqr-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); display: inline-block; }
    .sqr-dot-running { background: var(--dsw-alias-brand-primary); }
    .sqr-dot-error { background: var(--dsw-alias-state-error-primary); }
    .sqr-add { padding: 10px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
    .sqr-add-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .sqr-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .sqr-field-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
    .sqr-input, .sqr-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; }
    .sqr-input:focus, .sqr-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
    .sqr-textarea { resize: none; min-height: 38px; max-height: 160px; }
    .sqr-brief { min-height: 54px; }
    .sqr-button { border: 1px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: #fff; border-radius: 8px; padding: 7px 14px; font: inherit; cursor: pointer; }
    .sqr-button:disabled { opacity: .5; cursor: default; }
    .sqr-ghost-button { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
    .sqr-ghost-button:hover { background: var(--dsw-alias-bg-layer-2); }
    .sqr-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    .sqr-message { max-width: 78%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 8px 10px; align-self: flex-start; }
    .sqr-mine { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); }
    .sqr-system { align-self: center; max-width: 92%; background: transparent; border-style: dashed; color: var(--dsw-alias-label-secondary); font-size: 12px; }
    .sqr-message-meta { display: flex; flex-wrap: wrap; overflow-wrap: anywhere; align-items: baseline; gap: 6px; margin-bottom: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
    .sqr-message-from { font-weight: 600; color: var(--dsw-alias-label-primary); }
    .sqr-message-role { opacity: .8; }
    .sqr-message-time { margin-left: auto; }
    .sqr-message-text { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
    .sqr-receipts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .sqr-receipt { font-size: 10px; line-height: 1; padding: 3px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
    .sqr-receipt-running { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
    .sqr-receipt-replied { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
    .sqr-receipt-failed { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
    .sqr-stream { border-style: dashed; }
    .sqr-stream .sqr-message-text::after { content: '▍'; margin-left: 2px; color: var(--dsw-alias-brand-primary); animation: sqr-blink 1s steps(2, start) infinite; }
    @keyframes sqr-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    .sqr-composer { border-top: 1px solid var(--dsw-alias-border-l1); padding: 10px 16px 14px; display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-base); }
    .sqr-composer-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .sqr-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; }
    .sqr-empty { padding: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
    .sqr-muted { color: var(--dsw-alias-label-secondary); }
    .sqr-center { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 24px; text-align: center; }
    @media (max-width: 720px) { .sqr-sidebar { width: 168px; flex-basis: 168px; } .sqr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    `

    return {
      inject: ['slots'],
      apply(ctx) {
        const disposers = []
        try {
          disposers.push(useLocale(ctx))
        } catch {
          // A deployment without the locale seat still renders Chinese copy.
        }
        const slots = ctx.slots
        disposers.push(slots.inject('sidebar.panellist', () => slots.register({
          name: 'sidebar.panellist',
          id: 'harness-room',
          order: 35,
          label: () => t('entry.label'),
        }, RoomIcon)))
        disposers.push(slots.inject('main', () => slots.register({
          name: 'main',
          key: 'harness-room',
        }, RoomPage)))
        return () => {
          for (const dispose of disposers.splice(0)) {
            try {
              dispose()
            } catch {
              // The seat already collapsed.
            }
          }
        }
      },
    }
  },
})
