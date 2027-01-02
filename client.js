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
    useId: unbound,
    useLayoutEffect: unbound,
    useMemo: unbound,
    useReducer: unbound,
    useRef: unbound,
    useState: unbound,
    useSyncExternalStore: unbound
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
      useId: value.useId,
      useLayoutEffect: value.useLayoutEffect,
      useReducer: value.useReducer,
      useRef: value.useRef,
      useState: value.useState,
      useSyncExternalStore: value.useSyncExternalStore
    };
  }

  // browser/src/history-labels.ts
  var labels = {
    "message.user": ["发起请求", "Request"],
    "message.coordinator": ["管理员回复", "Coordinator reply"],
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
    "room.cwd": ["修改房间工作目录", "Room working directory changed"],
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

  // browser/src/native-labels.ts
  var labels2 = {
    "writer-active": [
      "会话仍被占用，等会话释放后再重试。若另一个 DSH 实例也在使用它，请等任务结束后关闭那个实例。",
      "The session is in use. Retry shortly. If another DSH instance is using it, let its task finish and close that instance before retrying."
    ],
    "ownership-lost": [
      "当前 DSH 已无法写入此会话。请确认只有一个 DSH 实例在使用它，再重新连接该成员。",
      "DSH lost write access. Check that only one DSH instance is using this session, then reconnect the member."
    ],
    "agent-already-registered": [
      "会话已打开，DSH 无法确认能否安全复用。请检查私聊和房间是否使用同一 DSH 实例及原会话，再重试。",
      "DSH could not verify the open Agent. Check that the private chat and room use the same DSH instance and original session, then retry."
    ],
    "agent-running": [
      "此 Agent 正在执行其他任务。请等当前任务结束后再重试。",
      "This Agent is already running a task. Wait for it to finish before retrying."
    ],
    "registry-unavailable": [
      "DSH Agent 注册服务不可用。请检查宿主是否启用了 Agent 和 Agent Loop 插件。",
      "The DSH agent registry is unavailable. Check the Agent and Agent Loop plugins on the host."
    ],
    "registration-failed": [
      "DSH 注册或启动 Agent 失败。请用执行 ID 查看宿主日志，再重试。",
      "DSH could not register or start the Agent. Check the host log for this execution ID before retrying."
    ],
    "persistence-unavailable": [
      "DSH 会话存储服务不可用。请检查宿主的会话持久化配置。",
      "Session storage is unavailable. Check the DSH session persistence configuration."
    ],
    "session-missing": [
      "找不到原会话。请检查 DSH 数据目录和账号。确认无法恢复后，可重置成员以新建会话。",
      "The saved session was not found. Check the DSH data directory and account. Reset the member only if the session cannot be recovered."
    ],
    "session-unreadable": [
      "DSH 无法读取原会话。请检查存储格式和数据完整性，必要时从备份恢复。",
      "DSH cannot read the saved session. Check its format and integrity, and restore a backup if necessary."
    ],
    "binding-mismatch": [
      "无法核实原会话的归属。请核对会话绑定。重置成员会放弃原会话。",
      "Session ownership could not be verified. Check the binding. Resetting the member abandons the original conversation."
    ],
    "open-failed": [
      "无法打开原会话。请检查 DSH 会话存储和读写权限，再重试。",
      "Could not open the saved session. Check DSH session storage and read/write permissions before retrying."
    ],
    "preset-unavailable": [
      "找不到可用的 Agent 预设。请检查成员指定的预设或 DSH 默认预设。",
      "No Agent preset was available. Check the member preset or the DSH default preset."
    ],
    "preset-mismatch": [
      "当前会话的 Agent 预设与成员设置不一致。请在 DSH 中核对原会话的预设后重试。",
      "The session’s Agent preset differs from the member configuration. Check the original session’s preset in DSH, then retry."
    ],
    "mount-failed": [
      "挂载 Agent 预设失败。请检查该预设及其依赖插件。",
      "Could not mount the Agent preset. Check the preset and its required plugins."
    ],
    "route-incomplete": [
      "模型路由不完整。请同时设置 Provider 和模型，或配置 DSH 默认模型。",
      "The model route is incomplete. Set both provider and model or configure a DSH default model."
    ],
    "resolve-failed": [
      "DSH 无法解析模型配置。请核对 Provider、模型和推理强度。",
      "DSH could not resolve the model configuration. Check the provider, model and reasoning effort."
    ],
    "select-unsupported": [
      "当前 Agent 不支持切换模型。请检查 DSH 版本和 Agent 预设。",
      "This Agent cannot switch models. Check the DSH version and Agent preset."
    ],
    "select-failed": [
      "DSH 无法读取或应用成员的模型选择。请检查该会话的模型设置。",
      "DSH could not read or apply the member’s model selection. Check the model settings for this session."
    ],
    "selection-mismatch": [
      "会话返回的模型设置与成员设置不一致。请核对模型和推理强度后重试。",
      "The session reported different model settings. Check the model and reasoning effort before retrying."
    ],
    "initialization-failed": [
      "初始化 DSH 会话失败。请用执行 ID 查看宿主日志。",
      "Could not initialize the DSH session. Look up the execution ID in the host log."
    ]
  };
  function nativeLabels(locale) {
    return Object.fromEntries(Object.entries(labels2).map(([key, pair]) => ["native." + key, pair[locale === "zh" ? 0 : 1]]));
  }

  // browser/src/coordination-labels.ts
  var labels3 = {
    title: ["编排", "Plans"],
    name: ["管理员", "Coordinator"],
    displayName: ["管理员名称（可选）", "Coordinator name (optional)"],
    hint: ["未点名时询问管理员，@ 一人直接发送，@ 多人由管理员安排。", "Ask the coordinator, or @ one member directly. Multiple recipients use a plan."],
    placeholder: ["询问管理员，或用 @ 指派成员…", "Ask the coordinator or use @ to assign work…"],
    ask: ["询问管理员", "Ask coordinator"],
    plans: ["执行计划", "Plans"],
    settings: ["编排设置", "Settings"],
    setup: ["AI 编排", "AI orchestration"],
    intro: ["管理员根据请求安排先后顺序、并行和循环。每个房间使用独立会话。", "The coordinator plans sequences, parallel work and loops in a dedicated room session."],
    privacy: ["启用后，所选模型会收到房间新增消息（含单独点名的消息）、当前计划和执行状态。切换后端时，新会话会读取启用以来的记录。", "The model receives new room messages, including individually addressed messages, plans and execution status. A replacement session can read messages since activation."],
    "access.codex": ["使用只读沙箱，不申请提权。仍可通过后端工具读取工作区。", "Uses a read-only sandbox with no escalation requests. Backend tools may still read the workspace."],
    "access.kimi": ["拒绝 Kimi 提交给 ACP 的审批请求。后端自行允许的工具仍可能运行。", "Declines Kimi ACP approvals. Tools permitted directly by the backend may still run."],
    "access.agy": ["拒绝 ACP 审批请求。Antigravity 自行允许的工具仍可能运行。", "Declines ACP approvals. Antigravity may still run tools permitted by its settings."],
    "access.mcode": ["使用默认权限并拒绝 ACP 审批请求。后端自行允许的工具仍可能运行。", "Uses default permissions and declines ACP approvals. Tools permitted directly by the backend may still run."],
    "access.dsh": ["独立会话会拒绝工具执行，需宿主支持会话级限制。", "The dedicated session denies tool execution and requires scoped host controls."],
    backend: ["管理员后端", "Coordinator backend"],
    planApproval: ["计划审批", "Plan approval"],
    auto: ["直接放行", "Allow automatically"],
    review: ["校验未通过时由我审批", "Ask me when validation fails"],
    strict: ["校验未通过时拒绝", "Reject when validation fails"],
    approvalHint: ["适用于新计划和后续变更，包括成员触发的改动。", "Applies to new plans and later edits, including member requests."],
    autoHint: ["跳过计划校验，可能漏派、追加其他成员或重复派工。", "Skips plan checks. Tasks may be omitted, assigned to extra members or repeated."],
    reviewHint: ["校验通过后直接执行。需要审批时，相关计划会暂缓派发。", "Valid plans run immediately. Affected plans wait while you review exceptions."],
    strictHint: ["仅执行通过校验的方案。被拒绝的改动会保留原计划。", "Only valid proposals run. Rejected edits leave the original plan intact."],
    awaiting_approval: ["计划待审批", "Plan awaiting approval"],
    reviewChange: ["计划变更待审批", "Plan change awaiting approval"],
    reviewOpen: ["查看方案", "Review proposal"],
    reviewProposal: ["拟派发的任务", "Proposed assignments"],
    reviewRemoved: ["将移除的任务", "Assignments to remove"],
    reviewSource: ["本次请求", "Request"],
    reviewTarget: ["原计划", "Current plan"],
    appendPlan: ["追加到计划末尾", "Append to plan"],
    replacePlan: ["替换整个未开始的计划", "Replace the entire unstarted plan"],
    fromRound: ["从第 {round} 轮开始", "Starting at round {round}"],
    tailFrom: ["从 {step} 到末尾", "From {step} through the end"],
    onlyStep: ["仅调整 {step}", "Only {step}"],
    beforeStep: ["在 {step} 之前插入", "Insert before {step}"],
    appendStep: ["在末尾插入", "Insert at the end"],
    approve: ["通过", "Approve"],
    reject: ["拒绝", "Reject"],
    rejected: ["已拒绝", "Rejected"],
    rejectedByCheck: ["校验未通过，已拒绝", "Rejected by validation"],
    reviewNotice: ["通过后按此方案执行。拒绝后原计划可继续，未放行的请求不进入后续上下文。", "Approval applies this proposal. Rejection lets existing work continue and keeps the request out of future context."],
    "incomplete-plan": ["有收件人未获派任务", "Unassigned recipients"],
    "unrequested-recipient": ["额外指派了未点名的成员", "Additional recipients"],
    "repeated-assignment": ["成员请求重复派工", "Repeated assignment requested for"],
    "replaced-assignment": ["成员请求变更已有任务", "Existing assignments changed for"],
    "additional-round": ["成员请求增加循环或调整后续轮次", "A member requested a loop or changed a later round"],
    "unknown-recipient": ["收件人不存在或已更换。", "A recipient is missing or has changed."],
    "delegation-disabled": ["仅本轮回复不能重复派工或循环。", "Single-round requests cannot repeat assignments or use loops."],
    copy: ["沿用成员的模型配置", "Copy a member’s model settings"],
    custom: ["单独配置", "Configure separately"],
    noBackend: ["没有可用的持久连接后端。", "No persistent backend available."],
    enable: ["启用 AI 编排", "Enable AI orchestration"],
    disable: ["停用编排", "Disable"],
    disableNotice: ["新的发言按规则分发，已批准的计划保留。未决请求仍需处理。", "New messages use rules. Committed plans remain and unresolved requests still need attention."],
    interrupt: ["中止当前判断并立即切换", "Interrupt the current decision and switch now"],
    pendingConfig: ["下一轮将应用新配置", "New settings pending"],
    save: ["保存设置", "Save settings"],
    status_off: ["规则分发", "Rules"],
    status_configured: ["等待首次调用", "Ready on demand"],
    status_running: ["正在协调", "Coordinating"],
    status_idle: ["空闲", "Idle"],
    status_error: ["需要处理", "Needs attention"],
    activeCount: ["进行中", "active"],
    pendingCount: ["待处理", "pending"],
    empty: ["尚无计划。点名多位成员后，执行顺序会显示在这里。", "No plans yet. Address several members to see their steps here."],
    waiting: ["请确认下一步", "Choose the next step"],
    reply: ["答复", "Answer"],
    answer: ["也可以输入其他要求", "Or type a different answer"],
    retry: ["重新判断", "Retry decision"],
    abandon: ["放弃请求", "Dismiss request"],
    abandonNotice: ["仅解除此请求造成的暂缓，原计划可能继续执行。", "This removes only this hold. Existing work may continue."],
    source: ["来源", "Source"],
    result: ["协调决定", "Decision"],
    interrupted: ["判断结果未知。请先核对已有记录，再选择是否重新判断。", "Result unknown. Check prior decisions before retrying."],
    invalid: ["管理员没有返回有效决定，未派发新任务。", "No valid decision. No new tasks were sent."],
    failed: ["协调请求未生效", "Decision not applied"],
    editHint: ["可在聊天中告诉管理员要调整哪些后续步骤。", "Describe changes to future steps in the chat."],
    plan: ["计划", "Plan"],
    changed: ["已调整", "Revised"],
    revision: ["版本", "Revision"],
    pause: ["暂停", "Pause"],
    resume: ["继续", "Resume"],
    stop: ["取消计划", "Cancel plan"],
    stopNotice: ["停止后续派发，并请求取消正在执行的任务。已产生的文件修改会保留。", "Stop dispatch and request cancellation of active tasks. File changes are preserved."],
    paused: ["已暂停", "Paused"],
    held: ["暂缓派发", "On hold"],
    sequence: ["串行", "Sequence"],
    parallel: ["并行", "Parallel"],
    if: ["条件", "Condition"],
    then: ["成立", "Then"],
    else: ["否则", "Else"],
    until: ["退出判断", "Exit check"],
    repeat: ["循环", "Repeat"],
    round: ["轮次", "Round"],
    blocked: ["等待处理", "Blocked"],
    pending: ["未开始", "Not started"],
    ready: ["已就绪", "Ready"],
    running: ["执行中", "Running"],
    active: ["进行中", "Active"],
    completed: ["已完成", "Completed"],
    queued: ["排队中", "Queued"],
    skipped: ["已跳过", "Skipped"],
    cancelled: ["已取消", "Cancelled"],
    cancelling: ["取消中", "Cancelling"],
    "iteration-limit": ["达到循环上限", "Iteration limit reached"],
    "judgment-missing": ["判断结果无效", "Missing judgment"],
    "task-stopped": ["检查任务结果", "Check task outcome"],
    "switching": ["后端切换中", "Switching backend"],
    create_plan: ["已创建计划", "Plan created"],
    update_plan: ["已更新计划", "Plan updated"],
    pause_plan: ["已暂停计划", "Plan paused"],
    ask_user: ["请求确认", "Clarification"],
    answerSent: ["已回答", "Answered"],
    abandoned: ["已放弃", "Dismissed"],
    unknown: ["等待决定", "Awaiting decision"],
    latest: ["最近决定", "Recent decisions"],
    missing: ["成员已移除", "Member removed"],
    invalidTarget: ["计划位置已变化，请核对后重新判断。", "The plan changed. Review the current steps before retrying."],
    budget: ["已达到本次协作的转交限制。", "The handoff limit for this request has been reached."],
    unavailable: ["当前后端不可用，请检查配置。", "The backend is unavailable. Check its settings."],
    hidden: ["当前房间仅支持规则分发。", "This room only supports rule-based routing."],
    settingsOnly: ["请在编排设置中启用管理员。", "Enable the coordinator in settings."]
  };
  function coordinationLabels(language2) {
    return Object.fromEntries(Object.entries(labels3).map(([key, values]) => ["coord." + key, values[language2 === "zh" ? 0 : 1]]));
  }

  // browser/src/fork-labels.ts
  var labels4 = {
    source: ["会话来源", "Conversation source"],
    fresh: ["新建会话", "New conversation"],
    branch: ["从已有会话分支", "Fork an existing conversation"],
    badge: ["分支", "Fork"],
    badgeHint: ["以独立分支加入，后续对话与原会话分开保存。", "Joined from a fork. New replies stay separate from the source."],
    id: ["Codex Thread ID", "Codex Thread ID"],
    agy: ["Antigravity CLI 会话 ID", "Antigravity CLI conversation ID"],
    copyAgy: ["运行 agy conversations list 查找 CLI 会话。请先等原会话结束当前任务，检查后不要继续操作原会话。", "Find a CLI conversation with agy conversations list. Wait for the current turn to finish and leave the source idle until the fork completes."],
    invalidAgy: ["请输入完整的 Antigravity CLI 会话 ID。", "Enter the full Antigravity CLI conversation ID."],
    updated: ["原会话更新时间", "Source last updated"],
    session: ["DSH Session ID", "DSH Session ID"],
    copySession: ["在 DSH 侧栏打开原会话的「…」菜单，选择「复制 Session ID」。", "Open the source conversation’s … menu in the DSH sidebar and choose Copy Session ID."],
    pasteSession: ["粘贴原会话的 Session ID", "Paste the source session ID"],
    invalidSession: ["请输入完整的 DSH Session ID。", "Enter the full DSH session ID."],
    preset: ["沿用预设", "Inherited preset"],
    defaultPreset: ["默认", "Default"],
    paste: ["粘贴原会话的 Thread ID", "Paste the source thread ID"],
    check: ["检查会话", "Check thread"],
    checking: ["正在检查…", "Checking…"],
    checked: ["重新检查", "Check again"],
    through: ["继承至", "Include through"],
    active: ["原会话仍在运行，本次只复制到上方已完成的回合。", "The source is active. The fork ends at the completed turn shown above."],
    privacy: ["分支会继承此前的对话和工具结果。新回复会发到群里，原会话不会同步这些回复。两边仍共用工作目录。", "The fork inherits earlier messages and tool results. New replies go to the room and stay separate from the original thread. Both threads use the same working directory."],
    history: ["按全量房间的历史设置，包含入群前的可见消息", "Include earlier room messages under this room’s history limits"],
    confirm: ["确认将该会话的上下文用于群聊", "Use this conversation’s context in the room"],
    save: ["创建分支并加入房间", "Fork and join room"],
    saving: ["正在创建分支…", "Creating fork…"],
    previous: ["上次添加没有确认完成。请先在原客户端核对是否已有分支，再决定是否创建新分支。", "A previous attempt was not confirmed. Check the original client for an existing fork before creating another."],
    inherit: ["沿用原会话", "Use source settings"],
    locked: ["分支沿用原会话的 Provider。", "The fork uses the source provider."],
    invalid: ["请输入完整的 Codex Thread ID。", "Enter the full Codex thread ID."],
    "fork-not-found": ["未找到可用会话。请核对 ID、当前账号以及会话是否已归档。", "Check the thread ID, current account and archive status."],
    "fork-workspace": ["请将成员工作目录设为原会话的工作目录，再检查。", "Set the member’s working directory to the original thread’s directory and check again."],
    "fork-no-turn": ["未找到已完成的回合，请在原会话完成一次对话后重新检查。", "No completed turn was found. Finish a turn in the source and check again."],
    "fork-provider": ["无法使用原会话的 Provider，请检查后端配置。", "The source provider is unavailable. Check your backend settings."],
    "fork-permissions": ["无法确认分支权限。请检查 Codex 配置和已创建的分支。", "Could not confirm permissions. Check Codex settings and any new branch."],
    "fork-changed": ["无法确认分支起点，请核对原会话和已创建的分支。", "Could not verify the fork point. Review the source and any new branch."],
    "fork-unavailable": ["请确认所选后端正在运行且支持会话分支。", "Check that the selected backend is running and supports forks."],
    "fork-expired": ["检查结果已失效，请重新检查会话。", "This check has expired. Check the thread again."],
    "fork-uncertain": ["添加结果未确认。请先核对房间成员和原客户端中的分支，避免重复创建。", "The result is unknown. Check the roster and existing forks before creating another."]
  };
  function forkLabels(language2) {
    return Object.fromEntries(Object.entries(labels4).map(([key, values]) => ["fork." + key, values[language2 === "zh" ? 0 : 1]]));
  }

  // browser/src/locale.ts
  var NAMESPACE = "dsh-harness-room";
  var ZH = {
    ...coordinationLabels("zh"),
    ...forkLabels("zh"),
    ...historyLabels("zh"),
    ...nativeLabels("zh"),
    "native.beforeTurn": "DSH Native · 本轮未发送",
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
    "rooms.collapseSidebar": "收起房间管理栏",
    "rooms.expandSidebar": "展开房间管理栏",
    "rooms.openTools": "打开右侧边栏",
    "rooms.toolsHint": "打开文件、终端等工具，使用该房间专用的 DSH 空白会话",
    "rooms.toolsFailed": "无法打开右侧边栏。请检查房间工作目录和 DSH 创建会话的权限，然后重试。",
    "rooms.toolsTimeout": "打开右侧边栏超时。请稍后重试。",
    "rooms.previewFailed": "无法在右侧边栏预览文件。请检查文件路径和 DSH 的文件预览功能。",
    "rooms.empty": "暂无活动房间",
    "rooms.emptyHint": "建一个房间，再加入 DSH、Codex、Kimi、MiniMax 或 Antigravity 成员。",
    "rooms.new": "新建房间",
    "rooms.namePlaceholder": "房间名字，例如 发布评审",
    "rooms.cwd": "房间工作目录",
    "rooms.edit": "修改",
    "rooms.editCwd": "修改房间工作目录",
    "rooms.saveCwd": "保存目录",
    "rooms.editCwdHint": "新成员未指定工作目录时使用此路径。已有成员和会话继续使用原目录，消息和任务记录不变。",
    "rooms.requiredCwd": "请填写 DSH 所在设备上的绝对路径。",
    "rooms.cwdUnavailable": "目录不存在或 DSH 无法访问，请检查路径和权限。",
    "rooms.cwdStale": "其他窗口已修改房间目录，请重新打开后核对。",
    "rooms.cwdReview": "房间目录已更改，请核对工作目录和成员权限。",
    "rooms.cwdFailed": "未能保存工作目录，请刷新房间后重试。",
    "rooms.cwdPlaceholder": "项目目录的绝对路径",
    "rooms.cwdHint": "成员默认在此工作。留空使用 DSH 启动目录。",
    "rooms.invalidCwd": "请输入有效的绝对路径，或留空使用默认目录。",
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
    "members.cwdHint": "留空使用当前房间目录。加入后，成员的目录不会随房间目录改变。",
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
    "delivery.toolPermissionDenied": "工具请求未获批准，成员未能继续回复。请检查成员权限和工作目录。",
    "delivery.toolApprovalUnavailable": "未能生成审批卡。请检查工具是否提供了完整、可安全展示的操作信息和单次授权选项。",
    "delivery.emptyResponse": "后端结束了本轮，但没有返回正文。",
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
    "permission.fullAccess": "完整访问（高风险）",
    "permission.terminalSandbox": "终端沙箱",
    "permission.agyMode": "执行模式",
    "permission.agyDefault": "沿用本机设置",
    "permission.agyAcceptEdits": "自动接受编辑",
    "permission.agyAuto": "自动模式",
    "permission.agyPlan": "仅规划",
    "permission.agyEnabled": "启用终端沙箱",
    "permission.agyReject": "拒绝审批请求",
    "permission.agyBypass": "自动批准全部工具（高风险）",
    "permission.agyBadge": "自动批准",
    "permission.agyRisk": "此成员可直接运行命令、修改文件和调用其他工具，不再弹出审批卡。终端沙箱只限制受支持的终端操作。",
    "permission.confirmAgy": "我了解风险，允许此成员自动批准全部工具请求",
    "permission.agyAcp": "仅 AGY 发来的审批请求会交给房间处理。执行模式通过原生 ACP 切换（如 accept-edits 或 auto 可减少常规审批）。启用终端沙箱时会传入 --sandbox，实际限制取决于本机支持。",
    "permission.agyCli": "CLI 没有交互审批卡。执行模式、权限和终端沙箱在下一轮启动时应用。终端沙箱的实际限制取决于本机支持。",
    "permission.agyChange": "拒绝与逐次审批之间的切换立即生效。切换执行模式在下一轮前于原会话应用；切换自动批准或终端沙箱会在下一轮重连原会话，当前任务继续按原权限执行。",
    "permission.fullRisk": "此成员将不受 Codex 沙箱限制，可访问网络、运行命令并修改工作区外的文件。",
    "permission.neverRisk": "never 会禁用审批提示，操作前不会再询问你。",
    "permission.requestRisk": "on-request 只处理后端发出的审批请求，不能限制完整访问。",
    "permission.confirmFull": "我了解风险，确认授予此成员完整访问权限",
    "permission.mismatch": "Codex 线程权限不一致或未确认",
    "permission.observed": "本次线程返回",
    "permission.noTurn": "本轮未发送。",
    "permission.noReplay": "恢复未完成，原任务没有重发。",
    "permission.detach": "请核对成员权限。如果其他客户端仍在使用此线程，请先断开这些连接并等待线程卸载。",
    "permission.resave": "队列已暂停。请先核对排队任务，再重新选择并保存权限。确认生效后队列会继续。重置成员会放弃原会话。",
    "permission.retryTurn": "权限一致后可重试。重置成员会放弃原会话。",
    "permission.retryRecovery": "确认权限一致后再恢复中断的会话。重置成员会放弃原会话。",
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
    "interaction.linkedRead": "通过目录链接读取文件",
    "interaction.linkedEdit": "通过目录链接编辑文件",
    "interaction.command": "将执行以下完整命令",
    "interaction.cwd": "工作目录",
    "interaction.tool": "工具",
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
    "chat.navigation": "用户消息导航",
    "chat.jump": "跳转到第 {n} 条用户消息",
    "chat.toBottom": "回到底部",
    "chat.source": "查看原文",
    "chat.preview": "返回预览",
    "chat.system": "系统",
    "chat.memberFailed": "运行失败",
    "loading": "正在读取房间…",
    "retry": "重试",
    "noRoom": "先选一个房间，或新建一个。",
    "kind.dsh": "DSH",
    "kind.codex": "Codex",
    "kind.kimi": "Kimi Code",
    "kind.mcode": "MiniMax Code",
    "kind.agy": "Antigravity CLI",
    "status.idle": "空闲",
    "status.running": "运行中",
    "status.error": "失败",
    "context.full": "全量",
    "context.group": "聚合",
    "context.direct": "独立",
    "connection.offline": "连接已断开，显示的是最近一次快照。"
  };
  var EN = {
    ...coordinationLabels("en"),
    ...forkLabels("en"),
    ...historyLabels("en"),
    ...nativeLabels("en"),
    "native.beforeTurn": "DSH Native · No turn sent",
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
    "rooms.collapseSidebar": "Collapse room sidebar",
    "rooms.expandSidebar": "Expand room sidebar",
    "rooms.openTools": "Open right sidebar",
    "rooms.toolsHint": "Open files, terminal and other tools in a blank DSH session for this room",
    "rooms.toolsFailed": "Could not open the right sidebar. Check the room directory and DSH session creation permissions, then retry.",
    "rooms.toolsTimeout": "Opening the right sidebar timed out. Please try again.",
    "rooms.previewFailed": "Could not preview the file in the right sidebar. Check the file path and DSH file preview support.",
    "rooms.empty": "No active rooms",
    "rooms.emptyHint": "Create a room, then add DSH, Codex, Kimi, MiniMax or Antigravity members.",
    "rooms.new": "New room",
    "rooms.namePlaceholder": "Room name, such as release review",
    "rooms.cwd": "Room working directory",
    "rooms.edit": "Edit",
    "rooms.editCwd": "Edit room working directory",
    "rooms.saveCwd": "Save directory",
    "rooms.editCwdHint": "New members use this path when their working directory is left blank. Existing members and sessions keep their directories. Messages and task history are preserved.",
    "rooms.requiredCwd": "Enter an absolute path on the device running DSH.",
    "rooms.cwdUnavailable": "The directory is missing or inaccessible to DSH. Check the path and permissions.",
    "rooms.cwdStale": "The room directory changed in another window. Reopen to review.",
    "rooms.cwdReview": "The room directory changed. Review the working directory and member permissions.",
    "rooms.cwdFailed": "Could not save the directory. Refresh the room and try again.",
    "rooms.cwdPlaceholder": "Absolute path to the project",
    "rooms.cwdHint": "Members work here by default. Leave blank to use the DSH startup directory.",
    "rooms.invalidCwd": "Enter a valid absolute path or leave blank to use the default directory.",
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
    "members.placeholderModel": "Model (optional)",
    "members.placeholderBrief": "Role card: responsibilities, boundaries, output expectations",
    "members.preset": "Preset",
    "members.placeholderPreset": "Agent preset id (optional, defaults to standard)",
    "members.provider": "Provider",
    "members.placeholderProvider": "Model provider (optional)",
    "members.modelDsh": "Model (provider/model)",
    "members.cwdHint": "Leave blank to use the current room directory. Later room edits leave this member’s directory unchanged.",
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
    "delivery.toolPermissionDenied": "A tool request was denied and the agent stopped replying. Check member permissions and the working directory.",
    "delivery.toolApprovalUnavailable": "No approval card could be shown. Check whether the tool supplied a complete, safe description and a one-time approval option.",
    "delivery.emptyResponse": "The backend ended the turn without a reply.",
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
    "permission.fullAccess": "Full access (high risk)",
    "permission.terminalSandbox": "Terminal sandbox",
    "permission.agyMode": "Execution mode",
    "permission.agyDefault": "Use local settings",
    "permission.agyAcceptEdits": "Accept edits",
    "permission.agyAuto": "Auto",
    "permission.agyPlan": "Plan only",
    "permission.agyEnabled": "Enable terminal sandbox",
    "permission.agyReject": "Decline approval requests",
    "permission.agyBypass": "Auto-approve all tools (high risk)",
    "permission.agyBadge": "Auto-approve",
    "permission.agyRisk": "This member can run commands, change files and call other tools without an approval card. The terminal sandbox limits only supported terminal operations.",
    "permission.confirmAgy": "I understand the risk and authorize this member to approve all tool requests automatically",
    "permission.agyAcp": "The room handles only requests sent by AGY. Execution mode switches AGY natively over ACP (for example accept-edits or auto reduces routine prompts). Enabling the terminal sandbox passes --sandbox to AGY. Enforcement depends on local support.",
    "permission.agyCli": "CLI has no interactive approval cards. Mode, permission and sandbox changes apply on the next run. Terminal sandbox enforcement depends on local support.",
    "permission.agyChange": "Switching between declining and asking takes effect immediately. Changing the execution mode applies on the existing session before the next turn. Changing automatic approval or the terminal sandbox reconnects the same conversation on the next turn. The current task keeps its permissions.",
    "permission.fullRisk": "This member can use the network, run commands and modify files outside the workspace without Codex sandbox restrictions.",
    "permission.neverRisk": "The never policy disables approval prompts. Actions can run without asking you.",
    "permission.requestRisk": "The on-request policy only handles prompts from Codex. It does not restrict full access.",
    "permission.confirmFull": "I understand the risk and grant this member full access",
    "permission.mismatch": "Codex thread permission mismatch",
    "permission.observed": "Thread reported",
    "permission.noTurn": "No turn was sent.",
    "permission.noReplay": "Recovery is incomplete. The original task was not replayed.",
    "permission.detach": "Check the member settings. If other clients are using this thread, detach them and wait for it to unload.",
    "permission.resave": "The queue is paused. Review queued tasks before selecting and saving permissions again. The queue resumes after confirmation. Resetting the member abandons the original conversation.",
    "permission.retryTurn": "Retry when the settings match. Resetting the member abandons the original conversation.",
    "permission.retryRecovery": "Recover the interrupted session once the settings match. Resetting the member abandons the original conversation.",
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
    "interaction.linkedRead": "Read via directory link",
    "interaction.linkedEdit": "Edit via directory link",
    "interaction.command": "Full command to run",
    "interaction.cwd": "Working directory",
    "interaction.tool": "Tool",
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
    "chat.navigation": "User message navigation",
    "chat.jump": "Jump to user message {n}",
    "chat.toBottom": "Back to bottom",
    "chat.source": "View source",
    "chat.preview": "Show preview",
    "chat.system": "System",
    "chat.memberFailed": "Run failed",
    "loading": "Loading rooms…",
    "retry": "Retry",
    "noRoom": "Select a room, or create one.",
    "kind.dsh": "DSH",
    "kind.codex": "Codex",
    "kind.kimi": "Kimi Code",
    "kind.mcode": "MiniMax Code",
    "kind.agy": "Antigravity CLI",
    "status.idle": "idle",
    "status.running": "running",
    "status.error": "failed",
    "context.full": "full",
    "context.group": "group",
    "context.direct": "direct",
    "connection.offline": "Disconnected; showing the last snapshot."
  };
  var active;
  function t(key) {
    try {
      return active?.translate(key) ?? ZH[key] ?? key;
    } catch {
      return ZH[key] ?? key;
    }
  }
  var subscribe = (listener) => active?.locale.subscribe?.(listener) ?? (() => {
  });
  var language = () => active?.locale.getSnapshot?.().active ?? "zh";
  function useLocaleUpdates() {
    hooks.useSyncExternalStore(subscribe, language, language);
  }
  function registerLocale(ctx) {
    try {
      const locale = ctx.get?.("locale") ?? ctx.locale;
      if (locale === void 0) return () => {
      };
      const dispose = locale.register(NAMESPACE, { zh: ZH, en: EN });
      try {
        const binding = { locale, translate: locale.bind(NAMESPACE) };
        active = binding;
        return () => {
          if (active === binding) active = void 0;
          dispose();
        };
      } catch {
        dispose();
        return () => {
        };
      }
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
  function Field({ label: label3, children }) {
    return el(
      "label",
      { className: "sqr-field" },
      el("span", { className: "sqr-field-label" }, label3),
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
  function coordinatorLabel(name) {
    return name && name !== "Coordinator" ? name : t("coord.name");
  }
  function memberLabel(from) {
    const { name, handle } = from;
    return name !== void 0 && handle !== void 0 && name.toLowerCase() !== handle ? `${name} @${handle}` : `@${handle ?? name ?? ""}`;
  }
  function SidebarIcon({ side, collapsed }) {
    return el("svg", {
      viewBox: "0 0 20 20",
      width: 18,
      height: 18,
      "aria-hidden": true,
      stroke: "currentColor",
      strokeWidth: 1.5,
      fill: "none",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    }, el(
      "g",
      { transform: side === "right" ? "translate(20 0) scale(-1 1)" : void 0 },
      el("rect", { x: 1.75, y: 2.75, width: 16.5, height: 14.5, rx: 2.5 }),
      el("path", { d: "M7 3v14" }),
      el("path", { d: collapsed ? "M11.5 7.5 14 10l-2.5 2.5" : "M14 7.5 11.5 10l2.5 2.5" })
    ));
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
      ...snapshot.capabilities?.orchestration && snapshot.room.contextMode !== "direct" && snapshot.orchestration && { orchestration: snapshot.orchestration },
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
      case "orchestration":
        return state.orchestration && event.orchestration.revision >= state.orchestration.revision ? { ...state, cursor, orchestration: event.orchestration } : { ...state, cursor };
      case "coordination-preview":
        return state.orchestration?.requests.some((r) => r.id === event.requestId && r.state === "running") ? { ...state, cursor, orchestration: { ...state.orchestration, preview: event.text.slice(-DRAFT_LIMIT) } } : { ...state, cursor };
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
    return { feed: emptyFeed(), ready: false, pending: [], replay: [], resync: 0 };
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
  function advance(state, base, { applied, rest }) {
    const invalidation = applied.findLastIndex((event) => event.type === "invalidate");
    const replay = invalidation >= 0 ? applied.slice(invalidation) : state.replay.length ? state.replay.concat(applied) : [];
    return {
      ...state,
      feed: applied.reduce(applyEvent, base),
      ready: true,
      pending: rest,
      replay: replay.length > PENDING_LIMIT ? replay.slice(-PENDING_LIMIT) : replay,
      resync: rest.length || invalidation >= 0 ? state.resync + 1 : state.resync
    };
  }
  function adopt(state, snapshot) {
    if (state.ready && snapshot.room.id !== state.feed.roomId) return state;
    let events = state.pending;
    if (state.ready && snapshot.streamId === state.feed.streamId && snapshot.cursor < state.feed.cursor) {
      const first = state.replay[0];
      if (!first) return state;
      if (snapshot.cursor < first.cursor) return { ...state, resync: state.resync + 1 };
      events = state.replay.concat(events);
    }
    const matching = events.filter((e) => e.roomId === snapshot.room.id && e.streamId === snapshot.streamId);
    return advance({ ...state, replay: [] }, applySnapshot(state.feed, snapshot), drain(matching, snapshot.cursor));
  }
  function receive(state, event) {
    if (!state.ready) return hold(state, event);
    if (event.roomId !== state.feed.roomId) return state;
    if (event.streamId !== state.feed.streamId) return { ...state, ready: false, pending: [event], replay: [], resync: state.resync + 1 };
    if (event.cursor <= state.feed.cursor) return state;
    if (event.cursor !== state.feed.cursor + 1) {
      return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event);
    }
    const { applied, rest } = drain(state.pending, event.cursor);
    return advance(state, state.feed, { applied: [event, ...applied], rest });
  }
  function streamReducer(state, action) {
    switch (action.type) {
      case "reset":
        return initialStream();
      case "snapshot":
        return adopt(state, action.snapshot);
      case "event":
        return receive(state, action.event);
      case "connection":
        return action.connected ? { ...state, feed: { ...state.feed, connected: true }, ready: false, pending: [], replay: [] } : { ...state, feed: { ...state.feed, connected: false } };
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
  function line(label3, value, state) {
    return el(
      "div",
      { className: "sqr-probe-line", key: label3, "data-health": state },
      el("dt", null, label3),
      el("dd", null, value)
    );
  }
  function Report({ report }) {
    const { dsh, sqlite, commands, daemon } = report;
    const label3 = (key) => t("env." + key);
    const compatible = dsh.nodeCompatible === null ? "unknown" : dsh.nodeCompatible ? "ok" : "attention";
    const account = (login) => label3(login);
    return el(
      "div",
      { className: "sqr-probe-body" },
      el("h3", null, label3("host")),
      el(
        "dl",
        null,
        line("DSH", dsh.version ?? label3("unknown"), dsh.version ? "ok" : "unknown"),
        line("Node.js", report.node + " · " + label3(compatible), compatible),
        line("DSH Native", label3(dsh.native ? "registered" : "unavailable"), dsh.native ? "ok" : "attention"),
        line(label3("storage"), label3(report.storage), "ok"),
        line(
          "SQLite",
          sqlite.supported ? sqlite.version ?? label3("available") : label3("unsupported"),
          sqlite.supported ? "ok" : "attention"
        )
      ),
      dsh.nodeCompatible === false ? el("p", { className: "sqr-probe-warning" }, label3("nodeHint")) : null,
      el("h3", null, label3("tools")),
      el(
        "dl",
        null,
        line("Codex App Server", daemon.status === "available" ? label3("connected") + " · " + account(daemon.login) : label3(daemon.status), daemon.status === "available" && daemon.login !== "not-logged-in" ? "ok" : "attention"),
        ...["codex", "kimi", "mcode", "agy"].map((product) => {
          const check = commands[product];
          if (!check) return null;
          const name = { codex: "Codex CLI", kimi: "Kimi Code", mcode: "MiniMax Code", agy: "Antigravity CLI" }[product];
          const value = check.status === "available" ? [check.version, account(check.login)].filter(Boolean).join(" · ") : label3(check.status);
          return line(name, value, check.status !== "available" || check.login === "not-logged-in" ? "attention" : check.login === "unknown" ? "unknown" : "ok");
        })
      ),
      daemon.status !== "available" ? el("p", { className: "sqr-probe-warning" }, label3("daemonHint")) : null,
      el("p", { className: "sqr-muted" }, label3("scope"))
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
        setError(code === "stale-configuration" ? "limits.stale" : code === "unauthenticated" || code === "forbidden" ? "action.denied" : "limits.failed");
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
        stale || error ? el("span", { className: "sqr-form-error", role: "alert" }, t(stale ? "limits.stale" : error)) : el("span", { className: "sqr-muted" }, t("limits.next")),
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

  // browser/src/components/WorkingDirectory.ts
  function validWorkingDirectory(value) {
    const path = value.trim();
    return !path || path.length <= 4096 && !path.includes("\0") && /^(?:[A-Za-z]:)?[\\/]/.test(path);
  }
  function WorkingDirectory({ scope, value, roomCwd, change, submit, disabled }) {
    const room = scope !== "member";
    const editing = scope === "edit";
    const valid = validWorkingDirectory(value) && (!editing || !!value.trim());
    return h(
      Field,
      { label: t(room ? "rooms.cwd" : "members.fieldCwd") },
      el("input", {
        className: "sqr-input",
        "data-field": scope + "-cwd",
        value,
        dir: "ltr",
        autoFocus: editing,
        disabled,
        spellCheck: false,
        autoCapitalize: "none",
        autoComplete: "off",
        autoCorrect: "off",
        "aria-invalid": !valid,
        placeholder: roomCwd || t("rooms.cwdPlaceholder"),
        title: value.trim() || roomCwd,
        onChange: (event) => change(event.target.value),
        onKeyDown: (event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) submit?.();
        }
      }),
      valid ? el("span", { className: "sqr-field-note" }, t(editing ? "rooms.editCwdHint" : room ? "rooms.cwdHint" : "members.cwdHint")) : el("span", { className: "sqr-form-error", role: "alert" }, t(editing ? "rooms.requiredCwd" : "rooms.invalidCwd"))
    );
  }
  function WorkingDirectoryEditor({ room, cwd, online, save, close, reload }) {
    const { useState, useRef, useEffect } = hooks;
    const [initial] = useState(cwd);
    const [value, setValue] = useState(cwd);
    const [failure, setFailure] = useState("");
    const [busy, setBusy] = useState(false);
    const alive = useRef(true);
    const saving = useRef(false);
    useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const stale = initial !== cwd || failure === "stale-configuration";
    const next = value.trim();
    const disabled = !online || busy || stale || !next || next === initial || !validWorkingDirectory(next);
    async function submit() {
      if (disabled || saving.current || !alive.current) return;
      saving.current = true;
      setBusy(true);
      setFailure("");
      try {
        await save({ room, expectedCwd: initial, cwd: next });
        if (alive.current) {
          close();
          reload();
        }
      } catch (cause) {
        if (!alive.current) return;
        const code = errorCode(cause) || "unknown";
        setFailure(code);
        if (code === "stale-configuration") reload();
      } finally {
        saving.current = false;
        if (alive.current) setBusy(false);
      }
    }
    const error = stale ? "rooms.cwdStale" : failure === "workspace-unavailable" ? "rooms.cwdUnavailable" : failure === "invalid-workspace" ? "rooms.requiredCwd" : failure === "forbidden" || failure === "unauthenticated" ? "action.denied" : failure ? "rooms.cwdFailed" : "";
    return el(
      "section",
      {
        className: "sqr-permissions sqr-cwd-editor",
        "aria-label": t("rooms.editCwd"),
        onKeyDown: (event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing && !busy) close();
        }
      },
      h(WorkingDirectory, {
        scope: "edit",
        value,
        disabled: busy || stale,
        change: (text) => {
          setValue(text);
          setFailure("");
        },
        submit: () => {
          void submit();
        }
      }),
      el(
        "div",
        { className: "sqr-limit-footer" },
        error ? el("span", { className: "sqr-form-error", role: "alert" }, t(error)) : null,
        el(
          "div",
          { className: "sqr-actions" },
          el("button", { type: "button", className: "sqr-ghost-button", onClick: close, disabled: busy }, t("rooms.cancel")),
          el("button", {
            type: "button",
            className: "sqr-button",
            "data-action": "save-room-cwd",
            disabled,
            onClick: () => {
              void submit();
            }
          }, t("rooms.saveCwd"))
        )
      )
    );
  }

  // browser/src/components/RoomSidebar.ts
  var SIDEBAR_KEY = "dsh.harness-room.sidebar.collapsed";
  function readSidebarCollapsed() {
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) === "true";
    } catch {
      return false;
    }
  }
  function useRoomSidebar() {
    const id = hooks.useId();
    const [collapsed, setCollapsed] = hooks.useState(readSidebarCollapsed);
    const button = hooks.useRef(null);
    const restoreFocus = hooks.useRef(false);
    hooks.useLayoutEffect(() => {
      if (restoreFocus.current) button.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }, [collapsed]);
    const label3 = t(collapsed ? "rooms.expandSidebar" : "rooms.collapseSidebar");
    const toggle = el("button", {
      type: "button",
      className: "sqr-sidebar-toggle",
      ref: button,
      title: label3,
      "aria-label": label3,
      "aria-expanded": !collapsed,
      "aria-controls": id,
      onClick: (event) => {
        restoreFocus.current = event.currentTarget === document.activeElement;
        setCollapsed(!collapsed);
        try {
          window.localStorage.setItem(SIDEBAR_KEY, String(!collapsed));
        } catch {
        }
      }
    }, h(SidebarIcon, { side: "left", collapsed }));
    return { id, collapsed, toggle };
  }
  var MODES = ["full", "group", "direct"];
  function RoomSidebar({
    sidebar,
    rooms,
    selected,
    canCreate,
    canLimitHistory,
    onSelect,
    onCreate,
    onArchives,
    readingArchives,
    environment
  }) {
    const { useState } = hooks;
    const [creating, setCreating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [name, setName] = useState("");
    const [cwd, setCwd] = useState("");
    const [contextMode, setContextMode] = useState("group");
    const [draft, change] = useState(() => historyDraft());
    const configurable = canLimitHistory && contextMode === "full";
    const policy = configurable ? historyValues(draft) : void 0;
    const close = () => {
      change(historyDraft());
      setName("");
      setCwd("");
      setCreating(false);
    };
    const directory = cwd.trim();
    const canCreateRoom = !saving && !!name.trim() && validWorkingDirectory(directory) && (!configurable || !!policy);
    const submit = async () => {
      if (!canCreateRoom) return;
      setSaving(true);
      try {
        const created = await onCreate({
          name: name.trim(),
          contextMode,
          ...directory && { cwd: directory },
          ...policy && { historyPolicy: policy }
        });
        if (created) close();
      } finally {
        setSaving(false);
      }
    };
    return el(
      "aside",
      { className: "sqr-sidebar", id: sidebar.id, hidden: sidebar.collapsed, "aria-label": t("rooms.title") },
      el(
        "div",
        { className: "sqr-sidebar-head" },
        sidebar.collapsed ? null : sidebar.toggle,
        el("span", { className: "sqr-sidebar-title" }, t("rooms.title")),
        canCreate ? el("button", {
          type: "button",
          className: "sqr-ghost-button",
          disabled: saving,
          onClick: () => creating ? close() : setCreating(true)
        }, `＋ ${t("rooms.new")}`) : null
      ),
      creating ? el(
        "fieldset",
        { className: "sqr-create", disabled: saving, "aria-busy": saving },
        el("input", {
          className: "sqr-input",
          value: name,
          placeholder: t("rooms.namePlaceholder"),
          onChange: (event) => setName(event.target.value),
          onKeyDown: (event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) void submit();
          },
          autoFocus: true
        }),
        h(WorkingDirectory, { scope: "room", value: cwd, change: setCwd, submit }),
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
          el("button", { type: "button", className: "sqr-button", disabled: !canCreateRoom, onClick: submit }, t("rooms.create")),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            onClick: close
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

  // node_modules/entities/dist/decode-codepoint.js
  var c1 = [
    8364,
    0,
    8218,
    402,
    8222,
    8230,
    8224,
    8225,
    710,
    8240,
    352,
    8249,
    338,
    0,
    381,
    0,
    0,
    8216,
    8217,
    8220,
    8221,
    8226,
    8211,
    8212,
    732,
    8482,
    353,
    8250,
    339,
    0,
    382,
    376
  ];
  function isInvalidCodePoint(codePoint) {
    return codePoint === 0 || codePoint >= 55296 && codePoint <= 57343 || codePoint > 1114111;
  }
  function replaceCodePoint(codePoint) {
    if (isInvalidCodePoint(codePoint)) {
      return 65533;
    }
    if (codePoint >= 128 && codePoint <= 159) {
      return c1[codePoint - 128] || codePoint;
    }
    return codePoint;
  }
  function codePointToString(codePoint) {
    return codePoint - 1 >>> 0 < 127 || codePoint - 160 >>> 0 < 55136 ? String.fromCharCode(codePoint) : String.fromCodePoint(replaceCodePoint(codePoint));
  }

  // node_modules/entities/dist/generated/decode-data-html.js
  var htmlDecodeData = ["Q=¨`p0AEligMPacutebrevecircyfrgravelphamacrndogonpfpplyFunctionringscrsigntildeumlBackslashrvwedcyecausernoullistafropfrevescrumpeqCHcyOPYacutepitalDifferentialDyleyscaronedilirconintdotedillanterDotfrhiircleDotMinusPlusTimeslockwiseContourIntegralseCurlyDoubleQuoteQuoteolonengruentinttourIntegralpfroductunterClockwiseContourIntegralrossscrupCapDDotrahdJcyScyZcyaggerrrshvcaronyeltafriacriticalAcuteDotubleAcuteGraveTildemondfferentialDopftDotEqualubleContourIntegralDotwnArrowLeftArrowRightArrowTeeongLeftArrowRightArrowRightArrowRightArrowTeeUpArrowDownArrowVerticalBarwnArrowBarUpArrowBreveLeftRightVectorTeeVectorVectorBarRightTeeVectorVectorBarTeeArrowarrowscrtrokENGTHacutecaronircydotfrgravelementmacrptySmallSquareVerySmallSquareogonpfpsilonqualTildeilibriumscrimtaumlxistsponentialEFcyfrilledSmallSquareVerySmallSquareopfrAlluriertrfscrGJcyTammadbrevecedilircydotfrgopfreaterEqualLessFullEqualGreaterLessSlantEqualTildescrtHARDcyacektcircfrilbertSpaceopfrizontalLinescrtrokumpDownHumpEqualIEcyJligOcyacutecircydotfrgravemacrginaryIpliesntegralrsectionvisibleCommaTimesogonpftascrtildeukcymlJcircyfropfscrercyukcyKHcyJcyappacedilyfropfscrLJcyTacutembdangplacetrfrrcaronedilyeftAngleBracketrrowBarRightArrowCeilingDoubleBracketwnTeeVectorVectorBarFloorRightArrowVectorTeeArrowVectorriangleBarEqualUpDownVectorTeeVectorVectorBarVectorBararrowrightarrowssEqualGreaterFullEqualGreaterLessSlantEqualTildefrleftarrowmidotongLeftArrowRightArrowRightArrowleftarrowrightarrowrightarrowpfwerLeftArrowRightArrowscrhtroktMapcyediumSpacellintrffrinusPlusopfscruNJcyacutecaronedilyegativeMediumSpaceThickSpacenSpaceVeryThinSpacestedGreaterGreaterLessLesswLinefroBreaknBreakingSpacepftCongruentupCapDoubleVerticalBarElementqualTildexistsGreaterEqualFullEqualGreaterLessSlantEqualTildeHumpDownHumpEqualLeftTriangleBarEqualssEqualGreaterLessSlantEqualTildeNestedGreaterGreaterLessLessPrecedesEqualSlantEqualReverseElementightTriangleBarEqualSquareSubsetEqualpersetEqualubsetEqualcceedsEqualSlantEqualTildepersetEqualTildeEqualFullEqualTildeVerticalBarscrtildeuOEligacutecircydblacfrgravemacregaicronopfpenCurlyDoubleQuoteQuoterscrlashtildemesumlverBarraceketParenthesisPartialDcyfrhiilusMinusoincareplanepfrecedesEqualSlantEqualTildeimeoductportionalscriQUOTfropfscrRBarrEGacutengrrtlcaronedilyeverseElementquilibriumUpEquilibriumfrhoightAngleBracketrrowBarLeftArrowCeilingDoubleBracketwnTeeVectorVectorBarFloorTeeArrowVectorriangleBarEqualUpDownVectorTeeVectorVectorBarVectorBararrowopfundImpliesrightarrowscrhuleDelayedSHCHcycyOFTcyacutecaronedilircyfrhortDownArrowLeftArrowRightArrowUpArrowigmamallCircleopfqrtuareIntersectionSubsetEqualpersetEqualUnionscrtarubsetEqualcceedsEqualSlantEqualTildehThatmpersetEqualsetTHORNRADESHcycyabucaronedilyfrhereforetaickSpacenSpaceildeEqualFullEqualTildeopfripleDotscrtrokUacuterrocirbrcyevecircydblacfrgravemacrnderBarraceketParenthesisionPlusogonpfpArrowBarDownArrowDownArrowEquilibriumTeeArrowarrowdownarrowperLeftArrowRightArrowsilonringscrtildeumlVDashbarcydashleerbarticalBarLineSeparatorTildeyThinSpacefropfscrvdashWcircedgefropfscrXfriopfscrYAcyIcyUcyacutecircyfropfscrumlZHcyacutecaronydoteroWidthSpacetafropfscraacutebrevecEdircuteyeligfrgravelefsymphphamacrlgpndanddslopevgelemsdaabcdefghrtvbdsphtzarrogonpfpEacireidosproxeqringscrtympeqtildeumlwconintintbNotackcongepsilonprimesimeqrveewedgebrktbrkcongydquoecausemptyvpsirnoutahweenfrigcapircupodotplustimessqcuptartriangledownupuplusveewedgekarowlacklozengesquaretriangledownleftrightnkk12434ocknequivotopfttomwtiexDLRlrHDUduULRlrVHLRhlrboxdLRlrhDUduminusplustimesuLRlrvHLRhlrprimerevevbarscremiimeolbhsubulletmpEeqcacutepandbrcupcapupdotsretoncapsronedilircupssmdotedilmptyvnterdotfrhcyeckmarkiirEceqlearrowleftrightdRSastcircdashefnintmidscirlubsuitoloneqmmatpfnlementxesngdotintpfrodysrrarrossscrubepetdotudarrlreprsclarrppbrcapcapupdotorsrarrmlyeqprecsuccveewedgerenvearrowleftrightveewedwconintintylctydArrHaraggerlethrrshvbkarowlaccaronydaggerrrotseqegltamptyvfishtrharlriamondsuitsegammasinvideontimesonxjcylcornropollarpfteqdotminusplussquareublebarwedgewnarrowdownarrowsharpoonleftrightrbkarowcornropscryoltroktdotrifuarrharwanglezcyigrarreDDototacutestercaronircolonydotefDotrgravesdotlinterslsdotmacrptysetvsp134ngspogonpfparsllussilonvqcircolonsimlantgtrlessualsestivDDvparslrDotarrscrdotimtahumlroxclistpectationonentialefallingdotseqcyemalefiligligligriligjliglatligtnsnofopfrallkvpartintrac123456823534584556878slownscrgElacutemmadpbrevecircydotelqqslantsccdotollesfrggimeljcylEajnEapproxeqqsimopfravescrimeltccirdotlParquestrapproxrrdoteqlessqlesslesssimvertneqqnEhArrairsplfmiltrdcyrcirwbarcirceartsuitlliprconfrksearowwarowoarrmthtokleftarrowrightarrowpfrbarscrlashtrokybullpheniacutecircyecyxclffrgraveiiintntnfinotajligmacrgelinepartthofpedncarefintieodottcalegersrcallarhkprodocygonpftaprodquestscrinEdotsvvtildeukcymljcircyfrmathopfscrercyukcykappavcedilyfrgreenhcyjcyopfscrlAarrrrtailBarrEgHaracuteemptyvgranmbdangdlepquorrbfsfshklpplsimtltailesbarrbrkracekkeslducaronedililubydcaquorrdharusharsheftarrowtailharpoondownupleftarrowsrightarrowsharpoonssquigarrowthreetimesgqqslantsccdotorgessapproxdoteqgtrqgtrgtrsimfishtloorrgEhardulblkjcylarrcornerhardtrimidotoustachenEapproxeqqsimoangrrbrkngleftarrowrightarrowmapstorightarrowoparrowleftrightparflustimeswastbarzengefparltrarrcornerhardmtrisaquocrhimegqbuortroktccirdothreeimeslarrquestrPariefurdsharuharvertneqqnEmDDotacrletesepstodownleftuprkercommaydasheasuredanglefrhoicrodastcirdotnusbdulcpdrnplusodelspfpscrtposultimapmapnGgtvLeftarrowrightarrowltvRightarrowVDashdashablacutengpEidosproxturalsbspumpecapronedilongdotupydasheArrarhkrowdotquivsearimxistsfrgEeqqslantssimtrhArrarrparisdvjcylArrEarrdreftarrowrightarrowqqslantsssimtriemidopftinEdotvabcnivabcparallelsltolintrcueeceqrArrarrcwightarrowtriesccueerhortmidparallelimeqmidparqsubepeubEeseteqqcceqpEeseteqqtglildelgrianglelefteqrightequmerospvDashHarrapdashgetinfinlArretrierArrtriesimwArrarhkrownearoSacutestcircydashblacivotsoldeligfcirrgonravethbarmintlarrcirrossinetmacregaicrondnusopfparerplusrarrderoffmigoforslopevscrlasholtildemesasumlvbarparallelsimltcyercntiodmilptenkfrhivmmatoneitchforkvlanckhkvusacirbcirdouemnsimtwomointintpfundrEapcueecapproxcurlyeqeqnapproxeqqsimsimimesnEapsimodfalarlinesurfptosimurelscriuncspqfrintopfprimescruaternionsintesteqotrAarrrrtailBarrHaraceutedicemptyvngdelequorrapbfscfshklpplsimtlwtailionalsbarrbrkracekkeslducaronedililubydcaldharquorshealinepartsctgfishtloorrhardulovightarrowtailharpoondownupleftarrowsharpoonsrightarrowssquigarrowthreetimesngsingdotseqlarrharmmoustachenmidoangrrbrkparflustimespargtpolintrarrsaquocrhqbuorthreeimesriefltriuluharxsacutebquocEaproncueedilircnEapsimpolintsimydotbeeArrarhkrowctmiswartminusnxtfrownharpchcyyortmidparallelyigmafvmdoteqgElEneplusrarrlarrmallsetminusshpeparslidletesoftcylbarpfpadesuitrqcapsupssubeseteqpesetequareffrarrscretmnmiletarftarfraightepsilonphinsubEdotedotmultnEeplusrarrseteqqneqqimubpccapproxcurlyeqeqnapproxeqqsimsimmngp123EdotsubedothsolublarrmultnEeplusseteqqneqqimubpwArrarhkrownwarzligtargetubrkcaronedilydotelrecfrhere4foretasymvickapproxsimnspkapsimornildemesbardntoeapbotcirforksaprimeradeiangledownlefteqqrighteqdoteminusplussbtimepeziumscryhcytrokwixtoheadleftarrowrightarrowuArrHaracuterrbrcyevecircydarrblacharfishtrgraveharlrblklcornerroptrimacrlogonpfparrowdownarrowharpoonleftrightlussihlonuparrowsrcornerropingtriscrtdotilderifuarrmlwanglevArrBarvDashangrtrepsilonkappanothingphiiroptorhosigmaubsetneqqpsetneqqthetariangleleftrightcydasheebareqlliprbartfrltrinsubpopfproprtriscrubnEepnEezigzagwcircedbargeqierpfropfpreathscrxcapircupdtrifrhArrarrilArrarrmapnisodotpflustimerArrarrscrqcupuplustriveewedgeyacuteycircyenfricyopfscrucymlzacutecaronydoteetrftafrhcyigrarropfscrwjnjC(D%D($(D'%$$ED($'$'$%$'%E$/D'$F%'D(D&#,%%&&$%$)%+%%$E$F$'$&$(#'D&$(%$&4%($(E'%&%($&$)%*$%$%$+)()')($:&5-($'($%*&&&/%%&)%@$'$F$%&&#%%)$&$&$&$(%%%&$(%$$%&%$E$2.&0,.(.(&'%.$F%$&&&(%6)&+*),---&*/1---)-.&)*+,).%*,&,*'('2+,+)1&'1,)2&'&*('($F%'#&D%D($(E&%$$&$ED($)$'%1(2$'%E$)$'((&+$&%%$%D&$(%-#&$E$3)2$F%'%+$&#'D$$'($$($(%&%$$&$E$$$F$./'*,***'*-*($F$$#)$'%$$'$%$.$&%/$&%'$.'(#'$'$&D(D'%$$&$%D($$%&&*%($%&('+%/,($'%E%%$&$($'E%#(%$$E$F$F%'$'#'$&$'$(%$$E$F$F#'D$$(%'%%%+%%$(%'%$$2(',&,-'*'0).+)1&'('-,)'&*(*)(*/&/('/),))/&')-&'('-%1','*'''-'($E$$%+$($/+-'-',+-'-%E%/(-$&%$%'$$#&$%$-%*$E$+$F$&$$#'$($(%'%$$5+-.)+0%5)+%($E$)%1%%%$&,'(&4&*''+H'(&*-(-L-J-'-M-(&O*H&/2F2((%*(***G*M*(&W,K&+.H.-&1'/3F3(&O2(.I4('H,(().H.-.H(I.(&(+(+,+(&.$FD($$#(D(D'%$$($ED($'%&%($F$6,($$$FE'D(&&D&$)('+&'.#+$%$E$%$$$+$/%%$$%)+(+-+(%&%(&*-%$F%$C'$E$&$F#(D%$(%%%%'%$(%'%$$$%/+-*0$%$%$3)'-&-,(*(0*.,)2&(((&+(+))*0&0((/*,*)0&().&(($&%-$-$&%$$-#)%%$($($$%'%'%&%$$E$0(,(-(*$'$-$F$&%')/))/(+)1()($F$&$%&&)(%)+(+-+(&(%$%$&(+(&&C($'$'%%$%%$$(%'%$$E$+&%%K&)$'(((,(($F$+$F%'C)%%''$'&&D'%$$($ED($'$*)',&(.%&('$'%E$)*&*,%,%.%&((%(%,%/(-%%'&$'$F$(D&#($&$%$'($$%%'&$'*+'+,+(&-$E$F$F$(#($'$E$F$F#F$$$F$F#'$&$&D($'%$$E$F$F$&#'$($(%$$&$0%%$%$&$FC)$($$%D%$E&E&%$D'$$%DD($)&%%&$'&%E$$%&&&$&(&$%$&$&%&&)%*$*$*$*$*$*$*$&%(%*$&&'$&'$'%E$$%$%'%$%%%%%')%D'$F%$%&(%D(D&$*%&#'$*'*'('&*%%'&&)%$&''$'%$$'$()$%(%&%'%%&$&'$E$('&'%&''''(&('&&/.%&(&&&($($.()(+0'0'0(&%%&'$&%%&$E&G%%$F%$&&%'%&'$'$'$&$'$'$'$'$&%'$'$'$&$'$'$'$'$'$'$&&&%'$'$'$&$'$'$'$'$&(&'&(&%'$'$'$&$'$'$'$'$'$'$$($'E'$F%&%%'$%%'$''$&'%%%'$'$($#)%$&&&(&&'%&&&D%&&%$'&&E'%&%&(%$&D'%(E%'($E$&%&('%$$%&$&$'%'..()%*$*&*'*'&$&(&&&'$'(&$'($)$%&($&$'%'))&%%'&&&%E&&F$'%$'%&$F%%'$&$'$$'$))$%&&%%')$%$&(&&'%&&&%&D%')$&+*'(&((F&&.-(%&%&$*%&$(#'$&$(%'%%%%'$$)%&$(%$$$%(&%%(D%%&%($(%D$''$$&'&*''$%$%(%&%$F&)*&&$&$(&&$(%E%$&%(&&(&'&)%/%*'-'..($*%'&&$F&$%%%'$'%%'$$'%&$)$&%)#(%%D(%'$(%%G$%'%$$&$$$'%D$$E'%$&&$$%)%$%$&&$'%&(&($%%'%($$%%%$'%E$&'%%&%%'&'$$(&'%&&**'%'&&&%(%%)$'%&$&%&%%$%E$D&%%$&%&%,&,#0$%$($(%&&&%D$'$G$&%&%&$&$F%'&$'$$*D(($H$($($($'%($G%($($'%'%($'%&%%&$F#%%$$(%&($%$$($'%$$&$$%$%$&$&(%$&%&&)$*$&D'%$E$$%$$'$&$$%$%$%$$%%%''%$&$'$%&$F$'$&%%'$'$D$%%&%%&%'%(%*'%&&&)((&'&&$K%E#'$(%%%'%'&$'&'$$&$'$()&%'%'$E$*&($'%'%.'-%E%'$F%'%'$(%'C)$$E&%$$&E&$%%DD($$%'&%%'%&$'$'&%''''&%%%%&$$%'%&(&%'%$&&&(''&(&'$&%&%E%%$'D($F%%'$'&'$($'$$$%'$'E%#(%$$E$'$F$F%'$'#(($$(%$$E$($&$&$F$F#(%%%'$'$$%$$&$(%)%'%'%%'$'%%$E&%%'$(%'%'%'%'%'&'%%$&&&$'D$'%&%'($&%'&)$$(%'&%%%%$$&%&($%(&(%%$$%*,''..%'-'-1$,+,-'-%$%$&$&(%$&%&&)$*$&D'%&*'&'()''&'&$(%'%D$$%$$''$($%&$&$$%&%)%'%&$(%')'$%%%''%$&$'$%&$'&%%&%.+-')'-%.,(%&&D&&%(%'&&%$&'&$$&'%$'%)%&($%$%&$(%E%$%%'$'$%%&%($%'D$%%&%%&%'%'%'%(%'&$'$'$$*&'$K%E#(D&%%&$'&%$&&)')')%%'$(%$$'$/$E$%D'%$&&&&F&%&($($)$$&%%$($(%E$$$F%'$$%)%&#F%D&D$,(-%D%D&D$-$(%'$'%'%E%$&D&E&%&'%&(%*$D&%F(D$&&&%'%&(F%%%$$'$$%&%''$(%%F%'%'&E%')$$E$E%$&$'D'H&D%&%$&$$'%&%&$$%$&$%$$&$'%D%&%%%$&*(-&$'D'H&D'$%&%$&%($$&$FE$&%(D(F(%)$)$&%(%)$)$$&'('E'D%(%$&&&D'$(E$'%&(D(D%,%&($$%&&&D&D%*)+%%'$($%&%&%((%%%'D'$'F*%,D&%(E&$'D'$'F*%,D$&E'%%%.0%,(1%$$%$&&&%$(%'%E%'%E&D%(%'&D&D'F%'&G%F$'%''$(%%'#%D(%%$&G$%$$'%'%%%%%'$'$'%D$&E'%$$'%$$&$'%&&'%&%$$'%&%(&$&&$F$&%&%&$$%&%$&%(%F$F$%'%%%(%$$&E'%%D(&&)%D&$'#&F$''&&'$&$$%$(&&&&&$&'$E$%&$%'%&$$%*%$$()$'%%%'''$'&'%($'$G%'&'&$$$*%EE&$$%$%%%&%$&$')'*'%'*(&(&'&%&($%%&%&&%%&(''''&$'%%&%'$F%$$(#F$&$F$($F$-'&%&(%E%#(%%%'$'$&$F&&%&%)%%'$'$'%E&%%'%'$(%'$'%'%'%'%'&'%'$%'&%('$'%&%'($&%'&)$$(%'&%%%%$$&%(%&($%%$&'&'''$%%E$$(%'%D$''$($%$&$$,-'(./%(-,+(.(-(-%%%-$'%&%$$()'$'$'&%%&%&&D&&%($&'%%)$'$(%E%$%%&%($$(%'%%'$'$''$)$$#)$'$$%$%%&&%&%$&&%&%%&%&&%)%&%$$&'$'$$'%''$(%E%%%%'%)'$%%$E&&$'%'&$%)(+E$$'($($%$&&&$'$&$'$&$'$&%&'&'$'$/&&%)%%&%%$&$'D$(%$&$'%%E$()&&$$'(D&%(D%&($(&+%'$($(&+%%$&&($&$$'$F%'%'%'$&'$%0+&&%$%&$&&&$'&&'&%'$&'&'&&)%+$)&,$'%'%($%%')'*'%'*(&(&'&%$%%%$F$F$F$&$&&'&&$'&&'(%&'&'&%'$&'&&)%+$)&,$'%'%($$'%''$(%%'D'#)%$$&$(%'%$$&$($E$(('&%(&($%,(&&&%&&&E&$'E&($)%($%%$&%$&&&&&D'&%%$($'%)+'+'/%+$+(0%&&&$&(&'&%&'%)$F&$%&%'$'%1*-#'$&D(%%$'&&D'%$$'%'%&$(%DD($''$%&$()%&&%&$'E$$'%E$)%,%.,(%&%%'$'&%+$()%&&%&%&$F$'%'%%'$$'E%$)#'$&'$$'$(%+&(&*&&'$'(&$'%&('K/D(J/D&('..($%$'$%&&&%%'%'&$$E$'$G'D$F$'$'$F%G(D&F(D$)#($(&%($%'$E$F$$$$%'$F#'%&%%$'$E$'%&$$$'%&$&$&$'%E&&%'$'%&$F%'$(%&$&$(C)&$$'%$D%$E$&$F$F$&E%#)$(%$$&$(%%$E$&$)$F$F$%%%0@0000H8H40H000047P00P@001000@0B0HP@:H9T8P000LB8d@800@I0<110000QQ8400P10030005940@410020000Q02000@0200000@P0101@8000440400000000808000000000@00000000P`0000000040400@0004<000000000008000030000000000P020T400020@0@00000000000000000000000000P0000000400400000400220080000100000000000000000P000000000000P000000@00402000000000@00000000000000000000040000000000000", 'Æ&ÁĂÂА𝔄ÀΑĀ⩓Ą𝔸⁡Å𝒜≔ÃÄ∖⫧⌆Б∵ℬΒ𝔅𝔹˘ℬ≎Ч©Ć⋒ⅅℭČÇĈ∰Ċ¸·ℭΧ⊙⊖⊕⊗∲”’∷⩴≡∯∮ℂ∐∳⨯𝒞⋓≍ⅅ⤑ЂЅЏ‡↡⫤ĎД∇Δ𝔇´˙˝`˜⋄ⅆ𝔻¨⃜≐∯¨⇓⇐⇔⫤⟸⟺⟹⇒⊨⇑⇕∥↓⤓⇵̑⥐⥞↽⥖⥟⇁⥗⊤↧⇓𝒟ĐŊÐÉĚÊЭĖ𝔈È∈Ē◻▫Ę𝔼Ε⩵≂⇌ℰ⩳ΗË∃ⅇФ𝔉◼▪𝔽∀ℱℱЃ>ΓϜĞĢĜГĠ𝔊⋙𝔾≥⋛≧⪢≷⩾≳𝒢≫Ъˇ^Ĥℌℋℍ─ℋĦ≎≏ЕĲЁÍÎИİℑÌℑĪⅈ⇒∬∫⋂⁣⁢Į𝕀ΙℐĨІÏĴЙ𝔍𝕁𝒥ЈЄХЌΚĶК𝔎𝕂𝒦Љ<ĹΛ⟪ℒ↞ĽĻЛ⟨←⇤⇆⌈⟦⥡⇃⥙⌊↔⥎⊣↤⥚⊲⧏⊴⥑⥠↿⥘↼⥒⇐⇔⋚≦≶⪡⩽≲𝔏⋘⇚Ŀ⟵⟷⟶⟸⟺⟹𝕃↙↘ℒ↰Ł≪⤅М ℳ𝔐∓𝕄ℳΜЊŃŇŅН​​​​≫≪\n𝔑⁠ ℕ⫬≢≭∦∉≠≂̸∄≯≱≧̸≫̸≹⩾̸≵≎̸≏̸⋪⧏̸⋬≮≰≸≪̸⩽̸≴⪢̸⪡̸⊀⪯̸⋠∌⋫⧐̸⋭⊏̸⋢⊐̸⋣⊂⃒⊈⊁⪰̸⋡≿̸⊃⃒⊉≁≄≇≉∤𝒩ÑΝŒÓÔОŐ𝔒ÒŌΩΟ𝕆“‘⩔𝒪ØÕ⨷Ö‾⏞⎴⏜∂П𝔓ΦΠ±ℌℙ⪻≺⪯≼≾″∏∷∝𝒫Ψ"𝔔ℚ𝒬⤐®Ŕ⟫↠⤖ŘŖРℜ∋⇋⥯ℜΡ⟩→⇥⇄⌉⟧⥝⇂⥕⌋⊢↦⥛⊳⧐⊵⥏⥜↾⥔⇀⥓⇒ℝ⥰⇛ℛ↱⧴ЩШЬŚ⪼ŠŞŜС𝔖↓←→↑Σ∘𝕊√□⊓⊏⊑⊐⊒⊔𝒮⋆⋐⋐⊆≻⪰≽≿∋∑⋑⊃⊇⋑Þ™ЋЦ	ΤŤŢТ𝔗∴Θ   ∼≃≅≈𝕋⃛𝒯ŦÚ↟⥉ЎŬÛУŰ𝔘ÙŪ_⏟⎵⏝⋃⊎Ų𝕌↑⤒⇅↕⥮⊥↥⇑⇕↖↗ϒΥŮ𝒰ŨÜ⊫⫫В⊩⫦⋁‖‖∣|❘≀ 𝔙𝕍𝒱⊪Ŵ⋀𝔚𝕎𝒲𝔛Ξ𝕏𝒳ЯЇЮÝŶЫ𝔜𝕐𝒴ŸЖŹŽЗŻ​Ζℨℤ𝒵áă∾∾̳∿â´аæ⁡𝔞àℵℵαā⨿&∧⩕⩜⩘⩚∠⦤∠∡⦨⦩⦪⦫⦬⦭⦮⦯∟⊾⦝∢Å⍼ą𝕒≈⩰⩯≊≋\'≈≊å𝒶*≈≍ãä∳⨑⫭≌϶‵∽⋍⊽⌅⌅⎵⎶≌б„∵∵⦰϶ℬβℶ≬𝔟⋂◯⋃⨀⨁⨂⨆★▽△⨄⋁⋀⤍⧫▪▴▾◂▸␣▒░▓█=⃥≡⃥⌐𝕓⊥⊥⋈╗╔╖╓═╦╩╤╧╝╚╜╙║╬╣╠╫╢╟⧉╕╒┐┌─╥╨┬┴⊟⊞⊠╛╘┘└│╪╡╞┼┤├‵˘¦𝒷⁏∽⋍\\⧅⟈••≎⪮≏≏ć∩⩄⩉⩋⩇⩀∩︀⁁ˇ⩍čçĉ⩌⩐ċ¸⦲¢·𝔠ч✓✓χ○⧃ˆ≗↺↻®Ⓢ⊛⊚⊝≗⨐⫯⧂♣♣:≔≔,@∁∘∁ℂ≅⩭∮𝕔∐©℗↵✗𝒸⫏⫑⫐⫒⋯⤸⤵⋞⋟↶⤽∪⩈⩆⩊⊍⩅∪︀↷⤼⋞⋟⋎⋏¤↶↷⋎⋏∲∱⌭⇓⥥†ℸ↓‐⊣⤏˝ďдⅆ‡⇊⩷°δ⦱⥿𝔡⇃⇂⋄⋄♦♦¨ϝ⋲÷÷⋇⋇ђ⌞⌍$𝕕˙≐≑∸∔⊡⌆↓⇊⇃⇂⤐⌟⌌𝒹ѕ⧶đ⋱▿▾⇵⥯⦦џ⟿⩷≑é⩮ě≖ê≕эėⅇ≒𝔢⪚è⪖⪘⪙⏧ℓ⪕⪗ē∅∅∅   ŋ ę𝕖⋕⧣⩱εεϵ≖≕≂⪖⪕=≟≡⩸⧥≓⥱ℯ≐≂ηðë€!∃ℰⅇ≒ф♀ﬃﬀﬄ𝔣ﬁfj♭ﬂ▱ƒ𝕗∀⋔⫙⨍½⅓¼⅕⅙⅛⅔⅖¾⅗⅜⅘⅚⅝⅞⁄⌢𝒻≧⪌ǵγϝ⪆ğĝгġ≥⋛≥≧⩾⩾⪩⪀⪂⪄⋛︀⪔𝔤≫⋙ℷѓ≷⪒⪥⪤≩⪊⪊⪈⪈≩⋧𝕘`ℊ≳⪎⪐>⪧⩺⋗⦕⩼⪆⥸⋗⋛⪌≷≳≩︀≩︀⇔ ½ℋъ↔⥈↭ℏĥ♥♥…⊹𝔥⤥⤦⇿∻↩↪𝕙―𝒽ℏħ⁃‐í⁣îие¡⇔𝔦ìⅈ⨌∭⧜℩ĳīℑℐℑı⊷Ƶ∈℅∞⧝ı∫⊺ℤ⊺⨗⨼ёį𝕚ι⨼¿𝒾∈⋹⋵⋴⋳∈⁢ĩіïĵй𝔧ȷ𝕛𝒿јєκϰķк𝔨ĸхќ𝕜𝓀⇚⇐⤛⤎≦⪋⥢ĺ⦴ℒλ⟨⦑⟨⪅«←⇤⤟⤝↩↫⤹⥳↢⪫⤙⪭⪭︀⤌❲{[⦋⦏⦍ľļ⌈{л⤶“„⥧⥋↲≤←↢↽↼⇇↔⇆⇋↭⋋⋚≤≦⩽⩽⪨⩿⪁⪃⋚︀⪓⪅⋖⋚⪋≶≲⥼⌊𝔩≶⪑↽↼⥪▄љ≪⇇⌞⥫◺ŀ⎰⎰≨⪉⪉⪇⪇≨⋦⟬⇽⟦⟵⟷⟼⟶↫↬⦅𝕝⨭⨴∗_◊◊⧫(⦓⇆⌟⇋⥭‎⊿‹𝓁↰≲⪍⪏[‘‚ł<⪦⩹⋖⋋⋉⥶⩻⦖◃⊴◂⥊⥦≨︀≨︀∺¯♂✠✠↦↦↧↤↥▮⨩м—∡𝔪℧µ∣*⫰·−⊟∸⨪⫛…∓⊧𝕞∓𝓂∾μ⊸⊸⋙̸≫⃒≫̸⇍⇎⋘̸≪⃒≪̸⇏⊯⊮∇ń∠⃒≉⩰̸≋̸ŉ≉♮♮ℕ ≎̸≏̸⩃ňņ≇⩭̸⩂н–≠⇗⤤↗↗≐̸≢⤨≂̸∄∄𝔫≧̸≱≱≧̸⩾̸⩾̸≵≯≯⇎↮⫲∋⋼⋺∋њ⇍≦̸↚‥≰↚↮≰≦̸⩽̸⩽̸≮≴≮⋪⋬∤𝕟¬∉⋹̸⋵̸∉⋷⋶∌∌⋾⋽∦∦⫽⃥∂̸⨔⊀⋠⪯̸⊀⪯̸⇏↛⤳̸↝̸↛⋫⋭⊁⋡⪰̸𝓃∤∦≁≄≄∤∦⋢⋣⊄⫅̸⊈⊂⃒⊈⫅̸⊁⪰̸⊅⫆̸⊉⊃⃒⊉⫆̸≹ñ≸⋪⋬⋫⋭ν#№ ⊭⤄≍⃒⊬≥⃒>⃒⧞⤂≤⃒<⃒⊴⃒⤃⊵⃒∼⃒⇖⤣↖↖⤧Ⓢó⊛⊚ôо⊝ő⨸⊙⦼œ⦿𝔬˛ò⧁⦵Ω∮↺⦾⦻‾⧀ōωο⦶⊖𝕠⦷⦹⊕∨↻⩝ℴℴªº⊶⩖⩗⩛ℴø⊘õ⊗⨶ö⌽∥¶∥⫳⫽∂п%.‰⊥‱𝔭φϕℳ☎π⋔ϖℏℎℏ+⨣⊞⨢∔⨥⩲±⨦⨧±⨕𝕡£≺⪳⪷≼⪯≺⪷≼⪯⪹⪵⋨≾′ℙ⪵⪹⋨∏⌮⌒⌓∝∝≾⊰𝓅ψ 𝔮⨌𝕢⁗𝓆ℍ⨖?≟"⇛⇒⤜⤏⥤∽̱ŕ√⦳⟩⦒⦥⟩»→⥵⇥⤠⤳⤞↪↬⥅⥴↣↝⤚∶ℚ⤍❳}]⦌⦎⦐řŗ⌉}р⤷⥩””↳ℜℛℜℝ▭®⥽⌋𝔯⇁⇀⥬ρϱ→↣⇁⇀⇄⇌⇉↝⋌˚≓⇄⇌‏⎱⎱⫮⟭⇾⟧⦆𝕣⨮⨵)⦔⨒⇉›𝓇↱]’’⋌⋊▹⊵▸⧎⥨℞ś‚≻⪴⪸š≽⪰şŝ⪶⪺⋩⨓≿с⋅⊡⩦⇘⤥↘↘§;⤩∖∖✶𝔰⌢♯щш∣∥­σςς∼⩪≃≃⪞⪠⪝⪟≆⨤⥲←∖⨳⧤∣⌣⪪⪬⪬︀ь/⧄⌿𝕤♠♠∥⊓⊓︀⊔⊔︀⊏⊑⊏⊑⊐⊒⊐⊒□□▪▪→𝓈∖⌣⋆☆★ϵϕ¯⊂⫅⪽⊆⫃⫁⫋⊊⪿⥹⊂⊆⫅⊊⫋⫇⫕⫓≻⪸≽⪰⪺⪶⋩≿∑♪⊃¹²³⫆⪾⫘⊇⫄⟉⫗⥻⫂⫌⊋⫀⊃⊇⫆⊋⫌⫈⫔⫖⇙⤦↙↙⤪ß⌖τ⎴ťţт⃛⌕𝔱∴∴θϑϑ≈∼ ≈∼þ˜×⊠⨱⨰∭⤨⊤⌶⫱𝕥⫚⤩‴™▵▿◃⊴≜▹⊵◬≜⨺⨹⧍⨻⏢𝓉цћŧ≬↞↠⇑⥣ú↑ўŭûу⇅ű⥮⥾𝔲ù↿↾▀⌜⌜⌏◸ū¨ų𝕦↑↕↿↾⊎υϒυ⇈⌝⌝⌎ů◹𝓊⋰ũ▵▴⇈ü⦧⇕⫨⫩⊨⦜ϵϰ∅ϕϖ∝↕ϱς⊊︀⫋︀⊋︀⫌︀ϑ⊲⊳в⊢∨⊻≚⋮||𝔳⊲⊂⃒⊃⃒𝕧∝⊳𝓋⫋︀⊊︀⫌︀⊋︀⦚ŵ⩟∧≙℘𝔴𝕨℘≀≀𝓌⋂◯⋃▽𝔵⟺⟷ξ⟸⟵⟼⋻⨀𝕩⨁⨂⟹⟶𝓍⨆⨄△⋁⋀ýяŷы¥𝔶ї𝕪𝓎юÿźžзżℨζ𝔷ж⇝𝕫𝓏‍‌'];

  // node_modules/entities/dist/internal/decode-data-format.js
  var META_BIAS = 35;
  var HEADER_BIAS = 48;
  var HEADER_LENGTH = 6;
  var CHOICE_BITS_PER_CHAR = 6;
  var BUCKET_HASH_1 = 2654435761;
  var BUCKET_HASH_2 = 2246822507;
  var PAIR_TABLE_SIZE = 1024;
  var CHAR_REMAP = (() => {
    const remap = new Uint8Array(128);
    for (let code = 48; code <= 57; code++)
      remap[code] = code - 47;
    for (let code = 65; code <= 90; code++)
      remap[code] = code - 54;
    for (let code = 97; code <= 122; code++)
      remap[code] = code - 60;
    return remap;
  })();
  function exactKey(text, nameStart, length) {
    return text.charCodeAt(nameStart) << 25 | text.charCodeAt(nameStart + 1) << 18 | text.charCodeAt(nameStart + length - 2) << 11 | CHAR_REMAP[text.charCodeAt(nameStart + length - 1)] << 5 | length;
  }
  function pairIndex(c0, c12) {
    return (c0 * 3 << 3 ^ c12) & PAIR_TABLE_SIZE - 1;
  }
  function bucketOne(key, buckets) {
    return (Math.imul(key, BUCKET_HASH_1) >>> 16) * buckets >>> 16;
  }
  function bucketTwo(key, buckets) {
    return (Math.imul(key, BUCKET_HASH_2) >>> 16) * buckets >>> 16;
  }
  function initDecodeData(packed) {
    const [data, values] = packed;
    const nameCount = data.charCodeAt(0) - HEADER_BIAS << 6 | data.charCodeAt(1) - HEADER_BIAS;
    const suffixesLength = data.charCodeAt(2) - HEADER_BIAS << 6 | data.charCodeAt(3) - HEADER_BIAS;
    const buckets = data.charCodeAt(4) - HEADER_BIAS << 6 | data.charCodeAt(5) - HEADER_BIAS;
    const metaStart = HEADER_LENGTH + suffixesLength;
    const choicesStart = metaStart + 2 * nameCount;
    const slotCount = 2 * buckets;
    const keys = new Int32Array(slotCount);
    const slotMidOff = new Uint16Array(slotCount);
    const slotValue = new Uint16Array(slotCount);
    const lengthBits = new Uint32Array(PAIR_TABLE_SIZE);
    const middleOffsets = /* @__PURE__ */ new Map();
    const middles = [];
    let name = "";
    let suffixOffset = HEADER_LENGTH;
    let valueOffset = 0;
    for (let index = 0; index < nameCount; index++) {
      const meta0 = data.charCodeAt(metaStart + 2 * index) - META_BIAS;
      const meta1 = data.charCodeAt(metaStart + 2 * index + 1) - META_BIAS;
      const prefixLength = meta0 & 31;
      const length = prefixLength + (meta1 & 31);
      const valueLength = (meta1 >> 5) + 1;
      name = name.slice(0, prefixLength) + data.slice(suffixOffset, suffixOffset + length - prefixLength);
      suffixOffset += length - prefixLength;
      const key = exactKey(name, 0, length);
      const choice = data.charCodeAt(choicesStart + Math.floor(index / CHOICE_BITS_PER_CHAR)) - HEADER_BIAS & 1 << index % CHOICE_BITS_PER_CHAR;
      let slot = 2 * (choice === 0 ? bucketOne : bucketTwo)(key, buckets);
      if (keys[slot] !== 0)
        slot += 1;
      keys[slot] = key;
      if (length > 4) {
        const middle = name.slice(2, length - 2);
        const existing = middleOffsets.get(middle);
        if (existing === void 0) {
          middleOffsets.set(middle, middles.length);
          slotMidOff[slot] = middles.length;
          for (let middleIndex = 0; middleIndex < middle.length; middleIndex += 2) {
            middles.push(middle.charCodeAt(middleIndex) | middle.charCodeAt(middleIndex + 1) << 16);
          }
        } else {
          slotMidOff[slot] = existing;
        }
      }
      const pair = pairIndex(name.charCodeAt(0), name.charCodeAt(1));
      lengthBits[pair] |= length <= 16 ? 1 << length - 2 : 32768;
      if ((meta0 & 32) !== 0) {
        lengthBits[pair] |= 1 << length - 2 + 16;
      }
      slotValue[slot] = valueOffset << 2 | valueLength - 1 | (meta0 & 32) >> 4;
      valueOffset += valueLength;
    }
    return {
      keys,
      buckets,
      slotMidOff,
      slotValue,
      values,
      lengthBits,
      middles: new Uint32Array(middles)
    };
  }

  // node_modules/entities/dist/decode.js
  var CHAR_AMP = 38;
  var CHAR_NUM = 35;
  var CHAR_SEMI = 59;
  var CHAR_EQUALS = 61;
  var CHAR_ZERO = 48;
  var CHAR_LOWER_A = 97;
  var CHAR_LOWER_X = 120;
  var CHAR_UPPER_A = 65;
  var TO_LOWER_BIT = 32;
  function isNumber(code) {
    return code - CHAR_ZERO >>> 0 <= 9;
  }
  function isAlphaNumeric(code) {
    return isNumber(code) || (code | TO_LOWER_BIT) - CHAR_LOWER_A >>> 0 <= 25;
  }
  function isEntityInAttributeInvalidEnd(code) {
    return code === CHAR_EQUALS || isAlphaNumeric(code);
  }
  var DecodingMode;
  (function(DecodingMode2) {
    DecodingMode2[DecodingMode2["Legacy"] = 0] = "Legacy";
    DecodingMode2[DecodingMode2["Strict"] = 1] = "Strict";
    DecodingMode2[DecodingMode2["Attribute"] = 2] = "Attribute";
  })(DecodingMode || (DecodingMode = {}));
  var htmlDecode = /* @__PURE__ */ initDecodeData(htmlDecodeData);
  var htmlKeys = /* @__PURE__ */ (() => htmlDecode.keys)();
  var htmlBuckets = /* @__PURE__ */ (() => htmlDecode.buckets)();
  var htmlSlotMidOff = /* @__PURE__ */ (() => htmlDecode.slotMidOff)();
  var htmlLengthBits = /* @__PURE__ */ (() => htmlDecode.lengthBits)();
  var htmlMiddles = /* @__PURE__ */ (() => htmlDecode.middles)();
  var htmlSlotValue = /* @__PURE__ */ (() => htmlDecode.slotValue)();
  var htmlValues = /* @__PURE__ */ (() => htmlDecode.values)();
  function emitHtmlValue(packed) {
    const off = packed >> 2;
    return (packed & 1) === 0 ? htmlValues.charAt(off) : htmlValues.slice(off, off + (packed & 1) + 1);
  }
  function findSlotHtml(text, start, length) {
    const c0 = text.charCodeAt(start);
    const c12 = text.charCodeAt(start + 1);
    const c2 = text.charCodeAt(start + length - 2);
    const c3 = text.charCodeAt(start + length - 1);
    if ((c0 | c12 | c2 | c3) > 127)
      return -1;
    const key = c0 << 25 | c12 << 18 | c2 << 11 | CHAR_REMAP[c3] << 5 | length;
    let slot = 2 * ((Math.imul(key, BUCKET_HASH_1) >>> 16) * htmlBuckets >>> 16);
    for (let attempt = 0; ; attempt++) {
      if (htmlKeys[slot] === key && (length <= 4 || isMidMatchHtml(slot, text, start, length))) {
        return slot;
      }
      if (htmlKeys[slot + 1] === key && (length <= 4 || isMidMatchHtml(slot + 1, text, start, length))) {
        return slot + 1;
      }
      if (attempt === 1)
        return -1;
      slot = 2 * ((Math.imul(key, BUCKET_HASH_2) >>> 16) * htmlBuckets >>> 16);
    }
  }
  function isMidMatchHtml(slot, text, start, length) {
    let wordIndex = htmlSlotMidOff[slot];
    let index = start + 2;
    const end = start + length - 2;
    while (index + 1 < end) {
      if ((text.charCodeAt(index) | text.charCodeAt(index + 1) << 16) !== htmlMiddles[wordIndex++])
        return false;
      index += 2;
    }
    return index === end || text.charCodeAt(index) === (htmlMiddles[wordIndex] & 65535);
  }
  var NUMERIC_CONSUMED_SHIFT = 21;
  var NUMERIC_CODE_POINT_MASK = 2097151;
  var NUMERIC_CONSUMED_OVERFLOW = 2047;
  var longNumericConsumed = 0;
  function unpackConsumed(packed) {
    const consumed = packed >>> NUMERIC_CONSUMED_SHIFT;
    return consumed === NUMERIC_CONSUMED_OVERFLOW ? longNumericConsumed : consumed;
  }
  var numericDigits = /* @__PURE__ */ (() => {
    const digits = new Uint8Array(128).fill(255);
    for (let digit = 0; digit < 10; digit++) {
      digits[CHAR_ZERO + digit] = digit;
    }
    for (let digit = 0; digit < 6; digit++) {
      digits[CHAR_UPPER_A + digit] = digit + 10;
      digits[CHAR_LOWER_A + digit] = digit + 10;
    }
    return digits;
  })();
  function parseNumericEntity(input, offset, isStrict) {
    const inputLength = input.length;
    let index = offset;
    let codePoint = 0;
    let digitsStart;
    if ((input.charCodeAt(index) | TO_LOWER_BIT) === CHAR_LOWER_X) {
      index += 1;
      digitsStart = index;
      while (index < inputLength) {
        const char = input.charCodeAt(index);
        if (char >= 128)
          break;
        const digit = numericDigits[char];
        if (digit <= 15) {
          codePoint = codePoint * 16 + digit;
          index++;
        } else {
          break;
        }
      }
    } else {
      digitsStart = index;
      while (index < inputLength) {
        const char = input.charCodeAt(index);
        if (char >= 128)
          break;
        const digit = numericDigits[char];
        if (digit <= 9) {
          codePoint = codePoint * 10 + digit;
          index++;
        } else {
          break;
        }
      }
    }
    if (index === digitsStart)
      return 0;
    if (codePoint > 1114111)
      codePoint = 1114112;
    let consumed = index - offset + 2;
    if (index < inputLength && input.charCodeAt(index) === CHAR_SEMI) {
      consumed += 1;
    } else if (isStrict) {
      return 0;
    }
    if (consumed >= NUMERIC_CONSUMED_OVERFLOW) {
      longNumericConsumed = consumed;
      consumed = NUMERIC_CONSUMED_OVERFLOW;
    }
    return consumed << NUMERIC_CONSUMED_SHIFT | codePoint;
  }
  function findLegacySlot(input, start, maxLength) {
    let legacy = htmlLengthBits[pairIndex(input.charCodeAt(start), input.charCodeAt(start + 1))] >>> 16 & 31;
    while (legacy !== 0) {
      const top = 31 - Math.clz32(legacy);
      legacy ^= 1 << top;
      if (top + 2 > maxLength)
        continue;
      const slot = findSlotHtml(input, start, top + 2);
      if (slot >= 0 && (htmlSlotValue[slot] & 2) !== 0) {
        return slot << 3 | top + 2;
      }
    }
    return -1;
  }
  function findLongClassMatch(input, start, mode) {
    const length = input.slice(start, start + 32).indexOf(";");
    if (length - 2 >>> 0 <= 29) {
      const slot = findSlotHtml(input, start, length);
      if (slot >= 0)
        return slot << 6 | length + 1;
    }
    if (mode !== DecodingMode.Strict) {
      const packed = findLegacySlot(input, start, Math.min(31, input.length - start));
      if (packed >= 0) {
        const length2 = packed & 7;
        if (mode !== DecodingMode.Attribute || start + length2 >= input.length || !isEntityInAttributeInvalidEnd(input.charCodeAt(start + length2)))
          return packed >> 3 << 6 | length2;
      }
    }
    return -1;
  }
  function nextOffset(input, last) {
    if (last >= input.length)
      return -1;
    return input.charCodeAt(last) === CHAR_AMP ? last : input.indexOf("&", last);
  }
  function decodeHtmlText(input, mode) {
    const isLegacyAllowed = mode !== DecodingMode.Strict;
    let offset = input.indexOf("&");
    if (offset < 0)
      return input;
    const inputLength = input.length;
    let result = "";
    let last = 0;
    do {
      const start = offset + 1;
      if (start + 1 >= inputLength)
        break;
      const c0 = input.charCodeAt(start);
      if (c0 === CHAR_AMP) {
        offset = start;
        continue;
      }
      if (c0 === CHAR_NUM) {
        const packed = parseNumericEntity(input, start + 1, !isLegacyAllowed);
        const consumed = unpackConsumed(packed);
        if (consumed === 0) {
          offset = input.indexOf("&", start);
        } else {
          if (last !== offset) {
            result += input.slice(last, offset);
          }
          result += codePointToString(packed & NUMERIC_CODE_POINT_MASK);
          last = offset + consumed;
          offset = nextOffset(input, last);
        }
        continue;
      }
      const bits = htmlLengthBits[pairIndex(c0, input.charCodeAt(start + 1))];
      if ((bits & 32768) !== 0) {
        const packed = findLongClassMatch(input, start, mode);
        if (packed >= 0) {
          if (last !== offset)
            result += input.slice(last, offset);
          result += emitHtmlValue(htmlSlotValue[packed >> 6]);
          last = start + (packed & 63);
          offset = nextOffset(input, last);
        } else {
          offset = input.indexOf("&", start);
        }
        continue;
      }
      let probed = bits & 32767;
      let matched = -1;
      while (probed !== 0) {
        const low = probed & -probed;
        probed ^= low;
        const length = 33 - Math.clz32(low);
        const end = start + length;
        if (end > inputLength)
          break;
        const isTerminated = end < inputLength && input.charCodeAt(end) === CHAR_SEMI;
        if (!(isTerminated || isLegacyAllowed && (bits >>> length + 14 & 1) !== 0))
          continue;
        const slot = findSlotHtml(input, start, length);
        if (slot < 0)
          continue;
        if (isTerminated) {
          matched = slot << 6 | 32 | length + 1;
          break;
        }
        if ((htmlSlotValue[slot] & 2) !== 0) {
          matched = slot << 6 | length;
        }
      }
      if (matched >= 0) {
        const length = matched & 31;
        if ((matched & 32) !== 0 || mode !== DecodingMode.Attribute || start + length >= inputLength || !isEntityInAttributeInvalidEnd(input.charCodeAt(start + length))) {
          if (last !== offset)
            result += input.slice(last, offset);
          result += emitHtmlValue(htmlSlotValue[matched >> 6]);
          last = start + length;
          offset = nextOffset(input, last);
          continue;
        }
      }
      offset = input.indexOf("&", start + 1);
    } while (offset >= 0);
    return result + input.slice(last);
  }
  function decodeHTMLStrict(htmlString) {
    return decodeHtmlText(htmlString, DecodingMode.Strict);
  }

  // node_modules/marked/lib/marked.esm.js
  function fe() {
    return { async: false, breaks: false, extensions: null, gfm: true, hooks: null, pedantic: false, renderer: null, silent: false, tokenizer: null, walkTokens: null };
  }
  var j = fe();
  function Ue(a4) {
    j = a4;
  }
  var ge = { exec: () => null };
  function le(a4) {
    let e = [];
    return (n) => {
      let t2 = Math.max(0, Math.min(3, n - 1)), s = e[t2];
      return s || (s = a4(t2), e[t2] = s), s;
    };
  }
  var Ot = /(^|[^\[])\^/g;
  function g(a4, e = "") {
    let n = typeof a4 == "string" ? a4 : a4.source, t2 = { replace: (s, r) => {
      let i = typeof r == "string" ? r : r.source;
      return i = i.replace(Ot, "$1"), n = n.replace(s, i), t2;
    }, getRegex: () => new RegExp(n, e) };
    return t2;
  }
  var Ke = ((a4 = "") => {
    try {
      return !!new RegExp("(?<=1)(?<!1)" + a4);
    } catch {
      return false;
    }
  })();
  var Tt = /(?!-[ \t])(?:\|[ \t]*)?:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*(?:\|[ \t]*)?/;
  var wt = g(/^ *([^\n ].*)\n {0,3}(delimiter)/).replace("delimiter", Tt).getRegex();
  var Qe = /\[[\t\fxX\p{Z}]\]/u;
  var Pt = { codeRemoveIndent: /^(?: {0,3}\t| {1,4})/gm, listInterruptsParagraph: /^ {0,3}(?:[*+-]|0{0,8}1[.)])[ \t]+[^ \t\n]/, indentCodeCompensation: /^( {1,3})(?:`{3}|~{3})/, beginningSpace: /^[ \t]{1,3}/, endingHash: /#$/, startingSpaceChar: /^ /, endingSpaceChar: / $/, endingSpaceTabChar: /[ \t]$/, nonSpaceChar: /[^ ]/, newLineCharGlobal: /\n/g, tabCharGlobal: /\t/g, leadingSpaceTab: /^[ \t]+/, leadingSpaceTabGlobal: /^[ \t]+/gm, multipleSpaceGlobal: /\s+/g, multipleSpaceTabGlobal: /[ \t\r\n]+/g, blankLine: /^[ \t]*$/, doubleBlankLine: /\n[ \t]*\n[ \t]*$/, textIndentedContinuation: /^(?:\n(?: {4}| {0,3}\t)[ \t]*[^ \t\n][^\n]*)+/, blockquoteStart: /^ {0,3}>/, blockquoteSetextReplace: /\n {0,3}((?:=+|-+)[ \t]*)(?=\n|$)/g, blockquoteSetextReplace2: /^ {0,3}>[ \t]?/gm, blockquoteMarkerWhitespace: /^( {0,3}>)(\t[ \t]*)/gm, blockquoteFenceOpen: /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/, blockquoteFenceClose: /^ {0,3}(`{3,}|~{3,})[ \t]*$/, blockquoteListItemStart: /^ {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)/, nestedBlockMarker: /^ {0,3}(?:(?:[*+-]|\d{1,9}[.)])(?: |$)|> ?)/, listSetextUnderline: /^ {0,3}(?:=+|-+)[ \t]*$/, setextContinuationIndent: /\n[ \t]+/g, listReplaceNesting: /^ {1,4}(?=( {4})*[^ ])/g, listIsTask: g(/^marker[ \t]+\S/, "u").replace("marker", Qe).getRegex(), listReplaceTask: g(/^marker[ \t]+/, "u").replace("marker", Qe).getRegex(), listTaskCheckbox: Qe, anyLine: /\n.*\n/, hrefBrackets: /^<(.*)>$/, tableHeader: g(/^header(?:\n|$)/).replace("header", wt).getRegex(), tableDelimiter: /[:|]/, tableDelimiterRow: g(/^(?=[- \t]*[:|])[ \t]*delimiter$/).replace("delimiter", Tt).getRegex(), tableContent: /[^ \t\r\n]/, tableRowBlankLine: /\n[ \t]*$/, tableAlignChars: /^\||\|[ \t]*$/g, tableAlignRight: /^[ \t]*-+:[ \t]*$/, tableAlignCenter: /^[ \t]*:-+:[ \t]*$/, tableAlignLeft: /^[ \t]*:-+[ \t]*$/, startATag: /^<a /i, endATag: /^<\/a>/i, startPreScriptTag: /^<(pre|code|kbd|script)(\s|>)/i, endPreScriptTag: /^<\/(pre|code|kbd|script)(\s|>)/i, startAngleBracket: /^</, endAngleBracket: />$/, pedanticHrefTitle: /^([^'"]*[^\s])\s+(['"])(.*)\2/, unicodeAlphaNumeric: /[\p{L}\p{N}\p{M}\p{Cf}]/u, numericCharacterReference: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));/, numericCharacterReferenceOrAmpersand: /&#(?:(\d{1,7})|[Xx]([A-Fa-f0-9]{1,6}));|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, escapeTest: /[&<>"']/, escapeReplace: /[&<>"']/g, escapeTestNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/, escapeReplaceNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, caret: Ot, percentDecode: /%25/g, findPipe: /\|/g, splitPipe: / \|/, slashPipe: /\\\|/g, carriageReturn: /\r\n|\r/g, spaceLine: /^ +$/gm, notSpaceStart: /^\S*/, endingNewline: /\n$/, listItemRegex: (a4) => new RegExp(`^( {0,3}${a4})((?:[	 ][^\\n]*)?(?:\\n|$))`), nextBulletRegex: le((a4) => new RegExp(`^ {0,${a4}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`)), hrRegex: le((a4) => new RegExp(`^ {0,${a4}}((?:-[ 	]*){3,}|(?:_[ 	]*){3,}|(?:\\*[ 	]*){3,})(?:\\n+|$)`)), fencesBeginRegex: le((a4) => new RegExp(`^ {0,${a4}}(?:\`{3,}(?=[^\`\\n]*(?:\\n|$))|~~~)`)), headingBeginRegex: le((a4) => new RegExp(`^ {0,${a4}}#{1,6}(?:[ \\t\\n]|$)`)), pedanticHeadingBeginRegex: le((a4) => new RegExp(`^ {0,${a4}}#`)), htmlBeginRegex: le((a4) => new RegExp(`^ {0,${a4}}(?:</?(?:${Ve})(?:[ \\t]+|\\n|$|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)`, "i")), blockquoteBeginRegex: le((a4) => new RegExp(`^ {0,${a4}}>`)), nestedContainerMarkers: /^(?: {0,3}(?:(?:[*+-]|\d{1,9}[.)])[ \t]+|>[ \t]?))+/, listTextInterrupt: /^(?:[><]|#{1,6}(?:[ \t]|$)|```|~~~|(?:[*+-]|\d{1,9}[.)])(?:[ \t]|$)|(?:=+|-+)[ \t]*$|(?:[-*_][ \t]*){3,}$)|\|/ };
  var on = /^(?:[ \t]*(?:\n|$))+/;
  var an = /^((?: {4}| {0,3}\t)[^\n]+(?:\n(?:[ \t]*(?:\n|$))*)?)+/;
  var ln = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}(?:(?=`)\1`*|(?=~)\1~*)[ \t]*(?=\n|$)|$)/;
  var Le = /^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/;
  var un = /^ {0,3}(#{1,6})(?=[ \t\n]|$)(.*)(?:\n+|$)/;
  var ue = / {0,3}#{1,6}(?:[ \t\n]|$)/;
  var yt = / {0,3}(?:[*+-]|\d{1,9}[.)])/;
  var Ve = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
  var Je = g(" {0,3}(?:</?(?:tag)(?:[ \\t]+|\\n|/?>)|<(?:(?:script|pre|style|textarea)(?:[\\s>]|$)|!--)|<\\?|<![A-Za-z]|<!\\[CDATA\\[)").replace("tag", Ve).getRegex();
  var St = /^(?!bull |blockCode|fences|blockquote|heading|html)((?:.|\n(?![ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html))+?)\n {0,3}(=+|-+)[ \t]*(?:\n+|$)/;
  var Re = (a4, e, n = Pt.listInterruptsParagraph) => g(a4).replace("listInterrupt", n).replace(/bull/g, yt).replace(/blockCode/g, /(?: {4}| {0,3}\t)/).replace(/fences/g, / {0,3}(?:`{3,}(?=[^`\n]*(?:\n|$))|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, e).replace(/hr/g, / {0,3}(?:(?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/).replace(/html/g, Je).getRegex();
  var xt = Re(St, ue);
  var cn = /^(?:bull |blockCode)/;
  var pn = /^(?:[ \t]*(?:\n|$)|listInterrupt|fences|blockquote|heading|hr|html)/;
  var hn = /\n(?:[ \t]*\n|listInterrupt|fences|blockquote|heading|hr|html)/;
  var O = { ...Pt, lheadingStartBlocker: Re(cn, ue), lheadingLineInterrupt: Re(pn, ue), lheadingContInterrupt: Re(hn, ue) };
  var Ct = /^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table|[ \t]+\n)[^\n]+)*)/;
  var dn = /^[^\n]+/;
  var Ye = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\\n]|\n(?![ \t]*\n))+/;
  var fn = g(/^ {0,3}\[(label)\]: *(?:\n[ \t]*)?([^<\s][^\s]*|<(?:\\.|[^\n<>\\])*>)(?:(?: +(?:\n[ \t]*)?| *\n[ \t]*)(title))? *(?:\n+|$)/).replace("label", Ye).replace("title", /(?:"(?:\\[^\n]|\\(?=\n)|[^"\\\n]|\n(?![ \t]*\n))*"|'(?:\\[^\n]|\\(?=\n)|[^'\\\n]|\n(?![ \t]*\n))*'|\((?:\\[^\n]|\\(?=\n)|[^()\\\n]|\n(?![ \t]*\n))*\))/).getRegex();
  var gn = g(/^(bull)([ \t][^\n]*?)?(?:\n|$)/).replace(/bull/g, yt).getRegex();
  var et = /<!--(?:-?>|[\s\S]*?(?:-->|$))/;
  var kn = g("^ {0,3}(?:<(script|pre|style|textarea)(?:[\\s>]|$)[\\s\\S]*?(?:</(?:script|pre|style|textarea)>[^\\n]*\\n*|$)|comment[^\\n]*(\\n+|$)|<(?=\\?)[\\s\\S]*?(?:\\?>[^\\n]*\\n*|$)|<![A-Z][\\s\\S]*?(?:>[^\\n]*\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>[^\\n]*\\n*|$)|</?(tag)(?:[ \\t]+|\\n|/?>|$)[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|<(?!(?:script|pre|style|textarea)(?![a-z0-9-]))([a-z][a-z0-9-]*)(?:attribute)*?[ \\t]*/?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|</[a-z][a-z0-9-]*[ \\t]*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$))", "i").replace("comment", et).replace("tag", Ve).replace("attribute", /[ \t]+[a-zA-Z:_][\w.:-]*(?:[ \t]*=[ \t]*"[^"\n]*"|[ \t]*=[ \t]*'[^'\n]*'|[ \t]*=[ \t]*[^\s"'=<>`]+)?/).getRegex();
  var Ee = (a4, e = ue, n = false) => g(Ct).replace("hr", Le).replace("heading", e).replace("|lheading", "").replace(n ? "table" : "|table", n ? O.tableHeader : "").replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", a4).replace("html", Je).getRegex();
  var It = Ee(O.listInterruptsParagraph);
  var _t = Ee(O.listInterruptsParagraph, ue, true);
  function Lt(a4) {
    return a4 === _t ? It : a4;
  }
  var tt = / {0,3}(?:[*+-]|\d{1,9}[.)])(?:[ \t]|\n|$)/;
  var mn = Ee(tt);
  var bt = / {0,3}> ?(?:(?!blank)(paragraph)|[^\n]*)(?:\n|$)/;
  var Et = (a4) => g(/^(first)(?:next)*/).replace("first", g(bt).replace("blank", /[ \t]*(?:\n|$)| {4}/).getRegex()).replace("next", g(bt).replace("blank", /[ \t]*(?:\n|$)/).getRegex()).replace(/paragraph/g, a4).getRegex();
  var xn = Et(mn);
  var nt = { blockquote: xn, code: an, def: fn, fences: ln, heading: un, hr: Le, html: kn, lheading: xt, lheadingAfterDef: g(xt).replace("(?: {4}| {0,3}\\t)|", "").getRegex(), list: gn, newline: on, paragraph: It, table: ge, text: dn };
  var bn = g(/^header(?:\n((?:(?! *\n|hr|heading|blockquote|code|fences|list|html).*(?:\n|$))*)\n*|$)/).replace("header", wt).replace("hr", Le).replace("heading", ue).replace("blockquote", " {0,3}>").replace("code", "(?: {4}| {0,3}	)[^\\n]").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*(?:\\n|$))|~~~)[^\\n]*(?:\\n|$)").replace("list", tt).replace("html", Je).getRegex();
  var Rn = { ...nt, table: bn, paragraph: _t };
  var At = / {0,3}#{1,6}(?:\s|$)/;
  var On = Re(St, At, /bull /);
  var Tn = { ...nt, blockquote: Et(Ee(tt, At)), html: g(`^ *(?:comment(?: *\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1>(?: *\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?>(?: *\\n{2,}|\\s*$))`).replace("comment", et).replace(/tag/g, "(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b").getRegex(), def: /^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/, heading: /^(#{1,6})(.*)(?:\n+|$)/, fences: ge, lheading: /^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/, paragraph: g(Ct).replace("hr", Le).replace("heading", ` *#{1,6} *[^
]`).replace("|table", "").replace("blockquote", " {0,3}>").replace("|fences", "").replace("|list", "").replace("|html", "").replace("lheading", On).getRegex() };
  var wn = /^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/;
  var Pn = /^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/;
  var $t = /^( {2,}|\\)\n(?!\s*$)[ \t]*/;
  var yn = /^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/;
  var V = /[\p{P}\p{S}]/u;
  var ke = /[\s\p{P}\p{S}]/u;
  var me = /[^\s\p{P}\p{S}]/u;
  var Sn = g(/^((?![*_])punctSpace)/, "u").replace(/punctSpace/g, ke).getRegex();
  var Cn = /[\p{Pi}\p{Ps}"']/u;
  var zt = /(?!~)[\p{P}\p{S}]/u;
  var In = /(?!~)[\s\p{P}\p{S}]/u;
  var _n = /(?:[^\s\p{P}\p{S}]|~)/u;
  var Ln = g(/link|precode-code|html/, "g").replace("link", /\[(?:[^\[\]`]|(?<a>`+)[^`]+\k<a>(?!`))*?\]\((?:\\[\s\S]|[^\\\(\)]|\((?:\\[\s\S]|[^\\\(\)])*\))*\)/).replace("precode-", Ke ? "(?<!`)()" : "(^^|[^`])").replace("code", /(?<b>`+)[^`]+\k<b>(?!`)/).replace("html", /<(?! )(?:[^<>]*?>|(?=[^<>]*<))/).getRegex();
  var Mt = /^(?:\*+(?:((?!\*)punct)|([^\s*]))?)|^_+(?:((?!_)punct)|([^\s_]))?/;
  var En = g(Mt, "u").replace(/punct/g, V).getRegex();
  var An = g(Mt, "u").replace(/punct/g, zt).getRegex();
  var $n = /^(?:\*+(?:((?!\*)(?!openQuote)punct)|([^\s*]))?)|^_+(?:((?!_)(?!openQuote)punct)|([^\s_]))?/;
  var zn = g($n, "u").replace(/openQuote/g, Cn).replace(/punct/g, V).getRegex();
  var Bt = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)punctSpace(\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|notPunctSpace(\\*+)(?=notPunctSpace)";
  var Mn = g(Bt, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
  var Bn = g(Bt, "gu").replace(/\(\?=\[\\s\]\|\$\)/g, "(?=~*(?:[\\s]|$))").replace(/\(\?=punctSpace\|\$\)/g, "(?=~*(?:punctSpace|$))").replace(/\(\?=notPunctSpace\)/g, `(?=~*${me.source})`).replace(/\(\?=punct\)/g, "(?=~*punct)").replace(/notPunctSpace/g, _n).replace(/punctSpace/g, In).replace(/punct/g, zt).getRegex();
  var Dn = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)[\\s](\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|(?:(?!\\*)punct|notPunctSpace)(\\*+)(?!\\*)(?=notPunctSpace)";
  var qn = g(Dn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
  var Hn = g("^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)punctSpace(_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)", "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
  var jn = "^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)[\\s](_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)|(?:(?!_)punct|notPunctSpace)(_+)(?!_)(?=notPunctSpace)";
  var Fn = g(jn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
  var Nn = g(/^~~?(?:((?!~)punct)|[^\s~])/, "u").replace(/punct/g, V).getRegex();
  var vn = "^[^~]+(?=[^~])|(?!~)punct(~~?)(?=[\\s]|$)|notPunctSpace(~~?)(?!~)(?=punctSpace|$)|(?!~)punctSpace(~~?)(?=notPunctSpace)|[\\s](~~?)(?!~)(?=punct)|(?!~)punct(~~?)(?!~)(?=punct)|notPunctSpace(~~?)(?=notPunctSpace)";
  var Zn = g(vn, "gu").replace(/notPunctSpace/g, me).replace(/punctSpace/g, ke).replace(/punct/g, V).getRegex();
  var Gn = /\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/g;
  var Wn = g(/(`+)(?:[^`]|[^`][\s\S]*?[^`])\1(?!`)|`+|\\(punct)/, "gu").replace(/punct/g, V).getRegex();
  var Un = g(/^<(scheme:[^ \x00-\x1f<>]*|email)>/).replace("scheme", /[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace("email", /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex();
  var Qn = g(et).replace("(?:-->|$)", "-->").getRegex();
  var Kn = g("^comment|^</[a-zA-Z][a-zA-Z0-9-]*\\s*>|^<[a-zA-Z][a-zA-Z0-9-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>").replace("comment", Qn).replace("attribute", /\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex();
  var Dt = /\[(?:\\[\s\S]|[^\[\]\\])*\]/;
  var _e = g(/(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\])|[^\[\]\\`])*?/).replace("brackets", Dt).getRegex();
  var Ae = /\\[^ \t\n\x00-\x1f]|\\(?=[ \t\n])|[^ \t\n\x00-\x1f\\()]/;
  var Xn = g(/\((?:char)*\)/).replace("char", Ae).getRegex();
  var Vn = g(/\((?:char|p1)*\)/).replace("char", Ae).replace("p1", Xn).getRegex();
  var Jn = g(/\((?:char|p2)*\)/).replace("char", Ae).replace("p2", Vn).getRegex();
  var Yn = g(/(?!<)(?:char|p3)+/).replace("char", Ae).replace("p3", Jn).getRegex();
  var er = g(/^!?\[(label)\]\([ \t\n]*(href)(?:(?:[ \t]+(?:\n[ \t]*)?|\n[ \t]*)(title))?[ \t\n]*\)/).replace("label", _e).replace("href", g(/<(?:\\.|[^\n<>\\])*>|bareHref|(?=\))/).replace("bareHref", Yn).getRegex()).replace("title", /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\((?:\\[\s\S]|[^()\\])*\)/).getRegex();
  var tr = g(/^!?\[(label)\]\[(ref)\]/).replace("label", _e).replace("ref", Ye).getRegex();
  var nr = g(/^!?\[(ref)\](?:\[\])?/).replace("ref", Ye).getRegex();
  var Rt = /(?!\s*\])(?:\\[\s\S]|[^\[\]\\]){1,999}/;
  var rr = g(/(?:[^\[\]\\`]*(?:\[(?:brackets|\\[\s\S]|[^\[\]\\])*\]|\\[\s\S]|`+(?!`)[^`]*?`+(?!`)|``+(?=\]))){0,999}?[^\[\]\\`]*?/).replace("brackets", Dt).getRegex();
  var sr = g("reflink|nolink(?!\\()", "g").replace("reflink", g(/^!?\[(label)\]\[(ref)\]/).replace("label", rr).replace("ref", Rt).getRegex()).replace("nolink", g(/^!?\[(ref)\](?:\[\])?/).replace("ref", Rt).getRegex()).getRegex();
  var rt = /[hH][tT][tT][pP][sS]?|[fF][tT][pP]/;
  var qt = /[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![\w-])/;
  var Ht = g(/[A-Za-z0-9._+-]+@domain/).replace("domain", qt).getRegex();
  var ir = g(/(?:mailto:email|xmpp:email(?:\/[A-Za-z0-9@.]+)?)/).replace(/email/g, Ht).getRegex();
  var st = { anyPunctuation: Gn, anyPunctuationOutsideCode: Wn, autolink: Un, blockSkip: Ln, br: $t, code: Pn, del: ge, delLDelim: ge, delRDelim: ge, emStrongLDelim: En, emStrongRDelimAst: Mn, emStrongRDelimUnd: Hn, escape: wn, link: er, nolink: nr, punctuation: Sn, reflink: tr, reflinkSearch: sr, tag: Kn, text: yn, url: ge };
  var or = { ...st, emStrongLDelim: zn, emStrongRDelimAst: qn, emStrongRDelimUnd: Fn, link: g(/^!?\[(label)\]\((.*?)\)/).replace("label", _e).getRegex(), reflink: g(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace("label", _e).getRegex() };
  function jt(a4) {
    return g(/^(?:emailHead[^a-zA-Z0-9](?=emailProtocol)|(`+|~+|[^`~])(?:(?=[`~])|(?= {2,}\n)|emailAhead[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|protocolStart(?:protocol):\/\/|wwwStart|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9](?=emailProtocol)emailTail)))/).replace("emailHead", a4 ? /[A-Za-z0-9.+-]+(?=@)|/ : "").replace("emailAhead", a4 ? /(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|/ : "").replace("emailTail", a4 ? /|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)/ : "").replace("protocolStart", Ke ? "(?<![a-zA-Z])" : "").replace("protocol", rt).replace(/emailProtocol/g, /(?:mailto|xmpp):/).replace("wwwStart", Ke ? "(?<![^\\s*_~(])www\\." : "www\\.").getRegex();
  }
  function Ft(a4) {
    return g(a4).replace("\\b_", "\\b_| {2,}\\n").replace(/\{2,\}/g, "*").getRegex();
  }
  var Oe = { ...st, emStrongRDelimAst: Bn, emStrongLDelim: An, delLDelim: Nn, delRDelim: Zn, url: g(/^emailProtocol|^((?:protocol):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/).replace("emailProtocol", ir).replace("protocol", rt).replace("email", g(Ht).replace("@", "(@)").getRegex()).getRegex(), del: /^(~~?)(?=[^\s~])((?:\\[\s\S]|[^\\])*?(?:\\[\s\S]|[^\s~\\]))\1(?=[^~]|$)/, text: jt(true) };
  var Nt = { ...Oe, br: g($t).replace("{2,}", "*").getRegex(), text: Ft(Oe.text) };
  var Xe = { bare: g(/(^|[^A-Za-z0-9._+-])[A-Za-z0-9._+-]+(?=@domain)/, "g").replace("domain", qt).getRegex(), urlStart: g(/^(?:(?:protocol):\/\/|www\.[a-zA-Z0-9-]|(?:mailto|xmpp):)/).replace("protocol", rt).getRegex(), text: jt(false) };
  var ar = { ...Xe, text: Ft(Xe.text) };
  function vt(a4) {
    if (a4.url === Oe.url) {
      if (a4.text === Oe.text) return Xe;
      if (a4.text === Nt.text) return ar;
    }
  }
  var Te = { normal: nt, gfm: Rn, pedantic: Tn };
  var J = { normal: st, gfm: Oe, breaks: Nt, pedantic: or };
  var lr = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  var Zt = (a4) => lr[a4];
  function D(a4, e) {
    if (e) {
      if (O.escapeTest.test(a4)) return a4.replace(O.escapeReplace, Zt);
    } else if (O.escapeTestNoEncode.test(a4)) return a4.replace(O.escapeReplaceNoEncode, Zt);
    return a4;
  }
  function Wt(a4) {
    return O.numericCharacterReference.test(a4) ? a4.replace(O.numericCharacterReferenceOrAmpersand, (e, n, t2) => {
      if (n === void 0 && t2 === void 0) return "&amp;";
      let s = n === void 0 ? Number.parseInt(t2, 16) : Number.parseInt(n, 10);
      return s === 0 || s > 1114111 || s >= 55296 && s <= 57343 ? "�" : s === 38 ? "&amp;" : String.fromCodePoint(s);
    }) : a4;
  }
  function it(a4) {
    try {
      a4 = encodeURI(a4).replace(O.percentDecode, "%");
    } catch {
      return null;
    }
    return a4;
  }
  function $e(a4, e) {
    let t2 = a4.replace(O.findPipe, (s, r, i) => {
      let o = r;
      for (; i[o - 1] === "\\"; ) o--;
      return (r - o) % 2 ? "|" : " |";
    }).split(O.splitPipe);
    if (O.tableContent.test(t2[0]) || t2.shift(), t2.length > 0 && !O.tableContent.test(t2[t2.length - 1]) && t2.pop(), e) for (t2.length > e && (t2.length = e); t2.length < e; ) t2.push("");
    for (let s = 0; s < t2.length; s++) {
      let r = t2[s], i = r.search(O.tableContent);
      if (i === -1) {
        t2[s] = "";
        continue;
      }
      let o = r.length;
      for (; !O.tableContent.test(r[o - 1]); ) o--;
      t2[s] = r.slice(i, o).replace(O.slashPipe, "|");
    }
    return t2;
  }
  function Q(a4, e) {
    let n = a4.length;
    for (; n > 0 && a4[n - 1] === e; ) n--;
    return a4.slice(0, n);
  }
  function ze(a4) {
    let e = a4.length;
    for (; e > 0; ) {
      let n = a4.charCodeAt(e - 1);
      if (n !== 32 && n !== 9 && n !== 10) break;
      e--;
    }
    return a4.slice(0, e);
  }
  function ot(a4) {
    let e = a4.split(`
`), n = e.length - 1;
    for (; n >= 0 && O.blankLine.test(e[n]); ) n--;
    return e.length - n <= 2 ? a4 : e.slice(0, n + 1).join(`
`);
  }
  function xe(a4, e = false) {
    let n = e ? O.multipleSpaceGlobal : O.multipleSpaceTabGlobal, t2 = a4.trim().replace(n, " ").toLowerCase();
    return t2.includes("ı") ? t2.split("ı").map((s) => s.toUpperCase().toLowerCase()).join("ı") : t2.toUpperCase().toLowerCase();
  }
  function at(a4, e) {
    if (a4.indexOf(e[0]) === -1 && a4.indexOf(e[1]) === -1) return -1;
    let n = 0;
    for (let t2 = 0; t2 < a4.length; t2++) if (a4[t2] === "\\") t2++;
    else if (a4[t2] === e[0]) n++;
    else if (a4[t2] === e[1] && (n--, n < 0)) return t2;
    return n > 0 ? -2 : -1;
  }
  var ur = `?!.,:*_'"~`;
  function cr(a4) {
    return a4 >= 48 && a4 <= 57 || a4 >= 65 && a4 <= 90 || a4 >= 97 && a4 <= 122;
  }
  function Ut(a4) {
    let e = a4.length, n;
    for (; e > 0; ) {
      let t2 = a4[e - 1];
      if (t2 === ")") {
        if (n === void 0) {
          n = 0;
          for (let s = 0; s < e; s++) a4[s] === "(" ? n-- : a4[s] === ")" && n++;
        }
        if (n <= 0) break;
        n--, e--;
      } else if (t2 === ";") {
        let s = e - 2;
        for (; s >= 0 && cr(a4.charCodeAt(s)); ) s--;
        e = s >= 0 && s < e - 2 && a4[s] === "&" ? s : e - 1;
      } else if (ur.includes(t2)) e--;
      else break;
    }
    return e;
  }
  var te = /* @__PURE__ */ new WeakMap();
  function lt(a4) {
    let e = { "*": -1, _: -1 }, n = -1, t2 = a4.length;
    for (let s = 0; s < t2; s++) {
      let r = a4[s];
      if (r !== "*" && r !== "_" && r !== "~") continue;
      let i = s === 0 ? `
` : a4[s - 1], o = s + 1;
      for (; o < t2 && a4[o] === r; ) o++;
      i !== " " && i !== "	" && i !== `
` && i !== "\r" && i !== "\f" && (r === "~" ? n = s : e[r] = s), s = o - 1;
    }
    return { maskedSrc: a4, lastPossibleEmStrongCloserIndex: e, lastPossibleDelCloserIndex: n };
  }
  function Gt(a4) {
    let e = { "*": [], _: [] }, n = { "*": [], _: [] }, t2 = a4.length;
    for (let r = 0; r < t2; r++) {
      let i = a4[r];
      if (i !== "*" && i !== "_") continue;
      let o = r === 0 ? `
` : a4[r - 1], u = r + 1;
      for (; u < t2 && a4[u] === i; ) u++;
      o !== " " && o !== "	" && o !== `
` && o !== "\r" && o !== "\f" && (e[i].push(r), n[i].push(u - r)), r = u - 1;
    }
    let s = { "*": [], _: [] };
    for (let r of ["*", "_"]) {
      let i = n[r], o = new Array(i.length), u = 0;
      for (let c = i.length - 1; c >= 0; c--) u += i[c], o[c] = u;
      s[r] = o;
    }
    return { closerRunStarts: e, closerCharSuffix: s };
  }
  function Qt(a4, e, n) {
    let t2 = e === void 0 ? {} : lt(e);
    n && (t2.tag = n);
    let s = te.get(a4);
    s ? s.push(t2) : te.set(a4, [t2]);
  }
  function Kt(a4) {
    let e = te.get(a4);
    e && (e.pop(), e.length === 0 && te.delete(a4));
  }
  function Me(a4, e, n) {
    let t2 = te.get(a4)?.at(-1);
    return t2?.maskedSrc === e ? t2.lastPossibleEmStrongCloserIndex[n] : lt(e).lastPossibleEmStrongCloserIndex[n];
  }
  function Xt(a4, e, n, t2) {
    let s = te.get(a4)?.at(-1), r;
    s && s.maskedSrc === e ? (s.closerRunIndex || (s.closerRunIndex = Gt(e)), r = s.closerRunIndex) : r = Gt(e);
    let i = r.closerRunStarts[n], o = 0, u = i.length;
    for (; o < u; ) {
      let c = o + u >>> 1;
      i[c] < t2 ? o = c + 1 : u = c;
    }
    return o < i.length ? r.closerCharSuffix[n][o] : 0;
  }
  function Be(a4, e) {
    let n = te.get(a4)?.at(-1);
    return n?.maskedSrc === e ? n.lastPossibleDelCloserIndex : lt(e).lastPossibleDelCloserIndex;
  }
  function ut(a4, e) {
    let n = te.get(a4)?.at(-1)?.tag;
    return n && n.currentSrc === e ? n : void 0;
  }
  function we(a4, e) {
    let n = a4.lastGt ??= a4.src.lastIndexOf(">");
    if (n <= e) return false;
    let t2 = a4.src, s = t2.charCodeAt(e + 1);
    return s === 63 ? (a4.lastPiEnd ??= t2.lastIndexOf("?>")) >= e + 2 : s === 33 ? t2.charCodeAt(e + 2) === 45 && t2.charCodeAt(e + 3) === 45 ? (a4.lastCommentEnd ??= t2.lastIndexOf("-->")) >= e + 2 : t2.startsWith("<![CDATA[", e) ? (a4.lastCdataEnd ??= t2.lastIndexOf("]]>")) >= e + 9 : n >= e + 3 : true;
  }
  function De(a4, e = 0) {
    let n = e, t2 = "";
    for (let s of a4) if (s === "	") {
      let r = 4 - n % 4;
      t2 += " ".repeat(r), n += r;
    } else t2 += s, n++;
    return t2;
  }
  function ct(a4, e, n) {
    let t2 = n.blockquoteFenceClose.exec(a4)?.[1];
    return t2 && t2[0] === e[0] && t2.length >= e.length;
  }
  function Vt(a4, e) {
    let n = 0, t2 = 0;
    for (; a4[t2] === " " || a4[t2] === "	"; ) {
      let s = a4[t2] === "	" ? 4 - n % 4 : 1;
      if (n + s > e) return n < e ? " ".repeat(n + s - e) + a4.slice(t2 + 1) : a4.slice(t2);
      n += s, t2++;
    }
    return a4.slice(t2);
  }
  function Jt(a4) {
    let e = "", n = 0;
    for (let t2 = 0; t2 < a4.length; t2++) {
      let s = a4[t2], r = "", i = 0, o = 0, u = 0, c = 0, l = 0;
      for (; l < s.length && u < c + 4; l++) if (s[l] === " " || s[l] === "	") u += s[l] === " " ? 1 : 4 - u % 4;
      else if (s[l] === ">" && (!e || i < n)) r += " ".repeat(u - r.length) + ">", u++, i++, o = l + 1, c = u + +(s[o] === " " || s[o] === "	");
      else break;
      i !== n && (e = "");
      let h2 = i ? r + " ".repeat(u - r.length) + s.slice(l) : s, p = h2.slice(c);
      if (e) {
        if (!ct(p, e, O)) {
          s[o] === "	" && r.length % 4 !== 3 && (r += " ".repeat(4 - r.length % 4), o++), a4[t2] = r + s.slice(o);
          continue;
        }
        e = "";
      } else {
        if (O.blockquoteListItemStart.test(p)) break;
        e = O.blockquoteFenceOpen.exec(p)?.[1] ?? "", n = i;
      }
      a4[t2] = h2;
    }
  }
  var Ne = J.normal.tag;
  var ht = J.normal.autolink;
  function pr(a4, e) {
    let n = "";
    for (let t2 = 0; t2 < a4.length; t2++) {
      if (a4[t2] === "`") {
        let s = e.inline.code.exec(a4.slice(t2));
        if (s) {
          n += s[0], t2 += s[0].length - 1;
          continue;
        }
      }
      if (a4[t2] === "\\" && (a4[t2 + 1] === "[" || a4[t2 + 1] === "]")) {
        n += a4[t2 + 1], t2++;
        continue;
      }
      n += a4[t2];
    }
    return n;
  }
  function Yt(a4, e, n, t2, s) {
    let r = e.href, i = e.title || null, o = pr(a4[1], s), u = a4[0].charAt(0) === "!", c = t2.state.inLink, l = t2.state.linkEmitted, h2 = t2.state.inRawBlock;
    t2.state.inLink = true, t2.state.linkEmitted = false;
    let p = t2.inlineTokens(a4[1]), f = t2.state.linkEmitted;
    if (t2.state.linkEmitted = l, t2.state.inLink = c, !u) {
      if (f) {
        t2.state.inRawBlock = h2;
        return;
      }
      t2.state.linkEmitted = true;
    }
    return { type: u ? "image" : "link", raw: n, href: r, title: i, text: o, tokens: p };
  }
  function hr(a4, e, n, t2) {
    let s = n.other.indentCodeCompensation.exec(a4);
    if (s === null) return e;
    let r = s[1].length;
    return e.split(`
`).map((i) => {
      let o = n.other.beginningSpace.exec(i);
      if (o === null) return i;
      let [u] = o, c = u.indexOf("	");
      if (c !== -1 && c < r) {
        if (t2) return " ".repeat(4 - r) + i.slice(c + 1);
        if (a4[r] === "~") return i;
      }
      return i.slice(Math.min(u.length, r));
    }).join(`
`);
  }
  function qe(a4, e, n) {
    return a4.includes("	") ? a4.replace(n.leadingSpaceTab, (t2) => De(t2, e)) : a4;
  }
  function He(a4) {
    let e = a4.indexOf(`
`);
    return e < 0 ? a4 : a4.slice(0, e);
  }
  function en(a4, e, n) {
    let t2 = e.listTextInterrupt.exec(a4);
    return !t2 || n && t2[0] === "|";
  }
  function tn(a4, e, { other: n }) {
    if (a4 === "?") return a4;
    if (a4) return ct(e, a4, n) ? "" : a4;
    let t2 = 0;
    for (; t2 < 3 && e[t2] === " "; ) t2++;
    return e[t2] === "<" || e[t2] === ">" || n.blockquoteListItemStart.test(e) ? "?" : e[t2] !== "`" && e[t2] !== "~" ? "" : n.blockquoteFenceOpen.exec(e)?.[1] ?? "";
  }
  function dr(a4, e, n, t2, s) {
    let r = n.split(`
`), i = 0, o = 0;
    for (let u of a4) {
      if (!e.startsWith(u.raw, i)) return;
      let c = o, l = u.raw.split(`
`);
      if (i += u.raw.length, o += l.length - 1, u.type !== "code" || u.codeBlockStyle === "indented") continue;
      let h2 = l.at(-1) ? l : l.slice(0, -1), p = s.blockquoteFenceOpen.exec(h2[0])?.[1], f = s.blockquoteFenceClose.exec(h2.at(-1))?.[1];
      if (!p) continue;
      let d = s.indentCodeCompensation.exec(u.raw)?.[1].length ?? 0, P = r.slice(c + 1, c + h2.length - (f?.[0] === p[0] && f.length >= p.length ? 1 : 0));
      if (!P.some((L) => L.includes("	"))) continue;
      let x = P.map((L) => Vt(L, t2 + d)).join(`
`);
      u.text = !x || x.endsWith(`
`) ? x + `
` : x;
    }
  }
  function nn(a4, e, n) {
    let t2 = a4, s;
    for (; !e.test(t2) && (s = n.other.nestedBlockMarker.exec(t2)); ) t2 = t2.slice(s[0].length);
    return t2;
  }
  function rn(a4, e, n, t2, s) {
    if (!e.includes("<")) return false;
    let r = t2.inline.tag === Ne, i = t2.inline.autolink === ht, o = r || i ? ut(s, a4) ?? { src: a4, currentSrc: a4 } : void 0, u = o ? o.src.length - a4.length : 0, c = o ? o.lastGt ??= o.src.lastIndexOf(">") : 0;
    if (r && i && c <= u + n) return false;
    for (let l = 0; l < e.length; l++) {
      if (e[l] === "\\") {
        l++;
        continue;
      }
      if (e[l] === "`") {
        let d = t2.inline.code.exec(e.slice(l));
        if (d) {
          l += d[0].length - 1;
          continue;
        }
      }
      if (e[l] !== "<") continue;
      let h2 = u + n + l;
      if (r && i && c <= h2) return false;
      let p = a4.slice(n + l), f = (!r || we(o, h2) ? t2.inline.tag.exec(p) : null) || (!i || c > h2 ? t2.inline.autolink.exec(p) : null);
      if (f) {
        if (f[0].length > e.length - l) return true;
        l += f[0].length - 1;
      }
    }
    return false;
  }
  function pt(a4) {
    if (!a4) return false;
    let e = a4.length - 1;
    for (; e >= 0 && a4[e].type === "space"; ) {
      if (a4[e].raw.includes(`
`)) return false;
      e--;
    }
    let n = a4[e];
    return !n || n.raw.endsWith(`
`) ? false : n.type === "paragraph" || n.type === "text" || n.type === "def" ? true : n.type === "list" ? pt(n.items.at(-1)?.tokens) : n.type === "blockquote" ? pt(n.tokens) : false;
  }
  function je(a4, e) {
    return e?.lineColumn?.(a4.length - a4.indexOf(`
`) - 1) === -1;
  }
  function Fe(a4, e) {
    if (!a4 || !e.other.tableDelimiter.test(a4[2])) return;
    let n = $e(a4[1]), t2 = $e(a4[2]);
    if (n.length === t2.length) return [n, t2];
  }
  var fr = /* @__PURE__ */ new Set(["code", "heading", "hr", "html", "table"]);
  var w = class a {
    options;
    rules;
    lexer;
    constructor(e) {
      this.options = e || j;
    }
    space(e) {
      let n = this.rules.block.newline.exec(e);
      if (n && n[0].length > 0) return { type: "space", raw: n[0] };
    }
    code(e) {
      let n = this.lexer?.state.lastToken?.type;
      if (!this.options.pedantic && (n === "def" || this.options.gfm && (n === "paragraph" || n === "text"))) return;
      let t2 = this.rules.block.code.exec(e);
      if (t2) {
        let s = this.options.pedantic ? t2[0] : ot(t2[0]), r = s.replace(this.rules.other.codeRemoveIndent, "");
        return { type: "code", raw: s, codeBlockStyle: "indented", text: r };
      }
    }
    fences(e) {
      let n = this.rules.block.fences.exec(e);
      if (n) {
        let t2 = n[0], s = hr(t2, n[3] || "", this.rules, this.lexer.state.top && !this.lexer.state.inBlockquote);
        n[3] !== void 0 && (s === "" || s.endsWith(`
`)) && (s += `
`);
        let r = n[2];
        if (r) {
          let i = 0, o = r.length;
          for (; i < o && (r[i] === " " || r[i] === "	"); ) i++;
          for (; o > i && (r[o - 1] === " " || r[o - 1] === "	"); ) o--;
          r = r.slice(i, o).replace(this.rules.inline.anyPunctuation, "$1");
        }
        return { type: "code", raw: t2, lang: r, text: s };
      }
    }
    heading(e) {
      let n = this.rules.block.heading.exec(e);
      if (n) {
        let t2 = n[2].trim();
        if (this.rules.other.endingHash.test(t2)) {
          let s = Q(t2, "#");
          (this.options.pedantic || !s || this.rules.other.endingSpaceTabChar.test(s)) && (t2 = s.trim());
        }
        return { type: "heading", raw: Q(n[0], `
`), depth: n[1].length, text: t2, tokens: this.lexer.inline(t2) };
      }
    }
    hr(e) {
      let n = this.rules.block.hr.exec(e);
      if (n) return { type: "hr", raw: Q(n[0], `
`) };
    }
    blockquote(e) {
      let n = this.rules.block.blockquote.exec(e);
      if (n) {
        let t2 = Q(n[0], `
`).split(`
`), s = t2.length, r = [], i = [], { pedantic: o, gfm: u } = this.options, c = u && !o, { state: l } = this.lexer, { other: h2 } = this.rules, { top: p, lineColumn: f, inBlockquote: d, lastToken: P } = l, x = n[0].includes("	"), L = f && x ? /* @__PURE__ */ new Map() : void 0, $ = 0, k = 0, E = 0, m, z = "";
        l.inBlockquote = true, l.lineColumn = L && ((b) => L.get($ - 1 - b) ?? 0);
        try {
          for (; k < s; ) {
            let b = m ? s : k;
            for (; b < s && !h2.blockquoteStart.test(t2[b]) && !(b > k && c && h2.tableDelimiterRow.test(t2[b])); ) b++;
            for (; b < s && h2.blockquoteStart.test(t2[b]); ) b++;
            let R = t2.slice(k, b);
            x && !m && p && !d && Jt(R);
            let S = E;
            for (let I = 0; I < R.length; I++) {
              let y = R[I];
              if (y[0] === ">" || h2.blockquoteStart.test(y)) {
                let T = y.indexOf(">") + 1;
                y = y.slice(T);
                let F = y[0] === " " || y[0] === "	";
                if (x) {
                  let A = (f?.(e.length - S) ?? 0) + T;
                  y[0] === "	" && m?.type !== "blockquote" && (y = qe(y, A, h2)), L?.set($, A + Number(F));
                }
                F && (y = y.slice(1));
              } else !m && I && h2.listSetextUnderline.test(y) ? y = "    " + y.trimStart() : m?.type === "list" && c && h2.tableDelimiterRow.test(y) && (y = y.trimStart());
              S += t2[k + I].length + 1, $ += y.length + 1, R[I] = y;
            }
            let M = R.join(`
`);
            if (m) {
              let I = m.raw + z, y = I + `
` + M;
              l.lastToken = i.at(-1), l.top = p;
              let T = this[m.type](y);
              i.push(T);
              let F = T.raw.slice(I.length).split(`
`).length - 1;
              if (m.type === "blockquote") {
                y.slice(T.raw.length) === `
` && (F = R.length);
                let A = r.pop();
                r.push(A.slice(0, Math.max(0, A.length - z.length - m.text.length)) + T.text);
              }
              for (let A = 0; A < F; A++) {
                let pe = t2[k++];
                E += pe.length + 1, m.type === "list" && r.push(h2.blockquoteStart.test(pe) ? R[A] : pe);
              }
              if (m = void 0, k === s || !h2.blockquoteStart.test(t2[k])) break;
              continue;
            }
            if (k = b, E = S, r.push(M), l.top = true, l.lastToken = P, this.lexer.blockTokens(M, i, true), b === s) break;
            let C = i.length - 1;
            if (z = "", !o) for (; i[C]?.type === "space"; ) z = i[C--].raw + z;
            let G = i[C]?.type;
            if (fr.has(G) || G === "list" && !o && !pt(i[C].items.at(-1)?.tokens)) break;
            (G === "blockquote" || G === "list") && (m = i[C], i.length = C);
          }
        } finally {
          l.lineColumn = f, l.top = p, l.inBlockquote = d, l.lastToken = P;
        }
        return { type: "blockquote", raw: e.slice(0, E - 1), tokens: i, text: r.join(`
`) };
      }
    }
    list(e) {
      let { block: n, other: t2 } = this.rules, s = n.list.exec(e);
      if (s) {
        let { state: r, inlineQueue: i } = this.lexer, { pedantic: o, gfm: u } = this.options, c = u && !o;
        if (!o && r.lastToken?.type === "text" && !t2.listInterruptsParagraph.test(e)) return;
        let l = e, h2 = s[1].trim(), p = h2.length > 1, f = { type: "list", raw: "", ordered: p, start: p ? +h2.slice(0, -1) : "", loose: false, items: [] }, d = t2.listItemRegex(p ? "\\d{1,9}\\" + h2.slice(-1) : o ? "[*+-]" : "\\" + h2), { lineColumn: P, top: x } = r, L = [], $ = false, k = !this.options.pedantic && this.fences === a.prototype.fences && !this.options.extensions?.block?.length, E = [];
        for (; e && (s = d.exec(e)) && !n.hr.test(e); ) {
          let b = "", R, S = P?.(e.length) ?? 0, M = e;
          e = e.slice(s[0].length);
          let C = He(s[2]), G = s[1].length, I = o ? De(C, G) : qe(C, S + G, t2), y = t2.blankLine.test(I), T = y ? He(e) : "", F = y ? 1 : I.search(t2.nonSpaceChar);
          F > 4 && (F = 1);
          let A = o ? 2 : G + F;
          if (o ? b = I.replace(t2.leadingSpaceTab, "") : y || (I = I.slice(F), b = I), y && t2.blankLine.test(T)) do
            e = e.slice(T.length + 1), T = He(e);
          while (e && t2.blankLine.test(T));
          else if (e) {
            let he = t2.nextBulletRegex(A), de = t2.hrRegex(A), gt = t2.fencesBeginRegex(A), kt = (o ? t2.pedanticHeadingBeginRegex : t2.headingBeginRegex)(A), mt = t2.htmlBeginRegex(A), sn = t2.blockquoteBeginRegex(A), re = false, B = o ? -2 : -1, be = 0, ye = 0, Se = "";
            for (; e; ) {
              let ve = He(e);
              if (T = o ? ve.replace(t2.listReplaceNesting, "  ") : ve, he.test(T) || sn.test(T) || gt.test(T) || kt.test(T) || mt.test(T) || de.test(T)) break;
              let se = o ? T : qe(T, 0, t2);
              if (se.search(t2.nonSpaceChar) >= A || t2.blankLine.test(T)) b += `
` + se.slice(A), re = false;
              else {
                if (y) break;
                let ee = c && t2.tableDelimiterRow.test(T);
                if (!o && !re) {
                  let N = false, W = "";
                  for (let v of b.slice(ye).split(`
`)) {
                    if (Se = tn(Se, v, this.rules), B === -2) continue;
                    let oe = v.search(t2.nonSpaceChar);
                    if (ye += v.length + 1, W && (oe < 0 || oe >= B)) {
                      W = tn(W, v.slice(B), this.rules);
                      continue;
                    }
                    if (W = "", ee && oe < 0 && B > 0 && !be) {
                      N = true;
                      continue;
                    }
                    if (N && oe >= B + 4) continue;
                    if (N = false, B >= 0 && oe >= 0) {
                      let U = v.slice(oe);
                      if (oe >= B + 4 || en(U, t2, ee) || ee && t2.blockquoteListItemStart.test(U) && !t2.listInterruptsParagraph.test(U)) continue;
                    }
                    B = -1;
                    let X = ee ? De(v, S + A) : v, ae = X.includes("	") ? X : nn(X, de, this.rules), Ce = ae.search(t2.nonSpaceChar);
                    if (Ce < 0) continue;
                    let Ie = ae.slice(Ce);
                    if (Ce < 4 && en(Ie, t2, ee)) {
                      B = X.length - Ie.length;
                      let U = X.indexOf(">");
                      ee && U >= 0 && U < B && (B = U), be = ae === X ? B + 4 : 0;
                    } else if (ee && ae !== X && !t2.blockquoteStart.test(X)) {
                      if (Ie[0] === "<") {
                        let U = ae + b.slice(ye - 1);
                        n.html.exec(U)?.[0] === U && (W = "?");
                      } else W = t2.blockquoteFenceOpen.exec(ae)?.[1] ?? "";
                      B = X.length - ae.length, be = 0, N = true;
                    } else Ce < 4 && "`~<".includes(Ie[0]) && (B = -2);
                  }
                  if (W || Se && Se !== "?") break;
                  N && (B = -1);
                }
                let ie = I;
                if (!o && !b.includes(`
`) && !I.includes("	") && (ie = nn(I, de, this.rules), t2.blankLine.test(ie))) break;
                let Ze = !re && ie.replace(t2.tabCharGlobal, "    ").search(t2.nonSpaceChar) >= 4;
                if (!re) {
                  if (Ze && B < 0 || gt.test(ie) || kt.test(ie) || mt.test(ie) || de.test(ie)) break;
                  if (!o) {
                    let N = I.replace(t2.nestedContainerMarkers, "");
                    if (n.fences.test(N) || n.heading.test(N) || n.hr.test(N)) break;
                  }
                }
                let Ge = !o && t2.listSetextUnderline.test(T) && (Ze || re || !T.includes("	") && n.lheading.test(`${I}
${T}`)) ? " ".repeat(Ze ? be : B >= 0 && !be ? 0 : 4) + T.trimStart() : T;
                ee && ((R ??= /* @__PURE__ */ new Set()).add(b.length + 1), Ge = T.trimStart());
                let We = !o && !re && se.startsWith("    ") ? n.list.exec(I) : null;
                if (We?.[2]) {
                  let N = We[1].length, W = qe(We[2], N, t2), v = W.search(t2.nonSpaceChar);
                  v > 0 && v <= 4 && !t2.nestedBlockMarker.test(W.slice(v)) && se.search(t2.nonSpaceChar) >= N + v && t2.listInterruptsParagraph.test(se.slice(N + v)) && (Ge = `    ${se}`);
                }
                b += `
` + Ge, ye = b.length + 1, re = true;
              }
              y = t2.blankLine.test(T), e = e.slice(ve.length + 1), I = se.slice(A);
            }
          }
          let pe = M.slice(0, M.length - e.length);
          if (f.loose || (f.loose = $, $ = t2.doubleBlankLine.test(pe)), R || c && b.includes("	") && b.split(`
`).some((he) => t2.tableDelimiterRow.test(he.trimStart().replace(t2.nestedContainerMarkers, "")))) {
            let he = f.items.length;
            L[he] = (de) => R?.has(f.items[he].text.length - de) ? -1 : S + A;
          }
          f.items.push({ type: "list_item", raw: pe, task: !!u && t2.listIsTask.test(b), loose: false, text: b, tokens: [] }), k && E.push(A);
        }
        let m = f.items.at(-1);
        if (m) m.raw = ze(m.raw), m.text = ze(m.text);
        else return;
        f.raw = ze(l.slice(0, l.length - e.length));
        let z = [];
        for (let b = 0; b < f.items.length; b++) {
          let R = f.items[b];
          r.top = false, z.push(i.length), r.lineColumn = L[b];
          try {
            R.tokens = this.lexer.blockTokens(R.text, []);
          } finally {
            r.lineColumn = P, r.top = x;
          }
          if (k && R.raw.includes("	") && R.tokens.some((S) => S.type === "code") && dr(R.tokens, R.text, R.raw, E[b], t2), !f.loose) {
            for (let S of R.tokens) if (S.type === "space" && t2.anyLine.test(S.raw)) {
              f.loose = true;
              break;
            }
          }
        }
        for (let b = 0; b < f.items.length; b++) {
          let R = f.items[b], S = R.tokens[0];
          if (R.task && (S?.type === "text" || S?.type === "paragraph")) {
            R.text = R.text.replace(t2.listReplaceTask, ""), S.raw = S.raw.replace(t2.listReplaceTask, ""), S.text = S.text.replace(t2.listReplaceTask, "");
            for (let C = z[b]; C < i.length; C++) if (i[C].tokens === S.tokens) {
              i[C].src = i[C].src.replace(t2.listReplaceTask, "");
              break;
            }
            let M = t2.listTaskCheckbox.exec(R.raw);
            if (M) {
              let C = { type: "checkbox", raw: M[0] + " ", checked: M[0][1] === "x" || M[0][1] === "X" };
              R.checked = C.checked, f.loose ? S.tokens ? (S.raw = C.raw + S.raw, S.text = C.raw + S.text, S.tokens.unshift(C)) : R.tokens.unshift({ type: "paragraph", raw: C.raw, text: C.raw, tokens: [C] }) : R.tokens.unshift(C);
            }
          } else R.task && (R.task = false);
          if (f.loose) {
            R.loose = true;
            for (let M of R.tokens) M.type === "text" && (M.type = "paragraph");
          }
        }
        return f;
      }
    }
    html(e) {
      let n = this.rules.block.html.exec(e);
      if (n) {
        let t2 = this.lexer.state.lastToken?.type;
        if (!this.options.pedantic && (t2 === "paragraph" || t2 === "text") && !this.rules.other.htmlBeginRegex(4).test(e)) return;
        let s = ot(n[0]);
        return { type: "html", block: true, raw: s, pre: n[1] === "pre" || n[1] === "script" || n[1] === "style", text: s };
      }
    }
    def(e) {
      let n = this.rules.block.def.exec(e);
      if (n) {
        if (!this.rules.other.startAngleBracket.test(n[2]) && at(n[2], "()") !== -1) return;
        let t2 = xe(n[1], this.options.pedantic), s = n[2] ? n[2].replace(this.rules.other.hrefBrackets, "$1").replace(this.rules.inline.anyPunctuation, "$1") : "", r = n[3] ? n[3].substring(1, n[3].length - 1).replace(this.rules.inline.anyPunctuation, "$1") : n[3];
        return { type: "def", tag: t2, raw: Q(n[0], `
`), href: s, title: r };
      }
    }
    table(e) {
      let { block: n, other: t2 } = this.rules, s;
      if (this.options.gfm && !this.options.pedantic) {
        let h2 = e.includes(`
`) && t2.tableHeader.exec(e);
        if (!h2) return;
        if (s = Fe(h2, this.rules), !s || je(e, this.lexer?.state)) {
          this.lexer && (this.lexer.state.rejectedTable = h2[0]);
          return;
        }
      }
      let r = n.table.exec(e);
      if (!r || (s ??= Fe(r, this.rules), !s)) return;
      let [i, o] = s, u = r[3] && t2.tableContent.test(r[3]) ? r[3].replace(t2.tableRowBlankLine, "").split(`
`) : [], c = o.map((h2) => t2.tableAlignRight.test(h2) ? "right" : t2.tableAlignCenter.test(h2) ? "center" : t2.tableAlignLeft.test(h2) ? "left" : null), l = (h2, p) => h2.map((f, d) => ({ text: f, tokens: this.lexer.inline(f), header: p, align: c[d] }));
      return { type: "table", raw: Q(r[0], `
`), header: l(i, true), align: c, rows: u.map((h2) => l($e(h2, i.length), false)) };
    }
    lheading(e) {
      let { block: n, other: t2 } = this.rules, r = (!this.options.pedantic && this.lexer?.state.lastToken?.type === "def" ? n.lheadingAfterDef : n.lheading).exec(e);
      if (r) {
        if (this.options.gfm && !this.options.pedantic && t2.tableDelimiter.test(r[1])) for (let o = 0, u; (u = r[1].indexOf(`
`, o)) >= 0; o = u + 1) {
          let c = t2.tableHeader.exec(r[1].slice(o));
          if (c && !je(e.slice(o), this.lexer?.state)) {
            if (Fe(c, this.rules)) {
              this.lexer && (this.lexer.state.lheadingTableStop = e.length - o);
              return;
            }
            break;
          }
        }
        let i = r[1].trim();
        return !this.options.pedantic && i.includes(`
`) && (i = i.replace(t2.setextContinuationIndent, `
`)), { type: "heading", raw: Q(r[0], `
`), depth: r[2].charAt(0) === "=" ? 1 : 2, text: i, tokens: this.lexer.inline(i) };
      }
    }
    paragraph(e) {
      let { block: n, other: t2 } = this.rules, s = this.lexer.state.rejectedTable, i = (s && e.startsWith(s) ? Lt(n.paragraph) : n.paragraph).exec(e);
      if (i) {
        let o = i[1].endsWith(`
`) ? i[1].slice(0, -1) : i[1], u = o.indexOf(`
`) === -1 && o.charCodeAt(0) > 32 ? o : o.replace(t2.leadingSpaceTabGlobal, "");
        return { type: "paragraph", raw: i[0], text: u, tokens: this.lexer.inline(u) };
      }
    }
    text(e) {
      let { block: n, other: t2 } = this.rules, s = n.text.exec(e);
      if (s) {
        let r = this.lexer?.state, i = this.options.gfm && !this.options.pedantic, o = t2.textIndentedContinuation.exec(e.slice(s[0].length))?.[0] ?? "", u = s[0] + o;
        if (o && i) {
          let l = u.lastIndexOf(`
`), h2 = e.slice(l + 1);
          Fe(t2.tableHeader.exec(h2), this.rules) && !je(h2, r) && (u = u.slice(0, l));
        }
        let c = u;
        return i && (o || je(e, r) || r?.inBlockquote && r.lastToken?.type === "text") ? c = u.replace(t2.leadingSpaceTabGlobal, "") : o && (c = s[0] + o.replace(t2.codeRemoveIndent, "")), { type: "text", raw: u, text: c, tokens: this.lexer.inline(c) };
      }
    }
    escape(e) {
      if (e.charCodeAt(0) !== 92) return;
      let n = this.rules.inline.escape.exec(e);
      if (n) return { type: "escape", raw: n[0], text: n[1] };
    }
    tag(e) {
      if (e.charCodeAt(0) !== 60) return;
      if (this.rules.inline.tag === Ne) {
        let t2 = ut(this, e);
        if (t2 && !we(t2, t2.src.length - e.length)) return;
      }
      let n = this.rules.inline.tag.exec(e);
      if (n) return !this.lexer.state.inLink && this.rules.other.startATag.test(n[0]) ? this.lexer.state.inLink = true : this.lexer.state.inLink && this.rules.other.endATag.test(n[0]) && (this.lexer.state.inLink = false), !this.lexer.state.inRawBlock && this.rules.other.startPreScriptTag.test(n[0]) ? this.lexer.state.inRawBlock = true : this.lexer.state.inRawBlock && this.rules.other.endPreScriptTag.test(n[0]) && (this.lexer.state.inRawBlock = false), { type: "html", raw: n[0], inLink: this.lexer.state.inLink, inRawBlock: this.lexer.state.inRawBlock, block: false, text: n[0] };
    }
    link(e) {
      if (this.lexer.state.linkParenPossible === false) return;
      let n = e.charCodeAt(0);
      if (n !== 91 && n !== 33) return;
      let t2 = this.rules.inline.link.exec(e);
      if (t2) {
        let s = t2[0].charAt(0) === "!" ? 2 : 1;
        if (!this.options.pedantic && rn(e, t2[1], s, this.rules, this)) return;
        let r = t2[2].trim();
        if (!this.options.pedantic && this.rules.other.startAngleBracket.test(r)) {
          if (!this.rules.other.endAngleBracket.test(r)) return;
          let c = Q(r.slice(0, -1), "\\");
          if ((r.length - c.length) % 2 === 0) return;
        } else {
          let c = at(t2[2], "()");
          if (c === -2) return;
          if (c > -1) {
            let h2 = (t2[0].charAt(0) === "!" ? 5 : 4) + t2[1].length + c;
            t2[2] = t2[2].substring(0, c), t2[0] = t2[0].substring(0, h2).trim(), t2[3] = "";
          }
        }
        let i = Q(t2[0].slice(0, -1), "\\");
        if ((t2[0].length - i.length) % 2 === 0) return;
        let o = t2[2], u = "";
        if (this.options.pedantic) {
          let c = this.rules.other.pedanticHrefTitle.exec(o);
          c && (o = c[1], u = c[3]);
        } else u = t2[3] ? t2[3].slice(1, -1) : "";
        return this.options.pedantic && (o = o.trim()), this.rules.other.startAngleBracket.test(o) && (this.options.pedantic && !this.rules.other.endAngleBracket.test(r) ? o = o.slice(1) : o = o.slice(1, -1)), Yt(t2, { href: o && o.replace(this.rules.inline.anyPunctuation, "$1"), title: u && u.replace(this.rules.inline.anyPunctuation, "$1") }, t2[0], this.lexer, this.rules);
      }
    }
    reflink(e, n) {
      let t2 = e.charCodeAt(0);
      if (t2 !== 91 && t2 !== 33) return;
      let s;
      if ((s = this.rules.inline.reflink.exec(e)) || (s = this.rules.inline.nolink.exec(e))) {
        let r = s[0].charAt(0) === "!" ? 2 : 1;
        if (!this.options.pedantic && rn(e, s[1], r, this.rules, this)) return;
        let i = n[xe(s[2] || s[1], this.options.pedantic)];
        if (!i) {
          let o = s[0].charAt(0);
          return { type: "text", raw: o, text: o };
        }
        return Yt(s, i, s[0], this.lexer, this.rules);
      }
    }
    emStrong(e, n, t2 = "") {
      let s = e[0];
      if (s !== "*" && s !== "_") return;
      let r = n.length - e.length, i = Me(this, n, s);
      if (i <= r) return;
      let o = this.rules.inline.emStrongLDelim.exec(e);
      if (!o || !o[1] && !o[2] && !o[3] && !o[4]) return;
      let u = t2 === s, c = r;
      for (; !this.options.pedantic && c > 0 && n[c - 1] === s; ) c--;
      let l = [...n.slice(Math.max(0, c - 2), c)].at(-1) ?? "", h2 = l === "*" || l === "_" || this.rules.inline.punctuation.test(l);
      c < r && (t2 = l);
      let p = c < r ? h2 : t2 === "*" || t2 === "_" || this.rules.inline.punctuation.test(t2);
      if (o[4] && this.rules.other.unicodeAlphaNumeric.test(t2)) return;
      let f = o[1] || o[3] || "";
      if (!f || !t2 || p) {
        let d = [...o[0]].length - 1, P, x, L = d, $ = 0, k = 0, E = 0, m = 0, z = s === "*" ? "_" : "*", b = r - c + d, R = !this.options.pedantic && !!l.trim() && (!!f || s === "*" && !h2), S = s === "*" ? this.rules.inline.emStrongRDelimAst : this.rules.inline.emStrongRDelimUnd, M = r + d;
        if (i < M) return;
        n = n.slice(-1 * e.length + d);
        let C = i - M;
        for (S.lastIndex = 0; (o = S.exec(n)) !== null && !(o.index > C); ) {
          if (P = o[1] || o[2] || o[3] || o[4] || o[5] || o[6], !P) continue;
          x = [...P].length;
          let G = x > L - d, I = x <= k && !!((E + x) % 3 || !(E % 3 || x % 3));
          if (I) {
            for (; m < o.index && n[m] !== z; ) m++;
            I = m >= o.index;
          }
          if (o[3] || o[4]) {
            L += x;
            continue;
          } else if ((o[5] || o[6] || R && G) && b % 3 && !((b + x) % 3)) {
            if (u && (o[5] || o[6])) break;
            I ? ($ -= x, k -= x) : ($ += x, !this.options.pedantic && (o[5] || o[6]) && (k += x, E = x));
            continue;
          }
          if (I && L <= x) {
            if (x !== k || S.lastIndex > C) break;
            k = 0, $ -= x, C = n.indexOf(s, S.lastIndex);
            continue;
          }
          if (L -= x, G && (k = 0), L > 0) continue;
          x = Math.min(x, x + L + $);
          let y = [...o[0]][0].length, T = e.slice(0, d + o.index + y + x);
          if (Math.min(d, x) % 2) {
            let A = T.slice(1, -1);
            return { type: "em", raw: T, text: A, tokens: this.lexer.inlineTokens(A) };
          }
          let F = T.slice(2, -2);
          return { type: "strong", raw: T, text: F, tokens: this.lexer.inlineTokens(F) };
        }
      }
    }
    codespan(e) {
      if (e.charCodeAt(0) !== 96) return;
      let n = this.rules.inline.code.exec(e);
      if (n) {
        let t2 = n[2].replace(this.rules.other.newLineCharGlobal, " "), s = this.rules.other.nonSpaceChar.test(t2), r = this.rules.other.startingSpaceChar.test(t2) && this.rules.other.endingSpaceChar.test(t2);
        return s && r && (t2 = t2.substring(1, t2.length - 1)), { type: "codespan", raw: n[0], text: t2 };
      }
    }
    br(e) {
      let n = e.charCodeAt(0);
      if (n !== 32 && n !== 92 && n !== 10) return;
      let t2 = this.rules.inline.br.exec(e);
      if (t2) return { type: "br", raw: t2[0] };
    }
    del(e, n, t2 = "") {
      if (e.charCodeAt(0) !== 126) return;
      let s = n.length - e.length, r = Be(this, n);
      if (r <= s) return;
      let i = this.rules.inline.delLDelim.exec(e);
      if (!i) return;
      if (!(i[1] || "") || !t2 || t2 === "*" || t2 === "_" || s > 0 && n[s - 1] === "_" || this.rules.inline.punctuation.test(t2)) {
        let u = [...i[0]].length - 1, c, l, h2 = u, p = this.rules.inline.delRDelim, f = s + u;
        if (r < f) return;
        n = n.slice(-1 * e.length + u);
        let d = r - f;
        for (p.lastIndex = 0; (i = p.exec(n)) !== null && !(i.index > d); ) {
          if (c = i[1] || i[2] || i[3] || i[4] || i[5] || i[6], !c || (l = [...c].length, l !== u)) continue;
          if (i[3] || i[4]) {
            h2 += l;
            continue;
          }
          if (h2 -= l, h2 > 0) continue;
          l = Math.min(l, l + h2);
          let P = [...i[0]][0].length, x = e.slice(0, u + i.index + P + l), L = x.slice(u, -u);
          return { type: "del", raw: x, text: L, tokens: this.lexer.inlineTokens(L) };
        }
      }
    }
    autolink(e) {
      if (e.charCodeAt(0) !== 60) return;
      let n = this.rules.inline.autolink.exec(e);
      if (n) {
        let t2, s;
        return n[2] === "@" ? (t2 = n[1], s = "mailto:" + t2) : (t2 = n[1], s = t2), { type: "link", raw: n[0], text: t2, href: s, autolink: true, tokens: [{ type: "text", raw: t2, text: t2 }] };
      }
    }
    url(e) {
      let n;
      if (n = this.rules.inline.url.exec(e)) {
        let t2, s;
        return n[2] === "@" ? (t2 = n[0], s = "mailto:" + t2) : (t2 = n[0].slice(0, Ut(n[0])), n[1] === "www." ? s = "http://" + t2 : s = t2), { type: "link", raw: t2, text: t2, href: s, autolink: true, tokens: [{ type: "text", raw: t2, text: t2 }] };
      }
    }
    inlineText(e) {
      return dt(e, this.rules.inline.text, this.lexer.state.inRawBlock);
    }
  };
  function dt(a4, e, n) {
    let t2 = e.exec(a4);
    if (t2) return { type: "text", raw: t2[0], text: n ? t2[0] : Wt(t2[0]), escaped: n };
  }
  var q = class a2 {
    tokens;
    options;
    state;
    inlineQueue;
    tokenizer;
    #e;
    #t;
    #n = false;
    constructor(e) {
      this.tokens = [], this.tokens.links = /* @__PURE__ */ Object.create(null), this.options = e || j, this.options.tokenizer = this.options.tokenizer || new w(), this.tokenizer = this.options.tokenizer, this.tokenizer.options = this.options, this.tokenizer.lexer = this, this.inlineQueue = [], this.state = { inLink: false, inRawBlock: false, linkEmitted: false, linkParenPossible: true, top: true, inBlockquote: false };
      let n = { other: O, block: Te.normal, inline: J.normal };
      this.options.pedantic ? (n.block = Te.pedantic, n.inline = J.pedantic) : this.options.gfm && (n.block = Te.gfm, this.options.breaks ? n.inline = J.breaks : n.inline = J.gfm), this.tokenizer.rules = n;
    }
    #r(e, n) {
      let t2 = e === this.#t ? this.#n : e.raw.endsWith(`
`);
      e.raw += (t2 ? "" : `
`) + n, this.#t = e, this.#n = n.length > 0 ? n.endsWith(`
`) : true;
    }
    static get rules() {
      return { block: Te, inline: J };
    }
    static lex(e, n) {
      return new a2(n).lex(e);
    }
    static lexInline(e, n) {
      let t2 = new a2(n);
      return e.includes("\r") && (e = e.replace(O.carriageReturn, `
`)), t2.inlineTokens(e);
    }
    lex(e) {
      e = e.replace(O.carriageReturn, `
`), this.blockTokens(e, this.tokens);
      for (let n = 0; n < this.inlineQueue.length; n++) {
        let t2 = this.inlineQueue[n];
        this.state.inRawBlock = false, this.inlineTokens(t2.src, t2.tokens);
      }
      return this.inlineQueue = [], this.tokens;
    }
    blockTokens(e, n = [], t2 = false) {
      this.tokenizer.lexer = this;
      let s = this.state.lastToken;
      this.options.pedantic && (e = e.replace(O.tabCharGlobal, "    ").replace(O.spaceLine, ""));
      let r = false, i = 0, o = 1 / 0, u, c = this.options.gfm && !this.options.pedantic && this.tokenizer.paragraph === w.prototype.paragraph;
      for (; e; ) {
        if (e.length < o) o = e.length;
        else {
          this.#s(e.charCodeAt(0));
          break;
        }
        this.state.lastToken = n.at(-1);
        let l;
        if (this.options.extensions?.block?.some((p) => (l = p.call({ lexer: this }, e, n)) ? (e = e.substring(l.raw.length), n.push(l), r = false, true) : false)) continue;
        if (l = this.tokenizer.space(e)) {
          e = e.substring(l.raw.length);
          let p = n.at(-1);
          l.raw.length === 1 && p !== void 0 ? (p.raw += l.raw, p === this.#t && (this.#n = l.raw === `
`)) : (n.push(l), r = false);
          continue;
        }
        if (l = this.tokenizer.code(e)) {
          e = e.substring(l.raw.length);
          let p = n.at(-1);
          p?.type === "paragraph" || p?.type === "text" ? (this.#r(p, l.raw), p.text += `
` + l.text, this.inlineQueue.at(-1).src = p.text, r && l.raw.includes(`
`) && O.lheadingContInterrupt.test(l.raw) && (r = false)) : (n.push(l), r = false);
          continue;
        }
        if (l = this.tokenizer.fences(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.heading(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.hr(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.blockquote(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.list(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.html(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (l = this.tokenizer.def(e)) {
          e = e.substring(l.raw.length);
          let p = n.at(-1);
          p?.type === "paragraph" || p?.type === "text" ? (this.#r(p, l.raw), p.text += `
` + l.raw, this.inlineQueue.at(-1).src = p.text, r && l.raw.includes(`
`) && O.lheadingContInterrupt.test(l.raw) && (r = false)) : (this.tokens.links[l.tag] || (this.tokens.links[l.tag] = { href: l.href, title: l.title }), n.push(l), r = false);
          continue;
        }
        if (l = this.tokenizer.table(e)) {
          e = e.substring(l.raw.length), n.push(l), r = false;
          continue;
        }
        if (r && e.length < i && (r = false, i = 0), !r) {
          if (l = this.tokenizer.lheading(e)) {
            e = e.substring(l.raw.length), n.push(l), i = 0;
            continue;
          }
          this.state.lheadingTableStop ? (i = this.state.lheadingTableStop, this.state.lheadingTableStop = void 0) : i = 0;
        }
        let h2 = e;
        if (this.options.extensions?.startBlock) {
          let p = 1 / 0, f = e.slice(1), d;
          this.options.extensions.startBlock.forEach((P) => {
            d = P.call({ lexer: this }, f), typeof d == "number" && d >= 0 && (p = Math.min(p, d));
          }), p < 1 / 0 && p >= 0 && (h2 = e.substring(0, p + 1));
        }
        if (this.state.top && (l = this.tokenizer.paragraph(h2))) {
          let p = n.at(-1);
          (t2 || p === u && c) && p?.type === "paragraph" ? (this.#r(p, l.raw), p.text += `
` + l.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p.text, u = p) : (n.push(l), u = l), t2 = h2.length !== e.length, e = e.substring(l.raw.length), r = false;
          continue;
        }
        if (l = this.tokenizer.text(e)) {
          e = e.substring(l.raw.length), e.indexOf(`
`, 1) !== -1 && (this.#e ??= !this.options.pedantic && this.tokenizer.lheading === w.prototype.lheading && this.tokenizer.space === w.prototype.space && this.tokenizer.code === w.prototype.code && this.tokenizer.hr === w.prototype.hr && this.tokenizer.list === w.prototype.list && this.tokenizer.html === w.prototype.html && this.tokenizer.def === w.prototype.def && this.tokenizer.table === w.prototype.table && this.tokenizer.text === w.prototype.text, this.#e && (r ? O.lheadingLineInterrupt.test(l.raw) && (r = false) : !O.lheadingStartBlocker.test(l.raw) && !O.lheadingLineInterrupt.test(l.raw) && (r = true)));
          let p = n.at(-1);
          p?.type === "text" ? (this.#r(p, l.raw), p.text += `
` + l.text, this.inlineQueue.pop(), this.inlineQueue.at(-1).src = p.text) : n.push(l);
          continue;
        }
        if (e) {
          this.#s(e.charCodeAt(0));
          break;
        }
      }
      return this.state.top = true, this.state.rejectedTable = void 0, this.state.lastToken = s, n;
    }
    inline(e, n = []) {
      return this.inlineQueue.push({ src: e, tokens: n }), n;
    }
    #o(e) {
      if (!e.includes("[")) return false;
      let n = this.tokenizer.rules.inline.link;
      for (let t2 of e.matchAll(this.tokenizer.rules.inline.blockSkip)) if (n.test(t2[0]) && e.charAt(t2.index - 1) !== "!") return true;
      for (let t2 of e.matchAll(this.tokenizer.rules.inline.reflinkSearch)) {
        let s = t2[0], r = s.lastIndexOf("[");
        if (!(s.charAt(0) === "!" || !Object.hasOwn(this.tokens.links, xe(s.slice(r + 1, -1), this.options.pedantic))) && !(r > 1 && this.#o(s.slice(1, r - 1)))) return true;
      }
      return false;
    }
    inlineTokens(e, n = []) {
      this.tokenizer.lexer = this;
      let t2 = this.state.linkParenPossible;
      this.state.linkParenPossible = e.includes(")");
      try {
        return this.#l(e, n);
      } finally {
        this.state.linkParenPossible = t2;
      }
    }
    #l(e, n) {
      let t2 = e.includes("*") || e.includes("_") || e.includes("~"), s = e.indexOf("<"), r = s !== -1 && e.indexOf("<", s + 1) !== -1 ? { src: e, currentSrc: e } : void 0, i = this.tokenizer.emStrong === w.prototype.emStrong && this.tokenizer.del === w.prototype.del, o = t2 || this.options.hooks?.emStrongMask || !i ? this.#c(e, r) : e;
      if (!t2 && !r) return this.#a(e, o, n, false);
      let u = t2 && i && !this.options.extensions?.inline?.length && this.tokenizer.escape === w.prototype.escape && this.tokenizer.tag === w.prototype.tag && this.tokenizer.link === w.prototype.link && this.tokenizer.reflink === w.prototype.reflink && this.tokenizer.codespan === w.prototype.codespan && this.tokenizer.br === w.prototype.br && this.tokenizer.autolink === w.prototype.autolink && this.tokenizer.url === w.prototype.url && this.tokenizer.inlineText === w.prototype.inlineText, c = this.tokenizer;
      Qt(c, t2 ? o : void 0, r);
      try {
        return this.#a(e, o, n, u, r);
      } finally {
        Kt(c);
      }
    }
    #i(e, n) {
      let t2 = e.at(-1);
      t2?.type === "text" && !!t2.escaped === this.state.inRawBlock ? (t2.raw += n, t2.text += n) : e.push({ type: "text", raw: n, text: n, escaped: this.state.inRawBlock });
    }
    #a(e, n, t2, s, r) {
      let i = this.tokenizer.url === w.prototype.url && this.tokenizer.inlineText === w.prototype.inlineText && vt(this.tokenizer.rules.inline), o = e.length, u = i && e.includes("@") ? e.matchAll(i.bare) : void 0, c = u?.next().value, l = false, h2 = "", p = 1 / 0, f = -1;
      for (; e; ) {
        if (r && (r.currentSrc = e), e.length < p) p = e.length;
        else {
          this.#s(e.charCodeAt(0));
          break;
        }
        l || (h2 = ""), l = false;
        let d;
        if (this.options.extensions?.inline?.some((k) => (d = k.call({ lexer: this }, e, t2)) ? (e = e.substring(d.raw.length), t2.push(d), true) : false)) continue;
        if (d = this.tokenizer.escape(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.tag(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.link(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.reflink(e, this.tokens.links)) {
          e = e.substring(d.raw.length);
          let k = t2.at(-1);
          d.type === "text" && k?.type === "text" ? (k.raw += d.raw, k.text += d.text) : t2.push(d);
          continue;
        }
        let P = s ? e[0] : "";
        if (P === "*" || P === "_") {
          let k = n.length - e.length;
          if (Me(this.tokenizer, n, P) <= k) {
            let m = 1;
            for (; m < e.length && e.charCodeAt(m) === P.charCodeAt(0); ) m++;
            this.#i(t2, e.substring(0, m)), e = e.substring(m), h2 = P, l = true;
            continue;
          } else if (k >= f) {
            let m = false;
            if (P === "_" && u && !this.state.inLink) {
              for (; c && c.index + c[0].length <= k; ) c = u.next().value;
              m = !!c && c.index + c[1].length <= k;
            }
            if (!m) {
              let z = 1;
              for (; z < e.length && e.charCodeAt(z) === P.charCodeAt(0); ) z++;
              if (f = k + z, z > 2) {
                let b = Xt(this.tokenizer, n, P, k + z), R = z - b;
                if (R > 0) {
                  this.#i(t2, e.slice(0, R)), e = e.slice(R), P !== "_" && (h2 = P), l = true;
                  continue;
                }
              }
            }
          }
        } else if (P === "~") {
          let k = n.length - e.length;
          if (Be(this.tokenizer, n) <= k) {
            let m = 1;
            for (; m < e.length && e.charCodeAt(m) === 126; ) m++;
            this.#i(t2, e.substring(0, m)), e = e.substring(m), h2 = P, l = true;
            continue;
          }
        }
        if (d = this.tokenizer.emStrong(e, n, h2)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.codespan(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.br(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.del(e, n, h2)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        if (d = this.tokenizer.autolink(e)) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        let x = 1 / 0, L = 1 / 0;
        if (u && !this.state.inLink) {
          let k = o - e.length;
          for (; c && c.index + c[0].length <= k; ) c = u.next().value;
          c && (x = c.index + c[1].length - k, L = c.index + c[0].length - k);
        }
        if (!this.state.inLink && (!i || x <= 0 || i.urlStart.test(e)) && (d = this.tokenizer.url(e))) {
          e = e.substring(d.raw.length), t2.push(d);
          continue;
        }
        let $ = e;
        if (this.options.extensions?.startInline) {
          let k = 1 / 0, E = e.slice(1), m;
          this.options.extensions.startInline.forEach((z) => {
            m = z.call({ lexer: this }, E), typeof m == "number" && m >= 0 && (k = Math.min(k, m));
          }), k < 1 / 0 && k >= 0 && ($ = e.substring(0, k + 1));
        }
        if (x > 0 && L < $.length && ($ = $.slice(0, x)), d = i ? dt($, i.text, this.state.inRawBlock) : this.tokenizer.inlineText($), d) {
          if (e = e.substring(d.raw.length), d.raw.slice(-1) !== "_") {
            let E = d.raw, m = E.charCodeAt(E.length - 1);
            h2 = m >= 56320 && m <= 57343 && E.length >= 2 && E.charCodeAt(E.length - 2) >= 55296 && E.charCodeAt(E.length - 2) <= 56319 ? E.slice(-2) : E.slice(-1);
          }
          l = true;
          let k = t2.at(-1);
          k?.type === "text" ? (k.raw += d.raw, k.text += d.text) : t2.push(d);
          continue;
        }
        if (e) {
          this.#s(e.charCodeAt(0));
          break;
        }
      }
      return t2;
    }
    #u(e, n, t2) {
      let { blockSkip: s, tag: r, autolink: i } = this.tokenizer.rules.inline, o = r === Ne, u = i === ht, c = t2 && e !== n, l = "", h2 = 0, p;
      for (s.lastIndex = 0; p = s.exec(e); ) {
        let f = p.index + (p[2] ? p[2].length : 0), d = p.index + p[0].length;
        if (e.charAt(f) === "<") {
          let P = !o || !t2 || we(t2, f), x = !u || !t2 || p[0] !== "<" || c && (t2.lastGt ??= n.lastIndexOf(">")) > f;
          if (!P && !x) {
            s.lastIndex = f + 1;
            continue;
          }
          let L = n.slice(f), $ = P && r.exec(L) || x && i.exec(L);
          if (!$) {
            s.lastIndex = f + 1;
            continue;
          }
          d = f + $[0].length, s.lastIndex = d;
        }
        l += e.slice(h2, f) + "[" + "a".repeat(d - f - 2) + "]", h2 = d;
      }
      return l + e.slice(h2);
    }
    #c(e, n) {
      let t2 = e;
      if (this.tokens.links && e.includes("[")) {
        let s = this.tokenizer.rules.inline.reflinkSearch, r = (i) => {
          let o = i.lastIndexOf("[");
          if (!Object.hasOwn(this.tokens.links, xe(i.slice(o + 1, -1), this.options.pedantic))) return i;
          if (o > 1 && i.charAt(0) !== "!") {
            let u = i.slice(1, o - 1);
            if (this.#o(u)) return "[" + u.replace(s, r) + "][" + "a".repeat(i.length - o - 2) + "]";
          }
          return "[" + "a".repeat(i.length - 2) + "]";
        };
        t2 = t2.replace(s, r);
      }
      return t2 = t2.replace(this.tokenizer.rules.inline.anyPunctuationOutsideCode, (s, r, i) => i ? "+".repeat(s.length) : r ? r + s.slice(r.length, -r.length).replaceAll("`", "+") + r : s), t2 = this.#u(t2, e, n), t2 = this.options.hooks?.emStrongMask?.call({ lexer: this }, t2) ?? t2, t2;
    }
    #s(e) {
      let n = "Infinite loop on byte: " + e;
      if (this.options.silent) console.error(n);
      else throw new Error(n);
    }
  };
  function ft(a4, e = false) {
    let n;
    for (let t2 = 0; t2 < a4.length; t2++) {
      let s = a4[t2], r = s;
      if (s.type === "codespan" || s.type === "escape" || e && s.type === "text") {
        let i = D(s.text, true);
        i !== s.text && (r = { ...s, text: i });
      } else if (s.type === "link" && s.autolink) {
        let i = D(s.text, true), o = s.tokens, u = o && (o.length === 1 && o[0].type === "text" && o[0].text === s.text ? i !== s.text ? [{ ...o[0], text: i }] : o : ft(o, true));
        (i !== s.text || u !== o) && (r = u !== o ? { ...s, text: i, tokens: u } : { ...s, text: i });
      } else if ("tokens" in s && s.tokens) {
        let i = ft(s.tokens, e);
        i !== s.tokens && (r = { ...s, tokens: i });
      }
      r !== s ? (n || (n = a4.slice(0, t2)), n.push(r)) : n && n.push(s);
    }
    return n || a4;
  }
  var K = class {
    options;
    parser;
    constructor(e) {
      this.options = e || j;
    }
    space(e) {
      return "";
    }
    code({ text: e, lang: n, escaped: t2 }) {
      let s = (n || "").trim().match(O.notSpaceStart)?.[0], r = e ? e.replace(O.endingNewline, "") + `
` : "";
      return s ? '<pre><code class="language-' + D(s) + '">' + (t2 ? r : D(r, true)) + `</code></pre>
` : "<pre><code>" + (t2 ? r : D(r, true)) + `</code></pre>
`;
    }
    blockquote({ tokens: e }) {
      return `<blockquote>
${this.parser.parse(e)}</blockquote>
`;
    }
    html({ text: e }) {
      return e;
    }
    def(e) {
      return "";
    }
    heading({ tokens: e, depth: n }) {
      return `<h${n}>${this.parser.parseInline(e)}</h${n}>
`;
    }
    hr(e) {
      return `<hr>
`;
    }
    list(e) {
      let n = e.ordered, t2 = e.start, s = "";
      for (let o = 0; o < e.items.length; o++) {
        let u = e.items[o];
        s += this.listitem(u);
      }
      let r = n ? "ol" : "ul", i = n && t2 !== 1 ? ' start="' + t2 + '"' : "";
      return "<" + r + i + `>
` + s + "</" + r + `>
`;
    }
    listitem(e) {
      return `<li>${this.parser.parse(e.tokens)}</li>
`;
    }
    checkbox({ checked: e }) {
      return "<input " + (e ? 'checked="" ' : "") + 'disabled="" type="checkbox"> ';
    }
    paragraph({ tokens: e }) {
      return `<p>${this.parser.parseInline(e)}</p>
`;
    }
    table(e) {
      let n = "", t2 = "";
      for (let r = 0; r < e.header.length; r++) t2 += this.tablecell(e.header[r]);
      n += this.tablerow({ text: t2 });
      let s = "";
      for (let r = 0; r < e.rows.length; r++) {
        let i = e.rows[r];
        t2 = "";
        for (let o = 0; o < i.length; o++) t2 += this.tablecell(i[o]);
        s += this.tablerow({ text: t2 });
      }
      return s && (s = `<tbody>${s}</tbody>`), `<table>
<thead>
` + n + `</thead>
` + s + `</table>
`;
    }
    tablerow({ text: e }) {
      return `<tr>
${e}</tr>
`;
    }
    tablecell(e) {
      let n = this.parser.parseInline(e.tokens), t2 = e.header ? "th" : "td";
      return (e.align ? `<${t2} align="${e.align}">` : `<${t2}>`) + n + `</${t2}>
`;
    }
    strong({ tokens: e }) {
      return `<strong>${this.parser.parseInline(e)}</strong>`;
    }
    em({ tokens: e }) {
      return `<em>${this.parser.parseInline(e)}</em>`;
    }
    codespan({ text: e }) {
      return `<code>${D(e, true)}</code>`;
    }
    br(e) {
      return "<br>";
    }
    del({ tokens: e }) {
      return `<del>${this.parser.parseInline(e)}</del>`;
    }
    link({ href: e, title: n, text: t2, tokens: s, autolink: r }) {
      let i = r ? D(t2, true) : this.parser.parseInline(s), o = it(e);
      if (o === null) return i;
      e = D(o, r);
      let u = '<a href="' + e + '"';
      return n && (u += ' title="' + D(n) + '"'), u += ">" + i + "</a>", u;
    }
    image({ href: e, title: n, text: t2, tokens: s }) {
      s && (t2 = this.parser.parseInline(ft(s), this.parser.textRenderer));
      let r = it(e);
      if (r === null) return D(t2);
      e = r;
      let i = `<img src="${D(e)}" alt="${D(t2)}"`;
      return n && (i += ` title="${D(n)}"`), i += ">", i;
    }
    text(e) {
      return "tokens" in e && e.tokens ? this.parser.parseInline(e.tokens) : "escaped" in e && e.escaped ? e.text : D(e.text);
    }
  };
  var Y = class {
    parser;
    strong({ text: e, tokens: n }) {
      return n ? this.parser.parseInline(n, this) : e;
    }
    em({ text: e, tokens: n }) {
      return n ? this.parser.parseInline(n, this) : e;
    }
    codespan({ text: e }) {
      return e;
    }
    del({ text: e, tokens: n }) {
      return n ? this.parser.parseInline(n, this) : e;
    }
    html({ text: e }) {
      return e;
    }
    text({ text: e }) {
      return e;
    }
    link({ text: e, tokens: n }) {
      return n ? this.parser.parseInline(n, this) : e;
    }
    image({ text: e, tokens: n }) {
      return n ? this.parser.parseInline(n, this) : e;
    }
    br() {
      return `
`;
    }
    checkbox({ raw: e }) {
      return e;
    }
  };
  var H = class a3 {
    options;
    renderer;
    textRenderer;
    constructor(e) {
      this.options = e || j, this.options.renderer = this.options.renderer || new K(), this.renderer = this.options.renderer, this.renderer.options = this.options, this.renderer.parser = this, this.textRenderer = new Y(), this.textRenderer.parser = this;
    }
    static parse(e, n) {
      return new a3(n).parse(e);
    }
    static parseInline(e, n) {
      return new a3(n).parseInline(e);
    }
    parse(e) {
      this.renderer.parser = this;
      let n = "";
      for (let t2 = 0; t2 < e.length; t2++) {
        let s = e[t2], r = this.options.extensions?.renderers;
        if (r && Object.hasOwn(r, s.type) && r[s.type]) {
          let o = s, u = r[o.type].call({ parser: this }, o);
          if (u !== false || !["space", "hr", "heading", "code", "table", "blockquote", "list", "checkbox", "html", "def", "paragraph", "text"].includes(o.type)) {
            n += u === false ? "" : u ?? "";
            continue;
          }
        }
        let i = s;
        switch (i.type) {
          case "space": {
            n += this.renderer.space(i);
            break;
          }
          case "hr": {
            n += this.renderer.hr(i);
            break;
          }
          case "heading": {
            n += this.renderer.heading(i);
            break;
          }
          case "code": {
            n += this.renderer.code(i);
            break;
          }
          case "table": {
            n += this.renderer.table(i);
            break;
          }
          case "blockquote": {
            n += this.renderer.blockquote(i);
            break;
          }
          case "list": {
            n += this.renderer.list(i);
            break;
          }
          case "checkbox": {
            n += this.renderer.checkbox(i);
            break;
          }
          case "html": {
            n += this.renderer.html(i);
            break;
          }
          case "def": {
            n += this.renderer.def(i);
            break;
          }
          case "paragraph": {
            n += this.renderer.paragraph(i);
            break;
          }
          case "text": {
            n += this.renderer.text(i);
            break;
          }
          default: {
            let o = 'Token with "' + i.type + '" type was not found.';
            if (this.options.silent) return console.error(o), "";
            throw new Error(o);
          }
        }
      }
      return n;
    }
    parseInline(e, n = this.renderer) {
      n.parser = this;
      let t2 = "";
      for (let s = 0; s < e.length; s++) {
        let r = e[s], i = this.options.extensions?.renderers;
        if (i && Object.hasOwn(i, r.type) && i[r.type]) {
          let u = i[r.type].call({ parser: this }, r);
          if (u !== false || !["escape", "html", "link", "image", "checkbox", "strong", "em", "codespan", "br", "del", "text"].includes(r.type)) {
            t2 += u === false ? "" : u ?? "";
            continue;
          }
        }
        let o = r;
        switch (o.type) {
          case "escape": {
            t2 += n.text(o);
            break;
          }
          case "html": {
            t2 += n.html(o);
            break;
          }
          case "link": {
            t2 += n.link(o);
            break;
          }
          case "image": {
            t2 += n.image(o);
            break;
          }
          case "checkbox": {
            t2 += n.checkbox(o);
            break;
          }
          case "strong": {
            t2 += n.strong(o);
            break;
          }
          case "em": {
            t2 += n.em(o);
            break;
          }
          case "codespan": {
            t2 += n.codespan(o);
            break;
          }
          case "br": {
            t2 += n.br(o);
            break;
          }
          case "del": {
            t2 += n.del(o);
            break;
          }
          case "text": {
            t2 += n.text(o);
            break;
          }
          default: {
            let u = 'Token with "' + o.type + '" type was not found.';
            if (this.options.silent) return console.error(u), "";
            throw new Error(u);
          }
        }
      }
      return t2;
    }
  };
  var Z = class {
    options;
    block;
    constructor(e) {
      this.options = e || j;
    }
    static passThroughHooks = /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens", "emStrongMask"]);
    static passThroughHooksRespectAsync = /* @__PURE__ */ new Set(["preprocess", "postprocess", "processAllTokens"]);
    preprocess(e) {
      return e;
    }
    postprocess(e) {
      return e;
    }
    processAllTokens(e) {
      return e;
    }
    emStrongMask(e) {
      return e;
    }
    provideLexer(e = this.block) {
      return e ? q.lex : q.lexInline;
    }
    provideParser(e = this.block) {
      return e ? H.parse : H.parseInline;
    }
  };
  var gr = /* @__PURE__ */ new Set(["options", "parser"]);
  var kr = /* @__PURE__ */ new Set(["options", "rules", "lexer"]);
  var mr = /* @__PURE__ */ new Set(["options", "block"]);
  function ne(a4, e) {
    if (Array.isArray(e)) for (let n = 0; n < e.length; n++) a4.push(e[n]);
    else a4.push(e);
  }
  var Pe = class {
    #e = 0;
    defaults = fe();
    options = this.setOptions;
    parse = this.#t(true);
    parseInline = this.#t(false);
    Parser = H;
    Renderer = K;
    TextRenderer = Y;
    Lexer = q;
    Tokenizer = w;
    Hooks = Z;
    constructor(...e) {
      this.use(...e);
    }
    walkTokens(e, n) {
      return this.walkTokensWithExtensions(e, n, this.defaults.extensions);
    }
    walkTokensWithExtensions(e, n, t2) {
      let s = [];
      for (let r of e) switch (ne(s, n.call(this, r)), r.type) {
        case "table": {
          let i = r;
          for (let o of i.header) ne(s, this.walkTokensWithExtensions(o.tokens, n, t2));
          for (let o of i.rows) for (let u of o) ne(s, this.walkTokensWithExtensions(u.tokens, n, t2));
          break;
        }
        case "list": {
          let i = r;
          ne(s, this.walkTokensWithExtensions(i.items, n, t2));
          break;
        }
        default: {
          let i = r, o = t2?.childTokens && Object.hasOwn(t2.childTokens, i.type) ? t2.childTokens[i.type] : void 0;
          o ? o.forEach((u) => {
            if (i[u]) {
              let c = i[u].flat(1 / 0);
              ne(s, this.walkTokensWithExtensions(c, n, t2));
            }
          }) : i.tokens && ne(s, this.walkTokensWithExtensions(i.tokens, n, t2));
        }
      }
      return s;
    }
    use(...e) {
      let n = this.defaults.extensions || { renderers: /* @__PURE__ */ Object.create(null), childTokens: /* @__PURE__ */ Object.create(null) };
      return e.forEach((t2) => {
        let s = { ...t2 };
        if (s.async = this.defaults.async || s.async || false, t2.extensions && (t2.extensions.forEach((r) => {
          if (!r.name) throw new Error("extension name required");
          if ("renderer" in r && r.renderer) {
            let i = r.renderer, o = n.renderers[r.name];
            o ? n.renderers[r.name] = function(...u) {
              let c = i.apply(this, u);
              return c === false && (c = o.apply(this, u)), c;
            } : n.renderers[r.name] = i;
          }
          if ("tokenizer" in r && r.tokenizer) {
            if (!r.level || r.level !== "block" && r.level !== "inline") throw new Error("extension level must be 'block' or 'inline'");
            let i = n[r.level];
            i ? i.unshift(r.tokenizer) : n[r.level] = [r.tokenizer], r.start && (r.level === "block" ? n.startBlock ? n.startBlock.push(r.start) : n.startBlock = [r.start] : r.level === "inline" && (n.startInline ? n.startInline.push(r.start) : n.startInline = [r.start]));
          }
          "childTokens" in r && r.childTokens && (n.childTokens[r.name] = r.childTokens);
        }), s.extensions = n), t2.renderer) {
          let r = this.defaults.renderer || new K(this.defaults);
          for (let i in t2.renderer) {
            if (!(i in r) || i in Object.prototype) throw new Error(`renderer '${i}' does not exist`);
            if (gr.has(i)) continue;
            let o = i, u = t2.renderer[o];
            if (u === void 0) continue;
            let c = r[o];
            r[o] = (...l) => {
              let h2 = u.apply(r, l);
              return h2 === false && (h2 = c.apply(r, l)), h2 === false ? "" : h2 ?? "";
            };
          }
          s.renderer = r;
        }
        if (t2.tokenizer) {
          let r = this.defaults.tokenizer || new w(this.defaults);
          for (let i in t2.tokenizer) {
            if (!(i in r) || i in Object.prototype) throw new Error(`tokenizer '${i}' does not exist`);
            if (kr.has(i)) continue;
            let o = i, u = t2.tokenizer[o];
            if (u === void 0) continue;
            let c = r[o];
            r[o] = (...l) => {
              let h2 = u.apply(r, l);
              return h2 === false && (h2 = c.apply(r, l)), h2;
            };
          }
          s.tokenizer = r;
        }
        if (t2.hooks) {
          let r = this.defaults.hooks || new Z();
          for (let i in t2.hooks) {
            if (!(i in r) || i in Object.prototype) throw new Error(`hook '${i}' does not exist`);
            if (mr.has(i)) continue;
            let o = i, u = t2.hooks[o];
            if (u === void 0) continue;
            let c = r[o];
            if (Z.passThroughHooks.has(i)) {
              let l = Z.passThroughHooksRespectAsync.has(i);
              r[o] = function(h2) {
                let p = (this && typeof this == "object" ? "options" in this && this.options ? this : "lexer" in this ? this.lexer?.options?.hooks : void 0 : void 0) ?? r;
                if (l && p.options.async) return (async () => {
                  let d = await u.call(p, h2);
                  return c.call(p, d);
                })();
                let f = u.call(p, h2);
                return c.call(p, f);
              };
            } else r[o] = function(...l) {
              let h2 = this && typeof this == "object" && this.options ? this : r;
              if (h2.options.async) return (async () => {
                let f = await u.apply(h2, l);
                return f === false && (f = await c.apply(h2, l)), f;
              })();
              let p = u.apply(h2, l);
              return p === false && (p = c.apply(h2, l)), p;
            };
          }
          s.hooks = r;
        }
        if (t2.walkTokens) {
          let r = this.defaults.walkTokens, i = t2.walkTokens;
          s.walkTokens = function(o) {
            let u = [];
            return ne(u, i.call(this, o)), r && ne(u, r.call(this, o)), u;
          };
        }
        this.defaults = { ...this.defaults, ...s };
      }), this;
    }
    setOptions(e) {
      return this.defaults = { ...this.defaults, ...e }, this;
    }
    lexer(e, n) {
      return q.lex(e, n ?? this.defaults);
    }
    parser(e, n) {
      return H.parse(e, n ?? this.defaults);
    }
    #t(e) {
      return (t2, s) => {
        let r = { ...s }, i = { ...this.defaults, ...r }, o = this.#n(!!i.silent, !!i.async);
        if (this.defaults.async === true && r.async === false) return o(new Error("marked(): The async option was set to true by an extension. Remove async: false from the parse options object to return a Promise."));
        if (typeof t2 > "u" || t2 === null) return o(new Error("marked(): input parameter is undefined or null"));
        if (typeof t2 != "string") return o(new Error("marked(): input parameter is of type " + Object.prototype.toString.call(t2) + ", string expected"));
        if (i.hooks && ((i.async || this.#e || i.hooks !== this.defaults.hooks) && Object.getPrototypeOf(i.hooks) === Z.prototype && (i.hooks = Object.assign(Object.create(Z.prototype), i.hooks)), i.hooks.options = i, i.hooks.block = e), i.async) return (async () => {
          let c = i.hooks ? await i.hooks.preprocess(t2) : t2, h2 = await (i.hooks ? await i.hooks.provideLexer(e) : e ? q.lex : q.lexInline)(c, i), p = i.hooks ? await i.hooks.processAllTokens(h2) : h2;
          i.walkTokens && await Promise.all(this.walkTokensWithExtensions(p, i.walkTokens, i.extensions));
          let d = await (i.hooks ? await i.hooks.provideParser(e) : e ? H.parse : H.parseInline)(p, i);
          return i.hooks ? await i.hooks.postprocess(d) : d;
        })().catch(o);
        let u = i.hooks;
        try {
          u && (this.#e++, t2 = u.preprocess(t2));
          let l = (i.hooks ? i.hooks.provideLexer(e) : e ? q.lex : q.lexInline)(t2, i);
          i.hooks && (l = i.hooks.processAllTokens(l)), i.walkTokens && this.walkTokensWithExtensions(l, i.walkTokens, i.extensions);
          let p = (i.hooks ? i.hooks.provideParser(e) : e ? H.parse : H.parseInline)(l, i);
          return i.hooks && (p = i.hooks.postprocess(p)), p;
        } catch (c) {
          return o(c);
        } finally {
          u && this.#e--;
        }
      };
    }
    #n(e, n) {
      return (t2) => {
        let s = t2 instanceof Error ? t2 : new Error(String(t2)), r = s.message + `
Please report this to https://github.com/markedjs/marked.`;
        if (e) {
          let i = "<p>An error occurred:</p><pre>" + D(r, true) + "</pre>";
          return n ? Promise.resolve(i) : i;
        }
        try {
          s.message = r;
        } catch {
        }
        if (n) return Promise.reject(s);
        throw s;
      };
    }
  };
  var ce = new Pe();
  function _(a4, e) {
    return ce.parse(a4, e);
  }
  function xr(a4, e) {
    return ce.parseInline(a4, e);
  }
  _.options = _.setOptions = function(a4) {
    return ce.setOptions(a4), _.defaults = ce.defaults, Ue(_.defaults), _;
  };
  _.getDefaults = fe;
  _.defaults = j;
  function br(...a4) {
    return ce.use(...a4), _.defaults = ce.defaults, Ue(_.defaults), _;
  }
  _.use = br;
  _.walkTokens = function(a4, e) {
    return ce.walkTokens(a4, e);
  };
  _.parseInline = xr;
  _.Parser = H;
  _.parser = H.parse;
  _.Renderer = K;
  _.TextRenderer = Y;
  _.Lexer = q;
  _.lexer = q.lex;
  _.Tokenizer = w;
  _.Hooks = Z;
  _.parse = _;
  var cs = _.options;
  var ps = _.setOptions;
  var hs = _.walkTokens;
  var ds = _.parseInline;
  var gs = H.parse;
  var ks = q.lex;

  // browser/src/host/room-files.ts
  function resolveRoomFile(cwd, href) {
    const [destination, fragment] = href.split("#", 2);
    if (!destination || destination.includes("?")) return;
    let path;
    try {
      path = decodeURIComponent(destination).replace(/\\/g, "/");
    } catch {
      return;
    }
    if (path.trim() !== path || /[\u0000-\u001f\u007f]/.test(path) || path.startsWith("//")) return;
    const drive = /^[a-z]:\//i;
    const scheme = /^[a-z][a-z\d+.-]*:/i.exec(path)?.[0];
    const suffix = fragment === void 0 ? /:(\d+)(?::\d+|-(\d+))?$/.exec(destination) : null;
    if (scheme && !drive.test(path) && !(scheme.includes(".") && suffix && path === scheme.slice(0, -1) + suffix[0])) return;
    if (suffix) path = path.slice(0, -suffix[0].length);
    const directory = cwd.replace(/\\/g, "/");
    if (!directory.startsWith("/") && !drive.test(directory)) return;
    const root = directory.replace(/\/+$/, "") + "/";
    if (path.startsWith("/") || drive.test(path)) {
      const prefix = path.slice(0, root.length);
      if (drive.test(root) ? prefix.toLowerCase() !== root.toLowerCase() : prefix !== root) return;
      path = path.slice(root.length);
    }
    const parts = [];
    for (const part of path.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (!parts.length) return;
        parts.pop();
      } else parts.push(part);
    }
    if (!parts.length) return;
    const file = { path: root + parts.join("/") };
    const location = suffix ?? /^L(\d+)(?:-L(\d+))?$/.exec(fragment ?? "");
    if (location) {
      const line2 = Number(location[1]);
      const end = Number(location[2] ?? line2);
      if (Number.isSafeInteger(line2) && line2 > 0 && Number.isSafeInteger(end) && end >= line2) file.line = line2;
    }
    return file;
  }
  function fileAddress(sessionId, file) {
    const path = file.path.split("/").map((part) => encodeURIComponent(part).replace(/%3A/g, ":")).join("/");
    return "dsh-resource://file/session/" + encodeURIComponent(sessionId) + "/" + path;
  }

  // browser/src/components/ReplyMarkdown.ts
  var headings = ["h1", "h2", "h3", "h4", "h5", "h6"];
  var cjk = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/u;
  var closing = new RegExp(String.raw`([\p{P}\p{S}]\*\*)(${cjk.source})`, "gu");
  var ReplyHooks = class extends Z {
    emStrongMask(mask) {
      return mask.replace(closing, (_2, end, next) => end + " ".repeat(next.length));
    }
  };
  var ReplyTokenizer = class extends w {
    emStrong(src, mask, previous = "") {
      return super.emStrong(src, mask, src.startsWith("**") && cjk.test(previous) ? "" : previous);
    }
  };
  function tableRow(cells, key, files) {
    return el("tr", { key }, cells.map((cell, index) => el(cell.header ? "th" : "td", {
      key: index,
      style: { textAlign: cell.align ?? "start" }
    }, renderTokens(cell.tokens, files))));
  }
  function link(token, key, files) {
    const label3 = renderTokens(token.tokens);
    const href = token.autolink ? token.href : decodeHTMLStrict(token.href);
    if (files) {
      const file = resolveRoomFile(files.cwd, href);
      if (file) return el("button", {
        key,
        type: "button",
        className: "sqr-file-link",
        "data-action": "open-file",
        title: file.path + (file.line ? ":" + file.line : ""),
        onClick: () => files.open(file)
      }, label3);
    }
    try {
      const url = new URL(href);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return el("a", {
          key,
          href: url.href,
          target: "_blank",
          rel: "noopener noreferrer",
          title: token.title ? decodeHTMLStrict(token.title) : void 0
        }, label3);
      }
    } catch {
    }
    return label3;
  }
  function renderTokens(tokens, files) {
    const children = (items) => renderTokens(items, files);
    return tokens.map((token, key) => {
      switch (token.type) {
        case "space":
        case "def":
          return null;
        case "text":
          return token.tokens ? children(token.tokens) : decodeHTMLStrict(token.text);
        case "escape":
          return token.text;
        case "html":
          return token.block ? el("div", { key, className: "sqr-literal" }, token.text) : token.text;
        case "image":
          return token.text || token.raw;
        case "link":
          return link(token, key, files);
        case "br":
        case "hr":
          return el(token.type, { key });
        case "heading":
          return el(headings[token.depth - 1], { key }, children(token.tokens));
        case "paragraph":
          return el("p", { key }, children(token.tokens));
        case "blockquote":
        case "strong":
        case "em":
        case "del":
          return el(token.type, { key }, children(token.tokens));
        case "codespan":
          return el("code", { key }, token.text);
        case "code": {
          const lang = token.lang?.split(/\s+/, 1)[0];
          return el(
            "pre",
            { key, dir: "ltr" },
            el("code", { className: lang && "language-" + lang }, token.text)
          );
        }
        case "list":
          return token.ordered ? el("ol", { key, start: typeof token.start === "number" ? token.start : void 0 }, children(token.items)) : el("ul", { key }, children(token.items));
        case "list_item":
          return el("li", { key }, children(token.tokens));
        case "checkbox":
          return el("input", { key, type: "checkbox", disabled: true, checked: token.checked });
        case "table":
          return el(
            "div",
            { key, className: "sqr-table-scroll" },
            el(
              "table",
              null,
              el("thead", null, tableRow(token.header, 0, files)),
              el("tbody", null, token.rows.map((row, index) => tableRow(row, index, files)))
            )
          );
      }
    });
  }
  function formatReply(text, files) {
    try {
      const tokens = q.lex(text, {
        gfm: true,
        breaks: true,
        ...text.includes("**") && cjk.test(text) && { hooks: new ReplyHooks(), tokenizer: new ReplyTokenizer() }
      });
      const first = tokens[0];
      if (tokens.length === 1 && first?.type === "paragraph" && first.tokens?.length === 1 && first.tokens[0]?.type === "text" && decodeHTMLStrict(first.tokens[0].text) === text) return null;
      const content = renderTokens(tokens, files);
      return content.some((node) => node !== null) ? el("div", { className: "sqr-markdown" }, content) : null;
    } catch {
      return null;
    }
  }
  function useMessageBody(text, member, files) {
    const [source, setSource] = hooks.useState(false);
    const formatted = hooks.useMemo(() => member && text ? formatReply(text, files) : null, [member, text, files]);
    return {
      content: source || !formatted ? text : formatted,
      toggle: formatted && el("button", {
        type: "button",
        className: "sqr-md-toggle",
        "data-action": "toggle-markdown",
        onClick: () => setSource((value) => !value)
      }, t(source ? "chat.preview" : "chat.source"))
    };
  }

  // browser/src/components/HistoryPanel.ts
  var empty = () => ({ entries: [], archives: [] });
  var short = (id) => id.slice(0, 8);
  function Entry({ row, filter, choose, messages, files }) {
    const m = row.message;
    const memberMessage = row.kind === "message.final" || row.kind === "message.transfer" || row.kind === "message.coordinator" || row.kind === "message.legacy" && !!row.memberId;
    const body = useMessageBody(m?.text, memberMessage, files);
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
    const at2 = m?.createdAt ?? row.recordedAt;
    const actor = row.kind === "message.coordinator" ? coordinatorLabel(m?.sender) : m?.sender === "User" ? t("chat.you") : m?.sender ?? row.memberName;
    const link2 = !!m || row.kind === "task.queued" || row.kind === "task.retry" || row.kind === "task.full";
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
        row.plan ? el(
          "span",
          { className: "sqr-badge", title: row.plan.planId + " · " + row.plan.nodeId },
          t("coord.plan") + " " + short(row.plan.planId) + " · v" + row.plan.revision + " · " + short(row.plan.nodeId),
          row.plan.rounds.length ? " · " + t("coord.round") + " " + row.plan.rounds.join(".") : ""
        ) : null,
        m?.model ? el("span", { className: "sqr-badge" }, [m.model, m.reasoningEffort].filter(Boolean).join(" · ")) : null,
        el("time", { dateTime: at2 }, new Date(at2).toLocaleString(language())),
        body.toggle
      ),
      row.trigger ? el(
        "div",
        { className: "sqr-history-trigger", dir: "auto" },
        el("strong", null, "#" + row.trigger.seq + " "),
        row.trigger.text
      ) : null,
      m ? el("div", { className: "sqr-history-body", dir: "auto" }, body.content) : null,
      el(
        "div",
        { className: "sqr-history-line sqr-history-actions" },
        execution ? el("code", { title: execution }, t("history.runId") + " " + short(execution)) : null,
        link2 && task && filter.taskId !== task ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "filter-task",
          onClick: () => choose({ taskId: task })
        }, t("history.task") + " " + short(task)) : null,
        link2 && root && filter.rootMessageId !== root ? el("button", {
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
        el("dl", null, refs.flatMap(([label3, value]) => [
          el("dt", { key: label3 }, t("history." + label3)),
          el("dd", { key: "v-" + label3 }, value)
        ])),
        row.detail ? el("div", null, t("history." + row.detail)) : null
      ) : null
    );
  }
  function HistoryPanel({ host, selection, files, sidebarOpener, navigate, denied }) {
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
        setError(code === "stale-page" ? "history.stale" : "history.failed");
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
        sidebarOpener,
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
        room ? el("ol", { className: "sqr-history-list" }, page.entries.map((row) => h(Entry, {
          key: row.roomEventSeq,
          row,
          filter,
          choose,
          files,
          messages: view === "messages"
        }))) : page.archives.map((item) => el(
          "button",
          {
            key: item.id,
            type: "button",
            className: "sqr-archive-row",
            "data-action": "view-archive",
            onClick: () => navigate({ kind: "room", archived: true, room: item.id, name: item.name })
          },
          el("strong", null, item.name),
          el("time", { dateTime: item.archivedAt }, new Date(item.archivedAt).toLocaleString(language()))
        )),
        error ? el("div", { className: "sqr-banner", role: "alert" }, t(error)) : null,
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
      return "#" + msg.seq + " · " + new Date(msg.createdAt).toLocaleString(language()) + " · " + parts.map((s) => s.text).join("\n");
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
  function modelError(code) {
    switch (code) {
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
  function ModelPicker({ room, kind, transport, memberId, value, locked, inherited, disabled, load, watch, change }) {
    const { useState, useEffect } = hooks;
    const acp = kind === "kimi" || kind === "mcode" || kind === "agy";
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
      let active3 = true;
      void load({
        room,
        kind,
        ...transport && { transport },
        ...memberId && { memberId },
        ...provider && { provider },
        ...target && { model: target },
        ...acp && discover && { discover: true }
      }).then(({ catalog: catalog2 }) => {
        if (active3) setResult({ key, catalog: catalog2 });
      }).catch((error) => {
        if (active3) setResult({ key, error: errorCode(error) || "unknown" });
      });
      return () => {
        active3 = false;
      };
    }, [key, load, room, kind, transport, memberId, provider, target, acp, discover]);
    const current2 = result?.key === key ? result : void 0;
    const catalog = current2?.catalog;
    const loading = !current2;
    const providers = catalog?.providers ?? [];
    const models = catalog?.models ?? [];
    const exact = models.find((item) => item.id === value.model);
    const labels5 = models.filter((item) => item.label === value.model && item.id.toLowerCase() === value.model.toLowerCase());
    const selected = exact ?? (kind === "codex" && catalog?.status === "ready" && labels5.length === 1 ? labels5[0] : void 0);
    const needsProbe = acp && catalog?.status === "not-loaded";
    const waiting = loading || needsProbe;
    const manual = custom || customProvider || !waiting && !models.length;
    const manualProvider = customProvider || !loading && (!providers.length || !!value.provider && !providers.some((p) => p.id === value.provider));
    const incomplete = kind === "dsh" && !inherited && !!value.provider.trim() !== !!value.model.trim();
    const defaultModel = inherited?.model ?? catalog?.defaultModel;
    const active2 = !manual && !incomplete && (selected || !value.model && models.find((m) => m.id === defaultModel));
    const efforts = active2 ? active2.efforts : [];
    const sameModel = inherited && (!value.model || value.model === inherited.model);
    const defaultEffort = (sameModel ? inherited.reasoningEffort : void 0) ?? (active2 ? active2.defaultEffort : void 0);
    const empty2 = t("model.default");
    const idLabel = kind === "codex" ? t("members.codexModel") : kind === "dsh" ? t("members.modelDsh") : t("members.fieldModel");
    const status = loading ? t("model.loading") : current2.error ? modelError(current2.error) : catalog?.status === "authentication_required" ? t("model.login") : needsProbe ? t("model.probeHint") : catalog?.status === "unavailable" ? t("model.unavailable") : catalog?.status === "partial" ? t("model.partial") : "";
    function chooseModel(id) {
      setCustom(false);
      if (acp) {
        setSelectedAcp(id);
        if (models.length && (transport !== "cli" || kind !== "kimi")) setDiscover(true);
      }
      const pin = kind === "dsh" || kind === "codex" && !locked;
      let nextProvider = value.provider;
      if (id && pin) nextProvider ||= catalog?.provider ?? "";
      if (kind === "dsh" && !id && !locked) {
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
        }, manualProvider && kind === "dsh" && !locked ? el("input", {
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
          el("option", { value: "" }, loading ? t("model.loading") : (inherited?.model ? t("fork.inherit") : empty2) + (defaultModel ? " · " + defaultModel : "")),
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
          el("option", { value: "" }, waiting ? t("model.waiting") : sameModel && inherited.reasoningEffort ? t("fork.inherit") + " · " + inherited.reasoningEffort : efforts.length ? empty2 + (defaultEffort ? " · " + defaultEffort : "") : t("model.unknown")),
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
        locked ? el("span", { className: "sqr-field-note" }, t(inherited ? "fork.locked" : "model.locked")) : null,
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
        kind === "dsh" && providers.length && !customProvider && !locked ? el("button", {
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
    const alert = stale ? t("model.stale") : error && modelError(error);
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
        if (alive.current) setError(errorCode(cause) || "unknown");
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
      alert ? el("div", { role: "alert", className: "sqr-form-error" }, alert) : null,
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

  // browser/src/components/CodexPermissions.ts
  function FullAccessWarning({ policy, checked, disabled, onChange }) {
    return el(
      "div",
      { className: "sqr-full-access" },
      el("strong", null, t("permission.fullAccess") + " · danger-full-access"),
      el(
        "div",
        { role: "alert" },
        t("permission.fullRisk"),
        " ",
        policy === "never" ? t("permission.neverRisk") : t("permission.requestRisk")
      ),
      el(
        "label",
        { className: "sqr-check" },
        el("input", {
          type: "checkbox",
          checked,
          disabled,
          "data-action": "confirm-full-access",
          onChange: (event) => onChange(event.target.checked)
        }),
        t("permission.confirmFull"),
        " (approvalPolicy = " + policy + ")"
      )
    );
  }
  function PermissionConflict({ mismatch, blocked, interrupted }) {
    const { expected, actual } = mismatch;
    const unknown = t("permission.unconfirmed");
    return el(
      "span",
      { className: "sqr-permission-conflict", role: "alert" },
      el("strong", null, t("permission.mismatch")),
      el("span", null, t("permission.desired"), " · approvalPolicy = ", expected.approvalPolicy, " · sandbox = ", expected.sandbox),
      el(
        "span",
        null,
        t("permission.observed"),
        " · approvalPolicy = ",
        actual.approvalPolicy ?? unknown,
        " · sandbox.type = ",
        actual.sandbox ?? unknown
      ),
      el(
        "span",
        null,
        t(interrupted ? "permission.noReplay" : "permission.noTurn"),
        " ",
        t("permission.detach"),
        " ",
        t(interrupted ? "permission.retryRecovery" : blocked ? "permission.resave" : "permission.retryTurn")
      )
    );
  }

  // browser/src/components/AgyPermissions.ts
  function AgyBypassWarning({ checked, disabled, onChange }) {
    return el(
      "div",
      { className: "sqr-full-access" },
      el("strong", null, t("permission.agyBypass") + " · --dangerously-skip-permissions"),
      el("div", { role: "alert" }, t("permission.agyRisk")),
      el(
        "label",
        { className: "sqr-check" },
        el("input", {
          type: "checkbox",
          checked,
          disabled,
          "data-action": "confirm-agy-bypass",
          onChange: (event) => onChange(event.target.checked)
        }),
        t("permission.confirmAgy")
      )
    );
  }

  // browser/src/components/ForkPicker.ts
  var label = (key) => t("fork." + key);
  function ForkPicker({ draft, full, native, agy, change, check }) {
    const point = draft?.preview;
    const choice = (fork) => el("button", {
      type: "button",
      "aria-pressed": !!draft === fork,
      "data-action": fork ? "use-fork" : "use-new",
      onClick: () => {
        if (!!draft !== fork) change(fork ? { sourceId: "" } : void 0);
      }
    }, label(fork ? "branch" : "fresh"));
    return el(
      "div",
      { className: "sqr-fork" },
      el(
        "div",
        { className: "sqr-fork-source" },
        el("span", { className: "sqr-field-label" }, label("source")),
        el("div", { role: "group", "aria-label": label("source") }, choice(false), choice(true))
      ),
      draft ? el(
        "div",
        { className: "sqr-fork-body" },
        agy ? el("div", { className: "sqr-fork-notice" }, label("copyAgy")) : native ? el("div", { className: "sqr-fork-notice" }, label("copySession")) : null,
        el(
          "div",
          { className: "sqr-fork-input" },
          h(Field, { label: label(agy ? "agy" : native ? "session" : "id") }, el("input", {
            className: "sqr-input",
            "data-field": native || agy ? "fork-session" : "fork-thread",
            value: draft.sourceId,
            maxLength: 256,
            autoComplete: "off",
            autoCapitalize: "none",
            spellCheck: false,
            placeholder: label(native || agy ? "pasteSession" : "paste"),
            onChange: (e) => change({ sourceId: e.currentTarget.value })
          })),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "check-fork",
            disabled: !check || draft.checking || !draft.sourceId.trim(),
            onClick: check
          }, label(draft.checking ? "checking" : point ? "checked" : "check"))
        ),
        draft.errorKey ? el("div", { className: "sqr-form-error", role: "alert" }, t(draft.errorKey)) : null,
        point ? el(
          "div",
          { className: "sqr-fork-preview", role: "status" },
          el("strong", null, label(agy ? "updated" : "through") + " " + new Date(point.completedAt).toLocaleString(language())),
          el("span", null, [point.provider, point.model, point.reasoningEffort].filter(Boolean).join(" · ")),
          native ? el("span", null, label("preset") + " · " + (point.preset || label("defaultPreset"))) : null,
          point.active ? el("span", null, label("active")) : null,
          point.checkPrevious ? el("span", { className: "sqr-form-error" }, label("previous")) : null
        ) : null,
        el("div", { className: "sqr-fork-notice" }, label("privacy")),
        point && full ? el("label", { className: "sqr-check" }, el("input", {
          type: "checkbox",
          "data-field": "fork-history",
          checked: !!draft.includeEarlier,
          onChange: (e) => change({ ...draft, includeEarlier: e.currentTarget.checked, confirmed: false })
        }), label("history")) : null,
        point ? el("label", { className: "sqr-check" }, el("input", {
          type: "checkbox",
          "data-field": "fork-confirm",
          checked: !!draft.confirmed,
          onChange: (e) => change({ ...draft, confirmed: e.currentTarget.checked })
        }), label("confirm")) : null
      ) : null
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
    "danger-full-access": "permission.fullAccess",
    "on-request": "permission.onRequest"
  };
  function kindLabel(kind) {
    const key = "kind." + kind;
    const label3 = t(key);
    return label3 === key ? kind : label3;
  }
  function transportLabel(transport) {
    const key = "transport." + transport;
    const label3 = t(key);
    return label3 === key ? transport : label3;
  }
  function permissionLabel(value, label3, kind) {
    if (label3 !== void 0) return label3;
    if (kind === "agy") {
      if (value === "default") return t("permission.agyDefault");
      if (value === "accept-edits") return t("permission.agyAcceptEdits");
      if (value === "auto") return t("permission.agyAuto");
      if (value === "plan") return t("permission.agyPlan");
      if (value === "enabled") return t("permission.agyEnabled");
      if (value === "reject") return t("permission.agyReject");
      if (value === "bypassPermissions") return t("permission.agyBypass");
    }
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
      fork: void 0,
      kind,
      transport: routes.length === 1 ? routes[0].transport ?? "" : "",
      permission: "",
      additional: {},
      confirmedFullAccess: false,
      allowQuestions: false,
      model: "",
      reasoningEffort: "",
      preset: "",
      provider: ""
    };
  }
  function selectTransport(form, transport, backends) {
    if (!routesForKind(backends, form.kind).some((route) => route.transport === transport)) return form;
    return { ...form, fork: void 0, transport, permission: "", additional: {}, confirmedFullAccess: false, allowQuestions: false, model: "", reasoningEffort: "", preset: "", provider: "" };
  }
  function needsConsent(form) {
    return form.kind === "codex" && form.transport === "app-server" && form.permission === "danger-full-access" || form.kind === "agy" && form.permission === "bypassPermissions";
  }
  var HANDLE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
  function effectiveHandle(form) {
    return (form.handle.trim() === "" ? form.name.trim() : form.handle.trim()).replace(/^@+/, "").toLowerCase();
  }
  function forkKind({ kind, transport }) {
    if (kind === "dsh" && !transport) return kind;
    if (kind === "codex" && transport === "app-server") return kind;
    if (kind === "agy" && transport === "acp") return kind;
    return void 0;
  }
  function validateMember(form, members) {
    if (form.fork && (!form.fork.preview || !form.fork.confirmed || !forkKind(form))) return "fork.confirm";
    if (form.name.trim() === "") return "members.error.name";
    const handle = effectiveHandle(form);
    if (handle === "all") return "members.error.reserved";
    if (!HANDLE.test(handle)) return "members.error.handle";
    if (members.some((member) => member.handle === handle)) return "members.error.duplicate";
    if (needsConsent(form) && !form.confirmedFullAccess) {
      return form.kind === "agy" ? "permission.confirmAgy" : "permission.confirmFull";
    }
    if (form.kind === "dsh" && !form.fork && !!form.provider.trim() !== !!form.model.trim()) return "model.pair";
    return null;
  }
  function memberErrorKey(cause) {
    const code = errorCode(cause);
    if (code?.startsWith("fork-")) return "fork." + code;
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
      const preset = form.fork ? void 0 : optional(form.preset);
      const provider = optional(form.provider);
      return { ...common, kind: "dsh", ...preset === void 0 ? {} : { preset }, ...provider === void 0 ? {} : { provider } };
    }
    const permission = form.permission === "" ? void 0 : form.permission;
    if (form.kind === "codex") {
      if (form.transport !== "app-server" && form.transport !== "cli") throw new Error("codex requires a connection");
      const options = Object.fromEntries(Object.entries(form.additional ?? {}).filter(([, value]) => value !== ""));
      if (needsConsent(form)) options.approvalPolicy ??= "never";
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
      throw new Error(form.kind + " requires an explicit connection");
    }
    if (form.kind === "agy") {
      const options = Object.fromEntries(Object.entries(form.additional ?? {}).filter(([, value]) => value !== ""));
      if (Object.keys(options).length) {
        return {
          ...common,
          kind: form.kind,
          transport: form.transport,
          permissionValues: { ...options, ...permission && { permission } }
        };
      }
    }
    return { ...common, kind: form.kind, transport: form.transport, ...permission === void 0 ? {} : { permission } };
  }
  function createPermissionField(kind, field, value, onChange, label3 = t("members.fieldPermission")) {
    const defaultOption = field.defaultValue === void 0 ? void 0 : field.options.find((option2) => JSON.stringify(option2.value) === JSON.stringify(field.defaultValue));
    const defaultLabel = field.defaultValue === void 0 ? t("members.permissionUnset") : `${t("members.permissionDefault")} · ${permissionLabel(field.defaultValue, defaultOption?.label, kind)}`;
    const source = field.options.find((option2) => option2.value === value)?.source ?? field.source;
    const options = field.options.filter((option2) => typeof option2.value === "string");
    const hasHidden = options.length !== field.options.length;
    return h(
      Field,
      { label: label3, key: field.name },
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
          permissionLabel(option2.value, option2.label, kind)
        ))
      ),
      el(
        "span",
        { className: "sqr-field-note" },
        `${field.name} · ${t(source === "native" ? "permission.sourceNative" : "permission.sourceLocal")}`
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
    onReload,
    onCheckFork,
    fullRoom,
    saving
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
    const danger = needsConsent(form);
    const supportsFork = !!onCheckFork && !!route && !!forkKind(route);
    const validCwd = validWorkingDirectory(form.cwd);
    const canSubmit = !saving && validCwd && route !== void 0 && (!danger || form.confirmedFullAccess === true) && (!form.fork || supportsFork && !!form.fork.preview && form.fork.confirmed);
    const routeNote = route === void 0 ? null : [
      route.transport === void 0 ? null : transportLabel(route.transport),
      t(`backend.mode.${route.mode}`),
      t(route.streaming ? "backend.streaming" : "backend.resultOnly")
    ].filter((part) => part !== null).join(" · ");
    const set = (patch) => onChange({ ...form, ...patch });
    const modelLabel = form.kind === "codex" ? t("members.codexModel") : form.kind === "dsh" ? t("members.modelDsh") : t("members.fieldModel");
    const modelHint = form.kind === "codex" ? t("members.codexModelHint") : t("members.placeholderModel");
    return el(
      "fieldset",
      { className: "sqr-add", disabled: saving, "aria-busy": saving },
      el(
        "div",
        { className: "sqr-add-grid" },
        h(Field, { label: t("members.fieldName") }, el("input", {
          className: "sqr-input",
          value: form.name,
          placeholder: t("members.placeholderName"),
          onChange: (event) => set({ name: event.target.value, confirmedFullAccess: false })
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
        permissionFields.map((field, index) => index === 0 ? createPermissionField(form.kind, field, form.permission, (value) => set({ permission: value, confirmedFullAccess: false })) : createPermissionField(
          form.kind,
          field,
          form.additional?.[field.name] ?? "",
          (value) => set({ additional: { ...form.additional, [field.name]: value }, confirmedFullAccess: false }),
          field.name === "approvalPolicy" ? t("permission.approval") : field.name === "mode" ? t("permission.agyMode") : field.name === "terminalSandbox" ? t("permission.terminalSandbox") : field.name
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
          onChange: (event) => set({ handle: event.target.value, confirmedFullAccess: false })
        })),
        h(Field, { label: t("members.fieldRole") }, el("input", {
          className: "sqr-input",
          value: form.role,
          placeholder: t("members.placeholderRole"),
          onChange: (event) => set({ role: event.target.value })
        })),
        h(WorkingDirectory, {
          scope: "member",
          value: form.cwd,
          roomCwd,
          change: (cwd) => set({
            cwd,
            confirmedFullAccess: false,
            ...form.fork && { fork: { sourceId: form.fork.sourceId }, provider: "", model: "", reasoningEffort: "" }
          })
        }),
        supportsFork && onCheckFork ? h(ForkPicker, {
          draft: form.fork,
          full: !!fullRoom,
          native: form.kind === "dsh",
          agy: form.kind === "agy",
          check: validCwd ? onCheckFork : void 0,
          change: (fork) => set({
            fork,
            confirmedFullAccess: false,
            ...!fork?.preview && { provider: "", model: "", reasoningEffort: "" }
          })
        }) : null,
        form.fork && !form.fork.preview ? null : loadModels && !route ? h(
          Field,
          { label: t("members.fieldModel") },
          el(
            "select",
            { className: "sqr-input", disabled: true },
            el("option", { value: "" }, t("members.connectionPlaceholder"))
          )
        ) : loadModels && roomId && route ? h(ModelPicker, {
          key: [roomId, roomCwd, form.kind, form.transport, form.fork?.preview?.previewId].join("/"),
          inherited: form.fork?.preview,
          locked: !!form.fork && form.kind !== "agy",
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
        form.kind === "dsh" && !form.fork ? h(Field, { label: t("members.preset") }, el("input", {
          className: "sqr-input",
          value: form.preset,
          placeholder: t("members.placeholderPreset"),
          onChange: (event) => set({ preset: event.target.value })
        })) : null,
        form.kind === "dsh" && !loadModels && !form.fork ? h(Field, { label: t("members.provider") }, el("input", {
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
      route?.kind === "agy" ? el(
        "span",
        { className: "sqr-hint" },
        t(route.transport === "acp" ? "permission.agyAcp" : "permission.agyCli")
      ) : null,
      danger && form.kind === "agy" ? h(AgyBypassWarning, {
        checked: !!form.confirmedFullAccess,
        onChange: (confirmedFullAccess) => set({ confirmedFullAccess })
      }) : danger ? h(FullAccessWarning, {
        policy: form.additional?.approvalPolicy || "never",
        checked: !!form.confirmedFullAccess,
        onChange: (confirmedFullAccess) => set({ confirmedFullAccess })
      }) : null,
      error === void 0 || error === null ? null : el("div", { className: "sqr-form-error", role: "alert" }, error),
      el(
        "div",
        { className: "sqr-create-actions" },
        el(
          "button",
          { type: "button", className: "sqr-button", disabled: !canSubmit, onClick: onSubmit },
          t(form.fork ? saving ? "fork.saving" : "fork.save" : "members.save")
        ),
        el("button", { type: "button", className: "sqr-ghost-button", onClick: onCancel }, t("rooms.cancel"))
      )
    );
  }

  // browser/src/components/PermissionPanel.ts
  function permissionStatus(state) {
    if (state.mismatch) return t("permission.mismatch");
    if (state.applyState === "unknown" && !state.error && state.configRevision === 0) return t("permission.unconfirmed");
    return t("permission." + state.applyState);
  }
  function optionText(kind, value, label3) {
    const display = permissionLabel(value, label3, kind);
    return typeof value === "string" && display !== value ? `${display} (${value})` : display;
  }
  function fieldName(kind, field) {
    if (kind === "agy" && field.name === "permission") return t("permission.approval");
    if (kind === "agy" && field.name === "mode") return t("permission.agyMode");
    if (kind === "agy" && field.name === "terminalSandbox") return t("permission.terminalSandbox");
    return field.name;
  }
  function describe(kind, field, values, desired) {
    if (values === null) return t("permission.unconfirmed");
    const value = Object.hasOwn(values, field.name) ? values[field.name] : desired ? field.defaultValue : void 0;
    if (value === void 0) return t(desired ? "permission.inherited" : "permission.unconfirmed");
    const option2 = field.options.find((row) => JSON.stringify(row.value) === JSON.stringify(value));
    const label3 = optionText(kind, value, option2?.label);
    return desired && !Object.hasOwn(values, field.name) ? t("permission.inherited") + " · " + label3 : label3;
  }
  function refusal(code) {
    switch (code) {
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
    const fields = route?.permissionFields.filter((field) => field.updateAt !== null);
    const changed = choice !== null && choice.revision !== state.configRevision;
    const draft = changed ? null : choice;
    const values = { ...state.desired, ...draft?.values };
    const danger = route?.transport === "app-server" && values.sandbox === "danger-full-access";
    const agyBypass = route?.kind === "agy" && values.permission === "bypassPermissions";
    const canSave = draft !== null && (!(danger || agyBypass) || draft.confirmed === true);
    const syncing = submitted !== null && state.configRevision < submitted;
    const disabled = saving || syncing;
    const title = [
      `@${member.handle}`,
      kindLabel(member.adapter.kind),
      member.adapter.transport && transportLabel(member.adapter.transport)
    ].filter(Boolean).join(" · ");
    function select(field, index) {
      setError(null);
      const next = { ...draft?.values };
      const option2 = index === "" ? void 0 : field.options[Number(index)];
      if (option2) next[field.name] = option2.value;
      else delete next[field.name];
      setChoice(Object.keys(next).length ? { revision: state.configRevision, values: next } : null);
    }
    const submit = async (action) => {
      if (!fields?.length || inFlight.current || disabled || state.memberId !== member.id) return;
      const target = { room: member.roomId, memberId: member.id, expectedRevision: state.configRevision };
      let update;
      if (action === "reset") update = { ...target, action };
      else {
        if (!canSave) return;
        update = { ...target, action, values: danger ? { approvalPolicy: "never", ...values } : values };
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
        const code = errorCode(cause) || "unknown";
        setError(code);
        if (code === "stale-configuration") setChoice(null);
        onRefresh();
      } finally {
        inFlight.current = false;
        if (live.current) setSaving(false);
      }
    };
    const alert = error ? refusal(error) : changed && !saving ? t("permission.conflict") : null;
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
      !fields?.length ? el(
        "div",
        { className: "sqr-permission-actions" },
        el("span", { role: props.capabilitiesError ? "alert" : "status" }, fallback),
        props.capabilitiesError === null ? null : el("button", { type: "button", className: "sqr-ghost-button", onClick: props.onRetry }, t("members.capabilitiesRetry"))
      ) : el(
        "div",
        { className: "sqr-permission-body" },
        el(
          "div",
          { className: "sqr-permission-values" },
          el(
            "div",
            { "data-value": "desired" },
            el("span", { className: "sqr-field-label" }, t("permission.desired") + " · v" + state.configRevision),
            fields.map((field) => el(
              "strong",
              { key: field.name },
              fields.length > 1 ? fieldName(member.adapter.kind, field) + " · " : "",
              describe(member.adapter.kind, field, state.desired, true)
            ))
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
            fields.map((field) => el(
              "strong",
              { key: field.name },
              fields.length > 1 ? fieldName(member.adapter.kind, field) + " · " : "",
              describe(member.adapter.kind, field, state.effective, false)
            ))
          )
        ),
        state.mismatch ? h(PermissionConflict, {
          mismatch: state.mismatch,
          blocked: !!state.error,
          interrupted: !!member.control?.interruptedTaskId
        }) : state.error ? el(
          "div",
          { className: "sqr-form-error", role: "alert" },
          t(state.applyState === "rejected" ? "permission.refusedHint" : "permission.unknownHint")
        ) : null,
        agyBypass && draft ? h(AgyBypassWarning, {
          checked: !!draft.confirmed,
          disabled,
          onChange: (confirmed) => setChoice({ ...draft, confirmed })
        }) : danger && draft ? h(FullAccessWarning, {
          policy: String(values.approvalPolicy ?? "never"),
          checked: !!draft.confirmed,
          disabled,
          onChange: (confirmed) => setChoice({ ...draft, confirmed })
        }) : null,
        el(
          "div",
          { className: "sqr-permission-actions" },
          fields.map((field) => {
            const index = field.options.findIndex((o) => JSON.stringify(o.value) === JSON.stringify(draft?.values[field.name]));
            const source = field.options.find((o) => o.value === values[field.name])?.source ?? field.source;
            const name = fieldName(member.adapter.kind, field);
            return h(
              Field,
              {
                key: field.name,
                label: name + " · " + t(source === "native" ? "permission.sourceNative" : "permission.sourceLocal")
              },
              el(
                "select",
                {
                  className: "sqr-input",
                  "data-permission": field.name,
                  value: index < 0 ? "" : String(index),
                  disabled,
                  onChange: (event) => select(field, event.target.value)
                },
                el("option", { value: "" }, t("permission.choose")),
                field.options.map((option2, i) => el(
                  "option",
                  { key: i, value: String(i) },
                  optionText(member.adapter.kind, option2.value, option2.label)
                ))
              )
            );
          }),
          el(
            "button",
            {
              type: "button",
              className: "sqr-button",
              "data-action": "save-permissions",
              disabled: disabled || !canSave,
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
          }, t(fields.length > 1 ? "permission.restoreAll" : "permission.restore"))
        ),
        el("span", { className: "sqr-hint" }, route?.kind === "agy" ? t(route.transport === "acp" ? "permission.agyChange" : "permission.agyCli") : t("permission." + fields[0].updateAt)),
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
          member.forked ? el(
            "span",
            { className: "sqr-chip-role", "data-forked": "true", title: t("fork.badgeHint") },
            t("fork.badge")
          ) : null,
          member.adapter.kind === "agy" && member.permissions?.effective?.permission === "bypassPermissions" ? el(
            "span",
            { className: "sqr-chip-bypass", title: t("permission.effective") + " · " + t("permission.agyBypass") },
            t("permission.agyBadge")
          ) : null,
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
          member.permissions.applyState === "pending" || member.permissions.error || member.permissions.mismatch ? ` · ${permissionStatus(member.permissions)}` : null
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
  function approvalScope(scope) {
    const start = scope.indexOf("\n");
    if (scope.startsWith("Run command · ") && start !== -1) {
      return el(
        "span",
        { className: "sqr-command-review" },
        el("span", null, t("interaction.cwd"), " · ", el("code", { dir: "ltr" }, scope.slice("Run command · ".length, start))),
        el("strong", null, t("interaction.command")),
        el("code", { dir: "ltr", className: "sqr-command-text", tabIndex: 0 }, scope.slice(start + 1))
      );
    }
    return el("span", { dir: "auto", className: "sqr-approval-scope" }, scope.replace(/^Read via directory link · /, () => t("interaction.linkedRead") + " · ").replace(/^Edit via directory link · /, () => t("interaction.linkedEdit") + " · ").replace(/^Tool · /, () => t("interaction.tool") + " · ").replace(/\nWorking directory · /, () => "\n" + t("interaction.cwd") + " · "));
  }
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
        for (const q2 of card.questions) {
          const value = values[q2.questionId];
          if (!value?.trim()) return;
          answers.push(q2.format === "choice" ? { questionId: q2.questionId, optionId: value } : { questionId: q2.questionId, text: value });
        }
        request = { ...input, kind: "input", answers };
      }
      submitting.current = true;
      setNotice("interaction.submitting");
      setValues({});
      try {
        await respond(request);
      } catch (cause) {
        if (!live.current) return;
        const code = errorCode(cause);
        setNotice(code === "interaction-handled" || code === "interaction-expired" || code === "stale-execution" ? "interaction.expired" : "interaction.unknown");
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
        el("span", { role: "status" }, t(card.state === "pending" && notice ? notice : "interaction." + card.state))
      ),
      card.kind === "approval" ? approvalScope(card.scope) : null,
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
        card.questions.map((q2) => el(
          "label",
          { className: "sqr-field", key: q2.questionId },
          el("span", { dir: "auto" }, q2.prompt),
          q2.format === "choice" ? el(
            "select",
            {
              className: "sqr-input",
              value: values[q2.questionId] ?? "",
              onChange: (event) => setValues({ ...values, [q2.questionId]: event.target.value })
            },
            el("option", { value: "" }, t("interaction.choose")),
            q2.options.map((o) => el("option", { key: o.id, value: o.id }, o.label))
          ) : el("textarea", {
            className: "sqr-textarea",
            value: values[q2.questionId] ?? "",
            autoComplete: "off",
            maxLength: q2.maxLength,
            onChange: (event) => setValues({ ...values, [q2.questionId]: event.target.value })
          })
        )),
        el("button", {
          type: "button",
          className: "sqr-button",
          "data-action": "answer",
          onClick: () => {
            void submit();
          },
          disabled: card.questions.some((q2) => !values[q2.questionId]?.trim())
        }, t("interaction.answer"))
      ) : null,
      sending && card.state === "pending" ? el("button", { type: "button", className: "sqr-action", onClick: () => display.reload?.() }, t("monitor.refresh")) : null
    );
  }

  // browser/src/components/MessageViewport.ts
  function excerpt(text) {
    return text.slice(0, 240).replace(/\s+/g, " ").trim();
  }
  function userTurns(messages) {
    const turns = /* @__PURE__ */ new Map();
    for (const message of messages) {
      if (message.from.kind === "human") {
        turns.set(message.id, { id: message.id, prompt: excerpt(message.text), replies: [] });
      } else if (message.from.kind === "member" && message.source) {
        const turn = turns.get(message.source.messageId);
        if (turn && turn.replies.length < 3) turn.replies.push(memberLabel(message.from) + " · " + excerpt(message.text));
      }
    }
    return [...turns.values()];
  }
  function reveal(track, mark) {
    const top = mark.offsetTop - track.scrollTop;
    if (top < 0 || top + mark.offsetHeight > track.clientHeight) {
      track.scrollTop = mark.offsetTop + (mark.offsetHeight - track.clientHeight) / 2;
    }
  }
  function MessageNavigator({ turns, active: active2, jump }) {
    const { useCallback, useId, useLayoutEffect, useRef, useState } = hooks;
    const track = useRef(null);
    const hovering = useRef(false);
    const [preview, setPreview] = useState(null);
    const tooltip = useId();
    const item = preview && turns[preview.index];
    const followActive = useCallback(() => {
      const rail = track.current;
      if (!rail || hovering.current) return;
      const mark = rail.querySelector("button:focus-visible") ?? rail.querySelector("[aria-current]");
      if (mark) reveal(rail, mark);
    }, []);
    useLayoutEffect(followActive, [active2, turns.length, followActive]);
    useLayoutEffect(() => {
      if (!window.ResizeObserver) return;
      const observer = new window.ResizeObserver(followActive);
      observer.observe(track.current);
      return () => observer.disconnect();
    }, [followActive]);
    const show = (mark, index) => {
      const rail = track.current;
      const center = mark.offsetTop - rail.scrollTop + mark.offsetHeight / 2;
      setPreview(center < 0 || center > rail.clientHeight ? null : { index, top: rail.offsetTop + center });
    };
    return el(
      "nav",
      { className: "sqr-message-nav", "aria-label": t("chat.navigation") },
      el("div", {
        className: "sqr-nav-track",
        ref: track,
        onPointerEnter: () => {
          hovering.current = true;
        },
        onPointerLeave: () => {
          hovering.current = false;
          setPreview(null);
          followActive();
        },
        onScroll: (event) => {
          if (!preview) return;
          const mark = event.currentTarget.children[preview.index];
          if (mark?.matches(":focus-visible")) show(mark, preview.index);
          else setPreview(null);
        }
      }, turns.map((turn, index) => el("button", {
        key: turn.id,
        type: "button",
        className: "sqr-nav-mark",
        tabIndex: index === active2 ? 0 : -1,
        "aria-label": t("chat.jump").replace("{n}", String(index + 1)),
        "aria-current": index === active2 ? "true" : void 0,
        "aria-describedby": preview?.index === index ? tooltip : void 0,
        onPointerEnter: (event) => {
          if (event.pointerType !== "touch") show(event.currentTarget, index);
        },
        onFocus: (event) => show(event.currentTarget, index),
        onBlur: () => setPreview(null),
        onKeyDown: (event) => {
          if (event.key === "Escape") {
            setPreview(null);
            return;
          }
          const next = event.key === "ArrowDown" ? index + 1 : event.key === "ArrowUp" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? turns.length - 1 : null;
          if (next === null) return;
          event.preventDefault();
          const rail = track.current;
          const button = rail.children[next];
          if (!button) return;
          reveal(rail, button);
          button.focus({ preventScroll: true });
        },
        onClick: () => {
          setPreview(null);
          jump(index);
        }
      }))),
      item && preview ? el(
        "div",
        {
          id: tooltip,
          role: "tooltip",
          className: "sqr-nav-preview",
          style: { top: "clamp(50px, " + preview.top + "px, 100% - 50px)" }
        },
        el("strong", null, item.prompt || t("chat.jump").replace("{n}", String(preview.index + 1))),
        item.replies.length ? el("div", null, item.replies.join("\n")) : null
      ) : null
    );
  }
  function rowAt(rows, line2) {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = low + high >>> 1;
      if (rows[middle].offsetTop <= line2) low = middle + 1;
      else high = middle;
    }
    return Math.max(0, low - 1);
  }
  function MessageViewport({ messages, children }) {
    const { useCallback, useLayoutEffect, useMemo, useRef, useState } = hooks;
    const list = useRef(null);
    const flow = useRef(null);
    const rows = useRef([]);
    const following = useRef(true);
    const previous = useRef(null);
    const landing = useRef(null);
    const turns = useMemo(() => userTurns(messages), [messages]);
    const [active2, setActive] = useState(turns.length - 1);
    const [away, setAway] = useState(false);
    const measure = useCallback((layout) => {
      const box = list.current;
      if (!box || !box.clientHeight) return;
      const saved = previous.current;
      const width = box.clientWidth;
      const height = box.clientHeight;
      const resized = saved && (saved.width !== width || saved.height !== height);
      if ((layout || resized) && following.current) box.scrollTop = box.scrollHeight;
      else if (saved?.row && saved.width !== width && saved.row.parentElement === flow.current) {
        box.scrollTop = saved.row.offsetTop + Math.min(saved.offset, saved.row.offsetHeight - 1);
      }
      following.current = box.scrollHeight - height - box.scrollTop < 32;
      const bubbles = flow.current.children;
      const row = following.current ? void 0 : bubbles[rowAt(bubbles, box.scrollTop + 10)];
      previous.current = { width, height, row, offset: row ? box.scrollTop - row.offsetTop : 0 };
      if (landing.current?.top !== box.scrollTop) landing.current = null;
      setAway(!following.current);
      const line2 = box.scrollTop + Math.min(96, height * 0.2);
      setActive(landing.current?.index ?? (following.current ? rows.current.length - 1 : rowAt(rows.current, line2)));
    }, []);
    useLayoutEffect(() => {
      rows.current = Array.from(flow.current.querySelectorAll(":scope > .sqr-mine[data-message]"));
      landing.current = null;
      measure(true);
    }, [turns, measure]);
    useLayoutEffect(() => {
      if (!window.ResizeObserver) return;
      const observer = new window.ResizeObserver(() => measure(true));
      observer.observe(list.current);
      observer.observe(flow.current);
      return () => observer.disconnect();
    }, [measure]);
    useLayoutEffect(() => {
      if (!window.ResizeObserver) measure(true);
    }, [children, measure]);
    const jump = (index) => {
      const box = list.current;
      const row = rows.current[index];
      if (!box || !row) return;
      previous.current = null;
      box.scrollTop = Math.max(0, row.offsetTop - 24);
      landing.current = { index, top: box.scrollTop };
      measure(false);
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        row.animate?.([
          { outline: "2px solid var(--dsw-alias-brand-primary, #4b81ff)" },
          { outline: "2px solid transparent" }
        ], { duration: 950, easing: "ease-out" });
      }
    };
    return el(
      "div",
      { className: "sqr-transcript" },
      el(
        "div",
        { className: "sqr-messages", ref: list, onScroll: () => measure(false) },
        el("div", { className: "sqr-message-flow", ref: flow }, children)
      ),
      turns.length >= 2 ? h(MessageNavigator, { turns, active: active2, jump }) : null,
      away ? el("button", {
        type: "button",
        className: "sqr-to-bottom",
        "aria-label": t("chat.toBottom"),
        title: t("chat.toBottom"),
        onClick: () => {
          landing.current = null;
          following.current = true;
          measure(true);
        }
      }, el(
        "svg",
        { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": true },
        el("path", {
          d: "m3 6 5 5 5-5",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.6,
          strokeLinecap: "round",
          strokeLinejoin: "round"
        })
      )) : null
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
  function signalText(signal, active2) {
    const last = signal.lastActivityAt;
    return [
      t("monitor." + signal.freshness),
      ...active2 ? [t("connection." + signal.connection)] : [],
      last ? t("monitor.last") + " " + new Date(last).toLocaleTimeString(language()) : t("monitor.noActivity")
    ].join(" · ");
  }
  function nativeHint(failure) {
    return el(
      "span",
      { className: "sqr-native-failure", "data-native-stage": failure.stage },
      el("strong", null, t("native.beforeTurn")),
      " · ",
      el("code", null, failure.stage),
      el("span", null, t("native." + failure.reason))
    );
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
      let active3 = true;
      setFailed(false);
      setDetail(null);
      inspect({ room, streamId, taskId, executionId }).then(({ detail: value }) => {
        if (!active3) return;
        if (value.room !== room || value.streamId !== streamId || value.taskId !== taskId || value.executionId !== executionId || value.revision !== revision) setFailed(true);
        else setDetail(value);
      }).catch(() => {
        if (active3) setFailed(true);
      });
      return () => {
        active3 = false;
      };
    }, [request, room, streamId, taskId, executionId, revision, inspect]);
    if (!inspect || !streamId || revision === void 0) return null;
    const active2 = entry.state === "running";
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
      p ? el("span", null, signalText(p, active2)) : null,
      entry.startedAt !== null ? el("span", null, t("monitor.start") + " " + new Date(entry.startedAt).toLocaleTimeString(language())) : null,
      p?.tools?.map((tool) => {
        const incomplete = !active2 && (tool.state === "running" || tool.state === "waiting");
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
      detail?.attempts.map((row) => {
        const duration = Math.max(0, row.completedAt - row.startedAt);
        return el(
          "span",
          { key: row.executionId, title: row.executionId },
          row.executionId.slice(0, 8) + " · " + t("outcome." + row.outcome) + " · ",
          duration < 1e3 ? duration + " ms" : elapsed(duration),
          row.nativeFailure ? nativeHint(row.nativeFailure) : null
        );
      }),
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
          const label3 = "S" + (message.segments.findIndex((segment) => segment.id === id) + 1);
          if (!refs.includes(label3)) refs.push(label3);
        }
      }
      return { groupId, label: `G${index + 1}${refs.length === 0 ? "" : ` · ${refs.join(" + ")}`}`, receipts };
    });
  }
  function time(createdAt) {
    return new Date(createdAt).toLocaleTimeString(language(), { hour: "2-digit", minute: "2-digit" });
  }
  function failureHint(error) {
    if (error === "input_too_large") return t("delivery.inputTooLarge");
    if (error === "workspace_unavailable") return t("delivery.invalidCwd");
    if (error === "member_removing") return t("delivery.removing");
    if (error === "authentication_required") return t("delivery.signIn");
    if (error === "resume_failed") return t("delivery.resumeFailed");
    if (error === "unsupported") return t("delivery.unsupported");
    if (error === "tool_permission_denied") return t("delivery.toolPermissionDenied");
    if (error === "tool_approval_unavailable") return t("delivery.toolApprovalUnavailable");
    if (error === "empty_response") return t("delivery.emptyResponse");
    if (error === "permission_mismatch") return t("permission.mismatch");
    if (error === "unavailable") return t("delivery.unavailable");
    return error;
  }
  function Receipt({ entry, pending, display, canCancel, canRetry, onCancel, onRetry }) {
    const active2 = entry.state === "running" || entry.state === "accepted";
    const [inspecting, setInspecting] = hooks.useState(false);
    const [confirm, setConfirm] = hooks.useState(null);
    const cancelling = pending?.action === "cancel" && active2 || entry.control?.phase === "cancelling";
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
      entry.permissionMismatch ? h(PermissionConflict, { mismatch: entry.permissionMismatch, blocked: entry.control?.waitReason === "permission-blocked" }) : entry.nativeFailure ? nativeHint(entry.nativeFailure) : entry.error && !uncertain ? ` · ${failureHint(entry.error)}` : null,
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
      canCancel && active2 && entry.control?.allowedActions.includes("cancel") ? el("button", {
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
      display.respond && active2 && !cancelling ? entry.interactions?.filter((card) => card.memberId === entry.memberId && card.taskId === entry.id && card.executionId === executionId).map((card) => h(InteractionCard, { key: card.interactionId, card, room: entry.roomId, display })) : null,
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
  function MessageItem({ message, messages, files, deliveries, pending, display, canCancel, canRetry, onCancel, onRetry }) {
    const { from } = message;
    const system = from.kind === "system";
    const mine = from.kind === "human";
    const coordinator = system && message.coordinator === true;
    const agent = from.kind === "member" || coordinator;
    const body = useMessageBody(message.text, agent, files);
    const label3 = coordinator ? coordinatorLabel(from.name) : mine ? t("chat.you") : system ? t("chat.system") : memberLabel(from);
    return el(
      "div",
      {
        className: `sqr-message ${mine ? "sqr-mine" : ""} ${coordinator ? "sqr-coordinator" : system ? "sqr-system" : ""}`,
        "data-message": message.id
      },
      el(
        "div",
        { className: "sqr-message-meta" },
        el("span", { className: "sqr-message-from" }, label3),
        // Historical labels come from the message itself, so a removed member still shows its own.
        h(RoundBadge, { message }),
        agent ? h(ModelTags, { info: from.modelInfo }) : null,
        from.kind === "member" && from.role ? el("span", { className: "sqr-message-role" }, from.role) : null,
        h(ReplyLink, { message, messages, deliveries }),
        el("span", { className: "sqr-message-time" }, time(message.createdAt)),
        body.toggle
      ),
      el("div", { className: "sqr-message-text" }, body.content),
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
    const { messages, deliveries, members, actions = [], pending = {}, onCancel, onRetry } = props;
    const live = !!props.monitor?.online && deliveries.some((row) => row.state === "running");
    const now = useClock(props.monitor?.serverTime, live);
    const display = { ...props.monitor, now };
    return h(
      MessageViewport,
      { messages },
      messages.length === 0 ? el("div", { className: "sqr-center sqr-muted" }, t("chat.empty")) : messages.map((message) => h(MessageItem, {
        key: message.id,
        files: props.files,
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

  // browser/src/components/OrchestrationPanel.ts
  var label2 = (id) => t("coord." + id);
  var backendLabels = { kimi: "Kimi ACP", mcode: "MiniMax ACP", agy: "Antigravity ACP", codex: "Codex App Server", dsh: "DSH Native" };
  var describe2 = (config) => [config.name || label2("name"), backendLabels[config.kind], config.model, config.reasoningEffort].filter(Boolean).join(" · ");
  function friendly(code) {
    if (code === "invalid-model" || code === "unsupported-effort") return modelError(code);
    if (code && [
      "incomplete-plan",
      "unrequested-recipient",
      "repeated-assignment",
      "replaced-assignment",
      "additional-round",
      "unknown-recipient",
      "delegation-disabled"
    ].includes(code)) return label2(code);
    if (code === "invalid-target" || code === "stale-control" || code === "stale-stream") return label2("invalidTarget");
    if (code === "invalid-decision") return label2("invalid");
    if (code === "interrupted" || code === "recovery-required") return label2("interrupted");
    if (code === "budget-exhausted") return label2("budget");
    if (code === "unavailable") return label2("unavailable");
    if (code === "coordinator-disabled") return label2("settingsOnly");
    if (code === "forbidden" || code === "unauthenticated") return t("action.denied");
    return code && code !== "failed" ? label2("failed") + " · " + code : label2("failed");
  }
  function settingsOf(config) {
    return { provider: config?.provider ?? "", model: config?.model ?? "", reasoningEffort: config?.reasoningEffort };
  }
  function Settings({ view, room, admin, loadModels, watchModels, state, run, busy, select }) {
    const [catalog, setCatalog] = hooks.useState(null);
    const [name, setName] = hooks.useState(view.config?.name ?? "");
    const [kind, setKind] = hooks.useState(view.config?.kind ?? "codex");
    const [settings, setSettings] = hooks.useState(settingsOf(view.config));
    const [planApproval, setPlanApproval] = hooks.useState(view.config?.planApproval ?? "review");
    const [interrupt, setInterrupt] = hooks.useState(false);
    const [disabling, setDisabling] = hooks.useState(false);
    hooks.useEffect(() => {
      let live = true;
      void admin.listBackends({ room }).then(({ backends }) => {
        if (!live) return;
        const available = backends.filter((b) => b.mode !== "oneshot");
        setCatalog(available);
        if (!view.config && !available.some((b) => b.kind === "codex") && available[0]) setKind(available[0].kind);
      }).catch(() => {
        if (live) setCatalog([]);
      });
      return () => {
        live = false;
      };
    }, [admin, room, view.config?.kind]);
    const capable = catalog?.find((item) => item.kind === kind);
    const mismatch = kind === "dsh" && !!settings.provider.trim() !== !!settings.model.trim();
    const copy = (member) => {
      if (!member) return;
      setKind(member.adapter.kind);
      setSettings(settingsOf({ kind: member.adapter.kind, ...member.modelSettings }));
    };
    async function save() {
      const config = {
        kind,
        planApproval,
        ...name.trim() && { name: name.trim() },
        ...settings.provider.trim() && { provider: settings.provider.trim() },
        ...settings.model.trim() && { model: settings.model.trim() },
        ...settings.reasoningEffort && { reasoningEffort: settings.reasoningEffort }
      };
      if (await run({ action: "configure", config, ...interrupt && { interrupt: true } })) select("plans");
    }
    const members = state.members.filter((m) => m.adapter.transport !== "cli" && catalog?.some((b) => b.kind === m.adapter.kind));
    return el(
      "div",
      { className: "sqr-plan-settings" },
      el("h3", null, label2("setup")),
      el("p", null, label2("intro")),
      catalog === null ? el("p", null, t("loading")) : !catalog.length ? el("p", { role: "alert" }, label2("noBackend")) : h(
        Fragment,
        null,
        h(Field, { label: label2("displayName") }, el("input", {
          className: "sqr-input",
          "data-field": "coord-name",
          type: "text",
          value: name,
          maxLength: 256,
          placeholder: label2("name"),
          disabled: busy,
          onChange: (e) => setName(e.currentTarget.value)
        })),
        h(Field, { label: label2("planApproval") }, el("select", {
          className: "sqr-input",
          "data-field": "coord-approval",
          value: planApproval,
          disabled: busy,
          onChange: (e) => setPlanApproval(e.currentTarget.value)
        }, ["auto", "review", "strict"].map((mode) => el("option", { key: mode, value: mode }, label2(mode))))),
        el("p", null, label2("approvalHint"), " ", label2(planApproval + "Hint")),
        members.length ? h(Field, { label: label2("copy") }, el(
          "select",
          {
            className: "sqr-input",
            "data-field": "coord-copy",
            value: "",
            onChange: (e) => copy(members.find((m) => m.id === e.currentTarget.value))
          },
          el("option", { value: "" }, label2("custom")),
          members.map((m) => el("option", { key: m.id, value: m.id }, "@" + m.handle + " · " + backendLabels[m.adapter.kind]))
        )) : null,
        h(Field, { label: label2("backend") }, el(
          "select",
          {
            className: "sqr-input",
            "data-field": "coord-backend",
            value: kind,
            disabled: busy,
            onChange: (e) => {
              setKind(e.currentTarget.value);
              setSettings(settingsOf());
            }
          },
          !capable ? el("option", { value: kind, disabled: true }, backendLabels[kind] + " · " + label2("unavailable")) : null,
          catalog.map((b) => el("option", { key: b.kind, value: b.kind }, backendLabels[b.kind]))
        )),
        capable && loadModels ? h(ModelPicker, {
          key: room + kind,
          room,
          kind,
          transport: kind === "dsh" ? void 0 : kind === "codex" ? "app-server" : "acp",
          value: settings,
          load: loadModels,
          watch: watchModels,
          disabled: busy,
          change: setSettings
        }) : null,
        el("div", { className: "sqr-plan-note" }, label2("privacy"), " ", label2("access." + kind)),
        view.status === "running" ? el(
          "label",
          { className: "sqr-plan-interrupt" },
          el("input", { type: "checkbox", checked: interrupt, onChange: (e) => setInterrupt(e.currentTarget.checked) }),
          label2("interrupt")
        ) : null,
        el(
          "div",
          { className: "sqr-plan-buttons" },
          el("button", {
            type: "button",
            className: "sqr-button",
            "data-action": "save-coordinator",
            disabled: !capable || busy || mismatch,
            onClick: () => {
              void save();
            }
          }, label2(view.enabled ? "save" : "enable")),
          view.enabled ? el("button", {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "disable-coordinator",
            disabled: busy,
            onClick: () => setDisabling(true)
          }, label2("disable")) : null
        )
      ),
      disabling ? h(Confirm, {
        action: "disable",
        text: label2("disableNotice"),
        busy,
        cancel: () => setDisabling(false),
        apply: async () => {
          if (await run({ action: "disable" })) select(null);
        }
      }) : null
    );
  }
  function Confirm({ text, action, busy, cancel, apply }) {
    return el(
      "div",
      { className: "sqr-plan-confirm" },
      el("p", null, text),
      el(
        "div",
        { className: "sqr-plan-buttons" },
        el("button", { className: "sqr-ghost-button", type: "button", disabled: busy, onClick: cancel }, t("action.cancel")),
        el("button", { className: "sqr-button", type: "button", "data-action": "confirm-" + action, disabled: busy, onClick: apply }, t("action.confirm"))
      )
    );
  }
  function sourceLabel(state, id) {
    const source = state.messages.find((m) => m.id === id);
    return source ? "#" + source.seq + "  " + source.text : label2("source") + " " + id.slice(0, 8);
  }
  function Step({ node, depth, state, number }) {
    const task = node.task;
    const delivery = task && state.deliveries.find((d) => d.id === task.taskId);
    const executionId = delivery ? delivery.executionId : task?.executionId;
    let phase = node.state;
    if (delivery?.state === "running") phase = "running";
    if (delivery?.state === "accepted") phase = "queued";
    if (delivery?.state === "failed" || delivery?.state === "cancelled") phase = "blocked";
    if (delivery?.state === "replied" && delivery.outcome) {
      const judgment = node.slot === "if" || node.slot === "until";
      if (delivery.outcome !== "completed") phase = "blocked";
      else if (!judgment || task?.decision !== void 0) phase = "completed";
    }
    const part = node.slot && ["if", "then", "else", "until"].includes(node.slot) ? label2(node.slot) + " · " : "";
    const text = node.kind === "call" ? "@" + node.agent : label2(node.kind);
    const round = node.kind === "repeat" ? "  " + label2("round") + " " + node.rounds.at(-1) + " / " + node.maxIterations : "";
    return el(
      "li",
      {
        className: "sqr-plan-step",
        "data-phase": phase,
        "data-node": node.id,
        style: { marginInlineStart: Math.min(depth, 5) * 12 }
      },
      el("span", { className: "sqr-step-dot", "aria-hidden": "true" }),
      el(
        "div",
        { className: "sqr-step-copy" },
        el(
          "div",
          { className: "sqr-step-head" },
          el("strong", null, el("span", { className: "sqr-step-number" }, "#" + number + " "), part, text, round),
          el("span", { className: "sqr-phase" }, label2(phase))
        ),
        node.prompt ? el("div", { className: "sqr-step-prompt" }, node.prompt) : null,
        task?.decision !== void 0 ? el("code", null, String(task.decision)) : null,
        node.reason ? el("div", { className: "sqr-form-error" }, label2(node.reason)) : null,
        task ? el(
          "details",
          { className: "sqr-step-refs" },
          el("summary", null, "Task · " + task.taskId.slice(0, 8)),
          el("code", null, "Task " + task.taskId),
          executionId ? el("code", null, "Execution " + executionId) : null
        ) : null
      )
    );
  }
  function PlanCard({ plan, state, run, busy }) {
    const [stopping, setStopping] = hooks.useState(false);
    const finished = plan.state === "completed" || plan.state === "cancelled";
    const canChange = !finished && plan.state !== "cancelling";
    const mode = plan.paused ? "paused" : plan.holds.length ? "held" : plan.state;
    const depths = /* @__PURE__ */ new Map();
    const src = sourceLabel(state, plan.sourceMessageId);
    return el(
      "details",
      { className: "sqr-plan-card", "data-plan": plan.id, open: !finished },
      el(
        "summary",
        null,
        el(
          "span",
          { className: "sqr-plan-overline" },
          label2("plan") + " · v" + plan.revision,
          el("span", { className: "sqr-phase", "data-phase": mode }, label2(mode))
        ),
        el("span", { className: "sqr-plan-source", title: src }, src)
      ),
      el(
        "ol",
        { className: "sqr-plan-steps" },
        plan.nodes.map((node, index) => {
          const depth = node.parent ? (depths.get(node.parent) ?? 0) + 1 : 0;
          depths.set(node.id, depth);
          return h(Step, { key: node.id, node, state, depth, number: index + 1 });
        })
      ),
      plan.holds.includes("member-removed") ? el("p", { className: "sqr-form-error" }, label2("missing")) : null,
      plan.changes.map((ch) => el(
        "details",
        { className: "sqr-plan-change", key: ch.revision },
        el("summary", null, label2("revision") + " " + ch.revision + " · +" + ch.added.length + " / −" + ch.removed.length),
        el("p", null, sourceLabel(state, ch.messageId)),
        ch.before?.map((step, i) => el("div", { key: "old" + i, className: "sqr-plan-removed" }, "− ", step)),
        ch.after?.map((step, i) => el("div", { key: "new" + i, className: "sqr-plan-added" }, "+ ", step))
      )),
      canChange && !stopping ? el(
        "div",
        { className: "sqr-plan-buttons" },
        el(
          "button",
          {
            type: "button",
            className: "sqr-ghost-button",
            "data-action": "plan-" + (plan.paused ? "resume" : "pause"),
            disabled: busy,
            onClick: () => {
              void run({ action: plan.paused ? "resume" : "pause", planId: plan.id });
            }
          },
          label2(plan.paused ? "resume" : "pause")
        ),
        el("button", {
          type: "button",
          className: "sqr-ghost-button sqr-destructive",
          "data-action": "plan-cancel",
          disabled: busy,
          onClick: () => setStopping(true)
        }, label2("stop"))
      ) : null,
      stopping && canChange ? h(Confirm, {
        text: label2("stopNotice"),
        action: "plan-cancel",
        busy,
        cancel: () => setStopping(false),
        apply: () => {
          void run({ action: "cancel", planId: plan.id });
        }
      }) : null
    );
  }
  function issueText(issue) {
    return [label2(issue.code), ...issue.agents.map((agent) => "@" + agent)].join(" ");
  }
  function reviewRange({ kind, scope }) {
    if (!scope) return label2(kind === "gap" ? "appendPlan" : "replacePlan");
    const parts = ["#" + scope.parent + " " + label2(scope.slot)];
    if (scope.rounds.length) {
      const rounds = scope.rounds.join(".");
      parts.push(kind === "template" ? label2("fromRound").replace("{round}", rounds) : label2("round") + " " + rounds);
    }
    if (kind !== "template") {
      const target = kind === "tail" ? "tailFrom" : kind === "step" ? "onlyStep" : scope.node ? "beforeStep" : "appendStep";
      parts.push(label2(target).replace("{step}", "#" + scope.node));
    }
    return parts.join(" · ");
  }
  function Review({ request, state, view, run, busy }) {
    const review = request.review;
    const edit = review?.edit;
    const plan = edit && view.plans.find((p) => p.id === edit.planId);
    const stale = !review || !!edit && (!plan || plan.revision !== edit.revision || !plan.holds.includes(request.id));
    return el(
      "section",
      { className: "sqr-plan-question sqr-plan-review", "data-coordination": request.id },
      el("strong", null, label2(edit ? "reviewChange" : "awaiting_approval")),
      review?.issues.map((issue) => el("div", { key: issue.code, className: "sqr-review-issue" }, issueText(issue))),
      el(
        "div",
        { className: "sqr-review-source" },
        label2("reviewSource"),
        " · ",
        [...review?.relatedMessageIds ?? [], request.messageId].map((id) => sourceLabel(state, id)).join("\n")
      ),
      review?.text ? el("p", { className: "sqr-review-text" }, review.text) : null,
      edit ? el(
        "div",
        { className: "sqr-review-source" },
        label2("reviewTarget"),
        " · v",
        edit.revision,
        plan ? " · " + sourceLabel(state, plan.sourceMessageId) : "",
        el("div", null, reviewRange(edit))
      ) : null,
      edit?.removed.length ? el(
        "div",
        { className: "sqr-plan-change" },
        el("b", null, label2("reviewRemoved")),
        edit.removed.map((step, i) => el("div", { key: i, className: "sqr-plan-removed" }, "− ", step))
      ) : null,
      review?.steps.length ? el(
        "div",
        { className: "sqr-plan-change" },
        el("b", null, label2("reviewProposal")),
        review.steps.map((step, i) => {
          const part = step.slot && ["if", "then", "else", "until"].includes(step.slot) ? label2(step.slot) + " · " : "";
          return el(
            "div",
            {
              key: i,
              className: step.kind === "call" ? "sqr-plan-added" : "sqr-review-group",
              style: { marginInlineStart: Math.min(step.depth, 6) * 10 }
            },
            part,
            step.kind === "call" ? "@" + step.agent + " " + step.prompt : label2(step.kind),
            step.maxIterations ? " × " + step.maxIterations : ""
          );
        })
      ) : null,
      el("p", { className: "sqr-muted" }, label2("reviewNotice")),
      stale ? el("p", { role: "alert", className: "sqr-form-error" }, label2("invalidTarget")) : !view.enabled ? el("p", null, label2("settingsOnly")) : null,
      el(
        "div",
        { className: "sqr-plan-buttons" },
        el("button", {
          type: "button",
          className: "sqr-button",
          "data-action": "coord-approve",
          disabled: busy || !view.enabled || stale,
          onClick: () => {
            void run({ action: "approve", coordinationId: request.id });
          }
        }, label2("approve")),
        el("button", {
          type: "button",
          className: "sqr-ghost-button sqr-destructive",
          "data-action": "coord-reject",
          disabled: busy,
          onClick: () => {
            void run({ action: "reject", coordinationId: request.id });
          }
        }, label2("reject"))
      )
    );
  }
  function Question({ request, state, view, run, busy, answer }) {
    const [custom, setCustom] = hooks.useState("");
    const [abandon, setAbandon] = hooks.useState(false);
    const waiting = request.state === "waiting";
    const response = state.messages.find((m) => m.id === request.responseId);
    return el(
      "div",
      { className: "sqr-plan-question", "data-coordination": request.id },
      el("strong", null, label2(waiting ? "waiting" : "failed")),
      el("p", null, waiting ? response?.text : friendly(request.error)),
      el("div", { className: "sqr-plan-source" }, sourceLabel(state, request.messageId)),
      view.enabled ? waiting ? h(
        Fragment,
        null,
        el("div", { className: "sqr-plan-buttons" }, request.options?.map((opt, i) => el("button", {
          key: i,
          type: "button",
          className: "sqr-ghost-button",
          "data-action": "coord-option",
          disabled: busy,
          onClick: () => answer(opt)
        }, opt))),
        el(
          "form",
          {
            className: "sqr-plan-answer",
            onSubmit: (e) => {
              e.preventDefault();
              if (!busy && custom.trim()) answer(custom.trim());
            }
          },
          el("input", {
            className: "sqr-input",
            value: custom,
            "aria-label": label2("answer"),
            placeholder: label2("answer"),
            onChange: (e) => setCustom(e.currentTarget.value),
            disabled: busy
          }),
          el("button", { type: "submit", className: "sqr-button", disabled: busy || !custom.trim() }, label2("reply"))
        )
      ) : el("button", {
        "data-action": "coord-retry",
        type: "button",
        className: "sqr-button",
        disabled: busy,
        onClick: () => {
          void run({ action: "retry", coordinationId: request.id });
        }
      }, label2("retry")) : el("p", null, label2("settingsOnly")),
      abandon ? h(Confirm, {
        text: label2("abandonNotice"),
        action: "coord-abandon",
        busy,
        cancel: () => setAbandon(false),
        apply: () => {
          void run({ action: "abandon", coordinationId: request.id });
        }
      }) : el("button", {
        type: "button",
        "data-action": "coord-abandon",
        className: "sqr-plan-link",
        disabled: busy,
        onClick: () => setAbandon(true)
      }, label2("abandon"))
    );
  }
  function unresolved(request) {
    return request.state === "awaiting_approval" || request.state === "waiting" || request.state === "failed" || request.state === "interrupted";
  }
  function OrchestrationPanel(props) {
    const { room, streamId, state, admin, view, tab, select, online, reload } = props;
    const [sending, setSending] = hooks.useState(false);
    const [failure, setFailure] = hooks.useState("");
    const error = typeof failure === "string" ? failure : friendly(failure.code);
    const guard = hooks.useRef(false);
    const receipts = hooks.useRef(/* @__PURE__ */ new Map());
    const panel = hooks.useRef(null);
    const busy = sending || !online;
    const reviews = view.requests.filter((r) => r.state === "awaiting_approval");
    const pending = view.requests.filter((r) => r.state !== "awaiting_approval" && unresolved(r));
    const count = reviews.length + pending.length;
    const latest = view.requests.at(-1);
    const active2 = view.plans.filter((p) => p.state === "active" || p.state === "blocked");
    const failed = view.status === "error";
    const status = label2("status_" + view.status);
    const announced = view.enabled || count > 0 || active2.length > 0;
    hooks.useEffect(() => {
      if (tab) panel.current?.focus();
    }, [tab]);
    async function perform(op) {
      if (guard.current || !online) return false;
      guard.current = true;
      setSending(true);
      setFailure("");
      try {
        const code = await op();
        if (code) setFailure({ code });
        return !code;
      } catch (cause) {
        const code = errorCode(cause);
        setFailure(code ? { code } : errorText(cause));
        return false;
      } finally {
        guard.current = false;
        setSending(false);
        reload();
      }
    }
    const run = (op) => perform(async () => {
      if (!admin.orchestrate) return "unavailable";
      const requestId = createRequestId();
      const receipt = await admin.orchestrate({ ...op, room, streamId, requestId, expectedRevision: view.revision });
      if (!receipt.accepted || receipt.requestId !== requestId) return "failed";
    });
    const answer = async (questionId, text) => perform(async () => {
      if (!admin.askCoordinator) return "unavailable";
      const key = JSON.stringify([questionId, text]);
      const requestId = receipts.current.get(key) ?? createRequestId();
      receipts.current.set(key, requestId);
      const receipt = await admin.askCoordinator({ room, requestId, questionId, text });
      if (receipt.requestId !== requestId) return "failed";
      receipts.current.delete(key);
    });
    const current2 = view.status === "running" ? view.activeConfig ?? view.config : view.config;
    const badge = current2 ? describe2(current2) : label2("name");
    return h(
      Fragment,
      null,
      announced ? el(
        "div",
        { className: "sqr-plan-bar", "data-warning": failed || count ? "yes" : "no" },
        el(
          "button",
          { type: "button", className: "sqr-plan-open", "data-action": "show-plans", onClick: () => select("plans") },
          el("span", { className: "sqr-plan-dot", "aria-hidden": "true" }),
          el("strong", { title: badge }, badge),
          el("span", null, reviews.length ? label2("awaiting_approval") : status),
          active2.length ? el("span", null, active2.length + " " + label2("activeCount")) : null,
          count ? el("b", null, count + " " + label2("pendingCount")) : null,
          el("span", { className: "sqr-plan-more" }, label2("plans") + " ›")
        ),
        view.preview ? el("div", { className: "sqr-plan-preview", "data-coordinator-preview": "true" }, view.preview) : null,
        reviews.length && !tab ? el("button", {
          type: "button",
          className: "sqr-question-link",
          "data-action": "review-plan",
          onClick: () => select("plans")
        }, label2("reviewOpen"), " › ", reviews[0].review?.issues.map(issueText).join(" · ")) : pending.length && !tab ? el(
          "button",
          { type: "button", className: "sqr-question-link", onClick: () => select("plans") },
          pending[0].state === "waiting" ? state.messages.find((m) => m.id === pending[0].responseId)?.text || label2("waiting") : friendly(pending[0].error)
        ) : !tab && latest?.state === "rejected" && latest.error ? el("button", {
          type: "button",
          className: "sqr-question-link",
          onClick: () => select("plans")
        }, label2("rejectedByCheck"), " · ", friendly(latest.error)) : null
      ) : null,
      tab ? h(
        Fragment,
        null,
        el("button", { className: "sqr-plan-backdrop", type: "button", tabIndex: -1, "aria-label": t("permission.close"), onClick: () => select(null) }),
        el(
          "aside",
          {
            className: "sqr-plan-side",
            ref: panel,
            tabIndex: -1,
            "aria-label": label2("title"),
            onKeyDown: (e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                select(null);
              }
            }
          },
          el(
            "div",
            { className: "sqr-plan-tabs" },
            ["plans", "settings"].map((name) => el("button", {
              key: name,
              type: "button",
              "aria-pressed": tab === name,
              "data-action": "tab-" + name,
              onClick: () => select(name)
            }, label2(name), name === "plans" && reviews.length ? " (" + reviews.length + ")" : "")),
            el("button", {
              className: "sqr-plan-close",
              type: "button",
              "data-action": "close-plans",
              "aria-label": t("permission.close"),
              onClick: () => select(null)
            }, "×")
          ),
          el(
            "div",
            { className: "sqr-plan-body" },
            error ? el("div", { role: "alert", className: "sqr-form-error" }, error) : null,
            !online ? el("p", { className: "sqr-muted" }, t("connection.offline")) : null,
            view.activeConfig && view.config && describe2(view.activeConfig) !== describe2(view.config) ? el("div", { className: "sqr-plan-note" }, label2("pendingConfig"), " · ", describe2(view.config)) : null,
            tab === "settings" ? h(Settings, { ...props, run, busy, key: JSON.stringify(view.config) }) : h(
              Fragment,
              null,
              reviews.map((request) => h(Review, { key: request.id, request, view, state, busy, run })),
              pending.map((request) => h(Question, { key: request.id, request, view, state, busy, run, answer: (text) => {
                void answer(request.id, text);
              } })),
              !view.plans.length && !reviews.length ? el("p", { className: "sqr-muted" }, label2("empty")) : null,
              active2.length && view.enabled ? el("p", { className: "sqr-muted" }, label2("editHint")) : null,
              [...view.plans].reverse().map((plan) => h(PlanCard, { key: plan.id, plan, state, run, busy })),
              view.requests.length ? el(
                "div",
                { className: "sqr-plan-decisions" },
                el("h3", null, label2("latest")),
                [...view.requests].reverse().filter((r) => !unresolved(r)).slice(0, 16).map((r) => el(
                  "details",
                  { key: r.id },
                  el(
                    "summary",
                    null,
                    el("strong", null, label2(r.state === "rejected" ? r.error ? "rejectedByCheck" : "rejected" : r.state === "abandoned" ? "abandoned" : r.action === "ask_user" ? "answerSent" : r.action ?? "unknown")),
                    el("span", { className: "sqr-plan-source" }, sourceLabel(state, r.messageId))
                  ),
                  el("p", null, r.state === "rejected" ? r.error ? friendly(r.error) : label2("rejected") : state.messages.find((m) => m.id === r.responseId)?.text ?? status)
                ))
              ) : null
            )
          )
        )
      ) : null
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
  function renderTokens2(doc, tokens) {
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
  function insertToken(root, token, selection, at2) {
    const range = at2 ?? caretRange(selection, root);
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
  function plainRequest(tokens) {
    if (tokens.some((token) => token.kind === "member")) return "";
    const text = tokens.map((token) => token.kind === "text" ? token.text : "").join("").trim();
    return text.startsWith("@") ? "" : text;
  }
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
    const [active2, setActive] = useState(0);
    const query = useRef(null);
    const choices2 = useRef([]);
    const index = useRef(0);
    const listId = useRef(`sqr-options-${++instances}`);
    const ids = /* @__PURE__ */ new Set([ALL, ...members.map((member) => member.id)]);
    const staleHint = t("composer.staleRecipient");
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
      setDraft(tokens);
      onChange(tokens);
      updateQuery();
    };
    hooks.useLayoutEffect(() => {
      const element = root.current;
      if (!element) return;
      for (const chip of element.querySelectorAll(TOKEN_SELECTOR)) {
        const stale2 = !ids.has(chip.dataset.memberId ?? "");
        chip.classList.toggle("sqr-token-stale", stale2);
        chip.title = stale2 ? staleHint : "";
      }
    }, [draft, members, staleHint]);
    useEffect(() => {
      const element = root.current;
      if (element !== null) element.replaceChildren(...renderTokens2(element.ownerDocument, initialTokens));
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
        setNotice("composer.staleRecipient");
        return;
      }
      const segments2 = toSegments(tokens);
      if (segments2.length === 0) {
        const text = plainRequest(tokens);
        if (props.onAsk && text) {
          setNotice(null);
          props.onAsk(text);
          return;
        }
        setNotice("composer.empty");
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
    const canAsk = !!props.onAsk && !!plainRequest(draft);
    const stale = hasStaleRecipient(draft, ids);
    const hint = unsupported ? t("composer.singleRoundUnsupported") : notice ? t(notice) : stale ? staleHint : ignored === "" ? t(props.singleRound ? "composer.singleRoundHint" : props.onAsk ? "coord.hint" : "composer.segmentsHint") : `${t("composer.ignoredPrefix")}「${ignored.slice(0, 40)}」`;
    const current2 = options[active2];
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
            "aria-selected": position === active2,
            className: "sqr-option" + (position === active2 ? " sqr-option-active" : ""),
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
        "data-placeholder": t(props.onAsk ? "coord.placeholder" : "composer.segmentsPlaceholder"),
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
            disabled: busy || unsupported || !canAsk && segments.length === 0,
            onClick: submit
          }, busy ? t("composer.sending") : t(canAsk ? "coord.ask" : "composer.send"))
        )
      )
    );
  }

  // browser/src/plan-styles.ts
  var PLAN_CSS = `
.sqr-main { position: relative; }
.sqr-plan-trigger { display: inline-flex; gap: 6px; align-items: center; }
.sqr-plan-trigger svg { color: var(--dsw-alias-brand-primary); }
.sqr-plan-trigger[aria-expanded=true] { border-color: var(--dsw-alias-brand-primary); }
.sqr-plan-bar, .sqr-plan-side, .sqr-coordinator {
  --coord: var(--dsw-alias-brand-primary, #267096);
  --coord-soft: color-mix(in srgb, var(--coord) 8%, transparent);
  --coord-line: var(--dsw-alias-border-l1, #88919d40);
  --coord-quiet: var(--dsw-alias-label-secondary, #6e7985);
}
.sqr-plan-bar { flex: none; padding: 7px 16px; font-size: 12px; background: var(--coord-soft); border-bottom: 1px solid var(--coord-line); }
.sqr-plan-open, .sqr-question-link, .sqr-plan-link, .sqr-plan-tabs button {
  cursor: pointer; background: transparent; font: inherit; color: inherit; border: none; padding: 0;
}
.sqr-plan-open { display: flex; align-items: center; gap: 5px 10px; flex-wrap: wrap; width: 100%; color: var(--coord-quiet); }
.sqr-plan-open strong { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: min(64ch, calc(100% - 18px)); color: var(--dsw-alias-label-primary); }
.sqr-plan-more { margin-left: auto; color: var(--coord); }
.sqr-plan-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--coord); flex: none; }
.sqr-plan-bar[data-warning=yes] .sqr-plan-dot { background: var(--dsw-alias-state-error-primary, #c16235); }
.sqr-plan-preview { margin-top: 6px; line-height: 1.55; max-height: 6em; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.sqr-question-link { display: block; width: 100%; margin-top: 6px; text-align: left; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sqr-plan-side, .sqr-plan-side * { box-sizing: border-box; }
.sqr-plan-side {
  position: absolute; z-index: 12; inset: 0 0 0 auto; width: min(390px,100%);
  display: flex; flex-direction: column; background: var(--sqr-solid, var(--dsw-alias-bg-base));
  border-left: 1px solid var(--coord-line); line-height: 1.55; outline: 0;
}
.sqr-plan-backdrop { position: absolute; z-index: 11; inset: 0; cursor: pointer; border: 0; background: #10203329; }
@container sqr-panel (min-width: 1120px) {
  .sqr-main:has(.sqr-plan-side) { padding-right: 390px; }
  .sqr-plan-backdrop { display:none }
}
.sqr-plan-tabs { display: flex; gap: 18px; flex: none; border-bottom: 1px solid var(--coord-line); padding: 0 17px; }
.sqr-plan-tabs button { padding: 14px 0 12px; font-weight: 550; border-bottom: 2px solid transparent; color: var(--coord-quiet); }
.sqr-plan-tabs button[aria-pressed=true] { color: var(--coord); border-color: currentColor; }
.sqr-plan-tabs .sqr-plan-close { margin-left: auto; padding: 0 4px; font-size: 20px; }
.sqr-plan-body { padding: 14px 16px 24px; overflow-y: auto; overflow-wrap: anywhere; min-height: 0; }
.sqr-plan-side p { margin: 0 0 10px; }
.sqr-plan-side h3 { margin: 0; font-size: 14px; }
.sqr-plan-side summary { cursor: pointer; }
.sqr-plan-side button:disabled { opacity: .5; cursor: default; }
.sqr-plan-side button:focus-visible, .sqr-plan-bar button:focus-visible, .sqr-plan-side summary:focus-visible { outline: 2px solid var(--coord); outline-offset: 3px; }
.sqr-plan-settings { display: flex; flex-direction: column; gap: 12px; }
.sqr-plan-body:has(.sqr-plan-settings) { padding-bottom: 0; scroll-padding-bottom: 72px; }
.sqr-plan-settings > .sqr-plan-buttons:has(+ .sqr-plan-confirm) { display: none; }
.sqr-plan-settings > :is(.sqr-plan-buttons, .sqr-plan-confirm) {
  position: sticky; bottom: 0; z-index: 1; margin-inline: -16px; padding: 12px 16px;
  background: var(--sqr-solid, var(--dsw-alias-bg-base)); border-top: 1px solid var(--coord-line); border-radius: 0;
}
.sqr-plan-change div { margin: 4px 0; padding: 6px 8px; border-radius: 5px; font-size: 12px; white-space: pre-wrap; }
.sqr-plan-added { background: color-mix(in srgb,#279870 14%,transparent); }
.sqr-plan-removed { background: color-mix(in srgb,#d24849 10%,transparent); }
.sqr-plan-settings .sqr-model-fields { display: flex; flex-direction: column; gap: 12px; }
.sqr-plan-settings .sqr-input { width: 100%; max-width: 100%; }
.sqr-plan-settings p, .sqr-plan-note, .sqr-plan-interrupt { color: var(--coord-quiet); font-size: 12px; }
.sqr-plan-note, .sqr-plan-confirm { padding: 10px 12px; background: var(--coord-soft); border-radius: 9px; }
.sqr-plan-interrupt { display: flex; align-items: center; gap: 6px; }
.sqr-plan-buttons { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.sqr-plan-buttons button { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.sqr-plan-side .sqr-destructive { color: var(--dsw-alias-state-error-primary); }
.sqr-plan-card,.sqr-plan-question { margin-bottom: 12px; border-radius: 12px; border: 1px solid var(--coord-line); background: var(--dsw-alias-bg-layer-1); }
.sqr-plan-card > summary { display: block; padding: 10px 12px; }
.sqr-plan-overline, .sqr-step-head { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; }
.sqr-plan-overline { color: var(--coord-quiet); font-size:11px; font-weight:550; }
.sqr-plan-overline::before { content: '›'; font-size:15px; line-height:1; align-self:center; }
.sqr-plan-card[open] .sqr-plan-overline::before { transform:rotate(90deg); }
.sqr-plan-source { color:inherit; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:4px; }
.sqr-phase { font-size:11px; font-weight:500; margin-left:auto; color:var(--coord-quiet); }
.sqr-step-number { font-size:11px; font-weight:500; color:var(--coord-quiet); }
.sqr-phase[data-phase=active], .sqr-plan-step[data-phase=running] .sqr-phase { color:var(--coord); }
.sqr-phase[data-phase=held],.sqr-phase[data-phase=blocked], .sqr-plan-step[data-phase=blocked] .sqr-phase { color:var(--dsw-alias-state-error-primary); }
.sqr-plan-steps { border-block: 1px solid var(--coord-line); padding: 10px 13px 8px; list-style:none; margin:0; }
.sqr-plan-step { display:flex; align-items:stretch; gap:8px; min-height:34px; position:relative; }
.sqr-step-dot { flex:none; position:relative; width:12px; }
.sqr-step-dot::before { content:''; display:block; box-sizing:border-box; width:9px; height:9px; position:absolute; left:2px; top:6px; border:1px solid var(--coord-quiet); border-radius:50%; }
.sqr-plan-step:not(:last-child) .sqr-step-dot::after { content:''; position:absolute; left:6px; top:17px; bottom:-3px; width:1px; background:var(--coord-line); }
.sqr-plan-step[data-phase=completed] .sqr-step-dot::before { border-color:#279870; background:#279870; }
.sqr-plan-step[data-phase=running] .sqr-step-dot::before { border-color:var(--coord); background:var(--coord); box-shadow:0 0 0 3px var(--coord-soft); }
.sqr-plan-step[data-phase=blocked] .sqr-step-dot::before { background:var(--dsw-alias-state-error-primary); border-color:transparent; }
.sqr-plan-step[data-phase=skipped] { opacity:.65; }
.sqr-step-copy { min-width:0; flex:1; padding-bottom:11px; }
.sqr-step-prompt { font-size:12px; color:var(--coord-quiet); white-space:pre-wrap; max-height:8em; overflow:auto; }
.sqr-step-refs { font-size:11px; color:var(--coord-quiet); }
.sqr-step-refs code { display:block; overflow-wrap:anywhere; }
.sqr-plan-card > .sqr-plan-buttons, .sqr-plan-card > .sqr-plan-confirm, .sqr-plan-change { margin:9px 12px; }
.sqr-plan-question { border-color:var(--coord); padding:12px; }
.sqr-plan-question strong { display:block; color:var(--coord); margin-bottom:6px; }
.sqr-plan-question .sqr-plan-source { color:var(--coord-quiet); font-size:12px; margin-bottom:10px; }
.sqr-plan-review { display:flex; flex-direction:column; gap:8px; }
.sqr-plan-review strong,.sqr-plan-review p { margin:0; }
.sqr-review-issue { padding:7px 9px; border-radius:7px; background:var(--coord-soft); font-weight:550; }
.sqr-review-source,.sqr-review-text { white-space:pre-wrap; max-height:12em; overflow:auto; }
.sqr-review-source,.sqr-plan-review .sqr-muted { color:var(--coord-quiet); font-size:12px; }
.sqr-plan-review .sqr-review-group { padding-block:0; color:var(--coord-quiet); font-weight:550; }
.sqr-plan-review .sqr-plan-change { max-height:40vh; overflow:auto; }
.sqr-plan-answer { display:flex; gap:6px; padding:8px 0; }
.sqr-plan-answer input { flex:1; min-width:0; }
.sqr-plan-link { color:var(--coord-quiet); font-size:12px; margin:5px; }
.sqr-plan-decisions { margin-top:18px; }
.sqr-plan-decisions details { margin-top:6px; padding-block:6px; border-bottom:1px solid var(--coord-line); }
.sqr-plan-decisions .sqr-plan-source { color:var(--coord-quiet); font-size:12px; }
.sqr-plan-decisions p { margin-top:8px; white-space:pre-wrap; }
.sqr-message.sqr-coordinator { border-left:3px solid var(--coord); background:var(--coord-soft); }
.sqr-coordinator .sqr-message-from { color:var(--coord); }
`;

  // browser/src/skin-styles.ts
  var skin = ":where([data-dsh-skin], [data-dsh-custom-theme], [data-dsh-backdrop-active], [data-we-wallpaper])";
  var SKIN_CSS = `
${skin} .sqr-root {
  /* bg-base may be fully transparent. Use a surface paired with the skin's text colors. */
  --sqr-solid: Canvas;
  --sqr-glass: color-mix(in srgb, var(--sqr-solid) 84%, transparent);
  --sqr-raised: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--sqr-solid));
  --sqr-line: color-mix(in srgb, var(--dsw-alias-label-primary) 21%, transparent);
  --sqr-accent: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--sqr-solid));
  --sqr-input: var(--dsw-specific-input-major, var(--dsw-alias-specific-input-major, var(--sqr-solid)));
}
${skin} :is(.sqr-sidebar, .sqr-header, .sqr-members, .sqr-history, .sqr-center, .sqr-offline) {
  background-color: var(--sqr-glass);
}
${skin} .sqr-center { flex: none; margin: auto; border-radius: 10px; padding: 12px 16px; }
${skin} .sqr-plan-bar { background-color: var(--sqr-accent); }
${skin} :is(.sqr-room-active, .sqr-room:hover, .sqr-chip, .sqr-model-picker, .sqr-plan-card, .sqr-plan-question,
            .sqr-inspection, .sqr-interaction, .sqr-markdown pre, .sqr-table-scroll) {
  background-color: var(--sqr-raised);
}
/* These can cover other text. They must stay opaque even at zero scrim and bubble alpha. */
${skin} :is(.sqr-options, .sqr-probe, .sqr-add, .sqr-add:has(.sqr-fork-body) > .sqr-create-actions, .sqr-permissions,
            .sqr-banner, .sqr-queue-review, .sqr-input option) {
  background-color: var(--sqr-solid);
}
${skin} :is(.sqr-input, .sqr-textarea, .sqr-editor) {
  background-color: var(--sqr-raised);
  border-color: var(--sqr-line);
}
${skin} .sqr-composer {
  background-color: var(--sqr-glass);
  -webkit-backdrop-filter: blur(var(--dsh-input-card-blur, 0px));
  backdrop-filter: blur(var(--dsh-input-card-blur, 0px));
}
${skin} .sqr-editor { background-color: color-mix(in srgb, var(--sqr-raised) 45%, transparent); }

${skin} .sqr-message {
  --sqr-bubble: var(--dsw-specific-bubble, var(--dsw-alias-specific-bubble, var(--sqr-solid)));
  background-color: var(--sqr-glass);
  -webkit-backdrop-filter: blur(var(--dsh-skin-bubble-blur, 0px));
  backdrop-filter: blur(var(--dsh-skin-bubble-blur, 0px));
}
${skin} .sqr-mine { --sqr-bubble: var(--dsw-alias-bg-layer-2, var(--sqr-raised)); }
${skin} .sqr-message.sqr-coordinator { --sqr-bubble: var(--sqr-accent); background-color: var(--sqr-accent); }

/* Replace the skin's original alpha once. Text, receipts and controls stay at full strength. */
@supports (color: rgb(from red r g b / 1)) {
  ${skin} .sqr-root {
    --sqr-solid: rgb(from var(--dsw-alias-bg-layer-1, Canvas) r g b / 1);
    --sqr-scrim: rgb(from var(--sqr-solid) r g b / var(--dsw-skin-scrim));
    background-color: var(--sqr-scrim, var(--dsw-alias-bg-base));
  }
  ${skin} .sqr-composer {
    background-color: rgb(from var(--sqr-input) r g b / clamp(0.68, alpha, 0.86));
  }
  ${skin} .sqr-root .sqr-message {
    background-color: rgb(from var(--sqr-bubble) r g b / var(--dsh-skin-bubble-alpha, 0.84));
  }
}
`;

  // browser/src/styles.ts
  var CSS = `
${PLAN_CSS}
.sqr-root { container: sqr-panel / inline-size; display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sqr-sidebar { grid-area: 1 / 1 / -1 / 2; width: 220px; display: flex; flex-direction: column; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)); min-height: 0; }
.sqr-sidebar[hidden] { display: none; }
.sqr-sidebar[hidden] + .sqr-main { grid-area: 1 / 1 / -1 / -1; }
.sqr-sidebar-head { display: flex; align-items: center; padding: 10px 12px 10px 8px; gap: 6px; }
.sqr-sidebar-title { margin-right: auto; font-weight: 600; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
.sqr-sidebar-toggle, .sqr-tools-open {
  display: inline-grid; place-items: center; flex: none; width: 30px; height: 30px; padding: 0;
  background: transparent; color: var(--dsw-alias-label-secondary); border: 0; border-radius: 7px; cursor: pointer;
}
.sqr-sidebar-toggle:hover, .sqr-tools-open:enabled:hover { color: var(--dsw-alias-label-primary); background: var(--sqr-raised, var(--dsw-alias-bg-layer-2)); }
.sqr-sidebar-toggle:focus-visible, .sqr-tools-open:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sqr-header:has(> .sqr-tools-open) { position: relative; padding-right: 50px; }
.sqr-tools-open { position: absolute; right: 10px; top: 10px; }
.sqr-tools-open:disabled { opacity: .55; cursor: default; }
.sqr-tools-open[aria-busy=true] { cursor: progress; }
.sqr-header > .sqr-sidebar-toggle { margin: -4px -4px 0 -8px; }
.sqr-main > .sqr-sidebar-toggle { align-self: flex-start; margin: 10px 0 0 8px; }
.sqr-create { min-width: 0; margin: 0; border: 0; max-height: 62vh; overflow-y: auto; padding: 0 12px 8px; display: flex; flex-direction: column; gap: 8px; }
.sqr-create-actions { display: flex; gap: 8px; }
.sqr-room-list { flex: 1; overflow-y: auto; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 2px; min-height: 0; }
.sqr-room { text-align: left; border: 1px solid transparent; background: transparent; color: inherit; padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; }
.sqr-room:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-room-active { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.sqr-main { grid-area: 1 / 2 / -1 / -1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; }
.sqr-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 10px 16px 0; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); }
.sqr-banner-close { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.sqr-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 8px; }
.sqr-header-title { flex: 1 1 min(240px, 100% - 36px); min-width: 0; }
.sqr-title { margin: 0; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.sqr-subtitle { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-room-cwd { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-room-cwd > span { overflow: hidden; text-overflow: ellipsis; user-select: all; }
.sqr-cwd-trigger { flex: none; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-brand-primary); font: inherit; cursor: pointer; }
.sqr-cwd-trigger:hover, .sqr-cwd-trigger[aria-expanded=true] { background: var(--dsw-alias-bg-layer-2); text-decoration: underline; }
.sqr-cwd-trigger:disabled { cursor: default; opacity: .55; }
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
.sqr-chip-bypass { color: var(--dsw-alias-state-error-primary); font-size: 11px; font-weight: 600; }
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
.sqr-full-access, .sqr-permission-conflict { display: grid; gap: 5px; padding: 9px 11px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sqr-full-access strong, .sqr-permission-conflict strong { color: var(--dsw-alias-state-error-primary); }
.sqr-full-access .sqr-check { cursor: pointer; }
.sqr-receipt .sqr-permission-conflict { flex: 1 0 100%; box-sizing: border-box; min-width: 0; }
.sqr-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); display: inline-block; }
.sqr-dot-running { background: var(--dsw-alias-brand-primary); }
.sqr-dot-error { background: var(--dsw-alias-state-error-primary); }
.sqr-add { margin: 0; min-width: 0; padding: 10px 16px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
.sqr-fork { grid-column: 1 / -1; min-width: 0; }
.sqr-fork-source, .sqr-fork-input { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sqr-fork-source [role=group] { display: flex; padding: 2px; background: var(--dsw-alias-bg-layer-2); border-radius: 7px; }
.sqr-fork-source button { color: inherit; background: transparent; border: 0; border-radius: 5px; padding: 5px 9px; cursor: pointer; font: inherit; font-size: 12px; }
.sqr-fork-source button[aria-pressed=true] { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-brand-primary); box-shadow: 0 1px 3px #0001; font-weight: 600; }
.sqr-fork-body { display: grid; gap: 8px; margin-top: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sqr-fork-input { align-items: flex-end; }
.sqr-fork-input .sqr-field { min-width: 0; flex: 1 1 170px; }
.sqr-fork-body .sqr-check { flex-wrap: nowrap; }
.sqr-fork-preview { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--dsw-alias-brand-primary); }
.sqr-fork-notice { color: var(--dsw-alias-label-secondary); }
.sqr-add:has(.sqr-fork-body) { scroll-padding-bottom: 58px; }
.sqr-add:has(.sqr-fork-body) > .sqr-create-actions { position: sticky; bottom: -10px; padding: 8px 0 10px; background: var(--dsw-alias-bg-base); border-top: 1px solid var(--dsw-alias-border-l1); }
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
.sqr-field:has([data-field$="-cwd"]) .sqr-field-note { font-size: 11px; }
@container sqr-panel (width > 375px) {
  .sqr-add-grid .sqr-field:has([data-field=member-cwd]) { grid-column: span 2; }
}
.sqr-add-state { display: flex; flex-direction: column; gap: 8px; }
.sqr-input, .sqr-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; }
.sqr-input:focus, .sqr-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.sqr-field .sqr-input[aria-invalid=true] { border-color: var(--dsw-alias-state-error-primary); }
.sqr-textarea { resize: none; min-height: 38px; max-height: 160px; }
.sqr-brief { min-height: 54px; }
.sqr-button { border: 1px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, #fff); border-radius: 8px; padding: 7px 14px; font: inherit; cursor: pointer; }
.sqr-button:disabled { opacity: .5; cursor: default; }
.sqr-ghost-button { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
.sqr-ghost-button:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-offline { margin: 8px 16px 0; padding: 6px 10px; border-radius: 8px; border: 1px dashed var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-transcript { position: relative; flex: 1; min-height: 0; container: sqr-transcript / size; isolation: isolate; overflow: hidden; }
.sqr-messages { position: absolute; inset: 0; overflow-y: auto; }
.sqr-message-flow { position: relative; box-sizing: border-box; min-height: 100%; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.sqr-transcript:has(.sqr-message-nav) .sqr-message-flow { padding-left: 44px; }
.sqr-message-nav { position: absolute; inset: 0 auto 0 10px; width: 28px; display: flex; align-items: center; pointer-events: none; }
.sqr-nav-track {
  position: relative; width: 100%; max-height: min(420px, 100% - 24px); padding: 6px 0; box-sizing: border-box;
  overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; pointer-events: auto;
}
.sqr-nav-track::-webkit-scrollbar { display: none; }
.sqr-nav-mark {
  display: flex; align-items: center; width: 100%; height: 10px; padding: 0; border: 0;
  background: transparent; cursor: pointer; color: var(--dsw-alias-border-l4, var(--dsw-alias-label-secondary));
}
.sqr-nav-mark::before {
  content: ''; width: 20px; height: 2px; border-radius: 2px; background-color: currentColor;
  transform-origin: left; transform: scaleX(.6); transition: transform .14s, background-color .14s;
}
.sqr-nav-mark:is(:hover, :focus-visible) { color: var(--dsw-alias-label-secondary); }
.sqr-nav-mark:is(:hover, :focus-visible)::before { transform: scaleX(.9); }
.sqr-nav-mark[aria-current] { color: var(--dsw-alias-label-primary); }
.sqr-nav-mark[aria-current]::before { transform: scaleX(1); }
.sqr-nav-mark:focus-visible, .sqr-to-bottom:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b81ff); outline-offset: -2px; }
.sqr-nav-preview, .sqr-to-bottom {
  box-sizing: border-box; position: absolute; color: var(--dsw-alias-label-primary);
  border: 1px solid var(--sqr-line, var(--dsw-alias-border-l1)); box-shadow: var(--dsw-elevation-panel, 0 3px 14px #0002);
}
.sqr-nav-preview {
  left: calc(100% + 8px); transform: translateY(-50%); width: min(300px, 100cqi - 56px); max-height: min(100px, 100cqh);
  background: var(--sqr-solid, var(--dsw-alias-bg-layer-1, Canvas)); border-radius: 12px; padding: 10px 12px; overflow: hidden;
}
.sqr-nav-preview strong { display: block; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; font-weight: 600; line-height: 18px; }
.sqr-nav-preview div {
  margin-top: 4px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: pre-line;
  display: -webkit-box; overflow: hidden; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
}
.sqr-to-bottom {
  bottom: 16px; right: 16px; display: grid; place-items: center; width: 34px; height: 34px;
  border-radius: 50%; padding: 0; cursor: pointer;
  background: var(--sqr-solid, var(--dsw-alias-button-floating-fill, var(--dsw-alias-bg-layer-1, Canvas)));
}
.sqr-to-bottom:hover { background: var(--sqr-raised, var(--dsw-alias-button-floating-hover, var(--dsw-alias-bg-layer-2))); }
@container sqr-transcript (max-width: 480px) {
  .sqr-message-nav { left: 5px; width: 24px; }
  .sqr-transcript:has(.sqr-message-nav) .sqr-message-flow { padding-inline: 32px 10px; }
  .sqr-nav-mark::before { width: 17px; }
  .sqr-to-bottom { right: 10px; bottom: 10px; }
}
@media (pointer: coarse) { .sqr-nav-mark { height: 24px; } }
@media (prefers-reduced-motion: reduce) { .sqr-nav-mark::before { transition: none; } }
.sqr-message { box-sizing: border-box; max-width: 78%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 8px 10px; align-self: flex-start; }
.sqr-mine { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); }
.sqr-system { align-self: center; max-width: 92%; background: transparent; border-style: dashed; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-message-meta { display: flex; flex-wrap: wrap; overflow-wrap: anywhere; align-items: baseline; gap: 6px; margin-bottom: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-message-from { font-weight: 600; color: var(--dsw-alias-label-primary); }
.sqr-message-role { opacity: .8; }
.sqr-message-time { margin-left: auto; }
.sqr-message-text { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.sqr-md-toggle { cursor: pointer; font: inherit; font-size: 11px; padding: 2px 4px; border: 0; border-radius: 4px; color: var(--dsw-alias-label-secondary); background: transparent; }
.sqr-md-toggle:is(:hover, :focus-visible) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.sqr-markdown { white-space: normal; word-break: normal; overflow-wrap: anywhere; line-height: 1.65; }
.sqr-markdown :is(p, ul, ol, blockquote, pre, .sqr-table-scroll, .sqr-literal) { margin: .7em 0; }
.sqr-markdown :is(h1, h2, h3, h4, h5, h6) { margin: 1em 0 .4em; font-size: 1em; font-weight: 650; line-height: 1.4; }
.sqr-markdown h1 { font-size: 1.45em; }
.sqr-markdown h2 { font-size: 1.28em; }
.sqr-markdown h3 { font-size: 1.12em; }
.sqr-markdown :is(ul, ol) { padding-inline-start: 1.7em; }
.sqr-markdown li > :is(ul, ol), .sqr-markdown li + li { margin-top: .2em; }
.sqr-markdown li:has(> input[type=checkbox]) { list-style: none; }
.sqr-markdown input[type=checkbox] { margin: 0 .45em 0 -1.5em; vertical-align: middle; }
.sqr-markdown blockquote { padding-inline-start: .85em; border-inline-start: 3px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.sqr-file-link { appearance: none; display: inline; max-width: 100%; padding: 0; border: 0; background: transparent; cursor: pointer; font: inherit; text-align: inherit; overflow-wrap: anywhere; }
.sqr-markdown a, .sqr-file-link { color: var(--dsw-alias-link, var(--dsw-alias-brand-primary)); text-decoration: underline; text-underline-offset: .18em; }
.sqr-file-link:is(:hover, :focus-visible) { text-decoration-thickness: 2px; }
.sqr-markdown hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 1em 0; }
.sqr-markdown code { font: .93em/1.55 var(--ds-font-family-code, ui-monospace, monospace); }
.sqr-markdown :not(pre) > code { white-space: pre-wrap; padding: .1em .3em; border-radius: 4px; background: var(--dsw-alias-markdown-inline-code, var(--dsw-alias-bg-layer-2)); }
.sqr-markdown pre, .sqr-table-scroll { overflow-x: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; background: var(--dsw-alias-bg-base); }
.sqr-markdown pre { padding: .75em 1em; white-space: pre; overflow-wrap: normal; tab-size: 4; }
.sqr-markdown table { width: 100%; border-collapse: collapse; line-height: 1.45; overflow-wrap: normal; }
.sqr-markdown :is(th, td) { padding: .45em .75em; border-bottom: 1px solid var(--dsw-alias-border-l1); vertical-align: top; }
.sqr-markdown th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.sqr-markdown tbody tr:last-child td { border-bottom: 0; }
.sqr-markdown :is(li, blockquote) > :first-child, .sqr-markdown > :first-child { margin-top: 0; }
.sqr-markdown :is(li, blockquote) > :last-child, .sqr-markdown > :last-child { margin-bottom: 0; }
.sqr-literal { white-space: pre-wrap; overflow-wrap: anywhere; }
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
.sqr-receipt:has(> .sqr-native-failure) { padding: 7px 9px; }
.sqr-native-failure { display: block; flex-basis: 100%; min-width: 0; font-size: 12px; line-height: 1.55; }
.sqr-native-failure code { display: inline-block; max-width: 100%; }
.sqr-native-failure > span { display: block; color: var(--dsw-alias-label-primary); }
.sqr-inspection { flex-basis: 100%; display: grid; gap: 5px; padding: 8px; border-radius: 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 12px; min-width: 0; }
.sqr-check, .sqr-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sqr-check { font-size: 12px; }
.sqr-actions [aria-pressed=true] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sqr-receipt:has(.sqr-interaction) { flex-basis: 100%; padding: 7px; }
.sqr-interaction, .sqr-questions { display: grid; min-width: 0; gap: 8px; }
.sqr-interaction { flex-basis: 100%; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 10px; border-radius: 8px; font-size: 13px; line-height: 1.55; white-space: pre-wrap; }
.sqr-interaction, .sqr-command-review { grid-template-columns: minmax(0, 1fr); }
.sqr-command-review { display: grid; gap: 5px; overflow-wrap: anywhere; }
.sqr-command-text, .sqr-approval-scope { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 45vh; overflow: auto; }
.sqr-command-text { padding: 8px 10px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); font: 12px/1.55 ui-monospace, monospace; user-select: text; }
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
  .sqr-sidebar-title { display: none; }
  .sqr-sidebar-head { justify-content: space-between; }
  .sqr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sqr-message { max-width: 92%; }
}
@container sqr-panel (max-width: 640px) {
  .sqr-fork-input .sqr-field { flex-basis: 100%; }
  .sqr-fork-input .sqr-ghost-button { width: 100%; }
  .sqr-sidebar { grid-area: 1 / 1 / 2 / -1; width: auto; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .sqr-sidebar-head { padding: 8px 4px; }
  .sqr-sidebar-toggle svg { transform: rotate(90deg); }
  .sqr-tools-open { right: 5px; top: 6px; }
  .sqr-header > .sqr-sidebar-toggle { margin-right: 0; }
  .sqr-main > .sqr-sidebar-toggle { margin: 6px 0 0 4px; }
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
@container sqr-panel (max-width: 570px) {
  /* Only the title row needs room for the right sidebar button. */
  .sqr-header:has(> .sqr-tools-open) { padding-right: 12px; }
  .sqr-header:has(> .sqr-tools-open) .sqr-header-title { margin-right: 34px; flex-basis: calc(100% - 70px); }
  .sqr-header:has(> .sqr-tools-open) .sqr-header-actions { flex-basis: 100%; }
}
${SKIN_CSS}
`;

  // browser/src/components/RoomPage.ts
  var emptyDraft = { tokens: [], singleRound: false, clearSignal: 0 };
  function useNotice() {
    const [notice, setNotice] = hooks.useState(null);
    return [notice && typeof notice === "object" ? t(notice.key) : notice, setNotice];
  }
  function RoomPage({ sources: resolved, navigation, tools }) {
    useLocaleUpdates();
    const { useCallback, useEffect, useMemo, useRef, useState } = hooks;
    const sidebar = useRoomSidebar();
    const sidebarOpener = sidebar.collapsed ? sidebar.toggle : null;
    const [reading, setReading] = useState(null);
    const [planTab, setPlanTab] = useState(null);
    const [models, setModels] = useState();
    const [modelMember, setModelMember] = useState(null);
    const [canCheck, setCanCheck] = useState(false);
    const [hasLimits, setHasLimits] = useState(false);
    const [hasRoomCwd, setHasRoomCwd] = useState(false);
    const [editingCwd, setEditingCwd] = useState(false);
    const [forkSupport, setForkSupport] = useState();
    const [savingMember, setSavingMember] = useState(false);
    const memberRequest = useRef(null);
    const [editingLimits, setEditingLimits] = useState(false);
    const [canRead, setCanRead] = useState(false);
    const [rooms, setRooms] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useNotice();
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formError, setFormError] = useNotice();
    const [backends, setBackends] = useState(null);
    const [capabilitiesLoading, setCapabilitiesLoading] = useState(false);
    const [capabilitiesError, setCapabilitiesError] = useState(null);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [drafts, setDrafts] = useState({});
    const [pendingTasks, setPendingTasks] = useState({});
    const [pendingMembers, setPendingMembers] = useState({});
    const editor = useRef(null);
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
    const saveCwd = hasRoomCwd ? admin?.setRoomCwd?.bind(admin) : void 0;
    const state = feed.state;
    const room = state.roomId === selectedId ? state.room : null;
    const toolScope = useMemo(() => {
      if (reading) return reading.kind === "room" && !reading.archived && reading.cwd ? { id: reading.room, cwd: reading.cwd, history: true } : void 0;
      return room?.cwd ? { id: room.id, cwd: room.cwd } : void 0;
    }, [reading, room?.id, room?.cwd]);
    hooks.useLayoutEffect(() => {
      tools?.sync(toolScope);
    }, [tools, toolScope]);
    const failTools = useCallback((reason) => {
      setError({ key: reason === "timeout" ? "rooms.toolsTimeout" : reason === "preview" ? "rooms.previewFailed" : "rooms.toolsFailed" });
    }, [setError]);
    const files = useMemo(() => {
      if (!tools?.canPreview || !toolScope || !toolScope.history && !feed.synchronized) return;
      return { cwd: toolScope.cwd, open: (file) => {
        void tools.open(toolScope, failTools, file);
      } };
    }, [tools, toolScope, feed.synchronized, failTools]);
    const orchestration = admin?.orchestrate && admin.askCoordinator && streamId ? state.orchestration : void 0;
    const editingMember = state.members.find((member) => member.id === editing && member.roomId === selectedId);
    const draft = (selectedId === null ? void 0 : drafts[selectedId]) ?? emptyDraft;
    const refreshDirectory = useCallback(async (prefer) => {
      const request = ++directoryRequest.current;
      const list = await resolved.directory.list();
      if (request !== directoryRequest.current) return;
      const target = navigation?.takePending() ?? prefer;
      if (target && !list.some((room2) => room2.id === target)) navigation?.refresh?.();
      setRooms(list);
      const features = resolved.directory.capabilities?.();
      setCanCheck(features?.diagnostics === true);
      setHasLimits(features?.historyPolicy === true);
      setHasRoomCwd(features?.roomCwd === true);
      setForkSupport(features?.memberFork);
      setModels(features?.models);
      const history = features?.history;
      const available = !!(resolved.history && history?.archives && history.timeline);
      setCanRead(available);
      if (!available || target) setReading(null);
      setSelectedId((current2) => {
        const wanted = target ?? current2;
        if (wanted !== null && list.some((room2) => room2.id === wanted)) return wanted;
        return target ? null : list[0]?.id ?? null;
      });
      setLoading(false);
    }, [resolved, navigation]);
    useEffect(() => {
      refreshDirectory().catch((cause) => {
        setLoading(false);
        const code = errorCode(cause);
        if (code && ["writer-busy", "unsupported-sqlite", "missing-database"].includes(code)) {
          setError({ key: "startup." + code });
        } else if (code && ["storage-failed", "invalid-record", "unknown-database", "unsafe-path", "migration-conflict"].includes(code)) {
          setError({ key: "startup.invalid-store" });
        } else setError(errorText(cause));
      });
      return () => {
        directoryRequest.current++;
      };
    }, [refreshDirectory]);
    useEffect(() => {
      if (feed.error !== null) setError(feed.error);
    }, [feed.error]);
    useEffect(() => {
      capabilityRequest.current += 1;
      setAdding(false);
      setEditing(null);
      setEditingLimits(false);
      setEditingCwd(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setBackends(null);
      setCapabilitiesError(null);
      setCapabilitiesLoading(false);
    }, [selectedId]);
    const previousRoom = useRef(room);
    useEffect(() => {
      const previous = previousRoom.current;
      previousRoom.current = room;
      if (!room || previous?.id !== room.id || previous.cwd === room.cwd || !adding || form.cwd.trim()) return;
      setForm((current2) => ({
        ...current2,
        confirmedFullAccess: false,
        ...current2.fork && { fork: { sourceId: current2.fork.sourceId }, provider: "", model: "", reasoningEffort: "" }
      }));
      setFormError({ key: "rooms.cwdReview" });
    }, [room, adding, form.cwd]);
    useEffect(() => {
      setPlanTab(null);
    }, [selectedId, streamId]);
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
    const fail = (cause) => setError(errorCode(cause) === "recovery-required" ? { key: "action.verifyFirst" } : errorText(cause));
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
      setPlanTab(null);
      setAdding(false);
      setEditing(null);
      setEditingLimits(false);
      setEditingCwd(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setBackends(null);
      setCapabilitiesError(null);
      setCapabilitiesLoading(false);
    }, []);
    const openForm = () => {
      setPlanTab(null);
      if (adding) {
        closeForm();
        return;
      }
      if (selected === null) return;
      setEditing(null);
      setEditingLimits(false);
      setEditingCwd(false);
      setModelMember(null);
      setForm(EMPTY_FORM);
      setSavingMember(false);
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
    const createRoom = async (input) => {
      if (!admin) return false;
      try {
        const { room: room2 } = await admin.createRoom(input);
        await refreshDirectory(room2.id).catch(fail);
        return true;
      } catch (cause) {
        fail(cause);
        return false;
      }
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
    const forkBackend = forkKind(form);
    const canFork = !!admin?.previewMemberFork && !!admin.addForkedMember && !!forkBackend && !!forkSupport?.[forkBackend];
    const checkFork = async () => {
      if (!canFork || !selected || !admin?.previewMemberFork || !form.fork || form.fork.checking) return;
      const sourceId = form.fork.sourceId.trim();
      const native = form.kind === "dsh";
      const invalidId = native ? "fork.invalidSession" : form.kind === "agy" ? "fork.invalidAgy" : "fork.invalid";
      const format = native ? /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,255}$/ : /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
      if (!format.test(sourceId)) {
        setFormError({ key: invalidId });
        return;
      }
      const pending2 = { sourceId, checking: true };
      setFormError(null);
      setForm({ ...form, fork: pending2, provider: "", model: "", reasoningEffort: "" });
      try {
        const common = { room: selected.id, ...form.cwd.trim() && { cwd: form.cwd.trim() } };
        const { preview } = await admin.previewMemberFork(native ? { ...common, kind: "dsh", sessionId: sourceId } : form.kind === "agy" ? { ...common, kind: "agy", transport: "acp", sessionId: sourceId } : { ...common, kind: "codex", transport: "app-server", threadId: sourceId });
        setForm((current2) => current2.fork !== pending2 ? current2 : {
          ...current2,
          provider: current2.kind === "agy" ? "" : preview.provider,
          fork: { sourceId, preview }
        });
      } catch (cause) {
        const errorKey = errorCode(cause) === "invalid-request" ? invalidId : memberErrorKey(cause) ?? "fork.fork-unavailable";
        setForm((current2) => current2.fork !== pending2 ? current2 : { ...current2, fork: { sourceId, errorKey } });
      }
    };
    const addMember = async () => {
      if (selected === null || admin === void 0 || backends === null) return;
      if (selectedRoute(form, backends) === void 0) {
        setFormError({ key: "members.error.backend" });
        return;
      }
      const invalid = validateMember(form, state.members);
      if (invalid !== null) {
        setFormError({ key: invalid });
        return;
      }
      const request = capabilityRequest.current;
      if (memberRequest.current === request) return;
      memberRequest.current = request;
      setSavingMember(true);
      try {
        const input = toMemberInput(form, selected.id);
        if (form.fork) {
          if (!canFork || !admin.addForkedMember || !form.fork.preview || !form.fork.confirmed || forkKind(input) !== forkBackend) {
            setFormError({ key: "fork.fork-expired" });
            return;
          }
          const fork = {
            previewId: form.fork.preview.previewId,
            history: form.fork.includeEarlier ? "room" : "since-join",
            confirmed: true
          };
          await admin.addForkedMember(input.kind === "dsh" ? { ...input, preset: void 0, fork } : input.kind === "agy" ? { ...input, kind: "agy", transport: "acp", provider: void 0, fork } : { ...input, kind: "codex", transport: "app-server", fork });
        } else await admin.addMember(saveCwd && room && !input.cwd ? { ...input, expectedCwd: room.cwd } : input);
        if (request === capabilityRequest.current) closeForm();
        feed.reload();
      } catch (cause) {
        if (request !== capabilityRequest.current) return;
        if (!form.fork && errorCode(cause) === "stale-configuration") {
          setForm((current2) => ({ ...current2, confirmedFullAccess: false }));
          setFormError({ key: "rooms.cwdReview" });
          feed.reload();
          return;
        }
        if (form.fork) {
          setForm({ ...form, fork: { sourceId: form.fork.sourceId }, model: "", provider: "", reasoningEffort: "" });
          feed.reload();
        }
        const key = memberErrorKey(cause) ?? (form.fork ? "fork.fork-uncertain" : void 0);
        setFormError(key ? { key } : errorText(cause));
      } finally {
        if (memberRequest.current === request) memberRequest.current = null;
        if (request === capabilityRequest.current) setSavingMember(false);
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
    const send = async (segments, question) => {
      if (selected === null || sending.current) return;
      if (question && (!admin?.askCoordinator || !orchestration?.enabled)) return;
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
          const value = JSON.stringify([segments, singleRound, question]);
          const previous = sendIds.current.get(room2);
          requestId = previous?.value === value ? previous.requestId : createRequestId();
          sendIds.current.set(room2, { value, requestId });
        }
        const reply = question && admin?.askCoordinator ? await admin.askCoordinator({ room: room2, text: question, requestId: requestId ?? createRequestId(), singleRound }) : await resolved.stream.say({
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
        setError({ key: "action.changed" });
      } else if (code === "forbidden" || code === "unauthenticated") setError({ key: "action.denied" });
      else if (code === "recovery-unconfirmed") setError({ key: "action.unconfirmed" });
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
    const select = useCallback((id) => {
      navigation?.takePending();
      setReading(null);
      closeForm();
      setConfirmRemove(false);
      setSelectedId(id);
    }, [closeForm, navigation]);
    useEffect(() => {
      if (loading || !navigation) return;
      return navigation.connect((id) => {
        setError(null);
        if (rooms.some((room2) => room2.id === id)) select(id);
        else {
          void refreshDirectory().catch((cause) => setError(errorText(cause)));
        }
      });
    }, [loading, navigation, rooms, select, refreshDirectory]);
    useEffect(() => {
      navigation?.show(reading ? null : selectedId);
      return () => navigation?.show(null);
    }, [navigation, reading, selectedId]);
    const denied = (key) => {
      directoryRequest.current++;
      setRooms([]);
      setSelectedId(null);
      setReading(null);
      setCanRead(false);
      setCanCheck(false);
      setHasLimits(false);
      setEditingLimits(false);
      setHasRoomCwd(false);
      setEditingCwd(false);
      setModels(void 0);
      setModelMember(null);
      setError({ key });
    };
    const pending = loading || feed.loading || selectedId !== null && state.roomId !== selectedId;
    return el(
      "div",
      { className: "sqr-root" },
      el("style", null, CSS),
      h(RoomSidebar, {
        sidebar,
        rooms,
        selected: reading ? null : selectedId,
        canCreate: canManage,
        canLimitHistory: hasLimits,
        onSelect: select,
        onCreate: createRoom,
        environment: canCheck && resolved.checkEnvironment ? h(Environment, {
          check: resolved.checkEnvironment,
          denied: () => denied("action.denied")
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
          sidebarOpener,
          files,
          denied: () => denied("history.denied")
        }) : pending || room === null ? h(Fragment, null, sidebarOpener, el("div", { className: "sqr-center" }, t(pending ? "loading" : "noRoom"))) : h(
          Fragment,
          null,
          el(
            "header",
            { className: "sqr-header" },
            sidebarOpener,
            el(
              "div",
              { className: "sqr-header-title" },
              h("h1", { className: "sqr-title" }, room.name),
              room.cwd ? el(
                "span",
                { className: "sqr-room-cwd", title: room.cwd },
                t("rooms.cwd"),
                el("span", { dir: "rtl" }, el("bdi", { dir: "ltr" }, room.cwd)),
                saveCwd ? el("button", {
                  type: "button",
                  className: "sqr-cwd-trigger",
                  "data-action": "edit-room-cwd",
                  "aria-label": t("rooms.editCwd"),
                  title: t("rooms.editCwd"),
                  "aria-expanded": editingCwd,
                  disabled: !feed.synchronized,
                  onClick: () => {
                    closeForm();
                    setEditingCwd(!editingCwd);
                  }
                }, t("rooms.edit")) : null
              ) : el("span", { className: "sqr-subtitle" }, t("page.subtitle")),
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
              orchestration ? el(
                "button",
                {
                  type: "button",
                  className: "sqr-ghost-button sqr-plan-trigger",
                  "data-action": "toggle-plans",
                  "aria-expanded": planTab !== null,
                  onClick: () => {
                    closeForm();
                    setPlanTab(planTab ? null : orchestration.enabled ? "plans" : "settings");
                  }
                },
                el(
                  "svg",
                  {
                    viewBox: "0 0 16 16",
                    width: 15,
                    height: 15,
                    "aria-hidden": true,
                    stroke: "currentColor",
                    strokeWidth: 1.5,
                    fill: "none",
                    strokeLinecap: "round"
                  },
                  el("rect", { x: 1.5, y: 1.5, width: 4, height: 4, rx: 1 }),
                  el("path", { d: "M3.5 6v5a1 1 0 0 0 1 1h5M6 3.5h6" }),
                  el("rect", { x: 10, y: 10, width: 4.5, height: 4, rx: 1 })
                ),
                t(orchestration.enabled ? "coord.plans" : "coord.setup")
              ) : null,
              canManage ? el("button", {
                type: "button",
                className: "sqr-ghost-button",
                onClick: openForm
              }, `＋ ${t("members.add")}`) : null,
              canRead ? el("button", {
                type: "button",
                className: "sqr-ghost-button",
                "data-action": "room-history",
                onClick: () => navigate({ kind: "room", room: room.id, name: room.name, cwd: room.cwd, archived: false })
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
            ) : null,
            tools && room.cwd ? h(OpenTools, { tools, room, disabled: !feed.synchronized, fail: failTools }) : null
          ),
          editingCwd && saveCwd ? h(WorkingDirectoryEditor, {
            key: ["cwd", room.id, streamId].join("/"),
            room: room.id,
            cwd: room.cwd,
            save: saveCwd,
            online: feed.synchronized,
            close: closeForm,
            reload: feed.reload
          }) : null,
          editingLimits && feed.synchronized && saveLimits && room.contextMode === "full" && room.historyPolicy && room.historyRevision !== void 0 ? h(HistoryPolicyEditor, {
            key: ["history-policy", room.id, streamId].join("/"),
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
            onCheckFork: canFork ? checkFork : void 0,
            fullRoom: room.contextMode === "full",
            saving: savingMember,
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
          orchestration && admin && streamId ? h(OrchestrationPanel, {
            key: ["orchestration", room.id, streamId].join("/"),
            room: room.id,
            streamId,
            state,
            view: orchestration,
            admin,
            loadModels,
            watchModels,
            online: feed.synchronized,
            tab: planTab,
            select: (tab) => {
              closeForm();
              setPlanTab(tab);
            },
            reload: feed.reload
          }) : null,
          h(MessageList, {
            files,
            key: ["messages", room.id, streamId].join("/"),
            monitor: {
              streamId,
              history: canRead ? (taskId) => navigate({ kind: "room", room: room.id, name: room.name, cwd: room.cwd, archived: false, taskId }) : void 0,
              serverTime: state.serverTime,
              online: feed.synchronized,
              respond: feed.synchronized && allowed?.includes("respond") ? resolved.respond : void 0,
              reload: feed.reload,
              inspect: feed.synchronized && allowed?.includes("inspect") ? resolved.inspect : void 0
            },
            messages: state.messages,
            deliveries: state.deliveries,
            members: state.members,
            actions,
            pending: pendingTasks,
            onCancel: (delivery) => taskAction(delivery, "cancel"),
            onRetry: (delivery) => taskAction(delivery, "retry")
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
              },
              onAsk: orchestration?.enabled ? (text) => {
                void send([], text);
              } : void 0
            })
          )
        )
      )
    );
  }
  function OpenTools({ tools, room, disabled, fail }) {
    const { busy, sessionId } = hooks.useSyncExternalStore(tools.subscribe, tools.snapshot);
    if (sessionId) return null;
    return el("button", {
      type: "button",
      className: "sqr-tools-open",
      disabled: busy || disabled,
      "aria-label": t("rooms.openTools"),
      "aria-busy": busy,
      "aria-expanded": false,
      title: t("rooms.toolsHint") + " · " + room.cwd,
      onClick: () => {
        void tools.open({ id: room.id, cwd: room.cwd }, fail);
      }
    }, h(SidebarIcon, { side: "right", collapsed: true }));
  }

  // browser/src/host/right-sidebar.ts
  function rightSidebarServices(ctx) {
    const layout = ctx.get?.("layout");
    const sessions = ctx.get?.("sessions");
    const uiWorkspace = ctx.get?.("uiWorkspace");
    const sidebarRight = ctx.get?.("sidebarRight");
    if (typeof layout?.beginNavigation === "function" && typeof layout.selectPanel === "function" && typeof layout.panelInfo?.getSnapshot === "function" && typeof sessions?.create === "function" && typeof sessions.list?.getSnapshot === "function" && typeof uiWorkspace?.openSession === "function" && typeof sidebarRight?.mounted?.getSnapshot === "function" && typeof sidebarRight.isExpanded === "function" && typeof sidebarRight.toggleExpanded === "function") {
      return { layout, sessions, uiWorkspace, sidebarRight };
    }
    return void 0;
  }
  function sameScope(a4, b) {
    return a4.id === b?.id && a4.cwd === b.cwd && a4.history === b.history;
  }
  var ROOM_PANEL = "harness-room";
  var RoomTools = class {
    constructor(host) {
      this.host = host;
    }
    listeners = /* @__PURE__ */ new Set();
    ids = /* @__PURE__ */ new Map();
    request;
    state = { busy: false };
    get canPreview() {
      return typeof this.host.sidebarRight.openResource === "function";
    }
    subscribe = (listen) => {
      this.listeners.add(listen);
      return () => {
        this.listeners.delete(listen);
      };
    };
    snapshot = () => this.state;
    publish(busy) {
      const sessionId = this.request?.sessionId;
      this.state = { busy, sessionId, mountedId: this.request?.mounted ? sessionId : void 0 };
      for (const listen of this.listeners) listen();
    }
    release = () => {
      const request = this.request;
      if (!request) return;
      this.request = void 0;
      request.signal.removeEventListener("abort", this.release);
      request.stopList?.();
      request.stopMount?.();
      window.clearTimeout(request.timeout);
      this.publish(false);
    };
    /** A directory edit, a different room or a history view must not show the previous tools. */
    sync(scope) {
      const current2 = this.request?.scope;
      if (current2 && !sameScope(current2, scope)) this.leave();
    }
    leave() {
      const { layout, sidebarRight } = this.host;
      const id = this.request?.sessionId;
      const opening = this.state.busy;
      this.release();
      if (!id || layout.panelInfo.getSnapshot().activePanelId !== null) return;
      const mounted = sidebarRight.mounted.getSnapshot();
      if (mounted === id || opening && mounted === void 0) layout.selectPanel(ROOM_PANEL);
    }
    blank(id, cwd) {
      const summary = this.host.sessions.list.getSnapshot().byId[id];
      return summary?.blank && !summary.running && summary.cwd === cwd;
    }
    target(key, cwd) {
      let cached = this.ids.get(key);
      try {
        cached ??= window.localStorage.getItem(key) ?? void 0;
      } catch {
      }
      return cached?.startsWith("room-tools-") && this.blank(cached, cwd) ? cached : "room-tools-" + createRequestId();
    }
    async open(scope, fail, file) {
      const { layout, sessions, sidebarRight, uiWorkspace } = this.host;
      if (!scope.cwd) return;
      if (file && !this.canPreview) return fail("preview");
      const current2 = this.request;
      if (current2) {
        if (!file || !sameScope(current2.scope, scope)) return;
        current2.file = file;
        current2.fail = fail;
        if (!this.state.busy && current2.sessionId) this.expand(current2.sessionId);
        return;
      }
      let signal;
      try {
        if (layout.panelInfo.getSnapshot().activePanelId !== ROOM_PANEL) return;
        signal = layout.beginNavigation();
      } catch {
        fail("unavailable");
        return;
      }
      const request = { scope, fail, signal, file };
      const failed = (reason = "unavailable") => {
        if (this.request === request) {
          this.leave();
          request.fail(reason);
        }
      };
      this.request = request;
      signal.addEventListener("abort", this.release, { once: true });
      this.publish(true);
      try {
        const key = "dsh.harness-room.tools." + scope.id;
        const sessionId = this.target(key, scope.cwd);
        request.timeout = window.setTimeout(() => failed("timeout"), 3e4);
        const id = await sessions.create({ cwd: scope.cwd, sessionId });
        if (this.request !== request || request.signal.aborted) return;
        window.clearTimeout(request.timeout);
        if (id !== sessionId || !this.blank(id, scope.cwd)) {
          this.ids.delete(key);
          try {
            window.localStorage.removeItem(key);
          } catch {
          }
          return failed();
        }
        this.ids.set(key, id);
        try {
          window.localStorage.setItem(key, id);
        } catch {
        }
        request.signal.removeEventListener("abort", this.release);
        request.sessionId = id;
        this.publish(true);
        const onMount = () => {
          if (this.request !== request) return;
          if (sidebarRight.mounted.getSnapshot() === id) {
            if (request.mounted) return;
            request.mounted = true;
            this.publish(true);
          } else if (request.mounted) this.release();
        };
        request.stopMount = sidebarRight.mounted.subscribe?.(onMount);
        uiWorkspace.openSession(id);
        onMount();
        if (this.request !== request) return;
        request.signal = layout.beginNavigation();
        request.signal.addEventListener("abort", this.release, { once: true });
        request.stopList = sessions.list.subscribe?.(() => {
          if (this.request === request && !this.blank(id, scope.cwd)) this.leave();
        });
        if (this.state.busy) request.timeout = window.setTimeout(() => failed("timeout"), 5e3);
      } catch {
        failed();
      }
    }
    /** Called after the native frame mounts and again when a later file click needs the same sidebar. */
    expand(id) {
      const current2 = this.request;
      if (!current2 || !this.state.busy && !current2.file || this.state.mountedId !== id) return;
      const { sidebarRight } = this.host;
      try {
        if (sidebarRight.mounted.getSnapshot() !== id) return this.release();
        if (!this.blank(id, current2.scope.cwd)) return this.leave();
        if (!sidebarRight.isExpanded()) sidebarRight.toggleExpanded();
        if (this.request !== current2) return;
        window.clearTimeout(current2.timeout);
        if (this.state.busy) this.publish(false);
      } catch {
        this.leave();
        current2.fail("unavailable");
        return;
      }
      const file = current2.file;
      if (!file || this.request !== current2) return;
      current2.file = void 0;
      try {
        if (sidebarRight.mounted.getSnapshot() !== id) return this.release();
        const address = fileAddress(id, file);
        if (file.line === void 0) sidebarRight.openResource(address);
        else sidebarRight.openResource(address, { params: { line: file.line } });
      } catch {
        if (this.request === current2) current2.fail("preview");
      }
    }
  };

  // browser/src/components/RoomTools.ts
  var idleState = { busy: false, sessionId: void 0, mountedId: void 0 };
  var idle = { subscribe: () => () => {
  }, snapshot: () => idleState };
  function installRoomTools(ctx, portal, page) {
    const { slots } = ctx;
    if (!ctx.get || !slots.spec) return;
    const container = document.createElement("div");
    container.style.height = "100%";
    const positions = /* @__PURE__ */ new WeakMap();
    let tools;
    function available() {
      if (tools) return tools;
      try {
        if (!slots.spec?.("rightbar.session") || !slots.spec("conversation.session.header.corner")) return;
        const services = rightSidebarServices(ctx);
        if (services) tools = new RoomTools(services);
      } catch {
        return;
      }
      return tools;
    }
    function Mount({ sessionId }) {
      const parent = hooks.useRef(null);
      hooks.useLayoutEffect(() => {
        parent.current.append(container);
        const lists = () => container.querySelectorAll(".sqr-messages, .sqr-nav-track, .sqr-room-list, .sqr-history-scroll");
        for (const node of lists()) {
          const top = positions.get(node);
          if (top !== void 0) node.scrollTop = top;
        }
        return () => {
          for (const node of lists()) positions.set(node, node.scrollTop);
        };
      }, []);
      hooks.useEffect(() => {
        if (!sessionId) return;
        const frame = window.requestAnimationFrame(() => tools?.expand(sessionId));
        return () => window.cancelAnimationFrame(frame);
      }, [sessionId]);
      return el("div", { ref: parent, className: "sqr-room-mount", style: { height: "100%", minHeight: 0, width: "100%" } });
    }
    let portalReady = false;
    let notifyMain;
    function ready(value) {
      portalReady = value;
      notifyMain?.(value);
    }
    function Main(props) {
      const [attached, setAttached] = hooks.useState();
      hooks.useLayoutEffect(() => {
        notifyMain = setAttached;
        setAttached(portalReady);
        return () => {
          notifyMain = void 0;
        };
      }, []);
      if (attached === void 0) return null;
      return attached ? h(Mount) : h(RoomPage, props);
    }
    function Shell({ usePanelInfo }) {
      const panel = usePanelInfo((info) => info.activePanelId);
      const controller = panel === ROOM_PANEL ? available() : tools;
      const store = controller ?? idle;
      const { sessionId } = hooks.useSyncExternalStore(store.subscribe, store.snapshot);
      const active2 = panel === ROOM_PANEL || panel === null && !!sessionId;
      hooks.useLayoutEffect(() => {
        if (!active2) return;
        ready(true);
        return () => ready(false);
      }, [active2]);
      return active2 ? portal(h(RoomPage, { ...page, tools: controller }), container) : null;
    }
    function Frame({ hero, children }) {
      const controller = hero && tools ? tools : idle;
      const { mountedId } = hooks.useSyncExternalStore(controller.subscribe, controller.snapshot);
      return mountedId ? h(Mount, { sessionId: mountedId }) : children;
    }
    const dispose = slots.inject("conversation.hero.frame", () => {
      if (slots.spec?.("conversation.hero.frame")?.kind !== "hoc") return () => {
      };
      return slots.inject("shell.overlay", () => {
        const frame = slots.register({ name: "conversation.hero.frame", id: "harness-room.tools", order: -100 }, Frame);
        const shell = slots.register({ name: "shell.overlay", id: "harness-room.view" }, Shell);
        return () => {
          try {
            tools?.leave();
          } finally {
            tools = void 0;
            shell();
            frame();
          }
        };
      });
    });
    return { Main, dispose };
  }

  // browser/src/components/WorkspaceRooms.ts
  var css = `
.sqr-workspace-room {
  display:flex; align-items:center; box-sizing:border-box; width:100%; height:32px;
  gap:var(--dsh-sidebar-label-gap,8px); padding:0 8px;
  padding-inline-start:calc(var(--dsh-sidebar-row-padding,16px) - var(--dsh-sidebar-paint-inset,4px) + var(--dsh-workspace-indent,0px));
  border:0; border-inline:var(--dsh-sidebar-paint-inset,4px) solid transparent;
  border-radius:var(--dsw-radius-md,8px); background:transparent; background-clip:padding-box;
  color:var(--dsw-alias-label-primary,inherit); cursor:pointer; font:inherit; font-size:14px; text-align:start;
}
.sqr-workspace-room + .sqr-workspace-room { margin-top:2px }
.sqr-workspace-room:is(:hover,:focus-visible,[aria-selected=true]) {
  background-color:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.15));
}
.sqr-workspace-room svg { flex:none; color:var(--dsw-alias-state-business-primary,currentColor) }
.sqr-workspace-room span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
`;
  function archivedOnly() {
    try {
      return JSON.parse(window.localStorage.getItem("dsh.workspace.view.v5") ?? "null")?.archivedFilter === "only";
    } catch {
      return false;
    }
  }
  function watchGroups(root, groups, update) {
    const targets = /* @__PURE__ */ new Map();
    const sync = (initial = false) => {
      const visible = /* @__PURE__ */ new Set();
      let changed = initial;
      const headers = archivedOnly() ? [] : root.querySelectorAll(
        '[data-sidebar-list-area] [role="tree"] [role="treeitem"][data-row-key^="workspace:"][aria-expanded="true"]'
      );
      for (const row of headers) {
        const id = row.dataset.rowKey.slice("workspace:".length);
        if (!groups.has(id) || visible.has(id) || row.closest("[data-dsh-ssh-remote-projects-host]")) continue;
        visible.add(id);
        let target = targets.get(id);
        if (!target) {
          target = row.ownerDocument.createElement("div");
          target.className = "sqr-workspace-rooms";
          targets.set(id, target);
          changed = true;
        }
        if (row.nextElementSibling !== target) row.after(target);
      }
      for (const [id, target] of targets) {
        if (visible.has(id)) continue;
        target.remove();
        targets.delete(id);
        changed = true;
      }
      if (changed) update(new Map(targets));
    };
    const observer = new window.MutationObserver((changes) => {
      if (changes.some((change) => !change.target.closest('[data-row-key^="session:"],.sqr-workspace-rooms'))) sync();
    });
    observer.observe(root, { childList: true, subtree: true, attributeFilter: ["aria-expanded", "data-row-key"] });
    sync(true);
    return () => {
      observer.disconnect();
      for (const target of targets.values()) target.remove();
    };
  }
  function WorkspaceRooms({ useWorkspaces, portal, navigation, load, open }) {
    useLocaleUpdates();
    const { useEffect, useMemo, useRef, useState } = hooks;
    const anchor = useRef(null);
    const [active2, setActive] = useState(navigation.current);
    const [rooms, setRooms] = useState([]);
    const [targets, setTargets] = useState(/* @__PURE__ */ new Map());
    const directories = useWorkspaces((s) => s.items.length ? JSON.stringify(s.items.map((w2) => [w2.workspaceId, w2.path])) : "");
    useEffect(() => {
      navigation.highlight = setActive;
      return () => {
        navigation.highlight = void 0;
      };
    }, [navigation]);
    useEffect(() => {
      if (!directories) {
        setRooms([]);
        return;
      }
      let request;
      const refresh = () => {
        request?.abort();
        request = new AbortController();
        const { signal } = request;
        void load(signal).then((rows) => {
          if (!signal.aborted) setRooms((current2) => current2.length === rows.length && current2.every((room, i) => room.id === rows[i]?.id && room.workspaceId === rows[i]?.workspaceId && room.name === rows[i]?.name) ? current2 : rows);
        }).catch(() => {
          if (!signal.aborted) setRooms([]);
        });
      };
      navigation.refresh = refresh;
      window.addEventListener("focus", refresh);
      refresh();
      return () => {
        request?.abort();
        navigation.refresh = void 0;
        window.removeEventListener("focus", refresh);
      };
    }, [directories, load, navigation]);
    const groups = useMemo(() => {
      const result = /* @__PURE__ */ new Map();
      for (const room of rooms) {
        const group = result.get(room.workspaceId) ?? [];
        group.push(room);
        result.set(room.workspaceId, group);
      }
      return result;
    }, [rooms]);
    useEffect(() => {
      const root = anchor.current?.closest('[data-slot="sidebar"]')?.querySelector('[data-slot="sidebar.workspaces"]');
      if (!root || !groups.size) {
        setTargets((current2) => current2.size ? /* @__PURE__ */ new Map() : current2);
        return;
      }
      return watchGroups(root, groups, setTargets);
    }, [groups]);
    return h(
      Fragment,
      null,
      el("style", { ref: anchor }, css),
      ...Array.from(targets, ([id, target]) => portal(groups.get(id)?.map((room) => {
        const title = t("entry.label") + " · " + room.name;
        return el("button", {
          type: "button",
          key: room.id,
          className: "sqr-workspace-room",
          role: "treeitem",
          "aria-selected": room.id === active2,
          "aria-label": title,
          title,
          onClick: () => open(room.id)
        }, h(RoomIcon, { size: 16 }), el("span", { dir: "auto" }, room.name));
      }), target, id))
    );
  }

  // browser/src/state/roomNavigation.ts
  var RoomNavigation = class {
    pending;
    select;
    current = null;
    highlight;
    refresh;
    open(id) {
      this.pending = id;
      this.select?.(id);
    }
    takePending() {
      const id = this.pending;
      this.pending = void 0;
      return id;
    }
    connect(select) {
      this.select = select;
      if (this.pending !== void 0) select(this.pending);
      return () => {
        this.select = void 0;
      };
    }
    show(id) {
      this.current = id;
      this.highlight?.(id);
    }
  };

  // browser/src/host/http.ts
  var API = "dsh-harness-room/api";
  function createHttpHostV2(options = {}) {
    const catalogListeners = /* @__PURE__ */ new Set();
    const base = (options.base ?? API) + "/v2";
    const request = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    async function call(path, body, signal) {
      const response = await request(base + path, {
        headers: { accept: "application/json", "content-type": "application/json" },
        ...signal && { signal },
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
      if (path === "/room" || path === "/room/cwd" || path === "/room/archive") options.onRoomsChanged?.();
      return payload;
    }
    const search = (args) => {
      const params = new URLSearchParams();
      for (const [name, value] of Object.entries(args)) if (value !== void 0) params.set(name, String(value));
      return params.toString();
    };
    return {
      listRooms: () => call("/rooms"),
      async listWorkspaceRooms(signal) {
        const result = await call("/workspace-rooms", void 0, signal);
        return result.rooms;
      },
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
      setRoomCwd: (input) => call("/room/cwd", input),
      archiveRoom: (input) => call("/room/archive", input),
      addMember: (input) => call("/member", input),
      previewMemberFork: (input) => call("/member/fork/preview", input),
      addForkedMember: (input) => call("/member/fork", input),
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
      askCoordinator: (input) => call("/coordinator/ask", input),
      orchestrate: (input) => call("/orchestration", input),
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

  // browser/src/plugin.ts
  function defineRoomPlugin(require2) {
    bindReact(require2("react"));
    return {
      inject: ["slots"],
      apply(ctx) {
        const disposers = [];
        disposers.push(registerLocale(ctx));
        const slots = ctx.slots;
        const navigation = new RoomNavigation();
        const host = createHttpHostV2({ onRoomsChanged: () => navigation.refresh?.() });
        const sources = defaultSources(host);
        let portal;
        if (ctx.get) {
          try {
            portal = require2("react-dom").createPortal;
          } catch {
          }
        }
        const tools = portal && installRoomTools(ctx, portal, { sources, navigation });
        if (tools) disposers.push(tools.dispose);
        function Main(props) {
          return h(tools?.Main ?? RoomPage, { sources: props.sources ?? sources, navigation });
        }
        disposers.push(slots.inject("sidebar.panellist", () => slots.register({
          name: "sidebar.panellist",
          id: "harness-room",
          order: 35,
          label: () => t("entry.label")
        }, RoomIcon)));
        disposers.push(slots.inject("main", () => slots.register({ name: "main", key: "harness-room" }, Main)));
        if (ctx.get && portal) disposers.push(slots.inject("sidebar.footer.action", () => {
          const layout = ctx.get?.("layout");
          if (!layout?.selectPanel) return () => {
          };
          const Sidebar = ({ wide, useWorkspaces }) => {
            if (!wide || !useWorkspaces) return null;
            return h(WorkspaceRooms, {
              useWorkspaces,
              portal,
              navigation,
              load: host.listWorkspaceRooms,
              open(id) {
                navigation.open(id);
                layout.selectPanel("harness-room");
              }
            });
          };
          return slots.register({ name: "sidebar.footer.action", id: "harness-room.workspaces" }, Sidebar);
        }));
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
/* marked
# License information

## Contribution License Agreement

If you contribute code to this project, you are implicitly allowing your code
to be distributed under the MIT license. You are also implicitly verifying that
all code is your original work. `</legalese>`

## Marked

Copyright (c) 2018+, MarkedJS (https://github.com/markedjs/)
Copyright (c) 2011-2018, Christopher Jeffrey (https://github.com/chjj/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Markdown

Copyright © 2004, John Gruber
http://daringfireball.net/
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
* Neither the name “Markdown” nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

This software is provided by the copyright holders and contributors “as is” and any express or implied warranties, including, but not limited to, the implied warranties of merchantability and fitness for a particular purpose are disclaimed. In no event shall the copyright owner or contributors be liable for any direct, indirect, incidental, special, exemplary, or consequential damages (including, but not limited to, procurement of substitute goods or services; loss of use, data, or profits; or business interruption) however caused and on any theory of liability, whether in contract, strict liability, or tort (including negligence or otherwise) arising in any way out of the use of this software, even if advised of the possibility of such damage.
*/
/* entities
Copyright (c) Felix Böhm
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

THIS IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS,
EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
