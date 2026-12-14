# dsh-harness-room

一个 DeepSeek Harness（DSH）Web 插件：在侧边栏提供一个共享的群聊房间，让不同
agent 后端作为成员协作——可以是 DSH 会话、Codex、Kimi Code 或 MiniMax Code
（`mcode`）。

在消息里写 `@handle` 只会唤醒被点名的成员。所有回复都进入同一个房间日志，其他
成员能看到并用 `@` 继续交流。

## 功能

- **异构成员**：一个房间可以同时有 DSH 会话和 Codex、Kimi Code、MiniMax Code
  命令行成员。
- **@ 路由**：只有被 `@handle` 点名的成员才会运行；点击输入框上方的成员标签即可
  插入 handle。
- **成员互相交流**：成员回复里的 `@someone` 会被路由给对方，工作可以在成员之间
  转交。
- **会话延续**：每个成员保存自己的后端会话 id，下一轮继续同一个会话。
- **长连接后端**：Kimi Code、MiniMax Code 可以走 ACP，Codex 可以走
  app-server 协议，一个进程和一个线程在多个回合之间保持存活，不再每条消息
  重启一次。
- **同一套服务**：侧栏面板和 `harness_room_*` 工具操作同一个房间存储，面板里
  创建的房间可以直接被任意会话使用，反之亦然。
- **持久日志**：房间、成员、消息和后端会话 id 在重启后保留。
- **实时回执与流式输出**：每条消息显示每个成员的投递状态（已受理、运行中、
  已回复、失败），DSH 和 ACP 成员在回答过程中把文本增量流进房间。
- **有界扇出**：广播房间只把人类消息发给所有成员；成员回复必须显式点名才会
  继续投递，一条人类消息的回复树在直接收件人之外最多再触发 24 次投递。

## 要求

- 一个包含 Web 应用（`@deepseek-ai/dsh-web-app`）的 DSH profile，例如 `web`。
- DSH `^0.2.3-alpha.4`。
- 使用 CLI 成员时，同一台机器上已安装并登录对应的命令行：
  - Codex：`codex`
  - Kimi Code：`kimi`
  - MiniMax Code：`mcode`

  Host 进程会以启动 DSH 的同一操作系统账号运行它们。
- DSH 成员需要模型路由：成员自己的 `provider`/`model`，或部署默认模型。

## 安装

把这个目录作为本地 bundle 安装（会链接当前目录，源码修改在下次 profile 重组时
生效）：

```sh
dsh plugin --profile web add <path-to-this-repository>
```

也可以在图形界面操作：**插件** → **添加插件** → 选择本地目录，然后启用
**小队群聊**。只有在安装器提示时才需要重启。

## 使用

1. 在侧边栏打开 **小队群聊**。
2. 新建一个房间。
3. 添加至少一个成员：名字、后端（`DSH`、`Codex`、`Kimi Code`、`MiniMax Code`）、
   连接方式、权限、角色和角色说明。工作目录和模型可选。
4. 在输入框里发消息，点名应该回复的成员：
   `@codex 看下这个失败的测试`、`@kimi 复核这次改动`。
5. 成员之间用 `@` 提到对方时，对话会在同一个房间里继续。

### 成员后端

| 类型 | 运行方式 | 续聊方式 |
| --- | --- | --- |
| `dsh` | Host 创建的真实 DSH agent 会话 | 同一个会话 |
| `codex` | 每轮执行一次 `codex exec` | `codex exec resume <thread>` |
| `kimi` | 每轮执行一次 `kimi -p` | `kimi -S <session>` |
| `mcode` | 每轮执行一次 `mcode exec` | `mcode exec --session <id>` |

默认连接方式是 `cli`（每轮一个进程）。Kimi Code 和 MiniMax Code 还支持
`transport: "acp"`，Codex 支持 `transport: "app-server"`；这两种方式只启动
一次后端，保持进程和会话存活，并在重启后重新接上已保存的会话（ACP
`session/load`、Codex `thread/resume`）。

Codex 的「模型 ID」支持手动输入，包括模型列表中没有的私有网关别名。留空时由
Codex 选择。首次点名启动后，成员名旁会显示后端报告的模型和推理强度。
虚线标签只表示已配置的模型，未获确认。未报告的推理强度不显示，历史回复保留当轮标签。

权限是显式开启的，并使用各后端的原生取值。Kimi ACP 成员接受 `allow`、
`read-only` 和 `reject`（默认），且只批准单次授权。Codex app-server 成员接受
`read-only`（默认）和 `workspace-write`；它不处理交互式审批，也不接受
`approve-for-me`、`danger-full-access` 等不受支持的值。CLI 连接方式保留各产品
默认值（mcode 的 smart/full/off、Codex 沙箱参数、Kimi 的非交互审批）。

CLI 成员继承 DSH 进程的环境变量。要隔离某个后端，在成员配置里给它单独指定
home：Codex 用 `CODEX_HOME`，Kimi Code 用 `KIMI_CODE_HOME`，mcode 用
`MINIMAX_DATA_DIR`。该 home 需要单独登录。CLI 成员以启动 DSH 的账号权限访问
文件系统。

### 工具

调用方 agent 可以通过工具管理同样的房间：

| 工具 | 用途 |
| --- | --- |
| `harness_room_create` | 创建房间并设置路由策略 |
| `harness_room_add_member` | 添加 DSH、Codex、Kimi Code 或 mcode 成员，可指定连接方式 |
| `harness_room_remove_member` | 移除成员 |
| `harness_room_roster` | 读取房间与成员 |
| `harness_room_say` | 以用户身份发消息，唤醒被 `@` 的成员 |
| `harness_room_history` | 读取消息，可按序号过滤 |
| `harness_room_wait` | 等待某个序号之后的新回复 |

## 配置

插件行接受以下可选字段：

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `dataDir` | `$DSH_HOME/dsh-harness-room` | 房间存储 `state.json` 的位置 |
| `identityRef` | 未设置 | 用于绑定已保存远程会话的主宿主身份，不含敏感信息 |
| `kimiProfiles` | 未设置 | 由管理员批准、按名称引用的 Kimi 启动配置 |

`identityRef` 和 `kimiProfiles` 是可信宿主配置。每个 Kimi 配置包含一个不含敏感
信息的 `identityRef`，可选绝对路径 `home`、`command` 以及 `env` 覆盖：

```yaml
identityRef: work
kimiProfiles:
  review:
    identityRef: review-account
    home: /Users/me/.kimi-review
    env:
      LANG: en_US.UTF-8
```

不要从面板、房间工具或成员记录构造这些值。凭证留在后端自己的配置目录里；
配置只划定路由边界，不是操作系统沙箱。

### 旧 v1 成员

接入 Runtime 之前创建的房间继续把成员和历史保存在旧的 `state.json`。这类房间
登记的 Kimi ACP 和 Codex app-server 成员通过 Runtime 执行：

- 记录没有覆盖项时，Kimi ACP 使用继承的身份和默认权限。带有 `home`、`env`、
  `command` 或 `args` 的记录必须精确匹配一个 `kimiProfiles` 项，其他覆盖会被拒绝。
- Codex app-server 始终使用现有服务的账号环境，拒绝成员级 `home`、`env`、
  `command` 和 `args` 覆盖；只传递 `read-only` 和 `workspace-write`。
- 已保存的旧会话只按原身份和绑定恢复。没有保存绑定指纹的会话只能在继承身份和
  默认权限下使用，宿主不会为它补签当前指纹。
- 无法兼容的成员保留在存储中，并在首次派发前被拒绝，同时给出稳定错误码和处理
  建议。修正配置或记录，或者移除成员后重新添加以开始新会话。CLI 和 MiniMax
  成员保留原有兼容配置。

## 实现方式

房间是独立的消息总线，而不是某一个 agent 的会话：

- Host 插件持有房间存储和路由器；面板通过 `/dsh-harness-room/api` 访问，工具
  使用同一套服务。
- 成员是"角色卡 + 后端适配器"。适配器把有界的房间上下文变成一条提示词，运行
  后端，返回回复和后端会话 id，用于下一轮续聊。
- `cli` 连接方式每轮启动一个进程；`acp` 和 `app-server` 为每个成员保持一个
  长连接进程和一个会话。成员失败或超时后会被回收，并在下一轮重新接上；
  移除成员或房间时也会终止该成员每轮启动的 CLI 进程。
- 长连接后端的结果只有在 Host 提交正式回复和回执后才会被确认。确认丢失时只
  重试原执行的确认，并使用有界队列；未确认窗口压满时会暂停该成员的新任务，
  而不是丢弃已有结果。
- 路由默认只投递给被 @ 的成员；广播只作用于人类消息，成员回复必须显式点名
  才会继续投递。跳数和每条根消息 24 次投递的调用预算共同限制回复树，一条
  消息不会无限放大。
- 每个成员同一时间只跑一轮，后面的 @ 会排队。
- 面板订阅 `/dsh-harness-room/api/events`（SSE），接收消息、投递回执、成员
  状态和助手文本增量。DSH 和 ACP 成员会流式输出；Codex 和 CLI 成员只发布
  最终答案。
- 投递回执保存在 Host 内存中，Host 重启后清空。

## 已知限制

- SSE 不可用时面板仍会轮询房间状态；投递回执不跨 Host 重启持久化。
- 每个成员同时只跑一轮；有固定的调用预算，但暂不支持成员级 token 预算和可配置
  的速率限制。
- ACP 和 app-server 成员每个保持一个长连接进程，暂时没有空闲回收；`cli`
  仍然是每轮一个进程。
- 删除房间目前只在面板提供，没有对应的模型工具。

## 开发

纯 ESM JavaScript，没有构建步骤：

```sh
npm run check   # 对入口和模块做语法检查
npm test        # 用本地 fixture 跑 ACP 与 app-server 的 node:test 用例
```

测试使用 Node 自带的 test runner 和本地 fixture 进程，不需要真正安装
Codex、Kimi Code 或 MiniMax Code。GitHub Actions 会在 Node 22 和 24 上运行
`check`、`test` 和 `npm pack --dry-run`。

本地安装会链接这个目录，修改源码后在下一次 profile 重组时生效。房间存储位于
`$DSH_HOME/dsh-harness-room/state.json`，删除该目录即可重置所有房间。

### 面板开发

[RoomHost v1 契约](contracts/room-ui/v1.d.ts) 定义快照、操作和房间事件。
面板的 `roomHost` 属性可以注入 [createMockRoomHost](contracts/room-ui/mock.js)
创建的实例，调用 `advance()` 即可推进一帧。

```sh
npm run test:ui     # 检查 mock 和真实 HTTP/SSE 响应
npm run mock:ui     # 导出 JSON 样例到 .local/mock/room-ui/
npm run setup:ui    # 首次预览时安装可选依赖
npm run preview:ui  # 生成预览并打印本地 HTML 路径
```

打开预览页，发送 `@kimi hello`、`@kimi /fail` 或 `@kimi /cancel`，点击“下一帧”。
预览使用内存中的模拟回复，无需启动 DSH 或登录模型账号。两个斜杠命令仅在模拟环境中有效。

[v2 消息契约](contracts/room-ui/v2.d.ts)与[独立 Mock](contracts/room-ui/mock-v2.js)
可用于并行开发。打开第二个预览页 `v2.html`，对比全量、聚合和独立模式，
试用收件人标签并查看分组回执。导出的 v2 数据中 `mockInputs` 仅供测试。
实际 HTTP 接口和 DSH 面板仍使用 v1。

### 构建与检查

浏览器面板是 `browser/src` 下的严格 TypeScript，`client.js` 由它生成。
Node 集成位于 `src/integrations/dsh`，编译到随包发布的 `dist/`。

Node 集成内嵌 `runtime/` 的编译产物，请先构建该包
（`npm --prefix runtime ci && npm --prefix runtime run build`）。

```sh
npm ci               # 安装开发工具链
npm run vendor:runtime   # 把编译好的 Runtime 复制到 vendor/
npm run build        # 编译宿主集成与浏览器测试
npm run build:client # 修改 browser/src 后重新生成 client.js
npm run check        # 严格类型检查与语法检查
npm test             # 先构建，再运行全部测试
npm pack --dry-run   # 查看可安装的包内容
```

## 许可证

MIT，见 [LICENSE](LICENSE)。
