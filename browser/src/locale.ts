/** Visible copy. Chinese is the fallback so a deployment without the locale seat still renders. */
export const NAMESPACE = 'dsh-harness-room'

const ZH: Record<string, string> = {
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
  'composer.segmentsPlaceholder': '输入 @ 选择收件人，再写正文；只有蓝色标签可以寻址。',
  'composer.segmentsHint': 'Enter 发送，Shift+Enter 换行。输入 @ 选择收件人。',
  'composer.ignoredPrefix': '首个收件人之前的文字不会发送：',
  'composer.everyone': '房间内所有成员',
  'composer.candidates': '收件人候选',
  'composer.staleRecipient': '有收件人已不在房间，删除该标签后才能发送。',
  'composer.empty': '没有可发送的正文。',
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
  'context.full': '全量',
  'context.group': '聚合',
  'context.direct': '独立',
  'connection.offline': '连接已断开，显示的是最近一次快照。',
}

const EN: Record<string, string> = {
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
  'composer.segmentsPlaceholder': 'Type @ to pick recipients, then write; only blue tags address.',
  'composer.segmentsHint': 'Enter sends, Shift+Enter adds a line. Type @ to pick a recipient.',
  'composer.ignoredPrefix': 'Text before the first recipient is not sent:',
  'composer.everyone': 'every member of the room',
  'composer.candidates': 'Recipient candidates',
  'composer.staleRecipient': 'A recipient left the room; remove its tag before sending.',
  'composer.empty': 'Nothing addressed to send.',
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
  'context.full': 'full',
  'context.group': 'group',
  'context.direct': 'direct',
  'connection.offline': 'Disconnected; showing the last snapshot.',
}

let translate: (key: string) => string = key => ZH[key] ?? key

export const t = (key: string): string => translate(key)

export interface LocaleSeat {
  register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
  bind(namespace: string): (key: string) => string | undefined
}

/** Register this plugin's dictionaries and bind the active one. */
export function useLocale(ctx: { locale?: LocaleSeat }): () => void {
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
      translate = key => ZH[key] ?? key
    }
    return () => {
      translate = key => ZH[key] ?? key
      dispose()
    }
  } catch {
    return () => {}
  }
}
