# 开发与接口

[dsh-harness-room](../README.zh.md) · [English](development.md)

[TypeScript 导入](#typescript-导入) · [工具和面板接口](#工具和面板接口) · [开发](#开发) · [打包与验收](#打包与验收)

## TypeScript 导入

插件采用 ES 模块。包入口提供 DSH 插件的导出和类型声明。[RoomHost v2 契约](../contracts/room-ui/v2.d.ts)通过独立的类型入口提供，使用 `import type` 导入。

```ts
import { apply, type PluginConfig, type PluginContext } from 'dsh-harness-room'
import type { RoomHost, Snapshot } from 'dsh-harness-room/room-ui/v2'

export function mount(ctx: PluginContext, config: PluginConfig) {
  return apply(ctx, config)
}

export async function snapshot(host: RoomHost, room: string): Promise<Snapshot> {
  return host.getState(room)
}
```

请选择 NodeNext 等支持包导出映射的 TypeScript 解析方式。RoomHost 的实现由宿主提供。`dist/` 下的文件属于内部实现。[独立 Runtime](../runtime/README.md) 可以在其源码目录中单独构建。

## 工具和面板接口

房间声明 `capabilities.orchestration` 后，面板可通过 `POST /coordinator/ask` 提问或回答澄清问题，通过 `POST /orchestration` 配置和控制编排。快照和事件流提供公开计划及决定状态，原生会话绑定和原始控制块不发送到浏览器。

`configure` 的 `config.planApproval` 支持 `auto`、`review`（默认）和 `strict`。状态为 `awaiting_approval` 的请求在 `review` 中提供方案。提交 `approve` 或 `reject` 时提供对应的 `coordinationId`、房间、事件流 ID、预期编排版本和新的请求 ID。方案由运行时保存，确认时会再次核对变更位置，无需客户端回传计划内容。手动拒绝和校验拒绝都进入 `rejected` 状态。

目录通过 `capabilities.memberFork.dsh` 或 `capabilities.memberFork.codex` 声明对应的分支能力。所有者面板通过 `POST /member/fork/preview` 检查来源，再用 `POST /member/fork` 提交成员配置和一次性检查凭证。普通添加成员接口和 Agent 工具不接受外部会话绑定。

面板与七个 `harness_room_*` 工具共用同一个 Runtime。

| 工具后缀 | 操作 |
| --- | --- |
| `create` | 创建房间，可指定 `contextMode` |
| `add_member`、`remove_member` | 管理房间成员 |
| `roster` | 查看公开成员信息 |
| `say` | 使用当前调用者身份发送带点名的文本 |
| `history`、`wait` | 读取可见消息或等待新消息 |

房间管理需要可信的人类调用身份。成员调用 `harness_room_say` 时绑定到当前执行，文本同样使用 `/delegate @成员 任务`。人类调用者可通过 `singleRound: true` 限制本次回复。归档入口位于面板中。

工具添加成员时，`kind` 可选 `dsh`、`codex`、`kimi`、`mcode` 或 `agy`。DSH 省略 `transport`。Codex 长连接使用 `app-server`，Kimi、MiniMax 和 Antigravity 长连接使用 `acp`，单次执行使用 `cli`。

[RoomHost v2 契约](../contracts/room-ui/v2.d.ts) 定义了面板使用的数据。HTTP 前缀为 `/dsh-harness-room/api/v2`。面板通过 GET 读取 `/rooms`、`/backends?room=…`、`/state`、`/history` 和 `/events`（SSE），通过 GET 查询 `/task` 的受控详情，通过 POST 调用 `/room`、`/room/archive`、`/member`、`/member/remove`、`/member/permissions`、`/task/cancel`、`/task/retry`、`/member/recover`、`/member/reset`、`/interaction/respond` 和 `/say`。宿主声明能力后，可通过 GET 读取 `/archives` 和 `/timeline`，通过 POST `/member/continue` 继续确认过的队列。发送消息时提交房间 ID 和带收件人 ID 的结构化片段。支持发送回执时可附带 `requestId`，丢失响应后使用 GET `/send-receipt` 核对。修改权限时提交成员的 `expectedRevision`，通过快照或成员事件确认生效结果。

房间的 `GET /state` 返回 `capabilities.singleRound: true` 后，`POST /say` 可以携带布尔字段 `singleRound`。省略或传 `false` 时允许显式转交。改变开关需要使用新的 `requestId`。正式消息和时间线可携带 `singleRound: true`（用户请求）或 `delegationBlocked: true`（成员回复）。

宿主声明 `capabilities.historyPolicy` 后，全量房间可在创建时设置 `historyPolicy`，并通过 `POST /room/history-policy` 修改。提交 `room`、从快照 `room.historyRevision` 取得的 `expectedRevision` 和完整的 `historyPolicy`。`maxMessages` 和 `maxCharacters` 均为可选正整数，空对象表示不截断。

当 `GET /rooms` 声明 `capabilities.roomCwd` 时，所有者可通过 `POST /room/cwd` 提交 `room`、快照中的原路径 `expectedCwd` 和新路径 `cwd`。宿主检查新目录是否可访问，将既有成员和编排会话的原目录与新的房间默认值一起保存。成功后面板通过 SSE 收到刷新通知。修改只写入一条不含路径的时间线事件，不生成聊天消息。

通过 `POST /member` 添加成员且未指定 `cwd` 时，可附带 `expectedCwd` 确认将使用的默认目录。两种请求遇到过期的路径都会返回 `409 stale-configuration`，请重新读取房间快照。

## 开发

推荐使用 Node.js 24.24.0。运行 DSH 时请核对相应版本的 Node.js 要求。先构建独立 Runtime，再构建插件。安装包包含编译后的宿主集成与 Runtime。修改浏览器端 TypeScript 后需要重新生成 `client.js`。

```sh
npm --prefix runtime ci --ignore-scripts
npm --prefix runtime run build
npm ci --ignore-scripts
npm run build:client
npm run check
npm --prefix runtime test
npm test
```

离线测试使用本地模拟后端。在根目录运行 `npm ci` 后，执行 `npm run preview:ui`，打开 `.local/mock/panel.html` 即可用模拟数据预览面板。模拟数据来自源码中的 `contracts/room-ui/mock-panel.ts`。`.local/mock/v2.html` 展示分组和上下文诊断。运行 `npm run mock:ui` 可导出固定的 JSON 示例。

## 打包与验收

构建会替换 `dist/` 和 `client.js`，建议在未被运行中 DSH 链接的独立源码目录进行。按上文安装两份依赖。打包脚本会跳过[变更记录](../CHANGELOG.md)开头可选的 `## Unreleased` 章节，再校验首个正式发布版本号是否与根包一致。

```sh
npm run release:pack
npm run test:release
```

第一条命令重新构建 Runtime、宿主和浏览器端，在 `.local/releases/v<版本号>/` 生成插件压缩包、`SHA256SUMS` 和 `RELEASE_NOTES.md`。发布说明只包含该正式版本的内容。打包不会自动发布或创建 Git 标签。

第二条命令按需执行，需要能在 PATH 中找到 DSH Web 和 pnpm，并能从 npm 下载依赖。它会校验压缩包，在全新的临时 Web profile 中安装插件并核对 DSH 版本，给本地模拟模型发一条消息。重启 DSH 后再次发送，检查原回复是否保留在会话里、旧请求是否被重复执行，最后卸载插件。无需模型凭证。参见[已验证的 DSH 版本](backends.zh.md#连接方式对照)。
