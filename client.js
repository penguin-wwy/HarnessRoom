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

  // browser/src/locale.ts
  var NAMESPACE = "dsh-harness-room";
  var ZH = {
    "entry.label": "小队群聊",
    "page.title": "小队群聊",
    "page.subtitle": "把不同后端放进同一个房间，用 @ 点名让谁回复",
    "rooms.title": "房间",
    "rooms.empty": "还没有房间",
    "rooms.emptyHint": "建一个房间，再加入 DSH、Codex、Kimi 或 MiniMax 成员。",
    "rooms.new": "新建房间",
    "rooms.namePlaceholder": "房间名字，例如 发布评审",
    "rooms.create": "创建",
    "rooms.cancel": "取消",
    "rooms.remove": "删除房间",
    "rooms.archive": "归档房间",
    "rooms.confirmDelete": "永久删除该房间及其消息",
    "rooms.confirmArchive": "归档该房间：历史保留，仅供只读查询",
    "rooms.protocol": "协议",
    "rooms.protocol.v1": "v1（旧版文本）",
    "rooms.protocol.v2": "v2（显式寻址）",
    "rooms.policy": "投递策略",
    "rooms.policy.mention-only": "仅点名",
    "rooms.policy.broadcast": "广播（仅 v1）",
    "rooms.contextMode": "上下文模式",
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
    "members.codexModelHint": "可填私有模型 ID，留空继承 Codex 默认值",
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
    "members.save": "加入房间",
    "members.fieldName": "名字",
    "members.fieldKind": "后端",
    "members.fieldHandle": "Handle",
    "members.fieldRole": "角色",
    "members.fieldCwd": "工作目录",
    "members.fieldModel": "模型",
    "members.fieldTransport": "连接方式",
    "transport.cli": "CLI（每轮一次）",
    "transport.acp": "ACP（长连接）",
    "transport.appserver": "App server（持久线程）",
    "delivery.accepted": "已受理",
    "delivery.running": "运行中",
    "delivery.replied": "已回复",
    "delivery.failed": "失败",
    "delivery.cancelled": "已取消",
    "delivery.streaming": "正在回复…",
    "delivery.cancelling": "正在取消",
    "delivery.uncertain": "结果不明，需先恢复",
    "members.fieldPermission": "权限",
    "permission.defaultDeny": "默认（拒绝工具请求）",
    "permission.defaultSandbox": "默认（Codex 配置）",
    "permission.defaultAppServer": "默认（workspace-write，不审批）",
    "permission.defaultSmart": "默认（smart）",
    "permission.allow": "自动允许工具",
    "permission.readOnly": "只读",
    "permission.reject": "拒绝工具",
    "permission.workspaceWrite": "workspace-write",
    "permission.dangerFull": "danger-full-access",
    "permission.smart": "smart",
    "permission.full": "full",
    "permission.off": "off",
    "permission.approveForMe": "自动审批（approve-for-me）",
    "composer.placeholder": "发消息；@成员 让它回复，例如 @codex 看下这个测试",
    "composer.send": "发送",
    "composer.sending": "发送中…",
    "composer.hint": "Enter 发送，Shift+Enter 换行。点击成员名可以插入 @handle。",
    "composer.segmentsPlaceholder": "输入 @ 选择收件人，再写正文；只有蓝色标签可以寻址。",
    "composer.segmentsHint": "Enter 发送，Shift+Enter 换行。输入 @ 选择收件人。",
    "composer.ignoredPrefix": "首个收件人之前的文字不会发送：",
    "composer.everyone": "房间内所有成员",
    "composer.candidates": "收件人候选",
    "composer.staleRecipient": "有收件人已不在房间，删除该标签后才能发送。",
    "composer.empty": "没有可发送的正文。",
    "action.cancel": "取消",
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
    "entry.label": "Squad rooms",
    "page.title": "Squad rooms",
    "page.subtitle": "One room for different backends; @-mention the members that should answer",
    "rooms.title": "Rooms",
    "rooms.empty": "No rooms yet",
    "rooms.emptyHint": "Create a room, then add DSH, Codex, Kimi or MiniMax members.",
    "rooms.new": "New room",
    "rooms.namePlaceholder": "Room name, such as release review",
    "rooms.create": "Create",
    "rooms.cancel": "Cancel",
    "rooms.remove": "Delete room",
    "rooms.archive": "Archive room",
    "rooms.confirmDelete": "Permanently delete this room and its messages",
    "rooms.confirmArchive": "Archive this room: history stays, read-only",
    "rooms.protocol": "Protocol",
    "rooms.protocol.v1": "v1 (legacy text)",
    "rooms.protocol.v2": "v2 (explicit addressing)",
    "rooms.policy": "Delivery policy",
    "rooms.policy.mention-only": "Mention only",
    "rooms.policy.broadcast": "Broadcast (v1 only)",
    "rooms.contextMode": "Context mode",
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
    "members.save": "Join room",
    "members.fieldName": "Name",
    "members.fieldKind": "Backend",
    "members.fieldHandle": "Handle",
    "members.fieldRole": "Role",
    "members.fieldCwd": "Working directory",
    "members.fieldModel": "Model",
    "members.codexModel": "Model ID (custom allowed)",
    "members.codexModelHint": "Enter any model ID or leave blank for the Codex default",
    "model.configured": "Configured, unconfirmed",
    "model.reasoning": "Reasoning effort",
    "members.fieldTransport": "Transport",
    "transport.cli": "CLI (per turn)",
    "transport.acp": "ACP (long-lived)",
    "transport.appserver": "App server (persistent thread)",
    "delivery.accepted": "accepted",
    "delivery.running": "running",
    "delivery.replied": "replied",
    "delivery.failed": "failed",
    "delivery.cancelled": "cancelled",
    "delivery.streaming": "replying…",
    "delivery.cancelling": "cancelling",
    "delivery.uncertain": "outcome unknown; recover first",
    "members.fieldPermission": "Permission",
    "permission.defaultDeny": "Default (deny tool requests)",
    "permission.defaultSandbox": "Default (Codex config)",
    "permission.defaultAppServer": "Default (workspace-write, no approvals)",
    "permission.defaultSmart": "Default (smart)",
    "permission.allow": "Auto-allow tools",
    "permission.readOnly": "Read-only",
    "permission.reject": "Reject tools",
    "permission.workspaceWrite": "workspace-write",
    "permission.dangerFull": "danger-full-access",
    "permission.smart": "smart",
    "permission.full": "full",
    "permission.off": "off",
    "permission.approveForMe": "Auto-approve (approve-for-me)",
    "composer.placeholder": "Message the room; @member wakes it, such as @codex check this test",
    "composer.send": "Send",
    "composer.sending": "Sending…",
    "composer.hint": "Enter sends, Shift+Enter adds a line. Click a member name to insert @handle.",
    "composer.segmentsPlaceholder": "Type @ to pick recipients, then write; only blue tags address.",
    "composer.segmentsHint": "Enter sends, Shift+Enter adds a line. Type @ to pick a recipient.",
    "composer.ignoredPrefix": "Text before the first recipient is not sent:",
    "composer.everyone": "every member of the room",
    "composer.candidates": "Recipient candidates",
    "composer.staleRecipient": "A recipient left the room; remove its tag before sending.",
    "composer.empty": "Nothing addressed to send.",
    "action.cancel": "Cancel",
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

  // browser/src/host/http.ts
  var API = "dsh-harness-room/api";
  async function call(base, doFetch, path, init) {
    const response = await doFetch(`${base}${path}`, {
      headers: { accept: "application/json", "content-type": "application/json" },
      ...init
    });
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = body;
    if (!response.ok || payload?.ok === false) {
      const message = typeof payload?.error === "string" ? payload.error : `HTTP ${response.status}`;
      throw Object.assign(new Error(message), typeof payload?.code === "string" ? { code: payload.code } : {});
    }
    return body;
  }
  function createHttpHost(options = {}) {
    const base = options.base ?? API;
    const doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    const post = (path, input) => call(base, doFetch, path, { method: "POST", body: JSON.stringify(input) });
    return {
      getState: (room) => call(base, doFetch, room == null ? "/state" : `/state?room=${encodeURIComponent(room)}`),
      getHistory: (room, since = 0) => call(base, doFetch, `/history?room=${encodeURIComponent(room)}&since=${since}`),
      createRoom: (input) => post("/room", input),
      removeRoom: (input) => post("/room/remove", input),
      addMember: (input) => post("/member", input),
      removeMember: (input) => post("/member/remove", input),
      say: (input) => post("/say", input),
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
          onEvent(payload);
        };
        return () => source.close();
      }
    };
  }
  var httpHost = createHttpHost();
  function createHttpHostV2(options = {}) {
    const base = options.base ?? API;
    const doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    return {
      getState: (room) => call(base, doFetch, `/v2/state?room=${encodeURIComponent(room)}`),
      getHistory: (room, since = 0) => call(base, doFetch, `/v2/history?room=${encodeURIComponent(room)}&since=${since}`),
      say: (input) => call(base, doFetch, "/v2/say", { method: "POST", body: JSON.stringify(input) }),
      subscribe(room, onEvent, onConnection) {
        const Source = options.eventSource ?? globalThis.EventSource;
        if (typeof Source === "undefined") return () => {
        };
        const source = new Source(`${base}/v2/events?room=${encodeURIComponent(room)}`);
        source.onopen = () => onConnection(true);
        source.onerror = () => onConnection(false);
        source.onmessage = (event) => {
          let payload;
          try {
            payload = JSON.parse(event.data);
          } catch {
            return;
          }
          onEvent(payload);
        };
        return () => source.close();
      }
    };
  }

  // browser/src/host/sources.ts
  function defaultSources(roomHost, v2) {
    const host = roomHost;
    let declared;
    return {
      directory: {
        async list() {
          const state = await host.getState(null);
          declared = state.capabilities;
          return state.rooms.map((room) => {
            const extra = room;
            return {
              id: room.id,
              name: room.name,
              protocol: extra.protocol === 2 ? 2 : 1,
              ...extra.removal === "archive" ? { removal: "archive" } : {}
            };
          });
        }
      },
      admin: { ...roomHost, get capabilities() {
        return declared;
      } },
      stream: { v1: host, ...v2 === void 0 ? {} : { v2 } }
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
  function isInterruptedMember(member) {
    return member.status === "error" && member.lastError === "interrupted";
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
  function emptyFeed(protocol) {
    return { roomId: null, protocol, room: null, members: [], messages: [], deliveries: [], cursor: 0, connected: false };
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
    const v2 = "cursor" in snapshot;
    return {
      roomId: snapshot.room?.id ?? null,
      protocol: v2 ? 2 : 1,
      room: snapshot.room,
      members: [...snapshot.members],
      messages: [...snapshot.messages].sort(bySeq),
      deliveries: [...snapshot.deliveries],
      cursor: v2 ? snapshot.cursor : 0,
      connected: previous.connected
    };
  }
  function acceptsDelta(entry, event) {
    if (entry.id !== event.deliveryId || entry.state !== "running") return false;
    if (!("executionId" in event)) return true;
    return "executionId" in entry && entry.executionId === event.executionId;
  }
  function applyMember(members, event) {
    if ("member" in event) return upsert(members, event.member);
    return members.map((entry) => entry.id === event.memberId ? { ...entry, status: event.status, lastError: event.lastError ?? null, modelInfo: event.modelInfo ?? null } : entry);
  }
  function applyEvent(state, event) {
    const cursor = "cursor" in event ? Math.max(state.cursor, event.cursor) : state.cursor;
    switch (event.type) {
      case "message":
        return { ...state, cursor, messages: upsert(state.messages, event.message).sort(bySeq) };
      case "delivery":
        return { ...state, cursor, deliveries: upsert(state.deliveries, event.delivery) };
      case "member":
        return { ...state, cursor, members: applyMember(state.members, event) };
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
  function initialStream(protocol) {
    return { feed: emptyFeed(protocol), ready: false, pending: [], resync: 0, removed: false };
  }
  function isV2(event) {
    return "cursor" in event;
  }
  function drain(pending, base) {
    const applied = [];
    let cursor = base;
    let index = 0;
    for (; index < pending.length; index += 1) {
      const event = pending[index];
      if (!isV2(event)) continue;
      if (event.cursor <= cursor) continue;
      if (event.cursor !== cursor + 1) break;
      applied.push(event);
      cursor = event.cursor;
    }
    const rest = pending.slice(index).filter((event) => isV2(event) && event.cursor > base);
    return { applied, rest };
  }
  function hold(state, event) {
    if (state.pending.length >= PENDING_LIMIT) return { ...state, pending: [], resync: state.resync + 1 };
    return { ...state, pending: [...state.pending, event] };
  }
  function adopt(state, snapshot) {
    let feed = applySnapshot(state.feed, snapshot);
    if (!("cursor" in snapshot)) return { ...state, feed, ready: true, pending: [] };
    const { applied, rest } = drain(state.pending, snapshot.cursor);
    for (const event of applied) feed = applyEvent(feed, event);
    return {
      ...state,
      feed,
      ready: true,
      pending: rest,
      resync: rest.length > 0 ? state.resync + 1 : state.resync
    };
  }
  function receive(state, event) {
    if (event.type === "room-removed") return { ...state, removed: true };
    if (!isV2(event)) return { ...state, feed: applyEvent(state.feed, event) };
    if (!state.ready) return hold(state, event);
    if (event.cursor <= state.feed.cursor) return state;
    if (event.cursor !== state.feed.cursor + 1) {
      return hold(state.pending.length === 0 ? { ...state, resync: state.resync + 1 } : state, event);
    }
    const feed = applyEvent(state.feed, event);
    const { applied, rest } = drain(state.pending, feed.cursor);
    let next = feed;
    for (const buffered of applied) next = applyEvent(next, buffered);
    return { ...state, feed: next, pending: rest, resync: rest.length > 0 ? state.resync + 1 : state.resync };
  }
  function streamReducer(state, action) {
    switch (action.type) {
      case "reset":
        return initialStream(action.protocol);
      case "snapshot": {
        if (state.ready && "cursor" in action.snapshot && action.snapshot.cursor < state.feed.cursor) return state;
        if (state.ready && action.snapshot.room?.id !== state.feed.roomId) return state;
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
    const protocol = selected?.protocol ?? 1;
    const roomId = selected?.id ?? null;
    const [stream, dispatch] = useReducer(streamReducer, protocol, initialStream);
    const [status, setStatus] = useState({ loading: true, error: null });
    const load = useRef(() => {
    });
    const { resync, removed } = stream;
    const { connected } = stream.feed;
    useEffect(() => {
      dispatch({ type: "reset", protocol });
      load.current = () => {
      };
      if (roomId === null) {
        setStatus({ loading: false, error: null });
        return;
      }
      const host = protocol === 2 ? sources.stream.v2 : sources.stream.v1;
      if (host === void 0) {
        setStatus({ loading: false, error: "This room speaks v2, but no v2 stream was provided." });
        return;
      }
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
          loading = false;
          if (!live || id !== request) return;
          dispatch({ type: "snapshot", snapshot });
          setStatus({ loading: false, error: null });
        }).catch((cause) => {
          loading = false;
          if (live && id === request) setStatus({ loading: false, error: errorText(cause) });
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
    }, [roomId, protocol, sources]);
    useEffect(() => {
      if (roomId === null || protocol !== 1) return;
      const timer = window.setInterval(() => load.current(), connected ? 15e3 : 2500);
      return () => window.clearInterval(timer);
    }, [roomId, protocol, connected]);
    useEffect(() => {
      if (resync > 0) load.current();
    }, [resync]);
    const reload = useCallback(() => load.current(), []);
    return { state: stream.feed, loading: status.loading, error: status.error, removed, reload };
  }

  // browser/src/components/RoomSidebar.ts
  var POLICIES = ["mention-only", "broadcast"];
  function RoomSidebar({ rooms, selected, create, onSelect, onCreate }) {
    const { useState } = hooks;
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState("");
    const [protocol, setProtocol] = useState(create.protocols.includes(1) ? 1 : create.protocols[0] ?? 1);
    const [policy, setPolicy] = useState("mention-only");
    const [contextMode, setContextMode] = useState("group");
    const canCreate = create.protocols.length > 0;
    const submit = () => {
      const trimmed = name.trim();
      if (trimmed === "") return;
      onCreate(protocol === 1 ? { name: trimmed, protocol, policy } : { name: trimmed, protocol, ...create.contextModes.length === 0 ? {} : { contextMode } });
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
        create.protocols.length > 1 ? el(
          "label",
          { className: "sqr-field" },
          el("span", { className: "sqr-field-label" }, t("rooms.protocol")),
          el(
            "select",
            {
              className: "sqr-input",
              value: protocol,
              onChange: (event) => setProtocol(Number(event.target.value) === 2 ? 2 : 1)
            },
            create.protocols.map((value) => el("option", { key: value, value }, t(`rooms.protocol.v${value}`)))
          )
        ) : null,
        protocol === 1 ? el(
          "label",
          { className: "sqr-field" },
          el("span", { className: "sqr-field-label" }, t("rooms.policy")),
          el(
            "select",
            {
              className: "sqr-input",
              value: policy,
              onChange: (event) => setPolicy(event.target.value === "broadcast" ? "broadcast" : "mention-only")
            },
            POLICIES.map((value) => el("option", { key: value, value }, t(`rooms.policy.${value}`)))
          )
        ) : create.contextModes.length === 0 ? null : el(
          "label",
          { className: "sqr-field" },
          el("span", { className: "sqr-field-label" }, t("rooms.contextMode")),
          el(
            "select",
            {
              className: "sqr-input",
              value: contextMode,
              onChange: (event) => setContextMode(event.target.value)
            },
            create.contextModes.map((value) => el("option", { key: value, value }, t(`context.${value}`)))
          )
        ),
        el(
          "div",
          { className: "sqr-create-actions" },
          el("button", { type: "button", className: "sqr-button", onClick: submit }, t("rooms.create")),
          el("button", {
            type: "button",
            className: "sqr-ghost-button",
            onClick: () => {
              setCreating(false);
              setName("");
            }
          }, t("rooms.cancel"))
        )
      ) : null,
      el(
        "div",
        { className: "sqr-room-list" },
        rooms.length === 0 ? el("div", { className: "sqr-empty" }, t("rooms.empty"), el("br"), el("span", { className: "sqr-muted" }, t("rooms.emptyHint"))) : rooms.map((entry) => el("button", {
          key: entry.id,
          type: "button",
          className: `sqr-room ${entry.id === selected ? "sqr-room-active" : ""}`,
          "aria-current": entry.id === selected ? "true" : void 0,
          onClick: () => onSelect(entry.id)
        }, entry.name))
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
          title: `${member.name} · ${member.adapter?.kind ?? "dsh"}${member.adapter?.transport === void 0 ? "" : ` · ${member.adapter.transport}`}${member.adapter?.permission === void 0 ? "" : ` · ${member.adapter.permission}`}`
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
          h(ModelTags, { info: member.modelInfo }),
          member.role === "" ? null : el("span", { className: "sqr-chip-role" }, member.role)
        ),
        canRemove ? el("button", {
          type: "button",
          className: "sqr-chip-remove",
          onClick: () => onRemove(member),
          title: t("members.removeHint"),
          "aria-label": `${t("members.remove")} @${member.handle}`
        }, "×") : null,
        actions.includes("recover") && isInterruptedMember(member) ? el("button", {
          type: "button",
          className: "sqr-action",
          "data-action": "recover",
          disabled: pending[member.id] !== void 0,
          onClick: () => onRecover?.(member)
        }, t("action.recover")) : null,
        actions.includes("reset") ? confirming === member.id ? el(
          "span",
          { className: "sqr-confirm" },
          el("span", null, t("action.resetConfirm")),
          el("button", {
            type: "button",
            className: "sqr-action",
            "data-action": "confirm-reset",
            disabled: pending[member.id] !== void 0,
            onClick: () => {
              setConfirming(null);
              onReset?.(member);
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
          onClick: () => setConfirming(member.id)
        }, t("action.reset")) : null
      ))
    );
  }

  // browser/src/components/MemberForm.ts
  var EMPTY_FORM = {
    name: "",
    handle: "",
    role: "",
    kind: "dsh",
    transport: "cli",
    permission: "",
    cwd: "",
    model: "",
    preset: "",
    provider: "",
    brief: ""
  };
  var KIND_LABEL = {
    dsh: "kind.dsh",
    codex: "kind.codex",
    kimi: "kind.kimi",
    mcode: "kind.mcode"
  };
  var TRANSPORTS = {
    codex: [["cli", "transport.cli"], ["app-server", "transport.appserver"]],
    kimi: [["cli", "transport.cli"], ["acp", "transport.acp"]],
    mcode: [["cli", "transport.cli"], ["acp", "transport.acp"]]
  };
  function permissionOptions(kind, transport) {
    if (kind === "codex") {
      const options = [
        ["", transport === "app-server" ? "permission.defaultAppServer" : "permission.defaultSandbox"],
        ["read-only", "permission.readOnly"],
        ["workspace-write", "permission.workspaceWrite"],
        ["danger-full-access", "permission.dangerFull"]
      ];
      if (transport === "app-server") options.push(["approve-for-me", "permission.approveForMe"]);
      return options;
    }
    if (kind === "mcode" && transport !== "acp") {
      return [["", "permission.defaultSmart"], ["smart", "permission.smart"], ["full", "permission.full"], ["off", "permission.off"]];
    }
    if ((kind === "mcode" || kind === "kimi") && transport === "acp") {
      return [["", "permission.defaultDeny"], ["allow", "permission.allow"], ["read-only", "permission.readOnly"], ["reject", "permission.reject"]];
    }
    return [];
  }
  function retarget(form, kind, transport) {
    const next = transport ?? TRANSPORTS[kind]?.[0]?.[0] ?? "cli";
    return {
      ...form,
      kind,
      transport: next,
      permission: "",
      model: "",
      preset: "",
      provider: ""
    };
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
    return null;
  }
  function memberErrorKey(cause) {
    const code = errorCode(cause);
    const text = `${code ?? ""} ${errorText(cause)}`.toLowerCase();
    if (/taken|duplicate|already/.test(text)) return "members.error.duplicate";
    if (/reserved|\ball\b/.test(text)) return "members.error.reserved";
    if (/unavailable|not found|enoent|no such|not installed|authentication/.test(text)) return "members.error.unavailable";
    if (/transport/.test(text)) return "members.error.transport";
    if (/handle/.test(text)) return "members.error.handle";
    return null;
  }
  function toMemberInput(form, room) {
    const input = { room, name: form.name.trim(), kind: form.kind };
    const optional = (value) => value.trim() === "" ? void 0 : value.trim();
    const handle = optional(form.handle);
    const role = optional(form.role);
    const brief = optional(form.brief);
    const cwd = optional(form.cwd);
    const model = optional(form.model);
    if (handle !== void 0) input.handle = handle;
    if (role !== void 0) input.role = role;
    if (brief !== void 0) input.brief = brief;
    if (cwd !== void 0) input.cwd = cwd;
    if (model !== void 0) input.model = model;
    if (form.kind === "dsh") {
      const preset = optional(form.preset);
      const provider = optional(form.provider);
      if (preset !== void 0) input.preset = preset;
      if (provider !== void 0) input.provider = provider;
    } else {
      const transport = optional(form.transport);
      const permission = optional(form.permission);
      if (transport !== void 0) input.transport = transport;
      if (permission !== void 0) input.permission = permission;
    }
    return input;
  }
  function MemberForm({ form, roomCwd, error, onChange, onSubmit, onCancel }) {
    const transports = TRANSPORTS[form.kind] ?? [];
    const permissions = permissionOptions(form.kind, form.transport);
    const set = (patch) => onChange({ ...form, ...patch });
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
        h(Field, { label: t("members.fieldKind") }, el(
          "select",
          {
            className: "sqr-input",
            value: form.kind,
            onChange: (event) => onChange(retarget(form, event.target.value))
          },
          Object.keys(KIND_LABEL).map((kind) => el("option", { key: kind, value: kind }, t(KIND_LABEL[kind])))
        )),
        transports.length === 0 ? null : h(Field, { label: t("members.fieldTransport") }, el(
          "select",
          {
            className: "sqr-input",
            value: form.transport,
            onChange: (event) => onChange(retarget(form, form.kind, event.target.value))
          },
          transports.map(([value, key]) => el("option", { key: value, value }, t(key)))
        )),
        permissions.length === 0 ? null : h(Field, { label: t("members.fieldPermission") }, el(
          "select",
          {
            className: "sqr-input",
            value: form.permission,
            onChange: (event) => set({ permission: event.target.value })
          },
          permissions.map(([value, key]) => el("option", { key: value, value }, t(key)))
        )),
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
        h(Field, { label: t(form.kind === "codex" ? "members.codexModel" : form.kind === "dsh" ? "members.modelDsh" : "members.fieldModel") }, el("input", {
          className: "sqr-input",
          value: form.model,
          spellCheck: false,
          autoCapitalize: "none",
          autoComplete: "off",
          placeholder: t(form.kind === "codex" ? "members.codexModelHint" : "members.placeholderModel"),
          onChange: (event) => set({ model: event.target.value })
        })),
        form.kind === "dsh" ? h(Field, { label: t("members.preset") }, el("input", {
          className: "sqr-input",
          value: form.preset,
          placeholder: t("members.placeholderPreset"),
          onChange: (event) => set({ preset: event.target.value })
        })) : null,
        form.kind === "dsh" ? h(Field, { label: t("members.provider") }, el("input", {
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
        el("button", { type: "button", className: "sqr-button", onClick: onSubmit }, t("members.save")),
        el("button", { type: "button", className: "sqr-ghost-button", onClick: onCancel }, t("rooms.cancel"))
      )
    );
  }

  // browser/src/components/MessageList.ts
  function executionOf(delivery) {
    return "executionId" in delivery ? delivery.executionId : null;
  }
  function groupReceipts(message, deliveries) {
    const own = deliveries.filter((entry) => entry.messageId === message.id);
    if (!("segments" in message)) return own.length === 0 ? [] : [{ groupId: null, label: "", receipts: own }];
    const order = [];
    const byGroup = /* @__PURE__ */ new Map();
    for (const entry of own) {
      if (!("groupId" in entry)) continue;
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
        if (!("segmentIds" in receipt)) continue;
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
  function Receipt({ entry, pending, canCancel, canRetry, onCancel, onRetry }) {
    const active = entry.state === "running" || entry.state === "accepted";
    const cancelling = pending?.action === "cancel" && active;
    const uncertain = isUncertain(entry);
    const executionId = executionOf(entry);
    const retryable = (entry.state === "failed" || entry.state === "cancelled") && !uncertain;
    return el(
      "span",
      {
        className: `sqr-receipt sqr-receipt-${entry.state}${cancelling ? " sqr-receipt-cancelling" : ""}`,
        title: entry.error ?? "",
        "data-task": entry.id
      },
      `@${entry.handle} ${cancelling ? t("delivery.cancelling") : t(`delivery.${entry.state}`)}`,
      entry.error ? ` · ${entry.error}` : null,
      executionId === null ? null : el("span", { className: "sqr-receipt-exec", title: executionId }, executionId.slice(0, 8)),
      uncertain ? el("span", { className: "sqr-uncertain" }, t("delivery.uncertain")) : null,
      canCancel && active ? el("button", {
        type: "button",
        className: "sqr-action",
        "data-action": "cancel",
        disabled: pending !== void 0,
        onClick: () => onCancel?.()
      }, t("action.cancel")) : null,
      canRetry && retryable ? el("button", {
        type: "button",
        className: "sqr-action",
        "data-action": "retry",
        disabled: pending !== void 0,
        onClick: () => onRetry?.()
      }, t("action.retry")) : null
    );
  }
  function Receipts({ message, deliveries, pending, canCancel, canRetry, onCancel, onRetry }) {
    const groups = groupReceipts(message, deliveries);
    if (groups.length === 0) return null;
    const receipt = (entry) => h(Receipt, {
      key: entry.id,
      entry,
      pending: pending[entry.id],
      canCancel,
      canRetry,
      onCancel: () => onCancel?.(entry),
      onRetry: () => onRetry?.(entry)
    });
    if (groups.length === 1 && groups[0]?.groupId === null) {
      return el("div", { className: "sqr-receipts" }, groups[0].receipts.map(receipt));
    }
    return el(
      "div",
      { className: "sqr-groups" },
      groups.map((group) => el(
        "div",
        { className: "sqr-group", key: group.groupId ?? "group", "data-group": group.groupId ?? void 0 },
        el("div", { className: "sqr-group-head" }, group.label),
        el("div", { className: "sqr-receipts" }, group.receipts.map(receipt))
      ))
    );
  }
  function ReplyLink({ message, messages, deliveries }) {
    if (!("source" in message) || message.source === null) return null;
    const source = message.source;
    const trigger = messages.find((entry) => entry.id === source.messageId);
    if (trigger === void 0) return null;
    const group = groupReceipts(trigger, deliveries).findIndex((entry) => entry.groupId === source.groupId) + 1;
    return el("span", { className: "sqr-reply" }, `${t("reply.to")} #${trigger.seq}${group === 0 ? "" : ` · G${group}`}`);
  }
  function MessageItem({ message, messages, deliveries, pending, canCancel, canRetry, onCancel, onRetry }) {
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
        message.from.kind === "member" ? h(ModelTags, { info: message.from.modelInfo }) : null,
        message.from.kind === "member" && message.from.role ? el("span", { className: "sqr-message-role" }, message.from.role) : null,
        h(ReplyLink, { message, messages, deliveries }),
        el("span", { className: "sqr-message-time" }, time(message.createdAt))
      ),
      el("div", { className: "sqr-message-text" }, message.text),
      h(Receipts, { message, deliveries, pending, canCancel, canRetry, onCancel, onRetry })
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
    return el(
      "div",
      { className: "sqr-messages", ref: listRef, onScroll },
      messages.length === 0 ? el("div", { className: "sqr-center sqr-muted" }, t("chat.empty")) : messages.map((message) => h(MessageItem, {
        key: message.id,
        message,
        messages,
        deliveries,
        pending,
        canCancel: actions.includes("cancel"),
        canRetry: actions.includes("retry"),
        onCancel,
        onRetry
      })),
      // Only a running task has a draft; a terminal state leaves none behind.
      deliveries.filter((entry) => entry.state === "running").map((entry) => h(Draft, { key: `stream-${entry.id}`, entry, members }))
    );
  }

  // browser/src/composer/TextComposer.ts
  function TextComposer({ value, busy, inputRef, onChange, onSubmit }) {
    return el(
      "div",
      { className: "sqr-editor-wrap" },
      el("textarea", {
        ref: inputRef,
        className: "sqr-textarea",
        value,
        placeholder: t("composer.placeholder"),
        onChange: (event) => onChange(event.target.value),
        onKeyDown: (event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          event.preventDefault();
          onSubmit();
        }
      }),
      el(
        "div",
        { className: "sqr-composer-actions" },
        el("span", { className: "sqr-hint" }, t("composer.hint")),
        el("button", {
          type: "button",
          className: "sqr-button",
          disabled: busy || value.trim() === "",
          onClick: onSubmit
        }, busy ? t("composer.sending") : t("composer.send"))
      )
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
    const choices = useRef([]);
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
      choices.current = [];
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
      choices.current = matches;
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
    const submit = () => {
      const element = root.current;
      if (element === null || busy) return;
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
      const total = choices.current.length;
      if (total === 0) return;
      index.current = (index.current + step + total) % total;
      setActive(index.current);
    };
    const ignored = ignoredPrefix(draft);
    const segments = toSegments(draft);
    const stale = hasStaleRecipient(draft, ids);
    const hint = notice ?? (stale ? t("composer.staleRecipient") : ignored === "" ? t("composer.segmentsHint") : `${t("composer.ignoredPrefix")}「${ignored.slice(0, 40)}」`);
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
        options.map((option, position) => el(
          "li",
          {
            key: option.id,
            id: `${listId.current}-${option.id}`,
            role: "option",
            "aria-selected": position === active,
            className: "sqr-option" + (position === active ? " sqr-option-active" : ""),
            onClick: () => confirm(option)
          },
          el("span", { className: "sqr-option-handle" }, "@" + option.handle),
          option.id === ALL ? null : el("span", { className: "sqr-option-name" }, option.name),
          option.role === "" ? null : el("span", { className: "sqr-option-role" }, option.role)
        ))
      ),
      el("div", {
        ref: root,
        className: "sqr-editor",
        contentEditable: true,
        suppressContentEditableWarning: true,
        role: "textbox",
        "aria-multiline": true,
        "aria-label": t("composer.placeholder"),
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
              const entry = choices.current[index.current];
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
        el("span", { className: "sqr-hint" + (notice === null && !stale && ignored === "" ? "" : " sqr-warn") }, hint),
        el("button", {
          type: "button",
          className: "sqr-button",
          disabled: busy || segments.length === 0,
          onClick: submit
        }, busy ? t("composer.sending") : t("composer.send"))
      )
    );
  }

  // browser/src/styles.ts
  var CSS = `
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
.sqr-badge { display: inline-block; margin-top: 4px; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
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
.sqr-receipt { display: inline-flex; align-items: center; gap: 4px; }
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
.sqr-composer-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.sqr-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-warn { color: var(--dsw-alias-state-error-primary); }
.sqr-empty { padding: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.sqr-muted { color: var(--dsw-alias-label-secondary); }
.sqr-center { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 24px; text-align: center; }
@media (max-width: 720px) { .sqr-sidebar { width: 168px; flex-basis: 168px; } .sqr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .sqr-message { max-width: 92%; } }
`;

  // browser/src/components/RoomPage.ts
  var EMPTY_DRAFT = { text: "", tokens: [] };
  function RoomPage({ roomHost = httpHost, sources } = {}) {
    const { useCallback, useEffect, useMemo, useRef, useState } = hooks;
    const resolved = useMemo(() => sources ?? defaultSources(roomHost, createHttpHostV2()), [roomHost, sources]);
    const [rooms, setRooms] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formError, setFormError] = useState(null);
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [drafts, setDrafts] = useState({});
    const [clearSignal, setClearSignal] = useState(0);
    const [pendingTasks, setPendingTasks] = useState({});
    const [pendingMembers, setPendingMembers] = useState({});
    const listRef = useRef(null);
    const inputRef = useRef(null);
    const editor = useRef(null);
    const stick = useRef(true);
    const sending = useRef(false);
    const directoryRequest = useRef(0);
    const inFlight = useRef(/* @__PURE__ */ new Set());
    const selected = rooms.find((room2) => room2.id === selectedId) ?? null;
    const feed = useRoomFeed(resolved, selected);
    const actions = useMemo(() => TASK_ACTIONS.filter((action) => permitted(resolved.controls, action)), [resolved]);
    const protocol = selected?.protocol ?? 1;
    const admin = resolved.admin;
    const capabilities = admin.capabilities;
    const create = useMemo(() => ({
      protocols: capabilities?.create?.protocols ?? [1],
      contextModes: capabilities?.create?.contextModes ?? []
    }), [capabilities]);
    const canManage = (capabilities?.manage ?? [1]).includes(protocol);
    const canChangeMode = protocol === 2 && capabilities?.contextMode === true && admin.setContextMode !== void 0;
    const archives = selected?.removal === "archive" || selected?.removal === void 0 && capabilities?.removeRoom === "archive";
    const state = feed.state;
    const draft = (selectedId === null ? void 0 : drafts[selectedId]) ?? EMPTY_DRAFT;
    const refreshDirectory = useCallback(async (prefer) => {
      const request = ++directoryRequest.current;
      const list = await resolved.directory.list();
      if (request !== directoryRequest.current) return;
      setRooms(list);
      setSelectedId((current2) => {
        const wanted = prefer ?? current2;
        return wanted !== null && list.some((room2) => room2.id === wanted) ? wanted : list[0]?.id ?? null;
      });
      setLoading(false);
    }, [resolved]);
    useEffect(() => {
      refreshDirectory().catch((cause) => {
        setLoading(false);
        setError(errorText(cause));
      });
    }, [refreshDirectory]);
    useEffect(() => {
      if (feed.removed) refreshDirectory().catch((cause) => setError(errorText(cause)));
    }, [feed.removed, refreshDirectory]);
    useEffect(() => {
      if (feed.error !== null) setError(feed.error);
    }, [feed.error]);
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
          const executionId = delivery !== void 0 && "executionId" in delivery ? delivery.executionId : null;
          if (delivery !== void 0 && delivery.state === mark.state && executionId === mark.executionId) next[taskId] = mark;
          else changed = true;
        }
        return changed ? next : current2;
      });
    }, [state.deliveries]);
    const fail = (cause) => setError(errorText(cause));
    const createRoom = (input) => {
      const request = {
        name: input.name,
        ...capabilities?.create === void 0 ? {} : { protocol: input.protocol },
        ...input.protocol === 1 ? { policy: input.policy ?? "mention-only" } : {},
        ...input.protocol === 2 && input.contextMode !== void 0 ? { contextMode: input.contextMode } : {}
      };
      admin.createRoom(request).then((result) => refreshDirectory(result.room.id)).catch(fail);
    };
    const removeRoom = () => {
      if (selected === null) return;
      setConfirmRemove(false);
      admin.removeRoom({ room: selected.id }).then(() => refreshDirectory()).catch(fail);
    };
    const changeMode = (contextMode) => {
      if (selected === null || admin.setContextMode === void 0) return;
      admin.setContextMode({ room: selected.id, contextMode }).then(() => feed.reload()).catch(fail);
    };
    const addMember = () => {
      if (selected === null) return;
      const invalid = validateMember(form, state.members);
      if (invalid !== null) {
        setFormError(t(invalid));
        return;
      }
      admin.addMember(toMemberInput(form, selected.id)).then(() => {
        setForm(EMPTY_FORM);
        setFormError(null);
        setAdding(false);
        feed.reload();
      }).catch((cause) => {
        setFormError(t(memberErrorKey(cause) ?? "") || errorText(cause));
      });
    };
    const removeMember = (member) => {
      if (selected === null) return;
      resolved.admin.removeMember({ room: selected.id, member: member.id }).then(() => feed.reload()).catch(fail);
    };
    const setDraft = (patch) => {
      if (selectedId === null) return;
      setDrafts((current2) => ({ ...current2, [selectedId]: { ...current2[selectedId] ?? EMPTY_DRAFT, ...patch } }));
    };
    const send = async (payload) => {
      if (selected === null || sending.current) return;
      sending.current = true;
      setBusy(true);
      try {
        if ("segments" in payload) {
          const host = resolved.stream.v2;
          if (host === void 0) throw new Error("This room speaks v2, but no v2 stream was provided.");
          await host.say({ room: selected.id, segments: payload.segments });
          setDraft({ tokens: [] });
          setClearSignal((value) => value + 1);
        } else {
          await resolved.stream.v1.say({ room: selected.id, text: payload.text });
          setDraft({ text: "" });
        }
      } catch (cause) {
        setError(errorText(cause));
      } finally {
        sending.current = false;
        setBusy(false);
        feed.reload();
      }
    };
    const taskAction = (delivery, action) => {
      const controls = resolved.controls;
      if (selected === null || controls === void 0 || inFlight.current.has(delivery.id)) return;
      const mark = {
        action,
        state: delivery.state,
        executionId: "executionId" in delivery ? delivery.executionId : null
      };
      const request = action === "cancel" ? controls.cancel?.({ room: selected.id, taskId: delivery.id, executionId: mark.executionId }) : controls.retry?.({ room: selected.id, taskId: delivery.id });
      if (request === void 0) return;
      inFlight.current.add(delivery.id);
      setPendingTasks((current2) => ({ ...current2, [delivery.id]: mark }));
      request.catch((cause) => {
        setError(errorText(cause));
        setPendingTasks((current2) => {
          const next = { ...current2 };
          delete next[delivery.id];
          return next;
        });
      }).finally(() => {
        inFlight.current.delete(delivery.id);
      });
    };
    const memberAction = (member, action) => {
      const controls = resolved.controls;
      if (selected === null || controls === void 0 || inFlight.current.has(member.id)) return;
      const call2 = action === "recover" ? controls.recover : controls.reset;
      if (call2 === void 0) return;
      inFlight.current.add(member.id);
      setPendingMembers((current2) => ({ ...current2, [member.id]: action }));
      call2.call(controls, { room: selected.id, memberId: member.id }).catch((cause) => setError(errorText(cause))).finally(() => {
        inFlight.current.delete(member.id);
        setPendingMembers((current2) => {
          const next = { ...current2 };
          delete next[member.id];
          return next;
        });
      });
    };
    const pick = (member) => {
      if (protocol === 2) {
        editor.current?.insertMember(member);
        return;
      }
      const text = draft.text;
      const gap = text === "" || text.endsWith(" ") ? "" : " ";
      setDraft({ text: `${text}${gap}@${member.handle} ` });
      inputRef.current?.focus();
    };
    const select = (id) => {
      stick.current = true;
      setAdding(false);
      setFormError(null);
      setConfirmRemove(false);
      setSelectedId(id);
    };
    const room = state.roomId === selectedId ? state.room : null;
    const pending = loading || feed.loading || selectedId !== null && state.roomId !== selectedId;
    return el(
      "div",
      { className: "sqr-root" },
      el("style", null, CSS),
      h(RoomSidebar, { rooms, selected: selectedId, create, onSelect: select, onCreate: createRoom }),
      el(
        "main",
        { className: "sqr-main" },
        error !== null ? h(Banner, { message: error, onDismiss: () => setError(null) }) : null,
        pending ? el("div", { className: "sqr-center" }, t("loading")) : room === null ? el("div", { className: "sqr-center" }, t("noRoom")) : h(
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
              canChangeMode && "contextMode" in room ? el(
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
              ) : "contextMode" in room ? el("span", { className: "sqr-badge" }, t(`context.${room.contextMode}`)) : null
            ),
            canManage ? el(
              "div",
              { className: "sqr-header-actions" },
              el("button", {
                type: "button",
                className: "sqr-ghost-button",
                onClick: () => {
                  setFormError(null);
                  setAdding((value) => !value);
                }
              }, `＋ ${t("members.add")}`),
              confirmRemove ? el(
                "span",
                { className: "sqr-confirm" },
                // The legacy endpoint deletes; only a declared archive keeps history.
                el("span", null, t(archives ? "rooms.confirmArchive" : "rooms.confirmDelete")),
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
              ) : el("button", {
                type: "button",
                className: "sqr-ghost-button",
                onClick: () => setConfirmRemove(true)
              }, t(archives ? "rooms.archive" : "rooms.remove"))
            ) : null
          ),
          h(MemberBar, {
            members: state.members,
            canRemove: canManage,
            onPick: pick,
            onRemove: removeMember,
            actions,
            pending: pendingMembers,
            onRecover: (member) => memberAction(member, "recover"),
            onReset: (member) => memberAction(member, "reset")
          }),
          adding && canManage ? h(MemberForm, {
            form,
            roomCwd: room.cwd,
            error: formError,
            onChange: (next) => {
              setFormError(null);
              setForm(next);
            },
            onSubmit: addMember,
            onCancel: () => {
              setAdding(false);
              setForm(EMPTY_FORM);
              setFormError(null);
            }
          }) : null,
          state.connected ? null : el("div", { className: "sqr-offline" }, t("connection.offline")),
          h(MessageList, {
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
            protocol === 2 ? h(SegmentEditor, {
              key: selectedId ?? "none",
              members: state.members,
              initialTokens: draft.tokens,
              clearSignal,
              busy,
              controller: editor,
              onChange: (tokens) => setDraft({ tokens }),
              onSubmit: (segments) => {
                void send({ segments });
              }
            }) : h(TextComposer, {
              value: draft.text,
              busy,
              inputRef,
              onChange: (text) => setDraft({ text }),
              onSubmit: () => {
                void send({ text: draft.text.trim() });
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
