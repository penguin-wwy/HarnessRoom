// Generated from browser/src by scripts/build-client.js. Do not edit.
"use strict";
(() => {
  // browser/src/react.ts
  function unbound() {
    throw new Error("dsh-harness-room: React is not bound; call bindReact() inside the module factory");
  }
  var current;
  var h = unbound;
  var Fragment = unbound;
  var hooks = {
    useCallback: unbound,
    useEffect: unbound,
    useMemo: unbound,
    useReducer: unbound,
    useRef: unbound,
    useState: unbound
  };
  function el(type, props, ...children) {
    if (current === void 0) unbound();
    return current.createElement(type, props, ...children);
  }
  function bindReact(value) {
    current = value;
    h = value.createElement;
    Fragment = value.Fragment;
    hooks = {
      useCallback: value.useCallback,
      useEffect: value.useEffect,
      useMemo: value.useMemo,
      useReducer: value.useReducer,
      useRef: value.useRef,
      useState: value.useState
    };
  }

  // browser/src/history-labels.ts
  var labels = {
    "message.user": ["发起请求", "Request"],
    "message.transfer": ["转交", "Handoff"],
    "message.final": ["最终回复", "Final reply"],
    "message.legacy": ["已导入消息", "Imported message"],
    "task.queued": ["投递入队", "Queued"],
    "task.full": ["队列已满", "Queue full"],
    "task.cancelled": ["取消排队", "Removed from queue"],
    "task.retry": ["手动重试", "Manual retry"],
    "task.continued": ["确认继续", "Resumed by user"],
    "execution.prepared": ["准备执行", "Prepared"],
    "execution.intent": ["已登记派发意图", "Dispatch intent saved"],
    "execution.accepted": ["后端已受理", "Accepted by backend"],
    "execution.busy": ["后端忙，未受理", "Busy before admission"],
    "execution.cancelling": ["请求取消", "Cancellation requested"],
    "execution.cancel-requested": ["等待取消确认", "Waiting for cancellation"],
    "execution.completed": ["执行完成", "Completed"],
    "execution.failed": ["执行失败", "Failed"],
    "execution.interrupted": ["执行中断，结果待核对", "Interrupted, outcome unknown"],
    "execution.released": ["已解除原占用", "Reservation released"],
    "execution.cancelled": ["确认取消", "Cancelled"],
    "execution.refused": ["后端拒绝", "Refused"],
    "execution.truncated": ["回复截断", "Truncated"],
    "execution.retrying": ["后端正在重试", "Backend retry"],
    "execution.located": ["已关联原生回合", "Turn linked"],
    "interaction.approval": ["请求审批", "Approval requested"],
    "interaction.input": ["请求补充信息", "Question asked"],
    "interaction.allow_once": ["用户允许一次", "User allowed once"],
    "interaction.deny": ["用户拒绝", "User declined"],
    "interaction.answered": ["用户已回答", "User answered"],
    "interaction.submitted": ["已向原连接提交", "Submitted to original connection"],
    "interaction.resolved": ["后端确认请求结束", "Resolved by backend"],
    "interaction.expired": ["请求已失效", "Request expired"],
    "interaction.unknown": ["交互结果未核实", "Interaction unconfirmed"],
    "ack.confirmed": ["Worker 已确认结果", "Worker acknowledged"],
    "ack.detached": ["原连接失效，确认未知", "Original connection lost"],
    "room.archived": ["房间已归档", "Room archived"],
    "room.history-policy": ["更新增量历史设置", "History limits changed"],
    "history.imported": ["已导入旧记录", "History imported"],
    "member.stopping": ["停止接收任务", "Stopping admission"],
    "member.added": ["成员加入", "Member added"],
    "member.removed": ["移除成员", "Member removed"],
    "member.reset-requested": ["请求重置", "Reset requested"],
    "member.reset": ["已重置会话", "Conversation reset"],
    "member.recovered": ["已核对原会话", "Conversation verified"],
    "member.model": ["更新模型设置", "Model settings changed"],
    "member.permissions": ["已更新权限设置", "Permission settings changed"],
    "member.paused": ["成员已暂停", "Member paused"],
    "member.resumed": ["成员已重新连接", "Member reconnected"]
  };
  function historyLabels(locale) {
    return Object.fromEntries(Object.entries(labels).map(([name, values]) => ["timeline." + name, values[locale === "zh" ? 0 : 1]]));
  }

  // browser/src/locale.ts
  var NAMESPACE = "dsh-harness-room";
  var ZH = {
    ...historyLabels("zh"),
    "model.load": "读取模型",
    "model.refresh": "刷新目录",
    "model.next": "保存后从下一次任务生效，当前执行不受影响。",
    "model.save": "保存模型设置",
    "model.effort": "推理强度",
    "model.default": "跟随后端",
    "model.unknown": "未提供可选档位",
    "model.waiting": "读取模型后可选",
    "model.pair": "请同时指定 Provider 和模型，或将两项都留空。",
    "model.unverified": "未验证",
    "model.invalid": "请检查 Provider 与模型 ID 是否匹配。",
    "model.invalidEffort": "当前模型不支持此推理强度，请刷新目录后重新选择。",
    "model.locked": "当前 Codex 会话已绑定 Provider。如需更换，请先确认重置会话。",
    "model.stale": "模型设置已更新。请关闭并重新打开，核对后再保存。",
    "model.busy": "成员正在处理其他配置，请稍后重试。",
    "model.failed": "模型设置请求失败，请刷新后重试。",
    "model.loading": "正在读取模型…",
    "model.login": "请在宿主环境登录后重新读取。",
    "model.probeHint": "读取目录会临时打开 ACP 会话，不发送模型请求。",
    "model.unavailable": "目录暂不可用，仍可手填模型 ID。",
    "model.partial": "目录可能不完整。",
    "model.custom": "自定义 ID",
    "model.customProvider": "自定义 Provider",
    "model.fromList": "从列表选择",
    "env.title": "环境检查",
    "startup.writer-busy": "已有其他宿主在写入此房间目录。请先关闭该宿主，再重新加载插件。",
    "startup.unsupported-sqlite": "当前 Node 缺少所需的 SQLite 支持。请检查宿主的运行版本，再重新加载插件。",
    "startup.missing-database": "当前选用的数据库缺失。请将已验证的备份还原到新目录。",
    "startup.invalid-store": "无法验证房间存储。请检查数据目录、权限和存储版本，再重新加载插件。",
    "env.host": "宿主与存储",
    "env.storage": "房间数据",
    "env.memory": "临时模式",
    "env.custom": "自定义存储",
    "env.sqlite": "SQLite",
    "env.json": "JSON 兼容模式",
    "env.tools": "外部连接",
    "env.registered": "服务已注册",
    "env.available": "可用",
    "env.missing": "未找到",
    "env.unavailable": "无法连接",
    "env.failed": "无法确认版本",
    "env.timeout": "检查超时",
    "env.unsupported": "缺少所需功能",
    "env.ok": "版本兼容",
    "env.attention": "不在支持范围",
    "env.unknown": "未确认",
    "env.authenticated": "已登录",
    "env.not-logged-in": "未登录",
    "env.not-required": "无需默认账号",
    "env.connected": "已连接",
    "env.refresh": "重新检查",
    "env.checking": "正在检查本机命令和服务…",
    "env.error": "检查未完成，请稍后重试。",
    "env.nodeHint": "当前 DSH 需要 Node 24.22.3 以上的 24.x 或 26.13.1 及以上版本。",
    "env.daemonHint": "请确认共享 Codex App Server 已启动，且 DSH 使用相同的 CODEX_HOME。",
    "env.scope": "仅检查宿主默认环境。检查不会创建会话或调用模型。登录状态未确认时，请以实际连接结果为准。",
    "history.archives": "已归档",
    "history.title": "历史记录",
    "history.readOnly": "只读",
    "history.messages": "正式消息",
    "history.events": "执行过程",
    "history.task": "查看任务",
    "history.root": "整段协作",
    "history.clear": "清除筛选",
    "history.back": "返回房间",
    "history.list": "归档记录",
    "history.none": "暂无归档房间",
    "history.empty": "此范围内没有记录",
    "history.more": "加载更多",
    "history.failed": "无法读取历史，请刷新后重试。",
    "history.denied": "无权访问这些历史记录。",
    "history.stale": "历史分页已过期，请刷新。",
    "history.scope": "历史记录仅供查看，不会重新执行任务或提交审批。",
    "history.details": "关联信息",
    "history.legacy": "旧记录缺少完整执行时序",
    "history.unavailable": "未取得原生记录引用",
    "history.session_only": "仅有会话引用",
    "history.turn_mapped": "已关联原生回合",
    "history.trigger": "触发消息",
    "history.event": "事件",
    "history.until": "记录截至事件",
    "history.taskId": "任务",
    "history.runId": "执行",
    "history.member": "成员",
    "history.group": "收件人组",
    "history.interaction": "交互",
    "history.messageId": "消息",
    "history.rootId": "根消息",
    "entry.label": "小队群聊",
    "page.title": "小队群聊",
    "page.subtitle": "把不同后端放进同一个房间，用 @ 点名让谁回复",
    "rooms.title": "房间",
    "rooms.empty": "暂无活动房间",
    "rooms.emptyHint": "建一个房间，再加入 DSH、Codex、Kimi 或 MiniMax 成员。",
    "rooms.new": "新建房间",
    "rooms.namePlaceholder": "房间名字，例如 发布评审",
    "rooms.create": "创建",
    "rooms.cancel": "取消",
    "rooms.archive": "归档房间",
    "rooms.confirmArchive": "归档该房间：历史保留，仅供只读查询",
    "rooms.contextMode": "上下文模式",
    "limits.label": "增量历史",
    "limits.unlimited": "不截断",
    "limits.messages": "按消息条数",
    "limits.characters": "按正文长度",
    "limits.both": "按条数和长度",
    "limits.messagesLabel": "最多消息条数",
    "limits.charactersLabel": "最多正文字数",
    "limits.count": "最近 {n} 条",
    "limits.length": "最近 {n} 字",
    "limits.unlimitedHint": "发送尚未投递的全部可见历史。历史较长时可能增加模型用量。",
    "limits.messagesHint": "保留最近的可见消息，每条都保留完整正文。",
    "limits.charactersHint": "从最新消息往前计数。超出上限时，保留该条正文的末尾。",
    "limits.bothHint": "从最新消息往前，达到任一上限就停止。超长正文保留末尾。",
    "limits.next": "仅影响新准备的任务。当前请求不计入上限。",
    "limits.invalid": "上限必须是正整数。",
    "limits.save": "保存设置",
    "limits.stale": "其他窗口已更新设置，请重新打开后核对。",
    "limits.failed": "保存失败，请刷新后重试。",
    "limits.cut": "历史已截取",
    "limits.cutHint": "本次按房间设置截取了增量历史。原始消息和当前请求保持完整。",
    "members.title": "成员",
    "members.add": "添加成员",
    "members.empty": "还没有成员",
    "members.emptyHint": "先加一个成员，它才能真正回复。",
    "members.remove": "移除",
    "members.removeHint": "移除成员：取消其等待中的任务，历史消息保留",
    "members.placeholderName": "名字，例如 Codex",
    "members.placeholderHandle": "handle（可空，默认取名字）",
    "members.placeholderRole": "角色，例如 实现 / 评审",
    "members.placeholderCwd": "工作目录（可空，默认用房间目录）",
    "members.placeholderModel": "模型（可空）",
    "members.codexModel": "模型 ID（可自定义）",
    "members.codexModelHint": "填写模型 ID（区分大小写），留空使用 Codex 默认值",
    "model.configured": "已配置，后端未确认",
    "model.reasoning": "推理强度",
    "members.placeholderBrief": "角色说明：职责、边界、输出要求",
    "members.preset": "预设",
    "members.placeholderPreset": "Agent 预设 ID（可空，默认 standard）",
    "members.provider": "Provider",
    "members.placeholderProvider": "模型 Provider（可空）",
    "members.modelDsh": "模型（provider/model）",
    "members.cwdHint": "留空则使用房间目录：",
    "members.error.name": "请填写成员名字。",
    "members.error.handle": "handle 只能包含 a-z、0-9、- 和 _，最长 32 个字符。",
    "members.error.reserved": "all 是保留字，不能用作 handle。",
    "members.error.duplicate": "该 handle 在本房间已被占用，请换一个。",
    "members.error.unavailable": "后端不可用：确认产品已安装并已登录后重试。",
    "members.error.transport": "该产品不支持所选连接方式。",
    "members.error.backend": "该后端当前不可用，请重新加载能力或选择其他后端。",
    "members.error.permission": "该后端不支持所选权限值。",
    "members.save": "加入房间",
    "members.fieldName": "名字",
    "members.fieldKind": "后端",
    "members.fieldHandle": "Handle",
    "members.fieldRole": "角色",
    "members.fieldCwd": "工作目录",
    "members.fieldModel": "模型",
    "members.fieldTransport": "连接方式",
    "members.connectionPlaceholder": "选择连接方式",
    "members.kimiWebNotice": "创建时会尝试将会话加入 Kimi CLI 和 Kimi Web 列表。",
    "members.kimiWebHint": "已加入 Kimi CLI 和 Web 列表。请在群聊中继续操作，避免同时写入。",
    "members.kimiWebUnknown": "Web 未确认",
    "members.kimiWebFailed": "无法确认 Kimi Web 可见性。原 ACP 会话仍可使用。",
    "members.capabilitiesLoading": "正在读取后端能力…",
    "members.capabilitiesError": "无法读取后端能力。",
    "members.capabilitiesEmpty": "当前没有可用的后端。",
    "members.capabilitiesRetry": "重新加载",
    "delivery.accepted": "已受理",
    "delivery.running": "运行中",
    "delivery.replied": "已回复",
    "delivery.failed": "失败",
    "delivery.cancelled": "已取消",
    "delivery.streaming": "正在回复…",
    "delivery.cancelling": "正在取消",
    "delivery.uncertain": "结果不明，需先恢复",
    "delivery.pastInterruption": "历史中断，原执行结果未核实",
    "delivery.signIn": "需要登录。请在运行 DSH 的环境中登录对应的 Agent 后重试。",
    "delivery.resumeFailed": "无法恢复原会话。请检查登录账号和会话是否仍可用。",
    "delivery.unsupported": "后端不支持当前配置，请核对模型 ID、大小写和权限。",
    "delivery.unavailable": "无法连接。请检查本机的 Agent 程序或服务是否可用。",
    "members.fieldPermission": "权限",
    "permission.defaultDeny": "默认（拒绝工具请求）",
    "permission.defaultAppServer": "默认（只读）",
    "permission.sourceNative": "后端原生权限",
    "permission.sourceLocal": "插件本地审批策略，仅处理后端发出的请求",
    "permission.unconfirmed": "尚未确认",
    "permission.unknown": "无法确认",
    "permission.pending": "待生效",
    "permission.applied": "已生效",
    "permission.rejected": "已拒绝",
    "permission.inherited": "沿用默认配置",
    "permission.desired": "期望设置",
    "permission.effective": "上次确认生效",
    "permission.choose": "选择新设置",
    "permission.save": "保存权限",
    "permission.saving": "正在提交…",
    "permission.restore": "恢复默认",
    "permission.close": "关闭",
    "permission.immediate": "本地策略立即生效，不会自动批准已挂起的请求。",
    "permission.next-turn": "从下一轮执行开始应用，当前任务不受影响。",
    "permission.next-session": "下次建立会话时应用，当前会话不会被中断。",
    "permission.syncing": "已提交，正在同步房间状态。",
    "permission.refusedHint": "后端拒绝了设置。请选择其他值或恢复默认，后续任务已暂停。",
    "permission.unknownHint": "未能确认权限。请重新设置或恢复默认，后续任务已暂停。",
    "permission.conflict": "权限已被其他操作修改。请核对最新设置后重新选择。",
    "permission.busy": "成员正在处理上一次修改，请稍后重试。",
    "permission.denied": "你没有修改此房间权限的授权。",
    "permission.removed": "该成员已离开房间。",
    "permission.recovery": "请先恢复中断的会话。",
    "permission.failed": "无法确认提交结果，请核对房间状态后重试。",
    "permission.readOnlyRoute": "当前连接没有可编辑的权限字段。",
    "members.permissionDefault": "默认",
    "members.permissionUnset": "未设置",
    "members.permissionMultiple": "该后端需要同时配置多个权限字段，当前创建接口不支持。",
    "members.permissionStringOnly": "当前创建接口只支持字符串权限值，其他类型的选项未显示。",
    "permission.allow": "自动允许工具",
    "permission.readOnly": "只读",
    "permission.reject": "拒绝工具",
    "permission.workspaceWrite": "工作区写入",
    "transport.acp": "ACP",
    "transport.app-server": "App Server",
    "transport.cli": "CLI",
    "backend.mode.native": "宿主原生",
    "backend.mode.persistent": "长连接",
    "backend.mode.oneshot": "单次执行",
    "backend.streaming": "流式",
    "backend.resultOnly": "仅最终结果",
    "composer.singleRound": "仅本轮回复",
    "composer.singleRoundHint": "本条消息不能转交，发送后自动关闭。",
    "chat.delegationBlocked": "未转交",
    "chat.delegationBlockedHint": "用户选择了仅本轮回复，这次转交没有创建任务。",
    "composer.singleRoundUnsupported": "当前宿主不支持仅本轮回复。请升级宿主或取消勾选。",
    "composer.send": "发送",
    "composer.sending": "发送中…",
    "composer.segmentsPlaceholder": "输入 @ 选择收件人，再写正文；只有蓝色标签可以寻址。",
    "composer.segmentsHint": "Enter 发送，Shift+Enter 换行。输入 @ 选择收件人。",
    "composer.ignoredPrefix": "首个收件人之前的文字不会发送：",
    "composer.everyone": "房间内所有成员",
    "composer.candidates": "收件人候选",
    "composer.staleRecipient": "有收件人已不在房间，删除该标签后才能发送。",
    "composer.empty": "没有可发送的正文。",
    "monitor.task": "任务",
    "monitor.details": "详情",
    "monitor.refresh": "刷新",
    "monitor.start": "开始",
    "monitor.last": "最近活动",
    "monitor.noActivity": "尚未收到活动",
    "monitor.silent": "暂无新进展",
    "monitor.unavailable": "无法核对当前执行，请刷新",
    "monitor.omitted": "仅显示最近的部分记录",
    "monitor.live": "实时",
    "monitor.last_known": "上次观测",
    "monitor.session": "会话累计",
    "monitor.execution": "本次执行",
    "monitor.initializing": "初始化中",
    "monitor.generating": "正在生成",
    "monitor.requesting_model": "正在请求模型",
    "monitor.executing_tool": "执行工具中",
    "monitor.compacting": "整理上下文",
    "monitor.restoring": "恢复中",
    "monitor.waiting_approval": "等待审批",
    "monitor.waiting_input": "等待回答",
    "monitor.retrying": "后端正在重试",
    "monitor.waiting": "等待后端更新",
    "connection.unresponsive": "Worker 暂无响应",
    "connection.disconnected": "后端已断开",
    "connection.connected": "已连接",
    "connection.unknown": "连接状态未知",
    "connection.recovering": "核对连接中",
    "connection.connecting": "正在连接",
    "wait.member": "等待成员空闲",
    "wait.server-busy": "等待后端容量",
    "wait.ack-limit": "等待结果确认",
    "wait.permission-pending": "等待应用权限",
    "wait.permission-blocked": "请先核对权限",
    "wait.paused": "已暂停",
    "wait.review-queue": "等待确认继续",
    "queue.title": "任务已暂停",
    "queue.room": "使用房间工作目录",
    "queue.member": "使用成员指定的工作目录",
    "queue.incomplete": "未能核对完整任务，请刷新房间。",
    "queue.review": "核对队列",
    "queue.hint": "以下任务尚未启动。请先检查内容、工作目录和权限。可以在消息回执中取消个别任务。",
    "queue.all": "继续所列任务",
    "queue.first": "只继续第一项",
    "queue.blocked": "成员仍受阻，请先核对会话、执行状态和权限。",
    "wait.recovery-required": "请先核对中断的会话",
    "wait.member-control": "等待会话操作",
    "tool.command": "执行命令",
    "tool.write": "修改文件",
    "tool.read": "读取",
    "tool.other": "工具",
    "tool.running": "进行中",
    "tool.waiting": "等待中",
    "tool.unconfirmed": "未收到结束状态",
    "tool.completed": "已完成",
    "tool.failed": "失败",
    "file.create": "新建",
    "file.modify": "修改",
    "file.delete": "删除",
    "outcome.completed": "完成",
    "outcome.failed": "失败",
    "outcome.interrupted": "中断",
    "outcome.cancelled": "已取消",
    "outcome.truncated": "输出截断",
    "outcome.refused": "后端拒绝",
    "permission.ask": "收到请求时询问",
    "permission.never": "不请求审批",
    "permission.onRequest": "按需审批",
    "permission.approval": "审批策略",
    "permission.restoreAll": "全部恢复默认",
    "interaction.optIn": "接收后端非敏感追问",
    "interaction.approval": "工具审批",
    "interaction.input": "用户追问",
    "interaction.allow_once": "允许一次",
    "interaction.deny": "拒绝",
    "interaction.pending": "等待决定",
    "interaction.submitting": "正在确认",
    "interaction.submitted": "已提交，等待后端",
    "interaction.resolved": "请求已解决",
    "interaction.expired": "请求已失效",
    "interaction.unknown": "无法确认送达，请先核对",
    "interaction.choose": "选择回答",
    "interaction.answer": "提交回答",
    "wait.global-limit": "等待全局名额",
    "wait.room-limit": "等待房间名额",
    "workspace.shared": "共享工作区",
    "workspace.hint": "其他任务正在使用同一工作区，具体文件是否重叠尚未确认。",
    "delivery.invalidCwd": "工作目录无法访问",
    "delivery.inputTooLarge": "输入超过系统命令行长度限制，任务未发送。长历史建议使用长连接成员。",
    "delivery.removing": "正在移除成员，未派发",
    "wait.unresolved-limit": "有执行结果待核实",
    "action.verifyFirst": "执行结果仍未核实。请先恢复成员会话，或检查外部任务后确认重置。",
    "action.cancel": "取消",
    "action.queued": "保留排队任务",
    "action.external": "原任务可能仍在外部运行",
    "action.sideEffects": "原执行可能已产生影响，确认重试？",
    "action.changed": "目标状态已变化，请核对最新回执后再操作。",
    "action.denied": "当前身份无权操作，请确认 DSH 登录状态。",
    "action.unconfirmed": "无法核实原会话，任务仍暂停。",
    "action.retry": "重试",
    "action.recover": "恢复",
    "action.reset": "重置",
    "action.resetConfirm": "重置会放弃旧对话绑定",
    "action.confirm": "确认",
    "reply.to": "回复",
    "banner.error": "出错了",
    "banner.dismiss": "知道了",
    "chat.empty": "房间还没有消息。发一条 @成员 的消息开始。",
    "chat.you": "我",
    "chat.system": "系统",
    "chat.memberFailed": "运行失败",
    "loading": "正在读取房间…",
    "retry": "重试",
    "noRoom": "先选一个房间，或新建一个。",
    "kind.dsh": "DSH",
    "kind.codex": "Codex",
    "kind.kimi": "Kimi Code",
    "kind.mcode": "MiniMax Code",
    "status.idle": "空闲",
    "status.running": "运行中",
    "status.error": "失败",
    "context.full": "全量",
    "context.group": "聚合",
    "context.direct": "独立",
    "connection.offline": "连接已断开，显示的是最近一次快照。"
  };
  var EN = {
    ...historyLabels("en"),
    "model.load": "Load models",
    "model.refresh": "Refresh catalog",
    "model.next": "New settings apply to the next task. The active turn continues unchanged.",
    "model.save": "Save model settings",
    "model.effort": "Reasoning effort",
    "model.default": "Backend default",
    "model.unknown": "No available levels",
    "model.waiting": "Load models first",
    "model.pair": "Choose both a provider and a model, or leave both blank.",
    "model.unverified": "Unverified",
    "model.invalid": "Check the provider and model ID.",
    "model.invalidEffort": "This model cannot confirm that effort level. Refresh and choose again.",
    "model.locked": "This Codex session is bound to its provider. Reset the session before changing providers.",
    "model.stale": "Settings changed. Reopen this panel and review them before saving.",
    "model.busy": "Another member operation is in progress. Try again shortly.",
    "model.failed": "Model request failed. Refresh and try again.",
    "model.loading": "Loading models…",
    "model.login": "Sign in on the host, then load models again.",
    "model.probeHint": "Loading opens a temporary ACP session without sending a prompt.",
    "model.unavailable": "Catalog unavailable. You can still enter a model ID.",
    "model.partial": "Catalog may be incomplete.",
    "model.custom": "Custom ID",
    "model.customProvider": "Custom provider",
    "model.fromList": "Choose from list",
    "env.title": "Environment",
    "startup.writer-busy": "Another host is writing to this room directory. Stop it and reload the plugin.",
    "startup.unsupported-sqlite": "This Node installation lacks required SQLite support. Check your host version and reload the plugin.",
    "startup.missing-database": "The selected database is missing. Restore a verified backup to a new directory.",
    "startup.invalid-store": "Cannot verify room storage. Check the directory, permissions and store version before reloading the plugin.",
    "env.host": "Host and storage",
    "env.storage": "Room data",
    "env.memory": "Temporary",
    "env.custom": "Custom store",
    "env.sqlite": "SQLite",
    "env.json": "JSON compatibility",
    "env.tools": "External connections",
    "env.registered": "Registered",
    "env.available": "Available",
    "env.missing": "Not found",
    "env.unavailable": "Unavailable",
    "env.failed": "Version unavailable",
    "env.timeout": "Check timed out",
    "env.unsupported": "Missing required features",
    "env.ok": "Compatible",
    "env.attention": "Outside supported range",
    "env.unknown": "Unverified",
    "env.authenticated": "Signed in",
    "env.not-logged-in": "Signed out",
    "env.not-required": "No default account required",
    "env.connected": "Connected",
    "env.refresh": "Check again",
    "env.checking": "Checking local commands and services…",
    "env.error": "Check failed. Please try again.",
    "env.nodeHint": "This DSH requires Node 24.x from 24.22.3, or Node 26.13.1 or newer.",
    "env.daemonHint": "Check that the shared Codex App Server is running and DSH uses the same CODEX_HOME.",
    "env.scope": "Checks the default host environment without creating sessions or calling models. Unverified logins are checked by the backend during normal use.",
    "history.archives": "Archived",
    "history.title": "History",
    "history.readOnly": "Read only",
    "history.messages": "Messages",
    "history.events": "Execution history",
    "history.task": "View task",
    "history.root": "Full thread",
    "history.clear": "Clear filter",
    "history.back": "Back to rooms",
    "history.list": "Archived rooms",
    "history.none": "No archived rooms",
    "history.empty": "No records in this selection",
    "history.more": "Load more",
    "history.failed": "History unavailable. Refresh to try again.",
    "history.denied": "Access to history denied.",
    "history.stale": "This page expired. Refresh history.",
    "history.scope": "Browsing history never executes tasks or submits approvals.",
    "history.details": "References",
    "history.legacy": "Imported with limited execution history",
    "history.unavailable": "No native reference",
    "history.session_only": "Session reference only",
    "history.turn_mapped": "Native turn linked",
    "history.trigger": "In reply to",
    "history.event": "Event",
    "history.until": "Through event",
    "history.taskId": "Task",
    "history.runId": "Execution",
    "history.member": "Member",
    "history.group": "Recipient group",
    "history.interaction": "Interaction",
    "history.messageId": "Message",
    "history.rootId": "Root message",
    "entry.label": "Squad rooms",
    "page.title": "Squad rooms",
    "page.subtitle": "One room for different backends; @-mention the members that should answer",
    "rooms.title": "Rooms",
    "rooms.empty": "No active rooms",
    "rooms.emptyHint": "Create a room, then add DSH, Codex, Kimi or MiniMax members.",
    "rooms.new": "New room",
    "rooms.namePlaceholder": "Room name, such as release review",
    "rooms.create": "Create",
    "rooms.cancel": "Cancel",
    "rooms.archive": "Archive room",
    "rooms.confirmArchive": "Archive this room: history stays, read-only",
    "rooms.contextMode": "Context mode",
    "limits.label": "Incremental history",
    "limits.unlimited": "No limit",
    "limits.messages": "By message count",
    "limits.characters": "By character count",
    "limits.both": "Both limits",
    "limits.messagesLabel": "Maximum messages",
    "limits.charactersLabel": "Maximum characters",
    "limits.count": "Last {n} messages",
    "limits.length": "Last {n} characters",
    "limits.unlimitedHint": "Send all unseen visible history. Long histories can increase model usage.",
    "limits.messagesHint": "Keep the most recent visible messages with their complete text.",
    "limits.charactersHint": "Count from the newest message. Keep the end of a message that crosses the limit.",
    "limits.bothHint": "Keep recent history up to either limit, retaining the end of any partially included message.",
    "limits.next": "Applies to newly prepared tasks. The current request is always included in full.",
    "limits.invalid": "Enter positive whole numbers for the limits.",
    "limits.save": "Save settings",
    "limits.stale": "Settings changed in another window. Reopen to review.",
    "limits.failed": "Settings could not be saved. Refresh and try again.",
    "limits.cut": "History limited",
    "limits.cutHint": "The room limits shortened this input’s history. Original messages and the current request are intact.",
    "members.title": "Members",
    "members.add": "Add member",
    "members.empty": "No members yet",
    "members.emptyHint": "Add at least one member before chatting.",
    "members.remove": "Remove",
    "members.removeHint": "Remove member: its waiting tasks are cancelled and the history stays",
    "members.placeholderName": "Name, such as Codex",
    "members.placeholderHandle": "Handle (optional, defaults to the name)",
    "members.placeholderRole": "Role, such as implementer or reviewer",
    "members.placeholderCwd": "Working directory (optional)",
    "members.placeholderModel": "Model (optional)",
    "members.placeholderBrief": "Role card: responsibilities, boundaries, output expectations",
    "members.preset": "Preset",
    "members.placeholderPreset": "Agent preset id (optional, defaults to standard)",
    "members.provider": "Provider",
    "members.placeholderProvider": "Model provider (optional)",
    "members.modelDsh": "Model (provider/model)",
    "members.cwdHint": "Blank uses the room directory: ",
    "members.error.name": "Enter a member name.",
    "members.error.handle": 'A handle is 1-32 characters of a-z, 0-9, "-" or "_".',
    "members.error.reserved": "all is reserved and cannot be a handle.",
    "members.error.duplicate": "That handle is already taken in this room; pick another.",
    "members.error.unavailable": "The backend is unavailable: install and sign in to the product, then retry.",
    "members.error.transport": "That product does not support the selected transport.",
    "members.error.backend": "That backend is not available; reload capabilities or choose another backend.",
    "members.error.permission": "The selected permission is not supported by this backend.",
    "members.save": "Join room",
    "members.fieldName": "Name",
    "members.fieldKind": "Backend",
    "members.fieldHandle": "Handle",
    "members.fieldRole": "Role",
    "members.fieldCwd": "Working directory",
    "members.fieldModel": "Model",
    "members.fieldTransport": "Connection",
    "members.connectionPlaceholder": "Choose a connection",
    "members.kimiWebNotice": "New sessions will request visibility in Kimi CLI and Kimi Web.",
    "members.kimiWebHint": "Listed in Kimi CLI and Web. Keep sending from the room to avoid concurrent edits.",
    "members.kimiWebUnknown": "Web unconfirmed",
    "members.kimiWebFailed": "Kimi Web visibility could not be confirmed. The ACP session remains available.",
    "members.capabilitiesLoading": "Loading backend capabilities…",
    "members.capabilitiesError": "Could not load backend capabilities.",
    "members.capabilitiesEmpty": "No backends are available.",
    "members.capabilitiesRetry": "Reload",
    "members.codexModel": "Model ID (custom allowed)",
    "members.codexModelHint": "Case-sensitive model ID. Leave blank for the Codex default",
    "model.configured": "Configured, unconfirmed",
    "model.reasoning": "Reasoning effort",
    "delivery.accepted": "accepted",
    "delivery.running": "running",
    "delivery.replied": "replied",
    "delivery.failed": "failed",
    "delivery.cancelled": "cancelled",
    "delivery.streaming": "replying…",
    "delivery.cancelling": "cancelling",
    "delivery.uncertain": "Outcome unknown. Recover first.",
    "delivery.pastInterruption": "Past interruption. The original outcome remains unknown.",
    "delivery.signIn": "Sign in to this agent in the environment running DSH, then retry.",
    "delivery.resumeFailed": "Could not resume the session. Check the account and the saved session.",
    "delivery.unsupported": "Unsupported configuration. Check the exact model ID, capitalization and permissions.",
    "delivery.unavailable": "Could not connect. Check the local agent installation or service.",
    "members.fieldPermission": "Permission",
    "permission.defaultDeny": "Default (deny tool requests)",
    "permission.defaultAppServer": "Default (read-only)",
    "permission.sourceNative": "Backend-native permission",
    "permission.sourceLocal": "Local policy for requests the backend sends",
    "permission.unconfirmed": "Not yet confirmed",
    "permission.unknown": "Unconfirmed",
    "permission.pending": "Pending",
    "permission.applied": "Applied",
    "permission.rejected": "Rejected",
    "permission.inherited": "Use backend defaults",
    "permission.desired": "Requested",
    "permission.effective": "Last confirmed",
    "permission.choose": "Choose a new setting",
    "permission.save": "Save permissions",
    "permission.saving": "Submitting…",
    "permission.restore": "Restore defaults",
    "permission.close": "Close",
    "permission.immediate": "The local policy takes effect immediately. Pending requests still need approval.",
    "permission.next-turn": "Applies on the next turn. The current task continues unchanged.",
    "permission.next-session": "Applies when the next session starts. The current session continues.",
    "permission.syncing": "Submitted. Waiting for the room to sync.",
    "permission.refusedHint": "The backend rejected the setting. New work is paused. Choose another value or restore defaults.",
    "permission.unknownHint": "The backend could not confirm the setting. New work is paused. Set permissions again or restore defaults.",
    "permission.conflict": "Permissions changed elsewhere. Review the latest settings and choose again.",
    "permission.busy": "A previous change is still in progress. Try again shortly.",
    "permission.denied": "You cannot edit permissions in this room.",
    "permission.removed": "This member has left the room.",
    "permission.recovery": "Recover the interrupted session first.",
    "permission.failed": "Could not confirm submission. Check the room state before retrying.",
    "permission.readOnlyRoute": "This connection has no editable permission settings.",
    "members.permissionDefault": "Default",
    "members.permissionUnset": "Not set",
    "members.permissionMultiple": "This backend needs several permission fields at once; the current create operation does not support that.",
    "members.permissionStringOnly": "The current create operation only accepts string permission values; other option types are hidden.",
    "permission.allow": "Auto-allow tools",
    "permission.readOnly": "Read-only",
    "permission.reject": "Reject tools",
    "permission.workspaceWrite": "Workspace write",
    "transport.acp": "ACP",
    "transport.app-server": "App Server",
    "transport.cli": "CLI",
    "backend.mode.native": "Host-native",
    "backend.mode.persistent": "Persistent",
    "backend.mode.oneshot": "One-shot",
    "backend.streaming": "Streaming",
    "backend.resultOnly": "Final result only",
    "composer.singleRound": "One round only",
    "composer.singleRoundHint": "No delegation for this message. Resets after sending.",
    "chat.delegationBlocked": "Delegation blocked",
    "chat.delegationBlockedHint": "The sender requested one round only. No follow-up task was created.",
    "composer.singleRoundUnsupported": "This host cannot limit replies to one round. Update the host or uncheck the option.",
    "composer.send": "Send",
    "composer.sending": "Sending…",
    "composer.segmentsPlaceholder": "Type @ to pick recipients, then write; only blue tags address.",
    "composer.segmentsHint": "Enter sends, Shift+Enter adds a line. Type @ to pick a recipient.",
    "composer.ignoredPrefix": "Text before the first recipient is not sent:",
    "composer.everyone": "every member of the room",
    "composer.candidates": "Recipient candidates",
    "composer.staleRecipient": "A recipient left the room; remove its tag before sending.",
    "composer.empty": "Nothing addressed to send.",
    "monitor.task": "Task",
    "monitor.details": "Details",
    "monitor.refresh": "Refresh",
    "monitor.start": "Started",
    "monitor.last": "Last activity",
    "monitor.noActivity": "No activity yet",
    "monitor.silent": "No recent activity",
    "monitor.unavailable": "Could not verify this execution. Refresh to try again.",
    "monitor.omitted": "Some records are omitted",
    "monitor.live": "Live",
    "monitor.last_known": "Last observed",
    "monitor.session": "Session total",
    "monitor.execution": "This execution",
    "monitor.initializing": "Initializing",
    "monitor.generating": "Generating",
    "monitor.requesting_model": "Requesting model",
    "monitor.executing_tool": "Running tools",
    "monitor.compacting": "Compacting context",
    "monitor.restoring": "Restoring",
    "monitor.waiting_approval": "Awaiting approval",
    "monitor.waiting_input": "Awaiting input",
    "monitor.retrying": "Backend retrying",
    "monitor.waiting": "Waiting for the backend",
    "connection.unresponsive": "Worker unresponsive",
    "connection.disconnected": "Backend disconnected",
    "connection.connected": "Connected",
    "connection.unknown": "Connection unknown",
    "connection.recovering": "Checking connection",
    "connection.connecting": "Connecting",
    "wait.member": "Waiting for member",
    "wait.server-busy": "Waiting for backend capacity",
    "wait.ack-limit": "Waiting for acknowledgement",
    "wait.permission-pending": "Applying permissions",
    "wait.permission-blocked": "Review permissions",
    "wait.paused": "Paused",
    "wait.review-queue": "Awaiting queue review",
    "queue.title": "Paused tasks",
    "queue.review": "Review queue",
    "queue.room": "Room working directory",
    "queue.member": "Member-specific working directory",
    "queue.incomplete": "Some original inputs are unavailable. Refresh this room.",
    "queue.hint": "Review pending inputs, workspaces and permissions before continuing. Cancel individual tasks on their receipts.",
    "queue.all": "Continue listed tasks",
    "queue.first": "Continue first only",
    "queue.blocked": "Check this member’s session, activity and permissions before continuing.",
    "wait.recovery-required": "Check interrupted session",
    "wait.member-control": "Waiting for session control",
    "tool.command": "Command",
    "tool.write": "Edit",
    "tool.read": "Read",
    "tool.other": "Tool",
    "tool.running": "Running",
    "tool.waiting": "Waiting",
    "tool.unconfirmed": "No final status reported",
    "tool.completed": "Completed",
    "tool.failed": "Failed",
    "file.create": "Created",
    "file.modify": "Changed",
    "file.delete": "Deleted",
    "outcome.completed": "Completed",
    "outcome.failed": "Failed",
    "outcome.interrupted": "Interrupted",
    "outcome.cancelled": "Cancelled",
    "outcome.truncated": "Truncated",
    "outcome.refused": "Refused",
    "permission.ask": "Ask on approval requests",
    "permission.never": "Never ask",
    "permission.onRequest": "On request",
    "permission.approval": "Approval policy",
    "permission.restoreAll": "Restore all defaults",
    "interaction.optIn": "Accept non-sensitive questions",
    "interaction.approval": "Tool approval",
    "interaction.input": "Question",
    "interaction.allow_once": "Allow once",
    "interaction.deny": "Deny",
    "interaction.pending": "Awaiting decision",
    "interaction.submitting": "Submitting",
    "interaction.submitted": "Submitted, waiting for backend",
    "interaction.resolved": "Resolved",
    "interaction.expired": "Expired",
    "interaction.unknown": "Delivery unconfirmed. Check the backend.",
    "interaction.choose": "Choose an answer",
    "interaction.answer": "Submit answer",
    "wait.global-limit": "Waiting for global capacity",
    "wait.room-limit": "Waiting for room capacity",
    "workspace.shared": "Shared workspace",
    "workspace.hint": "Other tasks are using this workspace. This does not establish a file conflict.",
    "delivery.invalidCwd": "Working directory unavailable",
    "delivery.inputTooLarge": "The input exceeds the system command-line limit. Nothing was sent. Use a persistent member for long histories.",
    "delivery.removing": "Member being removed. Task was never dispatched.",
    "wait.unresolved-limit": "Waiting for an interrupted execution to be verified",
    "action.verifyFirst": "Verify the interrupted session or check for external work before resetting it.",
    "action.cancel": "Cancel",
    "action.queued": "Queued tasks retained",
    "action.external": "The original task may still run externally",
    "action.sideEffects": "The original attempt may have had side effects. Retry?",
    "action.changed": "The target changed. Check its latest status before acting.",
    "action.denied": "You cannot perform this action. Check your DSH login.",
    "action.unconfirmed": "The original session could not be verified. Work stays paused.",
    "action.retry": "Retry",
    "action.recover": "Recover",
    "action.reset": "Reset",
    "action.resetConfirm": "Reset abandons the old conversation",
    "action.confirm": "Confirm",
    "reply.to": "reply to",
    "banner.error": "Something went wrong",
    "banner.dismiss": "Dismiss",
    "chat.empty": "No messages yet. Mention a member to start.",
    "chat.you": "You",
    "chat.system": "System",
    "chat.memberFailed": "Run failed",
    "loading": "Loading rooms…",
    "retry": "Retry",
    "noRoom": "Select a room, or create one.",
    "kind.dsh": "DSH",
    "kind.codex": "Codex",
    "kind.kimi": "Kimi Code",
    "kind.mcode": "MiniMax Code",
    "status.idle": "idle",
    "status.running": "running",
    "status.error": "failed",
    "context.full": "full",
    "context.group": "group",
    "context.direct": "direct",
    "connection.offline": "Disconnected; showing the last snapshot."
  };
  var translate = (key) => ZH[key] ?? key;
  var t = (key) => translate(key);
  function useLocale(ctx) {
    try {
      const locale = ctx.locale;
      if (locale === void 0) return () => {
      };
      const dispose = locale.register(NAMESPACE, { zh: ZH, en: EN });
      try {
        const bound = locale.bind(NAMESPACE);
        translate = (key) => {
          try {
            return bound(key) ?? ZH[key] ?? key;
          } catch {
            return ZH[key] ?? key;
          }
        };
      } catch {
        translate = (key) => ZH[key] ?? key;
      }
      return () => {
        translate = (key) => ZH[key] ?? key;
        dispose();
      };
    } catch {
      return () => {
      };
    }
  }

  // browser/src/components/primitives.ts
  function RoundBadge({ message }) {
    if (message.singleRound) return el("span", { className: "sqr-badge" }, t("composer.singleRound"));
    if (message.delegationBlocked) return el(
      "span",
      { className: "sqr-badge", title: t("chat.delegationBlockedHint") },
      t("chat.delegationBlocked")
    );
    return null;
  }
  function Field({ label, children }) {
    return el(
      "label",
      { className: "sqr-field" },
      el("span", { className: "sqr-field-label" }, label),
      children
    );
  }
  function ModelTags({ info }) {
    if (!info?.model) return null;
    const configured = info.source === "configured";
    const title = configured ? `${info.model} · ${t("model.configured")}` : info.model;
    return el(
      "span",
      { className: "sqr-tags" },
      el("span", { className: "sqr-model" + (configured ? " sqr-configured" : ""), title }, info.model),
      info.reasoningEffort ? el("span", { className: "sqr-effort", title: `${t("model.reasoning")} · ${info.reasoningEffort}` }, info.reasoningEffort) : null
    );
  }
  function memberLabel(from) {
    const { name, handle } = from;
    return name !== void 0 && handle !== void 0 && name.toLowerCase() !== handle ? `${name} @${handle}` : `@${handle ?? name ?? ""}`;
  }
  function RoomIcon({ size }) {
    return el(
      "svg",
      {
        viewBox: "0 0 36 36",
        width: size,
        height: size,
        fill: "none",
        "aria-hidden": true,
        style: { display: "block" }
      },
      el("path", {
        d: "M5.5 13.2a4 4 0 0 1 4-4h10.2a4 4 0 0 1 4 4v4.4a4 4 0 0 1-4 4h-5.1l-4.4 3v-3h-.7a4 4 0 0 1-4-4v-4.4Z",
        fill: "currentColor",
        opacity: 0.92
      }),
      el("path", {
        d: "M21.5 21.6a3.4 3.4 0 0 1 3.4-3.4h2.4a3.4 3.4 0 0 1 3.4 3.4v3a3.4 3.4 0 0 1-3.4 3.4h-.6v2.6l-3.6-2.6h-1.2a3.4 3.4 0 0 1-3.4-3.4v-3Z",
        fill: "currentColor",
        opacity: 0.45
      }),
      el("circle", { cx: 12, cy: 15.4, r: 1.35, fill: "var(--dsw-alias-bg-base)" }),
      el("circle", { cx: 16.6, cy: 15.4, r: 1.35, fill: "var(--dsw-alias-bg-base)" }),
      el("circle", { cx: 21.2, cy: 15.4, r: 1.35, fill: "var(--dsw-alias-bg-base)" })
    );
  }
  function Banner({ message, onDismiss }) {
    return el(
      "div",
      { className: "sqr-banner", role: "alert" },
      el("span", null, `${t("banner.error")}: ${message}`),
      el("button", { type: "button", className: "sqr-banner-close", onClick: onDismiss }, t("banner.dismiss"))
    );
  }

  // browser/src/request-id.ts
  function createRequestId() {
    const crypto = window.crypto;
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = bytes[6] & 15 | 64;
    bytes[8] = bytes[8] & 63 | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  // browser/src/host/http.ts
  var API = "dsh-harness-room/api";
  function createHttpHostV2(options = {}) {
    const catalogListeners = /* @__PURE__ */ new Set();
    const base = (options.base ?? API) + "/v2";
    const request = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    async function call(path, body) {
      const response = await request(base + path, {
        headers: { accept: "application/json", "content-type": "application/json" },
        ...body === void 0 ? {} : { method: "POST", body: JSON.stringify(body) }
      });
      const accessError = response.status === 401 ? "unauthenticated" : response.status === 403 ? "forbidden" : void 0;
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw Object.assign(new Error(`HTTP ${response.status}`), { code: accessError });
      }
      const envelope = payload;
      if (!response.ok || envelope?.ok === false) {
        const message = typeof envelope?.error === "string" ? envelope.error : `HTTP ${response.status}`;
        const code = accessError ?? (typeof envelope?.code === "string" ? envelope.code : void 0);
        throw Object.assign(new Error(message), { code });
      }
      if (envelope?.version !== 2 || envelope.ok !== true) throw new Error("Unsupported room response");
      return payload;
    }
    const search = (args) => {
      const params = new URLSearchParams();
      for (const [name, value] of Object.entries(args)) if (value !== void 0) params.set(name, String(value));
      return params.toString();
    };
    return {
      listRooms: () => call("/rooms"),
      checkEnvironment: () => call("/environment", {}),
      onModelsChanged(listener) {
        catalogListeners.add(listener);
        return () => {
          catalogListeners.delete(listener);
        };
      },
      listModels: (input) => call("/models", input),
      setModel: (input) => call("/member/model", input),
      listArchives: (input) => call("/archives?" + search(input)),
      getTimeline: (input) => call("/timeline?" + search(input)),
      listBackends: (input) => call(`/backends?room=${encodeURIComponent(input.room)}`),
      createRoom: (input) => call("/room", input),
      setHistoryPolicy: (input) => call("/room/history-policy", input),
      archiveRoom: (input) => call("/room/archive", input),
      addMember: (input) => call("/member", input),
      setPermissions: (input) => call("/member/permissions", input),
      respond: (input) => call("/interaction/respond", input),
      inspect: (input) => {
        const params = new URLSearchParams({ room: input.room, streamId: input.streamId, taskId: input.taskId });
        if (input.executionId !== null) params.set("executionId", input.executionId);
        return call("/task?" + params.toString());
      },
      cancel: (input) => call("/task/cancel", input),
      retry: (input) => call("/task/retry", input),
      continueQueue: (input) => call("/member/continue", input),
      recover: (input) => call("/member/recover", input),
      reset: (input) => call("/member/reset", input),
      removeMember: (input) => call("/member/remove", input),
      getState: (room) => call(`/state?room=${encodeURIComponent(room)}`),
      getHistory: (room, since = 0) => call(`/history?room=${encodeURIComponent(room)}&since=${since}`),
      say: (input) => call("/say", input),
      getSendReceipt: (input) => call("/send-receipt?" + new URLSearchParams(input).toString()),
      subscribe(room, onEvent, onConnection) {
        const Source = options.eventSource ?? globalThis.EventSource;
        if (typeof Source === "undefined") return () => {
        };
        const source = new Source(`${base}/events?room=${encodeURIComponent(room)}`);
        source.onopen = () => onConnection(true);
        source.onerror = () => onConnection(false);
        source.onmessage = (event) => {
          let payload;
          try {
            payload = JSON.parse(event.data);
          } catch {
            return;
          }
          if (payload?.version === 2 && payload.roomId === room && Number.isSafeInteger(payload.cursor)) onEvent(payload);
        };
        const invalidate = () => {
          for (const listener of catalogListeners) listener();
        };
        source.addEventListener?.("models-changed", invalidate);
        return () => {
          source.removeEventListener?.("models-changed", invalidate);
          source.close();
        };
      }
    };
  }

  // browser/src/host/sources.ts
  function defaultSources(host) {
    let capabilities;
    return {
      directory: {
        async list() {
          const result = await host.listRooms();
          capabilities = result.capabilities;
          return result.rooms;
        },
        capabilities: () => capabilities
      },
      ...host.listArchives && host.getTimeline && { history: {
        listArchives: host.listArchives.bind(host),
        getTimeline: host.getTimeline.bind(host)
      } },
      checkEnvironment: host.checkEnvironment?.bind(host),
      admin: host,
      stream: host,
      inspect: host.inspect?.bind(host),
      respond: host.respond?.bind(host),
      continueQueue: host.continueQueue?.bind(host),
      controls: {
        allowed: ["cancel", "retry", "recover", "reset"],
        cancel: host.cancel?.bind(host),
        retry: host.retry?.bind(host),
        recover: host.recover?.bind(host),
        reset: host.reset?.bind(host)
      }
    };
  }

  // browser/src/types.ts
  var TASK_ACTIONS = ["cancel", "retry", "recover", "reset"];
  function permitted(controls, action) {
    return controls !== void 0 && controls.allowed.includes(action) && typeof controls[action] === "function";
  }
  function isUncertain(delivery) {
    return delivery.state === "failed" && delivery.error === "interrupted";
  }
  function errorText(cause) {
    if (typeof cause === "object" && cause !== null) {
      const message = cause.message;
      if (typeof message === "string") return message;
    }
    return String(cause);
  }
  function errorCode(cause) {
    return typeof cause === "object" && cause !== null && typeof cause.code === "string" ? cause.code : void 0;
  }

  // browser/src/state/merge.ts
  var DRAFT_LIMIT = 4e3;
  function emptyFeed() {
    return { roomId: null, room: null, members: [], messages: [], deliveries: [], cursor: 0, connected: false };
  }
  function bySeq(left, right) {
    return left.seq - right.seq;
  }
  function upsert(list, item) {
    const index = list.findIndex((entry) => entry.id === item.id);
    if (index < 0) return [...list, item];
    const next = [...list];
    next[index] = item;
    return next;
  }
  function applySnapshot(previous, snapshot) {
    return {
      roomId: snapshot.room.id,
      ...snapshot.serverTime !== void 0 && { serverTime: snapshot.serverTime },
      ...snapshot.streamId && { streamId: snapshot.streamId },
      ...snapshot.capabilities && { allowed: snapshot.capabilities.actions },
      ...snapshot.capabilities?.continueQueue && { continueQueue: true },
      ...snapshot.capabilities?.sendReceipts && { sendReceipts: true },
      ...snapshot.capabilities?.singleRound === true && { singleRound: true },
      room: snapshot.room,
      members: [...snapshot.members],
      messages: [...snapshot.messages].sort(bySeq),
      deliveries: [...snapshot.deliveries],
      cursor: snapshot.cursor,
      connected: previous.connected
    };
  }
  function acceptsDelta(entry, event) {
    return entry.id === event.deliveryId && entry.state === "running" && entry.executionId === event.executionId;
  }
  function applyEvent(state, event) {
    const cursor = Math.max(state.cursor, event.cursor);
    switch (event.type) {
      case "message":
        return { ...state, cursor, messages: upsert(state.messages, event.message).sort(bySeq) };
      case "delivery":
        return { ...state, cursor, deliveries: upsert(state.deliveries, event.delivery) };
      case "member":
        return { ...state, cursor, members: upsert(state.members, event.member) };
      case "delta":
        return {
          ...state,
          cursor,
          deliveries: state.deliveries.map((entry) => acceptsDelta(entry, event) ? { ...entry, partial: `${entry.partial}${event.text}`.slice(-DRAFT_LIMIT) } : entry)
        };
      default:
        return { ...state, cursor };
    }
  }

  // browser/src/state/stream.ts
  var PENDING_LIMIT = 512;
  function initialStream() {
    return { feed: emptyFeed(), ready: false, pending: [], resync: 0 };
  }
  function drain(pending, base) {
    const applied = [];
    let cursor = base;
    let index = 0;
    for (; index < pending.length; index += 1) {
      const event = pending[index];
      if (event.cursor <= cursor) continue;
      if (event.cursor !== cursor + 1) break;
      applied.push(event);
      cursor = event.cursor;
    }
    const rest = pending.slice(index).filter((event) => event.cursor > base);
    return { applied, rest };
  }
  function hold(state, event) {
    if (state.pending.length >= PENDING_LIMIT) return { ...state, pending: [], resync: state.resync + 1 };
    return { ...state, pending: [...state.pending, event] };
  }
  function adopt(state, snapshot) {
    let feed = applySnapshot(state.feed, snapshot);
    const matching = state.pending.filter((e) => e.roomId === snapshot.room.id && e.streamId === snapshot.streamId);
    const { applied, rest } = drain(matching, snapshot.cursor);
    for (const event of applied) feed = applyEvent(feed, event);
    return {
      ...state,
      feed,
      ready: true,
      pending: rest,
      resync: rest.length || applied.some((e) => e.type === "invalidate") ? state.resync + 1 : state.resync
    };
  }
  function receive(state, event) {
    if (!state.ready) return hold(state, event);
    if (event.streamId !== state.feed.streamId) return { ...state, ready: false, pending: [event], resync: state.resync + 1 };
    if (event.cursor <= state.feed.cursor) return state;
    if (event.cursor !== state.feed.cursor + 1) {
      return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event);
    }
    const feed = applyEvent(state.feed, event);
    const { applied, rest } = drain(state.pending, feed.cursor);
    let next = feed;
    for (const buffered of applied) next = applyEvent(next, buffered);
    const refresh = rest.length || event.type === "invalidate" || applied.some((e) => e.type === "invalidate");
    return { ...state, feed: next, pending: rest, resync: refresh ? state.resync + 1 : state.resync };
  }
  function streamReducer(state, action) {
    switch (action.type) {
      case "reset":
        return initialStream();
      case "snapshot": {
        if (state.ready && action.snapshot.streamId === state.feed.streamId && action.snapshot.cursor < state.feed.cursor) return state;
        if (state.ready && action.snapshot.room.id !== state.feed.roomId) return state;
        return adopt(state, action.snapshot);
      }
      case "event":
        if (state.ready && action.event.roomId !== state.feed.roomId) return state;
        return receive(state, action.event);
      case "connection":
        return action.connected ? { ...state, feed: { ...state.feed, connected: true }, ready: false, pending: [] } : { ...state, feed: { ...state.feed, connected: false } };
    }
  }

  // browser/src/state/useRoomFeed.ts
  function useRoomFeed(sources, selected) {
    const { useCallback, useEffect, useReducer, useRef, useState } = hooks;
    const roomId = selected?.id ?? null;
    const [stream, dispatch] = useReducer(streamReducer, void 0, initialStream);
    const [status, setStatus] = useState({ loading: true, error: null });
    const load = useRef(() => {
    });
    const { resync } = stream;
    useEffect(() => {
      dispatch({ type: "reset" });
      load.current = () => {
      };
      if (roomId === null) {
        setStatus({ loading: false, error: null });
        return;
      }
      const host = sources.stream;
      let live = true;
      let request = 0;
      let requested = false;
      let loading = false;
      const loadSnapshot = (force = false) => {
        requested = true;
        if (loading && !force) return;
        loading = true;
        const id = ++request;
        host.getState(roomId).then((snapshot) => {
          if (!live || id !== request) return;
          loading = false;
          dispatch({ type: "snapshot", snapshot });
          setStatus({ loading: false, error: null });
        }).catch((cause) => {
          if (!live || id !== request) return;
          loading = false;
          if (["unauthenticated", "forbidden"].includes(errorCode(cause) ?? "")) dispatch({ type: "reset" });
          setStatus({ loading: false, error: errorText(cause) });
        });
      };
      load.current = loadSnapshot;
      const unsubscribe = host.subscribe(roomId, (event) => {
        if (live) dispatch({ type: "event", event });
      }, (online) => {
        if (!live) return;
        dispatch({ type: "connection", connected: online });
        if (online && requested) loadSnapshot(true);
      });
      loadSnapshot();
      return () => {
        live = false;
        load.current = () => {
        };
        unsubscribe();
      };
    }, [roomId, sources]);
    useEffect(() => {
      if (resync > 0) load.current();
    }, [resync]);
    const reload = useCallback(() => load.current(true), []);
    return { state: stream.feed, synchronized: stream.ready && stream.feed.connected && !stream.pending.length, loading: status.loading, error: status.error, reload };
  }

  // browser/src/components/Environment.ts
  function line(label, value, state) {
    return el(
      "div",
      { className: "sqr-probe-line", key: label, "data-health": state },
      el("dt", null, label),
      el("dd", null, value)
    );
  }
  function Report({ report }) {
    const { dsh, sqlite, commands, daemon } = report;
    const label = (key) => t("env." + key);
    const compatible = dsh.nodeCompatible === null ? "unknown" : dsh.nodeCompatible ? "ok" : "attention";
    const account = (login) => label(login);
    return el(
      "div",
      { className: "sqr-probe-body" },
      el("h3", null, label("host")),
      el(
        "dl",
        null,
        line("DSH", dsh.version ?? label("unknown"), dsh.version ? "ok" : "unknown"),
        line("Node.js", report.node + " · " + label(compatible), compatible),
        line("DSH Native", label(dsh.native ? "registered" : "unavailable"), dsh.native ? "ok" : "attention"),
        line(label("storage"), label(report.storage), "ok"),
        line(
          "SQLite",
          sqlite.supported ? sqlite.version ?? label("available") : label("unsupported"),
          sqlite.supported ? "ok" : "attention"
        )
      ),
      dsh.nodeCompatible === false ? el("p", { className: "sqr-probe-warning" }, label("nodeHint")) : null,
      el("h3", null, label("tools")),
      el(
        "dl",
        null,
        line("Codex App Server", daemon.status === "available" ? label("connected") + " · " + account(daemon.login) : label(daemon.status), daemon.status === "available" && daemon.login !== "not-logged-in" ? "ok" : "attention"),
        ...["codex", "kimi", "mcode"].map((product) => {
          const check = commands[product];
          const name = { codex: "Codex CLI", kimi: "Kimi Code", mcode: "MiniMax Code" }[product];
          const value = check.status === "available" ? [check.version, account(check.login)].filter(Boolean).join(" · ") : label(check.status);
          return line(name, value, check.status !== "available" || check.login === "not-logged-in" ? "attention" : check.login === "unknown" ? "unknown" : "ok");
        })
      ),
      daemon.status !== "available" ? el("p", { className: "sqr-probe-warning" }, label("daemonHint")) : null,
      el("p", { className: "sqr-muted" }, label("scope"))
    );
  }
  function Environment({ check, denied }) {
    const ref = hooks.useRef(null);
    const attempt = hooks.useRef(0);
    const [open, setOpen] = hooks.useState(false);
    const [loading, setLoading] = hooks.useState(false);
    const [error, setError] = hooks.useState(false);
    const [report, setReport] = hooks.useState(null);
    hooks.useEffect(() => () => {
      attempt.current++;
    }, []);
    hooks.useEffect(() => {
      const dialog = ref.current;
      if (!dialog || !open || dialog.open) return;
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }, [open]);
    function close() {
      attempt.current++;
      const dialog = ref.current;
      if (dialog?.open) {
        if (dialog.close) dialog.close();
        else dialog.removeAttribute("open");
      }
      setOpen(false);
      setReport(null);
      setLoading(false);
    }
    async function run() {
      if (loading) return;
      setOpen(true);
      const id = ++attempt.current;
      setLoading(true);
      setError(false);
      setReport(null);
      try {
        const result = await check();
        if (id === attempt.current) setReport(result.report);
      } catch (cause) {
        if (id !== attempt.current) return;
        if (["unauthenticated", "forbidden"].includes(errorCode(cause) ?? "")) {
          close();
          denied();
        } else setError(true);
      } finally {
        if (id === attempt.current) setLoading(false);
      }
    }
    return h(
      Fragment,
      null,
      el("button", {
        type: "button",
        className: "sqr-ghost-button sqr-probe-open",
        "data-action": "environment",
        "aria-haspopup": "dialog",
        onClick: () => {
          void run();
        }
      }, t("env.title")),
      open ? el(
        "dialog",
        {
          className: "sqr-probe",
          ref,
          "aria-label": t("env.title"),
          onCancel: (event) => {
            event.preventDefault();
            close();
          }
        },
        el(
          "div",
          { className: "sqr-between" },
          el("h2", { className: "sqr-probe-title" }, t("env.title")),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "environment-close",
            onClick: close
          }, t("permission.close"))
        ),
        loading ? el("p", { role: "status" }, t("env.checking")) : null,
        error ? el("p", { role: "alert" }, t("env.error")) : null,
        report ? h(Report, { report }) : null,
        el("button", {
          type: "button",
          className: "sqr-ghost-button",
          "data-action": "environment-refresh",
          disabled: loading,
          onClick: () => {
            void run();
          }
        }, t("env.refresh"))
      ) : null
    );
  }

  // browser/src/components/HistoryPolicy.ts
  var choices = ["unlimited", "messages", "characters", "both"];
  function historyDraft(policy = {}) {
    const { maxMessages, maxCharacters } = policy;
    return {
      choice: maxMessages ? maxCharacters ? "both" : "messages" : maxCharacters ? "characters" : "unlimited",
      messages: String(maxMessages ?? 15),
      characters: String(maxCharacters ?? 14e3)
    };
  }
  function positive(value) {
    return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
  }
  function historyValues(draft) {
    const policy = {};
    if (draft.choice === "messages" || draft.choice === "both") {
      if (!positive(draft.messages)) return void 0;
      policy.maxMessages = Number(draft.messages);
    }
    if (draft.choice === "characters" || draft.choice === "both") {
      if (!positive(draft.characters)) return void 0;
      policy.maxCharacters = Number(draft.characters);
    }
    return policy;
  }
  function historySummary(policy) {
    const limits = [
      policy.maxMessages && t("limits.count").replace("{n}", String(policy.maxMessages)),
      policy.maxCharacters && t("limits.length").replace("{n}", String(policy.maxCharacters))
    ].filter(Boolean);
    return t("limits.label") + " · " + (limits.join(" / ") || t("limits.unlimited"));
  }
  function HistoryFields({ draft, change, disabled }) {
    function numeric(field) {
      if (draft.choice !== "both" && draft.choice !== field) return null;
      return h(Field, { label: t("limits." + field + "Label") }, el("input", {
        className: "sqr-input",
        type: "text",
        inputMode: "numeric",
        autoComplete: "off",
        "data-field": "history-" + field,
        value: draft[field],
        disabled,
        "aria-invalid": !positive(draft[field]),
        onChange: (event) => change({ ...draft, [field]: event.target.value })
      }));
    }
    return el(
      "div",
      { className: "sqr-limit-fields" },
      h(Field, { label: t("limits.label") }, el("select", {
        className: "sqr-input",
        "data-field": "history-kind",
        value: draft.choice,
        disabled,
        onChange: (event) => change({ ...draft, choice: event.target.value })
      }, ...choices.map((choice) => el("option", { key: choice, value: choice }, t("limits." + choice))))),
      numeric("messages"),
      numeric("characters"),
      historyValues(draft) ? el("span", { className: "sqr-field-note" }, t("limits." + draft.choice + "Hint")) : el("span", { className: "sqr-form-error", role: "alert" }, t("limits.invalid"))
    );
  }
  function HistoryPolicyEditor({ room, policy, revision, save, close, reload }) {
    const { useState, useRef, useEffect } = hooks;
    const [initial] = useState(revision);
    const [draft, change] = useState(() => historyDraft(policy));
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const alive = useRef(true);
    const saving = useRef(false);
    useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const next = historyValues(draft);
    const stale = initial !== revision;
    async function submit() {
      if (saving.current || stale || !next || !alive.current) return;
      saving.current = true;
      setBusy(true);
      setError("");
      try {
        await save({ room, expectedRevision: initial, historyPolicy: next });
        if (alive.current) close();
      } catch (cause) {
        if (!alive.current) return;
        const code = errorCode(cause);
        setError(t(code === "stale-configuration" ? "limits.stale" : code === "unauthenticated" || code === "forbidden" ? "action.denied" : "limits.failed"));
      } finally {
        saving.current = false;
        if (alive.current) {
          setBusy(false);
          reload();
        }
      }
    }
    return el(
      "section",
      { className: "sqr-permissions sqr-limit-editor", "aria-label": t("limits.label") },
      h(HistoryFields, { draft, change, disabled: busy || stale }),
      el(
        "div",
        { className: "sqr-limit-footer" },
        stale || error ? el("span", { className: "sqr-form-error", role: "alert" }, stale ? t("limits.stale") : error) : el("span", { className: "sqr-muted" }, t("limits.next")),
        el(
          "div",
          { className: "sqr-actions" },
          el("button", { type: "button", className: "sqr-ghost-button", onClick: close }, t("rooms.cancel")),
          el("button", {
            type: "button",
            className: "sqr-button",
            "data-action": "save-history-policy",
            disabled: busy || stale || !next,
            onClick: () => {
              void submit();
            }
          }, t("limits.save"))
        )
      )
    );
  }

  // browser/src/components/RoomSidebar.ts
  var MODES = ["full", "group", "direct"];
  function RoomSidebar({ rooms, selected, canCreate, canLimitHistory, onSelect, onCreate, onArchives, readingArchives, environment }) {
    const { useState } = hooks;
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState("");
    const [contextMode, setContextMode] = useState("group");
    const [draft, change] = useState(() => historyDraft());
    const configurable = canLimitHistory && contextMode === "full";
    const policy = configurable ? historyValues(draft) : void 0;
    const submit = () => {
      const trimmed = name.trim();
      if (trimmed === "" || configurable && !policy) return;
      onCreate({ name: trimmed, contextMode, ...policy && { historyPolicy: policy } });
      change(historyDraft());
      setName("");
      setCreating(false);
    };
    return el(
      "aside",
      { className: "sqr-sidebar" },
      el(
        "div",
        { className: "sqr-sidebar-head" },
        el("span", { className: "sqr-sidebar-title" }, t("rooms.title")),
        canCreate ? el("button", {
          type: "button",
          className: "sqr-ghost-button",
          onClick: () => setCreating((value) => !value)
        }, `＋ ${t("rooms.new")}`) : null
      ),
      creating ? el(
        "div",
        { className: "sqr-create" },
        el("input", {
          className: "sqr-input",
          value: name,
          placeholder: t("rooms.namePlaceholder"),
          onChange: (event) => setName(event.target.value),
          onKeyDown: (event) => {
            if (event.key === "Enter") submit();
          },
          autoFocus: true
        }),
        el(
          "label",
          { className: "sqr-field" },
          el("span", { className: "sqr-field-label" }, t("rooms.contextMode")),
          el("select", {
            className: "sqr-input",
            value: contextMode,
            onChange: (event) => setContextMode(event.target.value)
          }, MODES.map((value) => el("option", { key: value, value }, t(`context.${value}`))))
        ),
        configurable ? h(HistoryFields, { draft, change }) : null,
        el(
          "div",
          { className: "sqr-create-actions" },
          el("button", { type: "button", className: "sqr-button", disabled: configurable && !policy, onClick: submit }, t("rooms.create")),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            onClick: () => {
              setCreating(false);
              setName("");
              change(historyDraft());
            }
          }, t("rooms.cancel"))
        )
      ) : null,
      el(
        "div",
        { className: "sqr-room-list" },
        onArchives ? el("button", {
          type: "button",
          className: "sqr-archives-button",
          "data-action": "archives",
          "aria-pressed": !!readingArchives,
          onClick: onArchives
        }, t("history.list")) : null,
        rooms.length === 0 ? el("div", { className: "sqr-empty" }, t("rooms.empty"), el("br"), el("span", { className: "sqr-muted" }, t("rooms.emptyHint"))) : rooms.map((entry) => el("button", {
          key: entry.id,
          type: "button",
          className: `sqr-room ${entry.id === selected ? "sqr-room-active" : ""}`,
          "aria-current": entry.id === selected ? "true" : void 0,
          onClick: () => onSelect(entry.id)
        }, entry.name))
      ),
      environment
    );
  }

  // browser/src/components/HistoryPanel.ts
  var empty = () => ({ entries: [], archives: [] });
  var short = (id) => id.slice(0, 8);
  function Entry({ row, filter, choose, messages }) {
    const m = row.message;
    const task = row.taskId;
    const root = row.rootMessageId;
    const execution = row.executionId;
    const refs = [
      ["rootId", root],
      ["messageId", row.messageId],
      ["trigger", m?.replyTo],
      ["taskId", task ?? m?.legacySource?.taskId],
      ["runId", execution ?? m?.legacySource?.executionId],
      ["member", row.memberId],
      ["group", row.groupId],
      ["interaction", row.interactionId]
    ].filter((item) => !!item[1]);
    const warning = ["execution.interrupted", "execution.failed", "interaction.unknown", "task.full", "ack.detached"].includes(row.kind);
    const at = m?.createdAt ?? row.recordedAt;
    const actor = m?.sender === "User" ? t("chat.you") : m?.sender ?? row.memberName;
    const link = !!m || row.kind === "task.queued" || row.kind === "task.retry" || row.kind === "task.full";
    return el(
      "li",
      {
        className: "sqr-history-row" + (m ? " sqr-history-message" : "") + (warning ? " sqr-history-warning" : ""),
        "data-event": String(row.roomEventSeq),
        "data-kind": row.kind
      },
      el(
        "div",
        { className: "sqr-history-line" },
        el("span", { className: "sqr-history-seq" }, messages && m ? "#" + m.seq : t("history.event") + " " + row.roomEventSeq),
        actor ? el("strong", null, actor) : null,
        el("span", { className: "sqr-history-kind" }, t("timeline." + row.kind)),
        !messages && m ? el("span", { className: "sqr-badge" }, t("history.messageId") + " #" + m.seq) : null,
        m?.replySeq ? el("span", { className: "sqr-badge" }, t("history.trigger") + " #" + m.replySeq) : null,
        m ? h(RoundBadge, { message: m }) : null,
        m?.model ? el("span", { className: "sqr-badge" }, [m.model, m.reasoningEffort].filter(Boolean).join(" · ")) : null,
        el("time", { dateTime: at }, new Date(at).toLocaleString())
      ),
      row.trigger ? el(
        "div",
        { className: "sqr-history-trigger", dir: "auto" },
        el("strong", null, "#" + row.trigger.seq + " "),
        row.trigger.text
      ) : null,
      m ? el("div", { className: "sqr-history-body", dir: "auto" }, m.text) : null,
      el(
        "div",
        { className: "sqr-history-line sqr-history-actions" },
        execution ? el("code", { title: execution }, t("history.runId") + " " + short(execution)) : null,
        link && task && filter.taskId !== task ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "filter-task",
          onClick: () => choose({ taskId: task })
        }, t("history.task") + " " + short(task)) : null,
        link && root && filter.rootMessageId !== root ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "filter-thread",
          onClick: () => choose({ rootMessageId: root })
        }, t("history.root")) : null,
        row.detail === "legacy" ? el("span", { className: "sqr-muted" }, t("history.legacy")) : null
      ),
      refs.length ? el(
        "details",
        { className: "sqr-history-links" },
        el("summary", null, t("history.details")),
        el("dl", null, refs.flatMap(([label, value]) => [
          el("dt", { key: label }, t("history." + label)),
          el("dd", { key: "v-" + label }, value)
        ])),
        row.detail ? el("div", null, t("history." + row.detail)) : null
      ) : null
    );
  }
  function HistoryPanel({ host, selection, navigate, denied }) {
    const { useState, useEffect, useRef } = hooks;
    const room = selection.kind === "room" ? selection.room : null;
    const initialTask = selection.kind === "room" ? selection.taskId : void 0;
    const [view, setView] = useState(initialTask ? "events" : "messages");
    const [filter, setFilter] = useState(initialTask ? { taskId: initialTask } : {});
    const [page, setPage] = useState(empty);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refresh, setRefresh] = useState(0);
    const epoch = useRef(0);
    const list = useRef(null);
    const request = async (next) => {
      const generation = ++epoch.current;
      setLoading(true);
      setError(null);
      if (!next) {
        setPage(empty());
        if (list.current) list.current.scrollTop = 0;
      }
      try {
        if (room) {
          const result = await host.getTimeline({ room, view, ...filter, ...next && { page: next } });
          if (generation !== epoch.current) return;
          const prior = next ? page.entries : [];
          if (result.room !== room || next && result.through !== page.through) throw new Error("Changed history scope");
          let last = prior.at(-1)?.roomEventSeq ?? 0;
          for (const entry of result.items) {
            if (!Number.isSafeInteger(entry.roomEventSeq) || entry.roomEventSeq <= last || entry.roomEventSeq > result.through || filter.taskId && filter.taskId !== entry.taskId || filter.rootMessageId && filter.rootMessageId !== entry.rootMessageId || view === "messages" && !entry.message) throw new Error("Invalid history page");
            last = entry.roomEventSeq;
          }
          setPage({ archives: [], entries: [...prior, ...result.items], through: result.through, next: result.next });
        } else {
          const result = await host.listArchives(next ? { page: next } : {});
          if (generation !== epoch.current) return;
          setPage({ archives: [...next ? page.archives : [], ...result.rooms], entries: [], next: result.next });
        }
      } catch (cause) {
        if (generation !== epoch.current) return;
        const code = errorCode(cause);
        if (code === "unauthenticated" || code === "forbidden") {
          setPage(empty());
          denied();
          return;
        }
        setError(t(code === "stale-page" ? "history.stale" : "history.failed"));
      } finally {
        if (generation === epoch.current) setLoading(false);
      }
    };
    useEffect(() => {
      void request();
      return () => {
        epoch.current++;
      };
    }, [host, room, view, filter, refresh]);
    function choose(next) {
      setView("events");
      setFilter(next);
    }
    const archived = selection.kind === "room" && selection.archived;
    return el(
      "section",
      { className: "sqr-history", "aria-busy": loading },
      el(
        "header",
        { className: "sqr-header" },
        el(
          "div",
          { className: "sqr-header-title" },
          el(
            "h1",
            { className: "sqr-title" },
            selection.kind === "room" ? selection.name : t("history.list"),
            " ",
            el("span", { className: "sqr-badge" }, t("history.readOnly"))
          ),
          el("div", { className: "sqr-muted" }, t("history.scope"))
        ),
        el(
          "div",
          { className: "sqr-actions" },
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "history-refresh",
            onClick: () => setRefresh((n) => n + 1)
          }, t("monitor.refresh")),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "history-back",
            onClick: () => navigate(archived ? { kind: "archives" } : null)
          }, t(archived ? "history.list" : "history.back"))
        )
      ),
      room ? el(
        "div",
        { className: "sqr-history-toolbar" },
        ...["messages", "events"].map((v) => el("button", {
          key: v,
          type: "button",
          className: "sqr-ghost-button",
          "aria-pressed": view === v,
          "data-action": "history-" + v,
          onClick: () => setView(v)
        }, t("history." + v))),
        filter.taskId || filter.rootMessageId ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "history-clear",
          onClick: () => setFilter({})
        }, t("history.clear") + " · " + t(filter.taskId ? "history.taskId" : "history.rootId") + " " + short(filter.taskId ?? filter.rootMessageId)) : null,
        page.through !== void 0 ? el("small", { className: "sqr-muted" }, t("history.until") + " " + page.through) : null
      ) : null,
      el(
        "div",
        { className: "sqr-history-scroll", ref: list },
        room ? el("ol", { className: "sqr-history-list" }, page.entries.map((row) => h(Entry, { key: row.roomEventSeq, row, filter, choose, messages: view === "messages" }))) : page.archives.map((item) => el(
          "button",
          {
            key: item.id,
            type: "button",
            className: "sqr-archive-row",
            "data-action": "view-archive",
            onClick: () => navigate({ kind: "room", archived: true, room: item.id, name: item.name })
          },
          el("strong", null, item.name),
          el("time", { dateTime: item.archivedAt }, new Date(item.archivedAt).toLocaleString())
        )),
        error ? el("div", { className: "sqr-banner", role: "alert" }, error) : null,
        loading ? el("div", { className: "sqr-empty", role: "status" }, t("loading")) : !error && !page.entries.length && !page.archives.length ? el("div", { className: "sqr-empty" }, t(room ? "history.empty" : "history.none")) : null,
        page.next && !error ? el("button", {
          type: "button",
          className: "sqr-ghost-button",
          "data-action": "history-more",
          disabled: loading,
          onClick: () => {
            void request(page.next);
          }
        }, t("history.more")) : null
      )
    );
  }

  // browser/src/components/QueueReview.ts
  function QueueReview({ state, member, submit, reload, fail }) {
    const [open, setOpen] = hooks.useState(false);
    const [busy, setBusy] = hooks.useState(false);
    const sent = hooks.useRef(false);
    const alive = hooks.useRef(true);
    hooks.useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const control = member.control;
    const recovery = control?.recovery;
    const streamId = state.streamId;
    if (!streamId || !control || !recovery?.taskIds.length) return null;
    const ids = recovery.taskIds;
    const queued = new Map(state.deliveries.filter((d) => d.memberId === member.id && d.state === "accepted").map((d) => [d.id, d]));
    const messages = new Map(state.messages.map((m) => [m.id, m]));
    const tasks = ids.map((id) => {
      const row = queued.get(id);
      const msg = row && messages.get(row.messageId);
      if (!row || !msg || msg.seq !== row.seq || !row.segmentIds.length) return;
      const parts = msg.segments.filter((s) => s.groupId === row.groupId && s.recipients.includes(member.id));
      if (parts.length !== row.segmentIds.length || parts.some((part, i) => part.id !== row.segmentIds[i])) return;
      return "#" + msg.seq + " · " + new Date(msg.createdAt).toLocaleString() + " · " + parts.map((s) => s.text).join("\n");
    });
    const complete = tasks.every(Boolean);
    const canContinue = recovery.canContinue && complete;
    const policy = member.permissions;
    const settings = policy && Object.entries(policy.desired).map(([key, value]) => key + "=" + value).join(", ");
    async function confirm(count) {
      if (!alive.current || sent.current || !canContinue || !open || !streamId || !control) return;
      sent.current = true;
      setBusy(true);
      try {
        await submit({
          room: member.roomId,
          memberId: member.id,
          streamId,
          expectedRevision: control.revision,
          requestId: createRequestId(),
          taskIds: ids.slice(0, count)
        });
      } catch (error) {
        if (alive.current) fail(error);
      } finally {
        if (alive.current) {
          sent.current = false;
          setBusy(false);
          setOpen(false);
          reload();
        }
      }
    }
    return el(
      "div",
      { className: "sqr-queue-review", "data-queue": member.id, "data-ready": String(canContinue) },
      el(
        "div",
        { className: "sqr-between" },
        el("strong", null, "@" + member.handle + " · " + t("queue.title") + " (" + ids.length + ")"),
        el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "review-queue",
          "aria-expanded": open,
          disabled: busy || !!control.inProgress,
          onClick: () => setOpen(!open)
        }, t(open ? "permission.close" : "queue.review"))
      ),
      open ? el(
        "div",
        null,
        el("p", null, t("queue.hint")),
        el("div", { className: "sqr-muted" }, [
          recovery.workspace && t("queue." + recovery.workspace),
          policy && t("permission.desired") + " " + settings + " (" + t("permission." + policy.applyState) + ")"
        ].filter(Boolean).join(" · ")),
        el("ol", null, tasks.map((text, i) => el("li", { key: ids[i], dir: "auto" }, text ?? t("loading")))),
        canContinue ? el(
          "div",
          { className: "sqr-actions" },
          el("button", {
            type: "button",
            className: "sqr-button",
            "data-action": "continue-all",
            disabled: busy,
            onClick: () => {
              void confirm(ids.length);
            }
          }, t("queue.all") + " (" + ids.length + ")"),
          ids.length > 1 ? el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "continue-first",
            disabled: busy,
            onClick: () => {
              void confirm(1);
            }
          }, t("queue.first")) : null
        ) : el("span", { className: "sqr-muted" }, t(complete ? "queue.blocked" : "queue.incomplete"))
      ) : null
    );
  }

  // browser/src/components/ModelPicker.ts
  var option = (entry) => el(
    "option",
    { key: entry.id, value: entry.id, title: entry.id },
    entry.label.toLowerCase() === entry.id.toLowerCase() ? entry.label : entry.label + " · " + entry.id
  );
  function modelError(cause) {
    switch (errorCode(cause)) {
      case "invalid-model":
        return t("model.invalid");
      case "unsupported-effort":
        return t("model.invalidEffort");
      case "model-provider-locked":
        return t("model.locked");
      case "stale-configuration":
        return t("model.stale");
      case "member-busy":
        return t("model.busy");
      case "recovery-required":
        return t("action.verifyFirst");
      case "forbidden":
      case "unauthenticated":
        return t("action.denied");
      default:
        return t("model.failed");
    }
  }
  function ModelPicker({ room, kind, transport, memberId, value, locked, disabled, load, watch, change }) {
    const { useState, useEffect } = hooks;
    const acp = kind === "kimi" || kind === "mcode";
    const [discover, setDiscover] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const [custom, setCustom] = useState(false);
    const [customProvider, setCustomProvider] = useState(false);
    const [selectedAcp, setSelectedAcp] = useState(value.model);
    const [provider, setProvider] = useState(value.provider);
    useEffect(() => {
      if (kind !== "dsh" || !watch) return;
      return watch(() => {
        setProvider(customProvider ? "" : value.provider);
        setRefresh((n) => n + 1);
      });
    }, [kind, watch, customProvider, value.provider]);
    const target = acp ? selectedAcp : "";
    const key = JSON.stringify([room, kind, transport, memberId, provider, target, discover, refresh]);
    const [result, setResult] = useState(null);
    useEffect(() => {
      let active2 = true;
      void load({
        room,
        kind,
        ...transport && { transport },
        ...memberId && { memberId },
        ...provider && { provider },
        ...target && { model: target },
        ...acp && discover && { discover: true }
      }).then(({ catalog: catalog2 }) => {
        if (active2) setResult({ key, catalog: catalog2 });
      }).catch((error) => {
        if (active2) setResult({ key, error: modelError(error) });
      });
      return () => {
        active2 = false;
      };
    }, [key, load, room, kind, transport, memberId, provider, target, acp, discover]);
    const current2 = result?.key === key ? result : void 0;
    const catalog = current2?.catalog;
    const loading = !current2;
    const providers = catalog?.providers ?? [];
    const models = catalog?.models ?? [];
    const exact = models.find((item) => item.id === value.model);
    const labels2 = models.filter((item) => item.label === value.model && item.id.toLowerCase() === value.model.toLowerCase());
    const selected = exact ?? (kind === "codex" && catalog?.status === "ready" && labels2.length === 1 ? labels2[0] : void 0);
    const needsProbe = acp && catalog?.status === "not-loaded";
    const waiting = loading || needsProbe;
    const manual = custom || customProvider || !waiting && !models.length;
    const manualProvider = customProvider || !loading && (!providers.length || !!value.provider && !providers.some((p) => p.id === value.provider));
    const incomplete = kind === "dsh" && !!value.provider.trim() !== !!value.model.trim();
    const active = !manual && !incomplete && (selected || !value.model && models.find((m) => m.id === catalog?.defaultModel));
    const efforts = active ? active.efforts : [];
    const defaultEffort = active ? active.defaultEffort : void 0;
    const empty2 = t("model.default");
    const idLabel = kind === "codex" ? t("members.codexModel") : kind === "dsh" ? t("members.modelDsh") : t("members.fieldModel");
    const status = loading ? t("model.loading") : current2.error ?? (catalog?.status === "authentication_required" ? t("model.login") : needsProbe ? t("model.probeHint") : catalog?.status === "unavailable" ? t("model.unavailable") : catalog?.status === "partial" ? t("model.partial") : "");
    function chooseModel(id) {
      setCustom(false);
      if (acp) {
        setSelectedAcp(id);
        if (models.length && (transport !== "cli" || kind === "mcode")) setDiscover(true);
      }
      const pin = kind === "dsh" || kind === "codex" && !locked;
      let nextProvider = value.provider;
      if (id && pin) nextProvider ||= catalog?.provider ?? "";
      if (kind === "dsh" && !id) {
        setProvider("");
        nextProvider = "";
      }
      change({ provider: nextProvider, model: id, reasoningEffort: "" });
    }
    return el(
      "div",
      { className: "sqr-model-picker", "aria-busy": loading },
      el(
        "div",
        { className: "sqr-model-fields" },
        kind === "dsh" || kind === "codex" && (providers.length || value.provider) ? h(Field, {
          label: t("members.provider")
        }, manualProvider && kind === "dsh" ? el("input", {
          className: "sqr-input",
          value: value.provider,
          disabled,
          "data-field": "provider-id",
          placeholder: t("members.placeholderProvider"),
          autoComplete: "off",
          spellCheck: false,
          onChange: (e) => {
            setCustomProvider(true);
            setProvider("");
            change({ provider: e.target.value, model: "", reasoningEffort: "" });
          }
        }) : el(
          "select",
          {
            className: "sqr-input",
            value: value.provider,
            disabled: disabled || locked || loading,
            "data-field": "provider",
            onChange: (e) => {
              setCustom(false);
              setProvider(e.target.value);
              change({ provider: e.target.value, model: "", reasoningEffort: "" });
            }
          },
          el("option", { value: "" }, empty2 + (catalog?.defaultProvider ? " · " + catalog.defaultProvider : "")),
          value.provider && !providers.some((p) => p.id === value.provider) ? el("option", { value: value.provider }, value.provider) : null,
          ...providers.map(option)
        )) : null,
        manual ? h(Field, { label: idLabel }, el("input", {
          className: "sqr-input",
          value: value.model,
          "data-field": "model-id",
          spellCheck: false,
          autoCapitalize: "none",
          autoComplete: "off",
          disabled,
          placeholder: t(kind === "codex" ? "members.codexModelHint" : "members.placeholderModel"),
          onChange: (e) => {
            setCustom(true);
            change({ provider: value.provider, model: e.target.value, reasoningEffort: "" });
          }
        })) : h(Field, { label: t("members.fieldModel") }, el(
          "select",
          {
            className: "sqr-input",
            "data-field": "model",
            value: selected?.id ?? value.model,
            disabled: disabled || waiting,
            title: selected?.id,
            onChange: (e) => chooseModel(e.target.value)
          },
          el("option", { value: "" }, loading ? t("model.loading") : empty2 + (catalog?.defaultModel ? " · " + catalog.defaultModel : "")),
          !selected && value.model ? el(
            "option",
            { value: value.model },
            value.model + (waiting ? "" : " · " + t("model.unverified"))
          ) : null,
          ...models.map(option)
        )),
        kind === "kimi" && transport === "cli" ? null : h(Field, { label: t("model.effort") }, el(
          "select",
          {
            className: "sqr-input",
            "data-field": "effort",
            disabled: disabled || loading || !efforts.length && !value.reasoningEffort,
            value: value.reasoningEffort ?? "",
            onChange: (e) => change({
              provider: value.provider,
              model: selected?.id ?? value.model,
              reasoningEffort: e.target.value
            })
          },
          el("option", { value: "" }, waiting ? t("model.waiting") : efforts.length ? empty2 + (defaultEffort ? " · " + defaultEffort : "") : t("model.unknown")),
          value.reasoningEffort && !efforts.some((option2) => option2.id === value.reasoningEffort) ? el("option", { value: value.reasoningEffort }, value.reasoningEffort + " · " + t("model.unverified")) : null,
          ...efforts.map(option)
        ))
      ),
      el(
        "div",
        { className: "sqr-model-meta" },
        status ? el("span", { className: "sqr-field-note", role: "status" }, status) : null,
        incomplete ? el("span", { className: "sqr-field-note" }, t("model.pair")) : null,
        manual && value.model ? el("span", { className: "sqr-field-note" }, t("model.unverified")) : null,
        locked ? el("span", { className: "sqr-field-note" }, t("model.locked")) : null,
        el(
          "button",
          {
            type: "button",
            className: "sqr-action",
            "data-action": "load-models",
            disabled: disabled || loading,
            onClick: () => {
              if (acp) {
                setSelectedAcp(value.model.trim());
                setDiscover(true);
                setCustom(false);
              } else setProvider(customProvider ? "" : value.provider);
              setRefresh((n) => n + 1);
            }
          },
          t(acp && !discover ? "model.load" : "model.refresh")
        ),
        models.length || needsProbe ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "toggle-custom-model",
          disabled,
          onClick: () => {
            if (manual) {
              setCustomProvider(false);
              if (customProvider) {
                setProvider("");
                change({ provider: "", model: "", reasoningEffort: "" });
              } else if (selected) chooseModel(selected.id);
              else change({ provider: value.provider, model: value.model, reasoningEffort: "" });
              setCustom(false);
            } else {
              setCustom(true);
              change({
                provider: value.provider || kind === "dsh" && catalog?.provider || "",
                model: selected?.id ?? value.model,
                reasoningEffort: ""
              });
            }
          }
        }, t(manual ? "model.fromList" : "model.custom")) : null,
        kind === "dsh" && providers.length && !customProvider ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "custom-provider",
          disabled,
          onClick: () => {
            setProvider("");
            setCustomProvider(true);
            setCustom(true);
            change({ provider: "", model: "", reasoningEffort: "" });
          }
        }, t("model.customProvider")) : null
      )
    );
  }
  function ModelPanel({ member, settings, load, watch, save, close, reload }) {
    const { useState, useRef, useEffect } = hooks;
    const [initial] = useState(settings);
    const [value, change] = useState({
      provider: initial.provider ?? "",
      model: initial.model ?? "",
      reasoningEffort: initial.reasoningEffort ?? ""
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const alive = useRef(true);
    const sent = useRef(false);
    useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const stale = settings.revision !== initial.revision;
    const incomplete = member.adapter.kind === "dsh" && !!value.provider.trim() !== !!value.model.trim();
    async function submit() {
      if (stale || incomplete || sent.current || !alive.current) return;
      sent.current = true;
      setBusy(true);
      setError(null);
      const provider = value.provider.trim();
      const model = value.model.trim();
      try {
        await save({
          room: member.roomId,
          memberId: member.id,
          expectedRevision: initial.revision,
          ...model && { model },
          ...provider && { provider },
          ...value.reasoningEffort && { reasoningEffort: value.reasoningEffort }
        });
        if (alive.current) close();
      } catch (cause) {
        if (alive.current) setError(modelError(cause));
      } finally {
        if (alive.current) {
          setBusy(false);
          sent.current = false;
          reload();
        }
      }
    }
    return el(
      "section",
      { className: "sqr-permissions sqr-model-panel" },
      el(
        "div",
        { className: "sqr-permission-head" },
        el("strong", null, "@" + member.handle + " · " + t("members.fieldModel")),
        el("span", { className: "sqr-muted" }, t("model.next")),
        el("button", { type: "button", className: "sqr-ghost-button", onClick: close, "data-action": "close-model" }, t("permission.close"))
      ),
      h(ModelPicker, {
        room: member.roomId,
        memberId: member.id,
        kind: member.adapter.kind,
        transport: member.adapter.transport,
        load,
        watch,
        value,
        change,
        disabled: busy || stale,
        locked: settings.providerLocked
      }),
      error || stale ? el("div", { role: "alert", className: "sqr-form-error" }, stale ? t("model.stale") : error) : null,
      el(
        "div",
        { className: "sqr-actions" },
        el("button", {
          type: "button",
          className: "sqr-button",
          "data-action": "save-model",
          disabled: busy || stale || incomplete,
          onClick: () => {
            void submit();
          }
        }, t("model.save"))
      )
    );
  }

  // browser/src/components/MemberForm.ts
  var EMPTY_FORM = {
    name: "",
    handle: "",
    role: "",
    kind: "dsh",
    transport: "",
    permission: "",
    cwd: "",
    model: "",
    preset: "",
    provider: "",
    brief: ""
  };
  var PERMISSION_LABELS = {
    reject: "permission.reject",
    "read-only": "permission.readOnly",
    allow: "permission.allow",
    "workspace-write": "permission.workspaceWrite",
    ask: "permission.ask",
    never: "permission.never",
    "on-request": "permission.onRequest"
  };
  function kindLabel(kind) {
    const key = "kind." + kind;
    const label = t(key);
    return label === key ? kind : label;
  }
  function transportLabel(transport) {
    const key = "transport." + transport;
    const label = t(key);
    return label === key ? transport : label;
  }
  function permissionLabel(value, label) {
    if (label !== void 0) return label;
    if (typeof value === "string") return t(PERMISSION_LABELS[value] ?? "") || value;
    return JSON.stringify(value);
  }
  function availableKinds(backends) {
    const seen = /* @__PURE__ */ new Set();
    for (const backend of backends) seen.add(backend.kind);
    return [...seen];
  }
  function routesForKind(backends, kind) {
    return backends.filter((backend) => backend.kind === kind);
  }
  function transportsForKind(backends, kind) {
    const seen = /* @__PURE__ */ new Set();
    for (const route of routesForKind(backends, kind)) {
      if (route.transport !== void 0) seen.add(route.transport);
    }
    return [...seen];
  }
  function selectedRoute(form, backends) {
    const routes = routesForKind(backends, form.kind);
    if (routes.length === 0) return void 0;
    if (form.transport === "") {
      return routes.length === 1 && routes[0].transport === void 0 ? routes[0] : void 0;
    }
    return routes.find((route) => route.transport === form.transport);
  }
  function ensureSelection(form, backends) {
    if (backends.length === 0) return form;
    const routes = routesForKind(backends, form.kind);
    if (routes.length > 0) {
      if (selectedRoute(form, backends) !== void 0) return form;
      if (form.transport === "") {
        if (routes.length !== 1) return form;
        const transport = routes[0].transport ?? "";
        return transport === form.transport ? form : { ...form, transport };
      }
      return selectKind(form, form.kind, backends);
    }
    return selectKind(form, backends[0].kind, backends);
  }
  function selectKind(form, kind, backends) {
    const routes = routesForKind(backends, kind);
    if (routes.length === 0) return form;
    return {
      ...form,
      kind,
      transport: routes.length === 1 ? routes[0].transport ?? "" : "",
      permission: "",
      additional: {},
      allowQuestions: false,
      model: "",
      reasoningEffort: "",
      preset: "",
      provider: ""
    };
  }
  function selectTransport(form, transport, backends) {
    if (!routesForKind(backends, form.kind).some((route) => route.transport === transport)) return form;
    return { ...form, transport, permission: "", additional: {}, allowQuestions: false, model: "", reasoningEffort: "", preset: "", provider: "" };
  }
  var HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
  function effectiveHandle(form) {
    return (form.handle.trim() === "" ? form.name.trim() : form.handle.trim()).replace(/^@+/, "").toLowerCase();
  }
  function validateMember(form, members) {
    if (form.name.trim() === "") return "members.error.name";
    const handle = effectiveHandle(form);
    if (handle === "all") return "members.error.reserved";
    if (!HANDLE.test(handle)) return "members.error.handle";
    if (members.some((member) => member.handle === handle)) return "members.error.duplicate";
    if (form.kind === "dsh" && !!form.provider.trim() !== !!form.model.trim()) return "model.pair";
    return null;
  }
  function memberErrorKey(cause) {
    const code = errorCode(cause);
    if (code === "invalid-model") return "model.invalid";
    if (code === "unsupported-effort") return "model.invalidEffort";
    if (code === "unsupported-permission") return "members.error.permission";
    if (code === "unsupported-backend") return "members.error.backend";
    if (code === "unsupported-transport") return "members.error.transport";
    const text = `${code ?? ""} ${errorText(cause)}`.toLowerCase();
    if (/taken|duplicate|already/.test(text)) return "members.error.duplicate";
    if (/reserved|\ball\b/.test(text)) return "members.error.reserved";
    if (/permission/.test(text)) return "members.error.permission";
    if (/unavailable|not found|enoent|no such|not installed|authentication/.test(text)) return "members.error.unavailable";
    if (/transport/.test(text)) return "members.error.transport";
    if (/backend/.test(text)) return "members.error.backend";
    if (/handle/.test(text)) return "members.error.handle";
    return null;
  }
  function optional(value) {
    return value.trim() === "" ? void 0 : value.trim();
  }
  function toMemberInput(form, room) {
    const handle = optional(form.handle);
    const role = optional(form.role);
    const brief = optional(form.brief);
    const cwd = optional(form.cwd);
    const model = optional(form.model);
    const common = {
      room,
      name: form.name.trim(),
      ...handle === void 0 ? {} : { handle },
      ...role === void 0 ? {} : { role },
      ...brief === void 0 ? {} : { brief },
      ...cwd === void 0 ? {} : { cwd },
      // A blank model keeps the backend default; a private Codex alias passes through unchanged.
      ...model === void 0 ? {} : { model },
      ...form.reasoningEffort && { reasoningEffort: form.reasoningEffort }
    };
    if (form.kind === "dsh") {
      if (form.transport !== "") throw new Error("dsh does not accept a connection");
      const preset = optional(form.preset);
      const provider = optional(form.provider);
      return { ...common, kind: "dsh", ...preset === void 0 ? {} : { preset }, ...provider === void 0 ? {} : { provider } };
    }
    const permission = form.permission === "" ? void 0 : form.permission;
    if (form.kind === "codex") {
      if (form.transport !== "app-server" && form.transport !== "cli") throw new Error("codex requires a connection");
      const options = Object.fromEntries(Object.entries(form.additional ?? {}).filter(([, value]) => value !== ""));
      return {
        ...common,
        kind: "codex",
        transport: form.transport,
        ...form.provider.trim() && { provider: form.provider.trim() },
        ...form.transport === "app-server" && form.allowQuestions && { interactions: { input: true } },
        ...form.transport === "app-server" && Object.keys(options).length ? { permissionValues: { ...options, ...permission && { sandbox: permission } } } : permission === void 0 ? {} : { permission }
      };
    }
    if (form.kind === "kimi") {
      if (form.transport !== "acp" && form.transport !== "cli") throw new Error("kimi requires a connection");
      return { ...common, kind: "kimi", transport: form.transport, ...permission === void 0 ? {} : { permission } };
    }
    if (form.transport !== "acp" && form.transport !== "cli") {
      throw new Error("mcode requires an explicit connection");
    }
    return { ...common, kind: "mcode", transport: form.transport, ...permission === void 0 ? {} : { permission } };
  }
  function createPermissionField(field, value, onChange, label = t("members.fieldPermission")) {
    const defaultOption = field.defaultValue === void 0 ? void 0 : field.options.find((option2) => JSON.stringify(option2.value) === JSON.stringify(field.defaultValue));
    const defaultLabel = field.defaultValue === void 0 ? t("members.permissionUnset") : `${t("members.permissionDefault")} · ${defaultOption?.label ?? permissionLabel(field.defaultValue)}`;
    const options = field.options.filter((option2) => typeof option2.value === "string");
    const hasHidden = options.length !== field.options.length;
    return h(
      Field,
      { label, key: field.name },
      el(
        "select",
        {
          className: "sqr-input",
          value,
          onChange: (event) => onChange(event.target.value)
        },
        el("option", { value: "" }, defaultLabel),
        options.map((option2) => el(
          "option",
          { key: option2.value, value: option2.value },
          permissionLabel(option2.value, option2.label)
        ))
      ),
      el(
        "span",
        { className: "sqr-field-note" },
        `${field.name} · ${t(field.source === "native" ? "permission.sourceNative" : "permission.sourceLocal")}`
      ),
      hasHidden ? el("span", { className: "sqr-field-note" }, t("members.permissionStringOnly")) : null
    );
  }
  function capabilityState(message, loading, error, onReload, onCancel) {
    return el(
      "div",
      { className: "sqr-add" },
      el(
        "div",
        { className: "sqr-add-state" },
        el("div", { className: loading ? "sqr-muted" : "sqr-form-error", role: loading ? void 0 : "alert" }, message),
        !loading && error !== null ? el("div", { className: "sqr-field-note" }, error) : null,
        el(
          "div",
          { className: "sqr-create-actions" },
          !loading && onReload !== void 0 ? el("button", { type: "button", className: "sqr-ghost-button", onClick: onReload }, t("members.capabilitiesRetry")) : null,
          el("button", { type: "button", className: "sqr-ghost-button", onClick: onCancel }, t("rooms.cancel"))
        )
      )
    );
  }
  function MemberForm({
    form,
    backends,
    capabilitiesLoading = false,
    capabilitiesError = null,
    roomCwd,
    roomId,
    loadModels,
    watchModels,
    error,
    onChange,
    onSubmit,
    onCancel,
    onReload
  }) {
    const { useEffect } = hooks;
    useEffect(() => {
      if (backends === null || backends.length === 0) return;
      const next = ensureSelection(form, backends);
      if (next !== form) onChange(next);
    }, [backends, form, onChange]);
    if (backends === null || backends.length === 0) {
      const loading = capabilitiesLoading || backends === null && capabilitiesError === null;
      const message = loading ? t("members.capabilitiesLoading") : backends === null ? t("members.capabilitiesError") : t("members.capabilitiesEmpty");
      return capabilityState(message, loading, capabilitiesError, onReload, onCancel);
    }
    const kinds = availableKinds(backends);
    const route = selectedRoute(form, backends);
    const transports = transportsForKind(backends, form.kind);
    const permissionFields = route?.permissionFields.filter((field) => field.onCreate) ?? [];
    const canSubmit = route !== void 0;
    const routeNote = route === void 0 ? null : [
      route.transport === void 0 ? null : transportLabel(route.transport),
      t(`backend.mode.${route.mode}`),
      t(route.streaming ? "backend.streaming" : "backend.resultOnly")
    ].filter((part) => part !== null).join(" · ");
    const set = (patch) => onChange({ ...form, ...patch });
    const modelLabel = form.kind === "codex" ? t("members.codexModel") : form.kind === "dsh" ? t("members.modelDsh") : t("members.fieldModel");
    const modelHint = form.kind === "codex" ? t("members.codexModelHint") : t("members.placeholderModel");
    return el(
      "div",
      { className: "sqr-add" },
      el(
        "div",
        { className: "sqr-add-grid" },
        h(Field, { label: t("members.fieldName") }, el("input", {
          className: "sqr-input",
          value: form.name,
          placeholder: t("members.placeholderName"),
          onChange: (event) => set({ name: event.target.value })
        })),
        h(
          Field,
          { label: t("members.fieldKind") },
          el("select", {
            className: "sqr-input",
            value: form.kind,
            onChange: (event) => onChange(selectKind(form, event.target.value, backends))
          }, kinds.map((kind) => el("option", { key: kind, value: kind }, kindLabel(kind)))),
          routeNote === null ? null : el("span", { className: "sqr-field-note" }, routeNote),
          route?.kind === "kimi" && route.transport === "acp" && route.shareKimiWithWeb ? el("span", { className: "sqr-field-note" }, t("members.kimiWebNotice")) : null
        ),
        transports.length > 1 ? h(Field, { label: t("members.fieldTransport") }, el(
          "select",
          {
            className: "sqr-input",
            value: form.transport,
            onChange: (event) => onChange(selectTransport(form, event.target.value, backends))
          },
          el("option", { value: "" }, t("members.connectionPlaceholder")),
          transports.map((transport) => el("option", { key: transport, value: transport }, transportLabel(transport)))
        )) : null,
        permissionFields.map((field, index) => index === 0 ? createPermissionField(field, form.permission, (value) => set({ permission: value })) : createPermissionField(
          field,
          form.additional?.[field.name] ?? "",
          (value) => set({ additional: { ...form.additional, [field.name]: value } }),
          field.name === "approvalPolicy" ? t("permission.approval") : field.name
        )),
        route?.interactions?.input ? el(
          "label",
          { className: "sqr-check" },
          el("input", {
            type: "checkbox",
            checked: form.allowQuestions ?? false,
            onChange: (event) => set({ allowQuestions: event.target.checked })
          }),
          t("interaction.optIn")
        ) : null,
        h(Field, { label: t("members.fieldHandle") }, el("input", {
          className: "sqr-input",
          value: form.handle,
          placeholder: t("members.placeholderHandle"),
          onChange: (event) => set({ handle: event.target.value })
        })),
        h(Field, { label: t("members.fieldRole") }, el("input", {
          className: "sqr-input",
          value: form.role,
          placeholder: t("members.placeholderRole"),
          onChange: (event) => set({ role: event.target.value })
        })),
        h(Field, { label: t("members.fieldCwd") }, el("input", {
          className: "sqr-input",
          value: form.cwd,
          placeholder: roomCwd === void 0 ? t("members.placeholderCwd") : `${t("members.cwdHint")}${roomCwd}`,
          onChange: (event) => set({ cwd: event.target.value })
        })),
        loadModels && !route ? h(
          Field,
          { label: t("members.fieldModel") },
          el(
            "select",
            { className: "sqr-input", disabled: true },
            el("option", { value: "" }, t("members.connectionPlaceholder"))
          )
        ) : loadModels && roomId && route ? h(ModelPicker, {
          key: [roomId, form.kind, form.transport].join("/"),
          room: roomId,
          kind: form.kind,
          transport: route.transport,
          value: form,
          load: loadModels,
          watch: watchModels,
          change: set
        }) : h(Field, { label: modelLabel }, el("input", {
          className: "sqr-input",
          value: form.model,
          spellCheck: false,
          autoCapitalize: "none",
          autoComplete: "off",
          placeholder: modelHint,
          onChange: (event) => set({ model: event.target.value })
        })),
        form.kind === "dsh" ? h(Field, { label: t("members.preset") }, el("input", {
          className: "sqr-input",
          value: form.preset,
          placeholder: t("members.placeholderPreset"),
          onChange: (event) => set({ preset: event.target.value })
        })) : null,
        form.kind === "dsh" && !loadModels ? h(Field, { label: t("members.provider") }, el("input", {
          className: "sqr-input",
          value: form.provider,
          placeholder: t("members.placeholderProvider"),
          onChange: (event) => set({ provider: event.target.value })
        })) : null
      ),
      el("textarea", {
        className: "sqr-textarea sqr-brief",
        value: form.brief,
        placeholder: t("members.placeholderBrief"),
        onChange: (event) => set({ brief: event.target.value })
      }),
      error === void 0 || error === null ? null : el("div", { className: "sqr-form-error", role: "alert" }, error),
      el(
        "div",
        { className: "sqr-create-actions" },
        el("button", { type: "button", className: "sqr-button", disabled: !canSubmit, onClick: onSubmit }, t("members.save")),
        el("button", { type: "button", className: "sqr-ghost-button", onClick: onCancel }, t("rooms.cancel"))
      )
    );
  }

  // browser/src/components/PermissionPanel.ts
  function permissionStatus(state) {
    if (state.applyState === "unknown" && !state.error && state.configRevision === 0) return t("permission.unconfirmed");
    return t("permission." + state.applyState);
  }
  function optionText(value, label) {
    const display = permissionLabel(value, label);
    return typeof value === "string" && display !== value ? `${display} (${value})` : display;
  }
  function describe(field, values) {
    if (values === null) return t("permission.unconfirmed");
    const value = values[field.name];
    if (value === void 0) return t("permission.inherited");
    const option2 = field.options.find((row) => JSON.stringify(row.value) === JSON.stringify(value));
    return optionText(value, option2?.label);
  }
  function refusal(cause) {
    switch (errorCode(cause)) {
      case "stale-configuration":
        return t("permission.conflict");
      case "member-busy":
        return t("permission.busy");
      case "forbidden":
        return t("permission.denied");
      case "unsupported-permission":
        return t("members.error.permission");
      case "unknown-member":
        return t("permission.removed");
      case "recovery-required":
        return t("permission.recovery");
      default:
        return t("permission.failed");
    }
  }
  function PermissionPanel(props) {
    const { member, state, backends, onRefresh, onUpdate } = props;
    const { useRef, useState, useEffect } = hooks;
    const [choice, setChoice] = useState(null);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [submitted, setSubmitted] = useState(null);
    const live = useRef(true);
    const inFlight = useRef(false);
    useEffect(() => {
      live.current = true;
      return () => {
        live.current = false;
      };
    }, []);
    const route = backends?.find((row) => row.kind === member.adapter.kind && row.transport === member.adapter.transport);
    const fields = route?.permissionFields.filter((field2) => field2.updateAt !== null);
    const [fieldName, setFieldName] = useState(null);
    const field = fields?.find((row) => row.name === fieldName) ?? fields?.[0];
    const changed = choice !== null && choice.revision !== state.configRevision;
    const selected = changed || choice === null ? void 0 : field?.options[choice.index];
    const syncing = submitted !== null && state.configRevision < submitted;
    const disabled = saving || syncing;
    const title = [
      `@${member.handle}`,
      kindLabel(member.adapter.kind),
      member.adapter.transport && transportLabel(member.adapter.transport)
    ].filter(Boolean).join(" · ");
    const submit = async (action) => {
      if (!field || inFlight.current || disabled || state.memberId !== member.id) return;
      const target = { room: member.roomId, memberId: member.id, expectedRevision: state.configRevision };
      let update;
      if (action === "reset") update = { ...target, action };
      else {
        if (!selected) return;
        update = { ...target, action, values: { ...state.desired, [field.name]: selected.value } };
      }
      inFlight.current = true;
      setSaving(true);
      setError(null);
      try {
        const { permissions } = await onUpdate(update);
        if (!live.current) return;
        if (permissions.memberId !== member.id || permissions.configRevision <= target.expectedRevision) {
          throw new Error("invalid permission receipt");
        }
        setChoice(null);
        setSubmitted(permissions.configRevision);
        onRefresh();
      } catch (cause) {
        if (!live.current) return;
        setError(refusal(cause));
        if (errorCode(cause) === "stale-configuration") setChoice(null);
        onRefresh();
      } finally {
        inFlight.current = false;
        if (live.current) setSaving(false);
      }
    };
    const alert = error ?? (changed && !saving ? t("permission.conflict") : null);
    const fallback = props.capabilitiesError !== null ? t("members.capabilitiesError") : backends === null ? t("members.capabilitiesLoading") : t("permission.readOnlyRoute");
    return el(
      "section",
      { className: "sqr-permissions", "aria-label": t("members.fieldPermission") + " " + title },
      el(
        "div",
        { className: "sqr-permission-head" },
        el("strong", null, title),
        el("span", { role: "status", "data-state": state.applyState, className: "sqr-permission-status" }, permissionStatus(state)),
        el("button", { type: "button", className: "sqr-ghost-button", onClick: props.onClose, "data-action": "close-permissions" }, t("permission.close"))
      ),
      !field ? el(
        "div",
        { className: "sqr-permission-actions" },
        el("span", { role: props.capabilitiesError ? "alert" : "status" }, fallback),
        props.capabilitiesError === null ? null : el("button", { type: "button", className: "sqr-ghost-button", onClick: props.onRetry }, t("members.capabilitiesRetry"))
      ) : el(
        "div",
        { className: "sqr-permission-body" },
        fields && fields.length > 1 ? el(
          "div",
          { className: "sqr-actions" },
          fields.map((item) => el("button", {
            type: "button",
            key: item.name,
            className: "sqr-ghost-button",
            "aria-pressed": item === field,
            disabled,
            onClick: () => {
              setFieldName(item.name);
              setChoice(null);
              setError(null);
            }
          }, item.name))
        ) : null,
        el(
          "div",
          { className: "sqr-permission-values" },
          el(
            "div",
            { "data-value": "desired" },
            el("span", { className: "sqr-field-label" }, t("permission.desired") + " · v" + state.configRevision),
            el("strong", null, describe(field, state.desired))
          ),
          el(
            "div",
            { "data-value": "effective" },
            el(
              "span",
              { className: "sqr-field-label" },
              t("permission.effective"),
              state.effectiveRevision === null ? null : " · v" + state.effectiveRevision
            ),
            el("strong", null, describe(field, state.effective))
          )
        ),
        state.error ? el(
          "div",
          { className: "sqr-form-error", role: "alert" },
          t(state.applyState === "rejected" ? "permission.refusedHint" : "permission.unknownHint")
        ) : null,
        el(
          "div",
          { className: "sqr-permission-actions" },
          h(
            Field,
            { label: field.name + " · " + t(field.source === "native" ? "permission.sourceNative" : "permission.sourceLocal") },
            el(
              "select",
              {
                className: "sqr-input",
                value: selected && choice ? String(choice.index) : "",
                disabled,
                onChange: (event) => {
                  setError(null);
                  setChoice(event.target.value === "" ? null : { revision: state.configRevision, index: Number(event.target.value) });
                }
              },
              el("option", { value: "" }, t("permission.choose")),
              field.options.map((option2, index) => el("option", { key: index, value: String(index) }, optionText(option2.value, option2.label)))
            )
          ),
          el(
            "button",
            {
              type: "button",
              className: "sqr-button",
              "data-action": "save-permissions",
              disabled: disabled || !selected,
              onClick: () => {
                void submit("set");
              }
            },
            t(saving ? "permission.saving" : "permission.save")
          ),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "reset-permissions",
            disabled,
            onClick: () => {
              void submit("reset");
            }
          }, t(fields && fields.length > 1 ? "permission.restoreAll" : "permission.restore"))
        ),
        el("span", { className: "sqr-hint" }, t("permission." + field.updateAt)),
        syncing ? el(
          "div",
          { role: "status" },
          t("permission.syncing"),
          " ",
          el("button", { type: "button", className: "sqr-ghost-button", onClick: onRefresh }, t("members.capabilitiesRetry"))
        ) : null,
        alert === null ? null : el("div", { className: "sqr-form-error", role: "alert" }, alert)
      )
    );
  }

  // browser/src/components/MemberBar.ts
  function MemberBar(props) {
    const { members, canRemove, onPick, onRemove, actions = [], pending = {}, onRecover, onReset } = props;
    const { useState } = hooks;
    const [confirming, setConfirming] = useState(null);
    return el(
      "div",
      { className: "sqr-members" },
      el("span", { className: "sqr-members-title" }, t("members.title")),
      members.length === 0 ? el("span", { className: "sqr-muted" }, `${t("members.empty")} — ${t("members.emptyHint")}`) : members.map((member) => el(
        "span",
        {
          className: "sqr-chip",
          key: member.id,
          "data-member": member.id,
          title: [
            member.name,
            member.adapter.kind,
            member.adapter.transport,
            member.permissions ? permissionStatus(member.permissions) : member.adapter.permission
          ].filter(Boolean).join(" · ")
        },
        el(
          "button",
          {
            type: "button",
            className: "sqr-chip-name",
            onClick: () => onPick(member),
            title: `@${member.handle}`
          },
          el("span", { className: `sqr-dot sqr-dot-${member.status ?? "idle"}` }),
          el("span", null, memberLabel(member)),
          member.adapter.transport === "cli" ? el("span", { className: "sqr-chip-role", title: t("backend.resultOnly") }, t("transport.cli")) : null,
          h(ModelTags, { info: member.modelInfo }),
          member.adapter.kind === "kimi" && member.adapter.transport === "acp" && member.kimiWebShared !== void 0 ? el(
            "span",
            {
              className: "sqr-chip-role",
              "data-kimi-web": member.kimiWebShared ? "visible" : "unconfirmed",
              title: t(member.kimiWebShared ? "members.kimiWebHint" : "members.kimiWebFailed")
            },
            member.kimiWebShared ? "Kimi Web" : t("members.kimiWebUnknown")
          ) : null,
          member.role === "" ? null : el("span", { className: "sqr-chip-role" }, member.role)
        ),
        props.onModel && member.modelSettings ? el("button", {
          type: "button",
          className: "sqr-chip-permission",
          "data-action": "edit-model",
          "aria-label": t("members.fieldModel") + " @" + member.handle,
          "aria-expanded": props.modelMember === member.id,
          onClick: () => props.onModel?.(member)
        }, t("members.fieldModel")) : null,
        props.onPermissions && member.permissions?.memberId === member.id ? el(
          "button",
          {
            type: "button",
            className: "sqr-chip-permission",
            "data-action": "permissions",
            "data-state": member.permissions.applyState,
            "aria-expanded": props.editing === member.id,
            "aria-label": `${t("members.fieldPermission")} @${member.handle} · ${permissionStatus(member.permissions)}`,
            onClick: () => props.onPermissions?.(member)
          },
          t("members.fieldPermission"),
          member.permissions.applyState === "pending" || member.permissions.error ? ` · ${permissionStatus(member.permissions)}` : null
        ) : null,
        canRemove ? el("button", {
          type: "button",
          className: "sqr-chip-remove",
          onClick: () => onRemove(member),
          title: t("members.removeHint"),
          "aria-label": `${t("members.remove")} @${member.handle}`
        }, "×") : null,
        actions.includes("recover") && member.control?.allowedActions.includes("recover") ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "recover",
          disabled: pending[member.id] !== void 0,
          onClick: () => onRecover?.(member)
        }, t("action.recover")) : null,
        actions.includes("reset") && member.control?.allowedActions.includes("reset") ? confirming?.id === member.id && confirming.control?.revision === member.control.revision ? el(
          "span",
          { className: "sqr-confirm" },
          el(
            "span",
            null,
            t("action.resetConfirm"),
            " · ",
            t("action.queued"),
            " ",
            member.control.queued,
            member.control.interruptedTaskId ? " · " + t("action.external") : null
          ),
          el("button", {
            type: "button",
            className: "sqr-action",
            "data-action": "confirm-reset",
            disabled: pending[member.id] !== void 0,
            onClick: () => {
              setConfirming(null);
              onReset?.(confirming);
            }
          }, t("action.confirm")),
          el("button", {
            type: "button",
            className: "sqr-action",
            "data-action": "cancel-reset",
            onClick: () => setConfirming(null)
          }, t("action.cancel"))
        ) : el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "reset",
          disabled: pending[member.id] !== void 0,
          onClick: () => setConfirming(member)
        }, t("action.reset")) : null
      ))
    );
  }

  // browser/src/components/InteractionCard.ts
  function InteractionCard({ room, card, display }) {
    const { useState, useRef, useEffect } = hooks;
    const [values, setValues] = useState({});
    const [notice, setNotice] = useState(null);
    const submitting = useRef(false);
    const live = useRef(true);
    const { streamId, respond } = display;
    const allowed = !!respond && !!streamId && display.online && card.state === "pending" && card.allowedActions.includes("respond");
    useEffect(() => {
      live.current = true;
      return () => {
        live.current = false;
      };
    }, []);
    useEffect(() => {
      if (!allowed) setValues({});
    }, [allowed]);
    const submit = async (decision) => {
      if (!allowed || !respond || !streamId || submitting.current) return;
      const input = {
        room,
        streamId,
        requestId: createRequestId(),
        expectedRevision: card.revision,
        memberId: card.memberId,
        taskId: card.taskId,
        executionId: card.executionId,
        interactionId: card.interactionId
      };
      let request;
      if (card.kind === "approval") {
        if (!decision || !card.options.includes(decision)) return;
        request = { ...input, kind: "approval", decision };
      } else {
        const answers = [];
        for (const q of card.questions) {
          const value = values[q.questionId];
          if (!value?.trim()) return;
          answers.push(q.format === "choice" ? { questionId: q.questionId, optionId: value } : { questionId: q.questionId, text: value });
        }
        request = { ...input, kind: "input", answers };
      }
      submitting.current = true;
      setNotice(t("interaction.submitting"));
      setValues({});
      try {
        await respond(request);
      } catch (cause) {
        if (!live.current) return;
        const code = errorCode(cause);
        setNotice(t(code === "interaction-handled" || code === "interaction-expired" || code === "stale-execution" ? "interaction.expired" : "interaction.unknown"));
      } finally {
        if (live.current) display.reload?.();
      }
    };
    const sending = notice !== null;
    return el(
      "span",
      { className: "sqr-interaction", "data-interaction": card.interactionId },
      el(
        "span",
        { className: "sqr-between" },
        el("strong", null, t("interaction." + card.kind) + " · " + card.title),
        el("span", { role: "status" }, card.state === "pending" && notice ? notice : t("interaction." + card.state))
      ),
      card.kind === "approval" ? el("span", { dir: "auto" }, card.scope) : null,
      allowed && !sending ? card.kind === "approval" ? el("span", { className: "sqr-actions" }, card.options.map((option2) => el("button", {
        key: option2,
        type: "button",
        className: option2 === "allow_once" ? "sqr-button" : "sqr-ghost-button",
        "data-action": option2,
        onClick: () => {
          void submit(option2);
        }
      }, t("interaction." + option2)))) : el(
        "span",
        { className: "sqr-questions" },
        card.questions.map((q) => el(
          "label",
          { className: "sqr-field", key: q.questionId },
          el("span", { dir: "auto" }, q.prompt),
          q.format === "choice" ? el(
            "select",
            {
              className: "sqr-input",
              value: values[q.questionId] ?? "",
              onChange: (event) => setValues({ ...values, [q.questionId]: event.target.value })
            },
            el("option", { value: "" }, t("interaction.choose")),
            q.options.map((o) => el("option", { key: o.id, value: o.id }, o.label))
          ) : el("textarea", {
            className: "sqr-textarea",
            value: values[q.questionId] ?? "",
            autoComplete: "off",
            maxLength: q.maxLength,
            onChange: (event) => setValues({ ...values, [q.questionId]: event.target.value })
          })
        )),
        el("button", {
          type: "button",
          className: "sqr-button",
          "data-action": "answer",
          onClick: () => {
            void submit();
          },
          disabled: card.questions.some((q) => !values[q.questionId]?.trim())
        }, t("interaction.answer"))
      ) : null,
      sending && card.state === "pending" ? el("button", { type: "button", className: "sqr-action", onClick: () => display.reload?.() }, t("monitor.refresh")) : null
    );
  }

  // browser/src/components/TaskProgress.ts
  function useClock(serverTime, live) {
    const anchor = hooks.useMemo(() => ({ at: window.performance.now(), value: serverTime ?? Date.now() }), [serverTime]);
    const [, tick] = hooks.useState(0);
    hooks.useEffect(() => {
      if (!live) return;
      const timer = window.setInterval(() => tick((n) => n + 1), 1e3);
      return () => window.clearInterval(timer);
    }, [live]);
    return anchor.value + window.performance.now() - anchor.at;
  }
  function elapsed(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1e3));
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }
  function progressText(entry, now) {
    if (entry.state === "accepted") {
      const reason = entry.control?.waitReason;
      return reason ? t("wait." + reason) : "";
    }
    const p = entry.progress;
    if (!p || entry.state !== "running" || entry.control?.phase === "cancelling") return "";
    const parts = [];
    if (p.connection !== "connected" && p.connection !== "unknown") parts.push(t("connection." + p.connection));
    const activity = p.activity;
    if (activity === "retrying") {
      const retry = p.retry;
      const duration = retry?.nextRetryAt;
      const remaining = duration === void 0 ? null : Math.max(0, Math.ceil((duration - now) / 1e3));
      if (remaining === 0) parts.push(t("monitor.waiting"));
      else {
        parts.push(t("monitor.retrying"));
        if (retry?.attempt !== void 0) parts.push("#" + retry.attempt + (retry.maxAttempts ? "/" + retry.maxAttempts : ""));
        if (remaining !== null) parts.push(remaining + "s");
      }
    } else {
      if (activity !== "unknown") parts.push(t("monitor." + activity));
      const last = p.lastActivityAt ?? entry.startedAt;
      if (last !== null && now - last >= 12e4 && !activity.startsWith("waiting_")) parts.push(t("monitor.silent"));
    }
    if (entry.startedAt !== null) parts.push(elapsed(now - entry.startedAt));
    return parts.join(" · ");
  }
  function signalText(signal, active) {
    const last = signal.lastActivityAt;
    return [
      t("monitor." + signal.freshness),
      ...active ? [t("connection." + signal.connection)] : [],
      last ? t("monitor.last") + " " + new Date(last).toLocaleTimeString() : t("monitor.noActivity")
    ].join(" · ");
  }
  function Inspection({ entry, display }) {
    const { useState, useEffect } = hooks;
    const [detail, setDetail] = useState(null);
    const [failed, setFailed] = useState(false);
    const [request, setRequest] = useState(0);
    const { streamId, inspect } = display;
    const { roomId: room, id: taskId, executionId, control } = entry;
    const revision = control?.revision;
    useEffect(() => {
      if (!streamId || !inspect || revision === void 0) return;
      let active2 = true;
      setFailed(false);
      setDetail(null);
      inspect({ room, streamId, taskId, executionId }).then(({ detail: value }) => {
        if (!active2) return;
        if (value.room !== room || value.streamId !== streamId || value.taskId !== taskId || value.executionId !== executionId || value.revision !== revision) setFailed(true);
        else setDetail(value);
      }).catch(() => {
        if (active2) setFailed(true);
      });
      return () => {
        active2 = false;
      };
    }, [request, room, streamId, taskId, executionId, revision, inspect]);
    if (!inspect || !streamId || revision === void 0) return null;
    const active = entry.state === "running";
    const p = entry.progress ?? detail?.progress;
    const usage = detail?.usage;
    return el(
      "span",
      { className: "sqr-inspection", "data-detail": taskId },
      el(
        "span",
        { className: "sqr-between" },
        el("strong", null, t("monitor.task") + " · " + taskId.slice(0, 8)),
        el("button", { type: "button", className: "sqr-action", onClick: () => setRequest((n) => n + 1) }, t("monitor.refresh"))
      ),
      display.history ? el("button", {
        type: "button",
        className: "sqr-action",
        "data-action": "task-history",
        onClick: () => display.history?.(taskId)
      }, t("history.events")) : null,
      failed ? el("span", { role: "alert" }, t("monitor.unavailable")) : !detail ? t("loading") : null,
      p ? el("span", null, signalText(p, active)) : null,
      entry.startedAt !== null ? el("span", null, t("monitor.start") + " " + new Date(entry.startedAt).toLocaleTimeString()) : null,
      p?.tools?.map((tool) => {
        const incomplete = !active && (tool.state === "running" || tool.state === "waiting");
        return el("span", { key: tool.toolCallId }, t("tool." + tool.category) + " · " + t(incomplete ? "tool.unconfirmed" : "tool." + tool.state) + " · " + tool.toolCallId.slice(0, 8));
      }),
      detail?.files?.map((file) => el(
        "span",
        { key: file.relativePath },
        t("file." + file.change) + " · " + file.relativePath,
        file.added === void 0 ? null : " +" + file.added,
        file.removed === void 0 ? null : " −" + file.removed
      )),
      usage ? el("span", null, t("monitor." + usage.scope) + " · Tokens ↑ " + (usage.input ?? "—") + " ↓ " + (usage.output ?? "—")) : null,
      detail?.attempts.map((row) => el(
        "span",
        { key: row.executionId },
        row.executionId.slice(0, 8) + " · " + t("outcome." + row.outcome) + " · " + elapsed(row.completedAt - row.startedAt)
      )),
      p?.toolsOmitted || detail?.filesOmitted || detail?.attemptsOmitted ? el("span", { className: "sqr-muted" }, t("monitor.omitted")) : null
    );
  }

  // browser/src/components/MessageList.ts
  function groupReceipts(message, deliveries) {
    const own = deliveries.filter((entry) => entry.messageId === message.id);
    const order = [];
    const byGroup = /* @__PURE__ */ new Map();
    for (const entry of own) {
      const group = byGroup.get(entry.groupId);
      if (group === void 0) {
        byGroup.set(entry.groupId, [entry]);
        order.push(entry.groupId);
      } else {
        group.push(entry);
      }
    }
    return order.map((groupId, index) => {
      const receipts = byGroup.get(groupId) ?? [];
      const refs = [];
      for (const receipt of receipts) {
        for (const id of receipt.segmentIds) {
          const label = "S" + (message.segments.findIndex((segment) => segment.id === id) + 1);
          if (!refs.includes(label)) refs.push(label);
        }
      }
      return { groupId, label: `G${index + 1}${refs.length === 0 ? "" : ` · ${refs.join(" + ")}`}`, receipts };
    });
  }
  function time(createdAt) {
    return new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  function failureHint(error) {
    if (error === "input_too_large") return t("delivery.inputTooLarge");
    if (error === "workspace_unavailable") return t("delivery.invalidCwd");
    if (error === "member_removing") return t("delivery.removing");
    if (error === "authentication_required") return t("delivery.signIn");
    if (error === "resume_failed") return t("delivery.resumeFailed");
    if (error === "unsupported") return t("delivery.unsupported");
    if (error === "unavailable") return t("delivery.unavailable");
    return error;
  }
  function Receipt({ entry, pending, display, canCancel, canRetry, onCancel, onRetry }) {
    const active = entry.state === "running" || entry.state === "accepted";
    const [inspecting, setInspecting] = hooks.useState(false);
    const [confirm, setConfirm] = hooks.useState(null);
    const cancelling = pending?.action === "cancel" && active || entry.control?.phase === "cancelling";
    const uncertain = isUncertain(entry);
    const executionId = entry.executionId;
    const retryable = entry.control?.allowedActions.includes("retry");
    const warning = entry.control?.retryWarning === "check-side-effects";
    return el(
      "span",
      {
        className: `sqr-receipt sqr-receipt-${entry.state}${cancelling ? " sqr-receipt-cancelling" : ""}`,
        title: entry.error ?? "",
        "data-task": entry.id
      },
      `@${entry.handle} ${cancelling ? t("delivery.cancelling") : t(`delivery.${entry.state}`)}`,
      entry.error && !uncertain ? ` · ${failureHint(entry.error)}` : null,
      executionId === null ? null : el("span", { className: "sqr-receipt-exec", title: executionId }, executionId.slice(0, 8)),
      uncertain && !retryable ? entry.control?.recoveryClosed ? el("span", { className: "sqr-muted" }, t("delivery.pastInterruption")) : el("span", { className: "sqr-uncertain" }, t("delivery.uncertain")) : null,
      !cancelling && entry.control ? el("span", { className: "sqr-progress" }, progressText(entry, display.now)) : null,
      entry.historyTruncated ? el("span", { className: "sqr-history-cut", title: t("limits.cutHint") }, t("limits.cut")) : null,
      entry.workload?.shared && entry.state === "running" ? el(
        "span",
        { className: "sqr-shared", title: t("workspace.hint") },
        t("workspace.shared"),
        entry.workload.otherVisible ? " +" + entry.workload.otherVisible : ""
      ) : null,
      display.inspect && entry.control ? el("button", {
        type: "button",
        "data-action": "inspect",
        "aria-expanded": inspecting,
        className: "sqr-action",
        onClick: () => setInspecting((v) => !v)
      }, t(inspecting ? "permission.close" : "monitor.details")) : null,
      canCancel && active && entry.control?.allowedActions.includes("cancel") ? el("button", {
        type: "button",
        className: "sqr-action",
        "data-action": "cancel",
        disabled: pending !== void 0,
        onClick: () => onCancel?.()
      }, t("action.cancel")) : null,
      canRetry && retryable && warning && confirm === entry.control?.revision ? el(
        "span",
        { className: "sqr-confirm" },
        t("action.sideEffects"),
        el("button", {
          type: "button",
          className: "sqr-action",
          disabled: !!pending,
          "data-action": "confirm-retry",
          onClick: () => {
            setConfirm(null);
            onRetry?.();
          }
        }, t("action.confirm")),
        el("button", { type: "button", className: "sqr-action", onClick: () => setConfirm(null) }, t("action.cancel"))
      ) : canRetry && retryable ? el("button", {
        type: "button",
        className: "sqr-action",
        "data-action": "retry",
        disabled: pending !== void 0,
        onClick: () => warning ? setConfirm(entry.control?.revision ?? null) : onRetry?.()
      }, t("action.retry")) : null,
      display.respond && active && !cancelling ? entry.interactions?.filter((card) => card.memberId === entry.memberId && card.taskId === entry.id && card.executionId === executionId).map((card) => h(InteractionCard, { key: card.interactionId, card, room: entry.roomId, display })) : null,
      inspecting ? h(Inspection, { key: entry.executionId ?? "queued", entry, display }) : null
    );
  }
  function Receipts({ message, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }) {
    const groups = groupReceipts(message, deliveries);
    if (groups.length === 0) return null;
    const receipt = (entry) => h(Receipt, {
      key: entry.id,
      entry,
      display,
      pending: pending[entry.id],
      canCancel,
      canRetry,
      onCancel: () => onCancel?.(entry),
      onRetry: () => onRetry?.(entry)
    });
    return el(
      "div",
      { className: "sqr-groups" },
      groups.map((group) => el(
        "div",
        { className: "sqr-group", key: group.groupId, "data-group": group.groupId },
        el("div", { className: "sqr-group-head" }, group.label),
        el("div", { className: "sqr-receipts" }, group.receipts.map(receipt))
      ))
    );
  }
  function ReplyLink({ message, messages, deliveries }) {
    if (message.source === null) return null;
    const source = message.source;
    const trigger = messages.find((entry) => entry.id === source.messageId);
    if (trigger === void 0) return null;
    const group = groupReceipts(trigger, deliveries).findIndex((entry) => entry.groupId === source.groupId) + 1;
    return el("span", { className: "sqr-reply" }, `${t("reply.to")} #${trigger.seq}${group === 0 ? "" : ` · G${group}`}`);
  }
  function MessageItem({ message, messages, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }) {
    const system = message.from.kind === "system";
    const mine = message.from.kind === "human";
    const label = mine ? t("chat.you") : system ? t("chat.system") : memberLabel(message.from);
    return el(
      "div",
      {
        className: `sqr-message ${mine ? "sqr-mine" : ""} ${system ? "sqr-system" : ""}`,
        "data-message": message.id
      },
      el(
        "div",
        { className: "sqr-message-meta" },
        el("span", { className: "sqr-message-from" }, label),
        // Historical labels come from the message itself, so a removed member still shows its own.
        h(RoundBadge, { message }),
        message.from.kind === "member" ? h(ModelTags, { info: message.from.modelInfo }) : null,
        message.from.kind === "member" && message.from.role ? el("span", { className: "sqr-message-role" }, message.from.role) : null,
        h(ReplyLink, { message, messages, deliveries }),
        el("span", { className: "sqr-message-time" }, time(message.createdAt))
      ),
      el("div", { className: "sqr-message-text" }, message.text),
      h(Receipts, { message, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry })
    );
  }
  function Draft({ entry, members }) {
    return el(
      "div",
      { className: "sqr-message sqr-stream", "data-task": entry.id },
      el(
        "div",
        { className: "sqr-message-meta" },
        el("span", { className: "sqr-message-from" }, memberLabel(entry)),
        h(ModelTags, { info: members.find((member) => member.id === entry.memberId)?.modelInfo }),
        entry.role ? el("span", { className: "sqr-message-role" }, entry.role) : null,
        el("span", { className: "sqr-message-time" }, t("delivery.streaming"))
      ),
      el("div", { className: "sqr-message-text" }, entry.partial || t("delivery.streaming"))
    );
  }
  function MessageList(props) {
    const { messages, deliveries, members, listRef, onScroll, actions = [], pending = {}, onCancel, onRetry } = props;
    const live = !!props.monitor?.online && deliveries.some((row) => row.state === "running");
    const now = useClock(props.monitor?.serverTime, live);
    const display = { ...props.monitor, now };
    return el(
      "div",
      { className: "sqr-messages", ref: listRef, onScroll },
      messages.length === 0 ? el("div", { className: "sqr-center sqr-muted" }, t("chat.empty")) : messages.map((message) => h(MessageItem, {
        key: message.id,
        message,
        messages,
        deliveries,
        pending,
        display,
        canCancel: actions.includes("cancel"),
        canRetry: actions.includes("retry"),
        onCancel,
        onRetry
      })),
      // One-shot jobs report progress via their receipt and only publish a final message.
      deliveries.filter((entry) => entry.state === "running" && entry.control?.phase !== "cancelling" && (entry.partial || !entry.progress || entry.progress.activity === "generating") && !members.some((member) => member.id === entry.memberId && member.adapter.transport === "cli")).map((entry) => h(Draft, { key: `stream-${entry.id}`, entry, members }))
    );
  }

  // contracts/room-ui/segments.js
  function composeSegments(tokens) {
    const result = [];
    let current2;
    for (const token of tokens) {
      if ("id" in token) {
        if (!current2 || current2.text.trim()) {
          current2 = { to: [], text: "" };
          result.push(current2);
        }
        if (!current2.to.includes(token.id)) current2.to.push(token.id);
      } else if (current2) {
        current2.text += token.text;
      }
    }
    return result.filter((s) => s.text.trim()).map((s) => ({
      to: s.to.includes("all") ? ["all"] : s.to,
      text: s.text.trim()
    }));
  }

  // browser/src/composer/tokens.ts
  var TOKEN_SELECTOR = "[data-member-id]";
  var ALL = "all";
  var MENTION = /(?:^|[^a-z0-9_])@([a-z0-9_\-\u4e00-\u9fff]*)$/i;
  function mentionQuery(root, selection) {
    const caret = caretText(root, selection);
    if (caret === null) return null;
    const match = MENTION.exec(caret.node.data.slice(0, caret.offset));
    if (match === null) return null;
    const text = match[1] ?? "";
    return { node: caret.node, start: caret.offset - text.length - 1, end: caret.offset, text };
  }
  function filterRoster(roster, query) {
    const needle = query.toLowerCase();
    return roster.filter((entry) => `${entry.handle} ${entry.name} ${entry.role}`.toLowerCase().includes(needle));
  }
  function removeAdjacentToken(root, selection, direction) {
    const caret = caretText(root, selection);
    if (caret === null) return false;
    const neighbour = direction === "backward" ? caret.offset === 0 ? caret.node.previousSibling : null : caret.offset === caret.node.data.length ? caret.node.nextSibling : null;
    if (!(neighbour instanceof HTMLElement) || neighbour.dataset.memberId === void 0) return false;
    neighbour.remove();
    return true;
  }
  function readTokens(root) {
    const tokens = [];
    const visit = (node, leading) => {
      if (node.nodeType === 3) {
        tokens.push({ kind: "text", text: node.data });
        return;
      }
      if (node.nodeType !== 1) return;
      const element = node;
      const id = element.dataset.memberId;
      if (id !== void 0) {
        tokens.push({ kind: "member", id, label: element.textContent ?? "" });
        return;
      }
      if (element.tagName === "BR") {
        tokens.push({ kind: "text", text: "\n" });
        return;
      }
      const block = element.tagName === "DIV" || element.tagName === "P";
      if (block && !leading) tokens.push({ kind: "text", text: "\n" });
      for (const child of Array.from(element.childNodes)) visit(child, false);
    };
    Array.from(root.childNodes).forEach((child, index) => visit(child, index === 0));
    return tokens;
  }
  function toSegments(tokens) {
    return composeSegments(tokens.map((token) => token.kind === "member" ? { id: token.id } : { text: token.text }));
  }
  function ignoredPrefix(tokens) {
    const index = tokens.findIndex((token) => token.kind === "member");
    if (index < 0) return "";
    return tokens.slice(0, index).map((token) => token.kind === "text" ? token.text : "").join("").trim();
  }
  function hasStaleRecipient(tokens, memberIds) {
    return tokens.some((token) => token.kind === "member" && !memberIds.has(token.id));
  }
  function createToken(doc, id, handle) {
    const token = doc.createElement("span");
    token.className = "sqr-token";
    token.contentEditable = "false";
    token.dataset.memberId = id;
    token.textContent = "@" + handle;
    return token;
  }
  function renderTokens(doc, tokens) {
    return tokens.map((token) => token.kind === "text" ? doc.createTextNode(token.text) : createToken(doc, token.id, token.label.replace(/^@/, "")));
  }
  function caretRange(selection, root) {
    if (selection === null || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : null;
  }
  function placeAfter(selection, root, node, offset) {
    const doc = root.ownerDocument;
    const caret = doc.createRange();
    caret.setStart(node, offset);
    caret.collapse(true);
    if (selection === null) return;
    selection.removeAllRanges();
    selection.addRange(caret);
  }
  function insertToken(root, token, selection, at) {
    const range = at ?? caretRange(selection, root);
    if (range !== null) {
      range.deleteContents();
      range.insertNode(token);
    } else {
      root.append(token);
    }
    const space = root.ownerDocument.createTextNode(" ");
    token.after(space);
    placeAfter(selection, root, space, 1);
  }
  function insertText(root, text, selection) {
    const range = caretRange(selection, root);
    const node = root.ownerDocument.createTextNode(text);
    if (range !== null) {
      range.deleteContents();
      range.insertNode(node);
    } else {
      root.append(node);
    }
    placeAfter(selection, root, node, text.length);
  }
  function caretText(root, selection) {
    if (selection === null || !selection.isCollapsed || selection.rangeCount === 0) return null;
    const node = selection.anchorNode;
    if (node === null || node.nodeType !== 3 || !root.contains(node)) return null;
    return { node, offset: selection.anchorOffset };
  }

  // browser/src/composer/SegmentEditor.ts
  var instances = 0;
  function SegmentEditor(props) {
    const { members, initialTokens, clearSignal, busy, controller, onChange, onSubmit } = props;
    const { useEffect, useRef, useState } = hooks;
    const root = useRef(null);
    const composing = useRef(false);
    const cleared = useRef(false);
    const lastCaret = useRef(null);
    const [draft, setDraft] = useState([...initialTokens]);
    const [notice, setNotice] = useState(null);
    const [options, setOptions] = useState([]);
    const [active, setActive] = useState(0);
    const query = useRef(null);
    const choices2 = useRef([]);
    const index = useRef(0);
    const listId = useRef(`sqr-options-${++instances}`);
    const ids = /* @__PURE__ */ new Set([ALL, ...members.map((member) => member.id)]);
    const roster = [
      { id: ALL, handle: ALL, name: t("composer.everyone"), role: "" },
      ...members.map((member) => ({ id: member.id, handle: member.handle, name: member.name, role: member.role }))
    ];
    const rememberCaret = () => {
      const element = root.current;
      if (element === null) return;
      const range = caretRange(element.ownerDocument.getSelection(), element);
      if (range !== null) lastCaret.current = range.cloneRange();
    };
    const closeList = () => {
      query.current = null;
      choices2.current = [];
      index.current = 0;
      setOptions([]);
      setActive(0);
    };
    const updateQuery = () => {
      const element = root.current;
      if (element === null) return;
      const found = mentionQuery(element, element.ownerDocument.getSelection());
      const matches = found === null ? [] : filterRoster(roster, found.text);
      if (found === null || matches.length === 0) {
        closeList();
        return;
      }
      query.current = found;
      choices2.current = matches;
      index.current = 0;
      setOptions(matches);
      setActive(0);
    };
    const refresh = () => {
      const element = root.current;
      if (element === null) return;
      rememberCaret();
      const tokens = readTokens(element);
      for (const chip of Array.from(element.querySelectorAll(TOKEN_SELECTOR))) {
        const stale2 = !ids.has(chip.dataset.memberId ?? "");
        chip.classList.toggle("sqr-token-stale", stale2);
        chip.title = stale2 ? t("composer.staleRecipient") : "";
      }
      setDraft(tokens);
      onChange(tokens);
      updateQuery();
    };
    useEffect(() => {
      const element = root.current;
      if (element !== null) element.replaceChildren(...renderTokens(element.ownerDocument, initialTokens));
      refresh();
      return () => {
        controller.current = null;
      };
    }, []);
    useEffect(() => {
      if (!cleared.current) {
        cleared.current = true;
        return;
      }
      const element = root.current;
      if (element !== null) {
        element.replaceChildren();
        lastCaret.current = null;
        element.focus();
      }
      setNotice(null);
      closeList();
      refresh();
    }, [clearSignal]);
    useEffect(() => {
      controller.current = {
        insertMember(member) {
          const element = root.current;
          if (element === null) return;
          const selection = element.ownerDocument.getSelection();
          insertToken(element, createToken(element.ownerDocument, member.id, member.handle), selection, lastCaret.current);
          element.focus();
          closeList();
          refresh();
        },
        focus() {
          root.current?.focus();
        }
      };
    });
    const confirm = (entry) => {
      const element = root.current;
      const found = query.current;
      if (element === null || found === null) return;
      const range = element.ownerDocument.createRange();
      range.setStart(found.node, found.start);
      range.setEnd(found.node, found.end);
      insertToken(element, createToken(element.ownerDocument, entry.id, entry.handle), element.ownerDocument.getSelection(), range);
      setNotice(null);
      closeList();
      refresh();
    };
    const unsupported = props.singleRound && !props.supportsSingleRound;
    const submit = () => {
      const element = root.current;
      if (element === null || busy || unsupported) return;
      const tokens = readTokens(element);
      if (hasStaleRecipient(tokens, ids)) {
        setNotice(t("composer.staleRecipient"));
        return;
      }
      const segments2 = toSegments(tokens);
      if (segments2.length === 0) {
        setNotice(t("composer.empty"));
        return;
      }
      setNotice(null);
      onSubmit(segments2);
    };
    const move = (step) => {
      const total = choices2.current.length;
      if (total === 0) return;
      index.current = (index.current + step + total) % total;
      setActive(index.current);
    };
    const ignored = ignoredPrefix(draft);
    const segments = toSegments(draft);
    const stale = hasStaleRecipient(draft, ids);
    const hint = unsupported ? t("composer.singleRoundUnsupported") : notice ?? (stale ? t("composer.staleRecipient") : ignored === "" ? t(props.singleRound ? "composer.singleRoundHint" : "composer.segmentsHint") : `${t("composer.ignoredPrefix")}「${ignored.slice(0, 40)}」`);
    const current2 = options[active];
    return el(
      "div",
      { className: "sqr-editor-wrap" },
      options.length === 0 ? null : el(
        "ul",
        {
          className: "sqr-options",
          id: listId.current,
          role: "listbox",
          "aria-label": t("composer.candidates"),
          onMouseDown: (event) => event.preventDefault()
        },
        options.map((option2, position) => el(
          "li",
          {
            key: option2.id,
            id: `${listId.current}-${option2.id}`,
            role: "option",
            "aria-selected": position === active,
            className: "sqr-option" + (position === active ? " sqr-option-active" : ""),
            onClick: () => confirm(option2)
          },
          el("span", { className: "sqr-option-handle" }, "@" + option2.handle),
          option2.id === ALL ? null : el("span", { className: "sqr-option-name" }, option2.name),
          option2.role === "" ? null : el("span", { className: "sqr-option-role" }, option2.role)
        ))
      ),
      el("div", {
        ref: root,
        className: "sqr-editor",
        contentEditable: true,
        suppressContentEditableWarning: true,
        role: "textbox",
        "aria-multiline": true,
        "aria-label": t("composer.segmentsPlaceholder"),
        "aria-expanded": options.length > 0,
        "aria-controls": options.length === 0 ? void 0 : listId.current,
        "aria-activedescendant": current2 === void 0 ? void 0 : `${listId.current}-${current2.id}`,
        "data-placeholder": t("composer.segmentsPlaceholder"),
        onInput: () => {
          if (!composing.current) refresh();
        },
        onCompositionStart: () => {
          composing.current = true;
        },
        onCompositionEnd: () => {
          composing.current = false;
          refresh();
        },
        onKeyUp: () => rememberCaret(),
        onClick: () => {
          rememberCaret();
          updateQuery();
        },
        onKeyDown: (event) => {
          if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (options.length > 0) {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              move(event.key === "ArrowUp" ? -1 : 1);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              const entry = choices2.current[index.current];
              if (entry !== void 0) confirm(entry);
              return;
            }
            if (["Escape", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
              closeList();
              return;
            }
          }
          if (event.key === "Backspace" || event.key === "Delete") {
            const element2 = root.current;
            if (element2 !== null && removeAdjacentToken(element2, element2.ownerDocument.getSelection(), event.key === "Backspace" ? "backward" : "forward")) {
              event.preventDefault();
              setNotice(null);
              refresh();
            }
            return;
          }
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (!event.shiftKey) {
            submit();
            return;
          }
          const element = root.current;
          if (element !== null) {
            insertText(element, "\n", element.ownerDocument.getSelection());
            refresh();
          }
        },
        onPaste: (event) => {
          event.preventDefault();
          const element = root.current;
          if (element === null) return;
          insertText(element, event.clipboardData.getData("text/plain"), element.ownerDocument.getSelection());
          refresh();
        },
        onDrop: (event) => event.preventDefault()
      }),
      el(
        "div",
        { className: "sqr-composer-actions" },
        el("span", { className: "sqr-hint" + (notice === null && !stale && ignored === "" && !unsupported ? "" : " sqr-warn") }, hint),
        el(
          "div",
          { className: "sqr-send-actions" },
          props.supportsSingleRound || props.singleRound ? el(
            "label",
            { className: "sqr-single-round", title: t("composer.singleRoundHint") },
            el("input", {
              type: "checkbox",
              checked: props.singleRound,
              disabled: busy,
              onChange: (event) => props.onSingleRoundChange(event.currentTarget.checked)
            }),
            t("composer.singleRound")
          ) : null,
          el("button", {
            type: "button",
            className: "sqr-button",
            disabled: busy || unsupported || segments.length === 0,
            onClick: submit
          }, busy ? t("composer.sending") : t("composer.send"))
        )
      )
    );
  }

  // browser/src/styles.ts
  var CSS = `
.sqr-root { container: sqr-panel / inline-size; display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sqr-sidebar { grid-area: 1 / 1 / -1 / 2; width: 220px; display: flex; flex-direction: column; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)); min-height: 0; }
.sqr-sidebar-head { display: flex; align-items: center; justify-content: space-between; padding: 12px; gap: 8px; }
.sqr-sidebar-title { font-weight: 600; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
.sqr-create { max-height: 62vh; overflow-y: auto; padding: 0 12px 8px; display: flex; flex-direction: column; gap: 8px; }
.sqr-create-actions { display: flex; gap: 8px; }
.sqr-room-list { flex: 1; overflow-y: auto; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 2px; min-height: 0; }
.sqr-room { text-align: left; border: 1px solid transparent; background: transparent; color: inherit; padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; }
.sqr-room:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-room-active { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.sqr-main { grid-area: 1 / 2 / -1 / -1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; }
.sqr-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 10px 16px 0; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); }
.sqr-banner-close { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.sqr-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 8px; }
.sqr-header-title { min-width: 0; }
.sqr-title { margin: 0; font-size: 16px; font-weight: 600; }
.sqr-subtitle { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-badge { display: inline-block; margin-top: 4px; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-limit-summary { max-width: 100%; margin: 4px 0 0 6px; padding: 2px 7px; font: inherit; font-size: 11px; cursor: pointer; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); overflow-wrap: anywhere; }
.sqr-limit-summary:hover, .sqr-limit-summary[aria-expanded=true] { border-color: var(--dsw-alias-brand-primary); }
.sqr-limit-fields { display: grid; min-width: 0; gap: 6px 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr)); }
.sqr-limit-fields .sqr-field-note, .sqr-limit-fields .sqr-form-error { grid-column: 1 / -1; font-size: 11px; line-height: 1.5; }
.sqr-limit-fields [aria-invalid=true] { border-color: var(--dsw-alias-state-error-primary); }
.sqr-limit-footer { margin-top: 10px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12px; }
.sqr-limit-footer .sqr-actions { margin-left: auto; }
.sqr-history-cut { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.sqr-members { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 4px 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); max-height: min(24%, 152px); overflow-y: auto; flex: none; }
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
.sqr-chip:has(.sqr-confirm) { flex-wrap: wrap; overflow: visible; border-radius: 12px; padding: 4px; }
.sqr-chip .sqr-confirm { flex-wrap: wrap; overflow-wrap: anywhere; }
.sqr-chip-remove { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; padding: 2px 8px 2px 4px; cursor: pointer; }
.sqr-chip-remove:hover { color: var(--dsw-alias-state-error-primary); }
.sqr-chip-permission { align-self: stretch; flex: none; border: 0; border-left: 1px solid var(--dsw-alias-border-l1); background: transparent; font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); padding: 3px 7px; cursor: pointer; }
.sqr-chip-permission:hover, .sqr-chip-permission[aria-expanded=true] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
.sqr-chip-permission[data-state=pending], .sqr-permission-status[data-state=pending] { color: var(--dsw-alias-brand-primary); }
.sqr-chip-permission[data-state=rejected], .sqr-permission-status[data-state=rejected] { color: var(--dsw-alias-state-error-primary); }
.sqr-permissions { padding: 12px 16px; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--dsw-alias-border-l1); overflow-y: auto; overflow-wrap: anywhere; }
.sqr-permission-head, .sqr-permission-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sqr-permission-actions { align-items: end; }
.sqr-permission-head .sqr-ghost-button { margin-left: auto; }
.sqr-permission-status { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sqr-permission-body, .sqr-permission-values > div { display: flex; flex-direction: column; gap: 6px; }
.sqr-permission-body { gap: 10px; margin-top: 8px; }
.sqr-permission-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr)); gap: 10px; }
.sqr-permission-actions .sqr-field { flex: 1 1 180px; }
.sqr-permissions button:disabled { cursor: default; opacity: .55; }
.sqr-permissions .sqr-field-label { font-size: 12px; }
.sqr-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); display: inline-block; }
.sqr-dot-running { background: var(--dsw-alias-brand-primary); }
.sqr-dot-error { background: var(--dsw-alias-state-error-primary); }
.sqr-add { padding: 10px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
.sqr-add, .sqr-permissions { overflow-y: auto; min-height: min(128px, 35%); }
.sqr-add > * { flex: none; }
.sqr-add-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.sqr-model-picker { min-width: 0; grid-column: 1 / -1; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.sqr-model-panel .sqr-model-picker { margin: 10px 0; }
.sqr-model-fields { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%, 148px),1fr)); gap: 8px 12px; }
.sqr-model-fields .sqr-input { text-overflow: ellipsis; min-width: 0; }
.sqr-model-meta { display: flex; gap: 5px 12px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
.sqr-model-meta .sqr-field-note { font-size: 11px; }
.sqr-model-meta .sqr-action { font-size: 12px; }
.sqr-model-panel .sqr-actions { justify-content: flex-end; }
.sqr-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sqr-field-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-field-note { font-size: 10px; line-height: 1.35; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.sqr-add-state { display: flex; flex-direction: column; gap: 8px; }
.sqr-input, .sqr-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; }
.sqr-input:focus, .sqr-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.sqr-textarea { resize: none; min-height: 38px; max-height: 160px; }
.sqr-brief { min-height: 54px; }
.sqr-button { border: 1px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: #fff; border-radius: 8px; padding: 7px 14px; font: inherit; cursor: pointer; }
.sqr-button:disabled { opacity: .5; cursor: default; }
.sqr-ghost-button { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
.sqr-ghost-button:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-offline { margin: 8px 16px 0; padding: 6px 10px; border-radius: 8px; border: 1px dashed var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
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
.sqr-groups { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.sqr-group { border-left: 2px solid var(--dsw-alias-border-l1); padding-left: 6px; }
.sqr-group-head { font-size: 10px; color: var(--dsw-alias-label-secondary); margin-bottom: 2px; }
.sqr-receipt { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; max-width: 100%; border-radius: 12px; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }
.sqr-progress { font-variant-numeric: tabular-nums; }
.sqr-shared { padding: 2px 5px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 5px; }
.sqr-progress:empty { display: none; }
.sqr-receipt:has(.sqr-inspection) { flex-basis: 100%; padding: 6px 8px; }
.sqr-inspection { flex-basis: 100%; display: grid; gap: 5px; padding: 8px; border-radius: 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 12px; min-width: 0; }
.sqr-check, .sqr-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sqr-check { font-size: 12px; }
.sqr-actions [aria-pressed=true] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sqr-receipt:has(.sqr-interaction) { flex-basis: 100%; padding: 7px; }
.sqr-interaction, .sqr-questions { display: grid; min-width: 0; gap: 8px; }
.sqr-interaction { flex-basis: 100%; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 10px; border-radius: 8px; font-size: 13px; line-height: 1.55; white-space: pre-wrap; }
.sqr-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.sqr-receipt-exec { opacity: .7; font-family: ui-monospace, monospace; }
.sqr-receipt-cancelling { border-style: dashed; }
.sqr-uncertain { color: var(--dsw-alias-state-error-primary); }
.sqr-action { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; border-radius: 999px; font: inherit; font-size: 10px; line-height: 1; padding: 2px 6px; cursor: pointer; }
.sqr-action:disabled { opacity: .5; cursor: default; }
.sqr-confirm { display: inline-flex; align-items: center; gap: 4px; padding: 0 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-reply { color: var(--dsw-alias-label-secondary); }
.sqr-form-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.sqr-mode { min-width: 120px; }
.sqr-receipt-replied { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.sqr-receipt-failed { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sqr-stream { border-style: dashed; }
.sqr-stream .sqr-message-text::after { content: '▍'; margin-left: 2px; color: var(--dsw-alias-brand-primary); animation: sqr-blink 1s steps(2, start) infinite; }
@keyframes sqr-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
.sqr-composer { border-top: 1px solid var(--dsw-alias-border-l1); padding: 10px 16px 14px; display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-base); }
.sqr-editor-wrap { display: flex; flex-direction: column; gap: 8px; }
.sqr-editor { box-sizing: border-box; min-height: 38px; max-height: 160px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; white-space: pre-wrap; word-break: break-word; line-height: 1.6; }
.sqr-editor:focus { border-color: var(--dsw-alias-brand-primary); }
.sqr-editor:empty::before { content: attr(data-placeholder); color: var(--dsw-alias-label-secondary); }
.sqr-token { display: inline-block; padding: 0 5px; margin: 0 1px; border-radius: 6px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, currentColor 12%, transparent); font-weight: 500; white-space: nowrap; }
.sqr-token-stale { color: var(--dsw-alias-state-error-primary); text-decoration: line-through; }
.sqr-editor-wrap { position: relative; }
.sqr-options { position: absolute; left: 0; right: 0; bottom: 100%; z-index: 5; margin: 0 0 4px; padding: 4px; list-style: none; max-height: 180px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); box-shadow: 0 6px 18px rgba(0, 0, 0, .12); }
.sqr-option { display: flex; align-items: baseline; gap: 8px; padding: 5px 8px; border-radius: 6px; cursor: pointer; }
.sqr-option-active { background: var(--dsw-alias-bg-layer-2); }
.sqr-option-handle { font-weight: 600; color: var(--dsw-alias-brand-primary); }
.sqr-option-name, .sqr-option-role { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-composer-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.sqr-composer-actions .sqr-hint { flex: 1 1 200px; overflow-wrap: anywhere; }
.sqr-send-actions { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.sqr-single-round { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.sqr-single-round input { margin: 0; width: 15px; height: 15px; accent-color: var(--dsw-alias-brand-primary); cursor: inherit; }
.sqr-message-meta .sqr-badge { margin-top: 0; }
.sqr-composer-actions .sqr-button { flex: none; }
.sqr-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-warn { color: var(--dsw-alias-state-error-primary); }
.sqr-empty { padding: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.sqr-muted { color: var(--dsw-alias-label-secondary); }
.sqr-center { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 24px; text-align: center; }
.sqr-probe-open { flex: none; margin: 8px; white-space: nowrap; }
.sqr-probe { box-sizing: border-box; width: min(460px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); margin: auto; padding: 18px 20px; overflow: auto; background: var(--dsw-alias-bg-base, Canvas); color: inherit; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; box-shadow: 0 16px 60px #0002; }
.sqr-probe::backdrop { background: #12151c52; }
.sqr-probe-title { margin: 0; font-size: 16px; font-weight: 600; }
.sqr-probe h3 { font-size: 12px; font-weight: 500; letter-spacing: .04em; margin: 18px 0 5px; color: var(--dsw-alias-label-secondary); }
.sqr-probe dl { padding: 0; margin: 0; }
.sqr-probe p { font-size: 12px; line-height: 1.6; margin: 12px 0; }
.sqr-probe-line { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sqr-probe-line dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.sqr-probe-line[data-health=unknown] dd { color: var(--dsw-alias-label-secondary); }
.sqr-probe-line dd::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; vertical-align: 2px; margin-right: 6px; }
.sqr-probe-line[data-health=ok] dd::before { background: #219663; }
.sqr-probe-line[data-health=attention] dd::before { background: #da8412; }
.sqr-probe-warning { padding: 8px 12px; border-inline-start: 2px solid #da8412; background: var(--dsw-alias-bg-layer-2); }
.sqr-archives-button { text-align: left; flex: none; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; border-radius: 8px; font: inherit; color: inherit; cursor: pointer; white-space: nowrap; margin-bottom: 6px; }
.sqr-history { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.sqr-history-toolbar,.sqr-history-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.sqr-history-toolbar { padding: 8px 16px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sqr-history-toolbar small,.sqr-history-line time { margin-left: auto; }
.sqr-history-toolbar [aria-pressed=true],.sqr-archives-button[aria-pressed=true] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); font-weight: 600; }
.sqr-history-scroll { min-height: 0; flex: 1; overflow: auto; padding: 8px 18px 24px; }
.sqr-history-list { padding: 0 0 0 7px; margin: 0; list-style: none; }
.sqr-history-row { padding: 10px 0 12px 18px; border-left: 1px solid var(--dsw-alias-border-l1); position: relative; overflow-wrap: anywhere; font-size: 13px; }
.sqr-history-row::before { content: ''; width: 7px; height: 7px; background: var(--dsw-alias-label-tertiary,currentColor); border-radius: 50%; position: absolute; left: -4px; top: 18px; }
.sqr-history-message::before { background: var(--dsw-alias-brand-primary,currentColor); }
.sqr-history-warning .sqr-history-kind { color: var(--dsw-alias-state-error-primary); }
.sqr-history-line time,.sqr-history-seq,.sqr-history-links,.sqr-archive-row time { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-history-kind { font-size: 12px; }
.sqr-history-trigger { white-space: pre-wrap; padding: 8px 10px; margin: 8px 0; line-height: 1.65; background: var(--dsw-alias-bg-layer-2); border-radius: 8px; }
.sqr-history-body { margin: 7px 0; white-space: pre-wrap; line-height: 1.65; font-size: 14px; }
.sqr-history-actions:not(:empty) { margin: 5px 0; }
.sqr-history-actions code { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-history-links summary { cursor: pointer; width: fit-content; }
.sqr-history-links dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; padding: 9px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.sqr-history-links dd { margin: 0; font-family: ui-monospace,monospace; }
.sqr-archive-row { width: 100%; font: inherit; color: inherit; cursor: pointer; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 14px; margin: 6px 0; background: transparent; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); text-align: left; overflow-wrap: anywhere; }
.sqr-archive-row:hover,.sqr-archives-button:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-queue-review { flex: none; margin: 6px 16px; padding: 10px 12px; line-height: 1.6; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); overflow-wrap: anywhere; }
.sqr-queue-review ol { padding-left: 20px; max-height: 165px; overflow-y: auto; }
.sqr-queue-review li { white-space: pre-wrap; }
.sqr-queue-review p { margin: 6px 0; }
@container sqr-panel (max-width: 800px) {
  .sqr-sidebar { width: 168px; }
  .sqr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sqr-message { max-width: 92%; }
}
@container sqr-panel (max-width: 640px) {
  .sqr-sidebar { grid-area: 1 / 1 / 2 / -1; width: auto; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .sqr-sidebar-head { padding: 8px; }
  .sqr-sidebar:has(.sqr-probe-open) { grid-template-columns: auto minmax(0, 1fr) auto; }
  .sqr-probe-open { grid-row: 1; grid-column: 3; }
  .sqr-probe-line { flex-wrap: wrap; gap: 4px; }
  .sqr-room-list { flex-direction: row; padding: 6px; overflow-x: auto; }
  .sqr-room { white-space: nowrap; }
  .sqr-sidebar .sqr-empty { padding: 0; }
  .sqr-sidebar .sqr-empty .sqr-muted, .sqr-sidebar .sqr-empty br { display: none; }
  .sqr-create { grid-column: 1 / -1; grid-row: 2; }
  .sqr-main { grid-area: 2 / 1 / -1 / -1; }
  .sqr-header { padding: 10px 12px 6px; gap: 6px; }
  .sqr-subtitle { display: none; }
  .sqr-header-actions { flex-shrink: 1; }
  .sqr-add, .sqr-permissions, .sqr-members, .sqr-composer { padding-inline: 12px; }
}
@container sqr-panel (max-width: 375px) {
  .sqr-add-grid { grid-template-columns: minmax(0, 1fr); }
  .sqr-create-actions { flex-wrap: wrap; }
}
`;

  // browser/src/components/RoomPage.ts
  var httpSources = defaultSources(createHttpHostV2());
  var emptyDraft = { tokens: [], singleRound: false, clearSignal: 0 };
  function RoomPage({ sources: resolved = httpSources } = {}) {
    const { useCallback, useEffect, useMemo, useRef, useState } = hooks;
    const [reading, setReading] = useState(null);
    const [models, setModels] = useState();
    const [modelMember, setModelMember] = useState(null);
    const [canCheck, setCanCheck] = useState(false);
    const [hasLimits, setHasLimits] = useState(false);
    const [editingLimits, setEditingLimits] = useState(false);
    const [canRead, setCanRead] = useState(false);
    const [rooms, setRooms] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formError, setFormError] = useState(null);
    const [backends, setBackends] = useState(null);
    const [capabilitiesLoading, setCapabilitiesLoading] = useState(false);
    const [capabilitiesError, setCapabilitiesError] = useState(null);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [drafts, setDrafts] = useState({});
    const [pendingTasks, setPendingTasks] = useState({});
    const [pendingMembers, setPendingMembers] = useState({});
    const listRef = useRef(null);
    const editor = useRef(null);
    const stick = useRef(true);
    const sending = useRef(false);
    const sendIds = useRef(/* @__PURE__ */ new Map());
    const directoryRequest = useRef(0);
    const capabilityRequest = useRef(0);
    const inFlight = useRef(/* @__PURE__ */ new Map());
    const selected = rooms.find((room2) => room2.id === selectedId) ?? null;
    const feed = useRoomFeed(resolved, reading ? null : selected);
    const { streamId, allowed } = feed.state;
    const actions = useMemo(() => TASK_ACTIONS.filter((action) => feed.synchronized && streamId && allowed?.includes(action) && permitted(resolved.controls, action)), [allowed, feed.synchronized, resolved, streamId]);
    useEffect(() => {
      setPendingMembers({});
      setPendingTasks({});
      const current2 = inFlight.current;
      return () => current2.clear();
    }, [selectedId, streamId]);
    const admin = resolved.admin;
    const updatePermissions = admin?.setPermissions?.bind(admin);
    const watchModels = useMemo(() => admin?.onModelsChanged?.bind(admin), [admin]);
    const loadModels = useMemo(() => models?.list ? admin?.listModels?.bind(admin) : void 0, [admin, models?.list]);
    const updateModel = models?.update && feed.synchronized ? admin?.setModel?.bind(admin) : void 0;
    const modelTarget = feed.state.members.find((m) => m.id === modelMember && m.roomId === selectedId);
    const canManage = admin !== void 0;
    const saveLimits = hasLimits ? admin?.setHistoryPolicy?.bind(admin) : void 0;
    const state = feed.state;
    const editingMember = state.members.find((member) => member.id === editing && member.roomId === selectedId);
    const draft = (selectedId === null ? void 0 : drafts[selectedId]) ?? emptyDraft;
    const refreshDirectory = useCallback(async (prefer) => {
      const request = ++directoryRequest.current;
      const list = await resolved.directory.list();
      if (request !== directoryRequest.current) return;
      setRooms(list);
      const features = resolved.directory.capabilities?.();
      setCanCheck(features?.diagnostics === true);
      setHasLimits(features?.historyPolicy === true);
      setModels(features?.models);
      const history = features?.history;
      const available = !!(resolved.history && history?.archives && history.timeline);
      setCanRead(available);
      if (!available || prefer) setReading(null);
      setSelectedId((current2) => {
        const wanted = prefer ?? current2;
        return wanted !== null && list.some((room2) => room2.id === wanted) ? wanted : list[0]?.id ?? null;
      });
      setLoading(false);
    }, [resolved]);
    useEffect(() => {
      refreshDirectory().catch((cause) => {
        setLoading(false);
        const code = errorCode(cause);
        if (code && ["writer-busy", "unsupported-sqlite", "missing-database"].includes(code)) {
          setError(t("startup." + code));
        } else if (code && ["storage-failed", "invalid-record", "unknown-database", "unsafe-path", "migration-conflict"].includes(code)) {
          setError(t("startup.invalid-store"));
        } else setError(errorText(cause));
      });
    }, [refreshDirectory]);
    useEffect(() => {
      if (feed.error !== null) setError(feed.error);
    }, [feed.error]);
    useEffect(() => {
      capabilityRequest.current += 1;
      setAdding(false);
      setEditing(null);
      setEditingLimits(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setBackends(null);
      setCapabilitiesError(null);
      setCapabilitiesLoading(false);
    }, [selectedId]);
    useEffect(() => {
      const element = listRef.current;
      if (element !== null && stick.current) element.scrollTop = element.scrollHeight;
    }, [state.messages, state.deliveries]);
    useEffect(() => {
      setPendingTasks((current2) => {
        let changed = false;
        const next = {};
        for (const [taskId, mark] of Object.entries(current2)) {
          const delivery = state.deliveries.find((entry) => entry.id === taskId);
          const executionId = delivery?.executionId ?? null;
          if (delivery !== void 0 && delivery.state === mark.state && executionId === mark.executionId && delivery.control?.revision === mark.revision) next[taskId] = mark;
          else changed = true;
        }
        return changed ? next : current2;
      });
    }, [state.deliveries]);
    const fail = (cause) => setError(errorCode(cause) === "recovery-required" ? t("action.verifyFirst") : errorText(cause));
    const loadCapabilities = useCallback(async (roomId) => {
      const request = ++capabilityRequest.current;
      setBackends(null);
      setCapabilitiesError(null);
      setCapabilitiesLoading(true);
      try {
        if (admin === void 0 || typeof admin.listBackends !== "function") {
          throw Object.assign(new Error("backend capabilities are unavailable"), { code: "internal" });
        }
        const result = await admin.listBackends({ room: roomId });
        if (request !== capabilityRequest.current) return;
        setBackends(result.backends);
        setForm((current2) => ensureSelection(current2, result.backends));
      } catch (cause) {
        if (request !== capabilityRequest.current) return;
        setCapabilitiesError(errorText(cause));
      } finally {
        if (request === capabilityRequest.current) setCapabilitiesLoading(false);
      }
    }, [admin]);
    const closeForm = useCallback(() => {
      capabilityRequest.current += 1;
      setAdding(false);
      setEditing(null);
      setEditingLimits(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setBackends(null);
      setCapabilitiesError(null);
      setCapabilitiesLoading(false);
    }, []);
    const openForm = () => {
      if (adding) {
        closeForm();
        return;
      }
      if (selected === null) return;
      setEditing(null);
      setEditingLimits(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setAdding(true);
      void loadCapabilities(selected.id);
    };
    const openModel = (member) => {
      if (!loadModels || !updateModel || selected?.id !== member.roomId) return;
      closeForm();
      if (modelMember !== member.id) setModelMember(member.id);
    };
    const openPermissions = (member) => {
      if (selected?.id !== member.roomId || !member.permissions) return;
      closeForm();
      if (editing === member.id) return;
      setEditing(member.id);
      void loadCapabilities(member.roomId);
    };
    const createRoom = (input) => {
      admin?.createRoom(input).then((result) => refreshDirectory(result.room.id)).catch(fail);
    };
    const removeRoom = () => {
      if (selected === null) return;
      setConfirmRemove(false);
      admin?.archiveRoom({ room: selected.id }).then(() => refreshDirectory()).catch(fail);
    };
    const changeMode = (contextMode) => {
      if (selected === null || admin?.setContextMode === void 0) return;
      admin.setContextMode({ room: selected.id, contextMode }).then(() => feed.reload()).catch(fail);
    };
    const addMember = () => {
      if (selected === null || admin === void 0 || backends === null) return;
      if (selectedRoute(form, backends) === void 0) {
        setFormError(t("members.error.backend"));
        return;
      }
      const invalid = validateMember(form, state.members);
      if (invalid !== null) {
        setFormError(t(invalid));
        return;
      }
      try {
        const request = capabilityRequest.current;
        admin.addMember(toMemberInput(form, selected.id)).then(() => {
          if (request === capabilityRequest.current) closeForm();
          feed.reload();
        }).catch((cause) => {
          if (request !== capabilityRequest.current) return;
          setFormError(t(memberErrorKey(cause) ?? "") || errorText(cause));
        });
      } catch (cause) {
        setFormError(t(memberErrorKey(cause) ?? "") || errorText(cause));
      }
    };
    const removeMember = (member) => {
      if (selected === null) return;
      admin?.removeMember({ room: selected.id, member: member.id }).then(() => feed.reload()).catch(fail);
    };
    const updateDraft = (change) => {
      if (selectedId !== null) setDrafts((current2) => ({
        ...current2,
        [selectedId]: { ...current2[selectedId] ?? emptyDraft, ...change }
      }));
    };
    const send = async (segments) => {
      if (selected === null || sending.current) return;
      const room2 = selected.id;
      const { singleRound } = draft;
      let requestId;
      const clear = () => {
        sendIds.current.delete(room2);
        setDrafts((current2) => {
          const latest = current2[room2];
          if (!latest || latest.singleRound !== singleRound || JSON.stringify(latest.tokens) !== JSON.stringify(draft.tokens)) return current2;
          return { ...current2, [room2]: { ...emptyDraft, clearSignal: latest.clearSignal + 1 } };
        });
      };
      sending.current = true;
      setBusy(true);
      try {
        if (state.sendReceipts && resolved.stream.getSendReceipt) {
          const value = JSON.stringify([segments, singleRound]);
          const previous = sendIds.current.get(room2);
          requestId = previous?.value === value ? previous.requestId : createRequestId();
          sendIds.current.set(room2, { value, requestId });
        }
        const reply = await resolved.stream.say({
          room: room2,
          segments,
          ...singleRound && { singleRound },
          ...requestId && { requestId }
        });
        if (requestId && reply.requestId !== requestId) throw new Error("Missing message receipt");
        clear();
      } catch (cause) {
        if (requestId && resolved.stream.getSendReceipt && !errorCode(cause)) {
          const receipt = await resolved.stream.getSendReceipt({ room: room2, requestId }).catch(() => void 0);
          if (receipt?.known && receipt.requestId === requestId) {
            clear();
            return;
          }
        }
        setError(errorText(cause));
      } finally {
        sending.current = false;
        setBusy(false);
        feed.reload();
      }
    };
    const controlError = (cause) => {
      const code = errorCode(cause);
      if (code && ["stale-control", "stale-execution", "stale-stream", "request-conflict"].includes(code)) {
        setError(t("action.changed"));
      } else if (code === "forbidden" || code === "unauthenticated") setError(t("action.denied"));
      else if (code === "recovery-unconfirmed") setError(t("action.unconfirmed"));
      else fail(cause);
    };
    const taskAction = async (delivery, action) => {
      const method = resolved.controls?.[action];
      const target = delivery.control;
      const key = "task:" + delivery.id;
      if (!streamId || selected?.id !== delivery.roomId || !method || !actions.includes(action) || !target?.allowedActions.includes(action) || inFlight.current.has(key)) return;
      const requestId = createRequestId();
      inFlight.current.set(key, requestId);
      setPendingTasks((current2) => ({ ...current2, [delivery.id]: {
        requestId,
        revision: target.revision,
        action,
        state: delivery.state,
        executionId: delivery.executionId
      } }));
      try {
        await method.call(resolved.controls, {
          room: delivery.roomId,
          streamId,
          requestId,
          taskId: delivery.id,
          executionId: delivery.executionId,
          expectedRevision: target.revision
        });
      } catch (cause) {
        if (inFlight.current.get(key) !== requestId) return;
        controlError(cause);
        setPendingTasks((current2) => {
          if (current2[delivery.id]?.requestId !== requestId) return current2;
          const next = { ...current2 };
          delete next[delivery.id];
          return next;
        });
      } finally {
        if (inFlight.current.get(key) === requestId) {
          inFlight.current.delete(key);
          feed.reload();
        }
      }
    };
    const memberAction = async (member, action) => {
      const method = resolved.controls?.[action];
      const target = member.control;
      const key = "member:" + member.id;
      if (!streamId || selected?.id !== member.roomId || !method || !actions.includes(action) || !target?.allowedActions.includes(action) || inFlight.current.has(key)) return;
      const requestId = createRequestId();
      inFlight.current.set(key, requestId);
      setPendingMembers((current2) => ({ ...current2, [member.id]: action }));
      try {
        await method.call(resolved.controls, {
          room: member.roomId,
          streamId,
          requestId,
          memberId: member.id,
          interruptedTaskId: target.interruptedTaskId,
          expectedRevision: target.revision
        });
      } catch (cause) {
        if (inFlight.current.get(key) === requestId) controlError(cause);
      } finally {
        if (inFlight.current.get(key) === requestId) {
          inFlight.current.delete(key);
          setPendingMembers((current2) => {
            const next = { ...current2 };
            delete next[member.id];
            return next;
          });
          feed.reload();
        }
      }
    };
    const pick = (member) => {
      editor.current?.insertMember(member);
    };
    const navigate = (target) => {
      closeForm();
      setError(null);
      setConfirmRemove(false);
      setReading(target);
    };
    const select = (id) => {
      setReading(null);
      stick.current = true;
      closeForm();
      setConfirmRemove(false);
      setSelectedId(id);
    };
    const denied = (message) => {
      directoryRequest.current++;
      setRooms([]);
      setSelectedId(null);
      setReading(null);
      setCanRead(false);
      setCanCheck(false);
      setHasLimits(false);
      setEditingLimits(false);
      setModels(void 0);
      setModelMember(null);
      setError(message);
    };
    const room = state.roomId === selectedId ? state.room : null;
    const pending = loading || feed.loading || selectedId !== null && state.roomId !== selectedId;
    return el(
      "div",
      { className: "sqr-root" },
      el("style", null, CSS),
      h(RoomSidebar, {
        rooms,
        selected: reading ? null : selectedId,
        canCreate: canManage,
        canLimitHistory: hasLimits,
        onSelect: select,
        onCreate: createRoom,
        environment: canCheck && resolved.checkEnvironment ? h(Environment, {
          check: resolved.checkEnvironment,
          denied: () => denied(t("action.denied"))
        }) : void 0,
        readingArchives: reading?.kind === "archives" || reading?.kind === "room" && reading.archived,
        onArchives: canRead ? () => navigate({ kind: "archives" }) : void 0
      }),
      el(
        "main",
        { className: "sqr-main" },
        error !== null ? h(Banner, { message: error, onDismiss: () => setError(null) }) : null,
        reading && resolved.history && canRead ? h(HistoryPanel, {
          key: reading.kind === "archives" ? "archives" : reading.room,
          host: resolved.history,
          selection: reading,
          navigate,
          denied: () => denied(t("history.denied"))
        }) : pending ? el("div", { className: "sqr-center" }, t("loading")) : room === null ? el("div", { className: "sqr-center" }, t("noRoom")) : h(
          Fragment,
          null,
          el(
            "header",
            { className: "sqr-header" },
            el(
              "div",
              { className: "sqr-header-title" },
              h("h1", { className: "sqr-title" }, room.name),
              el("span", { className: "sqr-subtitle" }, t("page.subtitle")),
              admin?.setContextMode !== void 0 ? el(
                "label",
                { className: "sqr-field sqr-mode" },
                el("span", { className: "sqr-field-label" }, t("rooms.contextMode")),
                el(
                  "select",
                  {
                    className: "sqr-input",
                    value: room.contextMode,
                    onChange: (event) => changeMode(event.target.value)
                  },
                  ["full", "group", "direct"].map((mode) => el("option", { key: mode, value: mode }, t(`context.${mode}`)))
                )
              ) : el("span", { className: "sqr-badge" }, t(`context.${room.contextMode}`)),
              room.contextMode === "full" && saveLimits && room.historyPolicy && room.historyRevision !== void 0 ? el("button", {
                type: "button",
                className: "sqr-limit-summary",
                "data-action": "edit-history-policy",
                "aria-expanded": editingLimits,
                disabled: !feed.synchronized,
                onClick: () => {
                  closeForm();
                  setEditingLimits(!editingLimits);
                }
              }, historySummary(room.historyPolicy), el("span", { "aria-hidden": true }, editingLimits ? " ▴" : " ▾")) : null
            ),
            canManage || canRead ? el(
              "div",
              { className: "sqr-header-actions" },
              canManage ? el("button", {
                type: "button",
                className: "sqr-ghost-button",
                onClick: openForm
              }, `＋ ${t("members.add")}`) : null,
              canRead ? el("button", {
                type: "button",
                className: "sqr-ghost-button",
                "data-action": "room-history",
                onClick: () => navigate({ kind: "room", room: room.id, name: room.name, archived: false })
              }, t("history.title")) : null,
              canManage && confirmRemove ? el(
                "span",
                { className: "sqr-confirm" },
                el("span", null, t("rooms.confirmArchive")),
                el("button", {
                  type: "button",
                  className: "sqr-action",
                  "data-action": "confirm-remove-room",
                  onClick: removeRoom
                }, t("action.confirm")),
                el("button", {
                  type: "button",
                  className: "sqr-action",
                  "data-action": "cancel-remove-room",
                  onClick: () => setConfirmRemove(false)
                }, t("action.cancel"))
              ) : canManage ? el("button", {
                type: "button",
                className: "sqr-ghost-button",
                onClick: () => setConfirmRemove(true)
              }, t("rooms.archive")) : null
            ) : null
          ),
          editingLimits && feed.synchronized && saveLimits && room.contextMode === "full" && room.historyPolicy && room.historyRevision !== void 0 ? h(HistoryPolicyEditor, {
            key: room.id + "/" + streamId,
            room: room.id,
            policy: room.historyPolicy,
            revision: room.historyRevision,
            save: saveLimits,
            close: closeForm,
            reload: feed.reload
          }) : null,
          h(MemberBar, {
            key: "members-" + (streamId ?? room.id),
            members: state.members,
            canRemove: canManage,
            editing,
            onPermissions: updatePermissions ? openPermissions : void 0,
            modelMember,
            onModel: loadModels && updateModel ? openModel : void 0,
            onPick: pick,
            onRemove: removeMember,
            actions,
            pending: pendingMembers,
            onRecover: (member) => memberAction(member, "recover"),
            onReset: (member) => memberAction(member, "reset")
          }),
          feed.synchronized && state.continueQueue && resolved.continueQueue && streamId ? state.members.filter((m) => m.control?.recovery).map((member) => h(QueueReview, {
            key: [streamId, member.id, member.control.revision].join("/"),
            member,
            state,
            submit: resolved.continueQueue,
            reload: feed.reload,
            fail: controlError
          })) : null,
          modelTarget?.modelSettings && loadModels && updateModel ? h(ModelPanel, {
            key: [streamId, modelTarget.id].join("/"),
            member: modelTarget,
            settings: modelTarget.modelSettings,
            load: loadModels,
            watch: watchModels,
            save: updateModel,
            close: closeForm,
            reload: feed.reload
          }) : null,
          editingMember?.permissions && updatePermissions ? h(PermissionPanel, {
            key: editingMember.id,
            member: editingMember,
            state: editingMember.permissions,
            backends,
            capabilitiesError,
            onClose: closeForm,
            onRetry: () => {
              void loadCapabilities(room.id);
            },
            onRefresh: feed.reload,
            onUpdate: updatePermissions
          }) : null,
          adding && canManage ? h(MemberForm, {
            form,
            backends,
            capabilitiesLoading,
            capabilitiesError,
            roomCwd: room.cwd,
            roomId: room.id,
            loadModels,
            watchModels,
            error: formError,
            onChange: (next) => {
              setFormError(null);
              setForm(next);
            },
            onSubmit: addMember,
            onCancel: closeForm,
            onReload: selected === null ? void 0 : () => {
              void loadCapabilities(selected.id);
            }
          }) : null,
          state.connected ? null : el("div", { className: "sqr-offline" }, t("connection.offline")),
          h(MessageList, {
            key: "messages-" + (streamId ?? room.id),
            monitor: {
              streamId,
              history: canRead ? (taskId) => navigate({ kind: "room", room: room.id, name: room.name, archived: false, taskId }) : void 0,
              serverTime: state.serverTime,
              online: feed.synchronized,
              respond: feed.synchronized && allowed?.includes("respond") ? resolved.respond : void 0,
              reload: feed.reload,
              inspect: feed.synchronized && allowed?.includes("inspect") ? resolved.inspect : void 0
            },
            messages: state.messages,
            deliveries: state.deliveries,
            members: state.members,
            listRef,
            actions,
            pending: pendingTasks,
            onCancel: (delivery) => taskAction(delivery, "cancel"),
            onRetry: (delivery) => taskAction(delivery, "retry"),
            onScroll: () => {
              const element = listRef.current;
              if (element !== null) {
                stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32;
              }
            }
          }),
          el(
            "div",
            { className: "sqr-composer" },
            h(SegmentEditor, {
              key: selectedId ?? "none",
              members: state.members,
              initialTokens: draft.tokens,
              clearSignal: draft.clearSignal,
              singleRound: draft.singleRound,
              supportsSingleRound: state.singleRound === true,
              onSingleRoundChange: (singleRound) => updateDraft({ singleRound }),
              busy,
              controller: editor,
              onChange: (tokens) => updateDraft({ tokens }),
              onSubmit: (segments) => {
                void send(segments);
              }
            })
          )
        )
      )
    );
  }

  // browser/src/plugin.ts
  function defineRoomPlugin(require2) {
    bindReact(require2("react"));
    return {
      inject: ["slots"],
      apply(ctx) {
        const disposers = [];
        disposers.push(useLocale(ctx));
        const slots = ctx.slots;
        disposers.push(slots.inject("sidebar.panellist", () => slots.register({
          name: "sidebar.panellist",
          id: "harness-room",
          order: 35,
          label: () => t("entry.label")
        }, RoomIcon)));
        disposers.push(slots.inject("main", () => slots.register({ name: "main", key: "harness-room" }, RoomPage)));
        return () => {
          for (const dispose of disposers.splice(0)) {
            try {
              dispose();
            } catch {
            }
          }
        };
      }
    };
  }

  // browser/src/entry.ts
  var loader = window.__ModuleLoader__;
  if (loader === void 0) throw new Error("dsh-harness-room: window.__ModuleLoader__ is missing");
  loader.load({ id: "dsh-harness-room", factory: (require2) => defineRoomPlugin(require2) });
})();
