# dsh-harness-room

[English](README.md)

小队群聊是 DeepSeek Harness（DSH）的 Web 插件。你可以在同一个房间里邀请 DSH Native、Codex、Kimi Code 和 MiniMax Code 协作。每名成员都有独立会话，房间根据上下文模式决定向它补充哪些聊天记录。

## 安装和使用

使用包含 `@deepseek-ai/dsh-web-app` 的 DSH Web profile，支持的 DSH 版本范围为 `^0.2.3-alpha.4 || ^0.3.0-rc.3`。从源码安装时先完成[构建](#开发)。在 **插件 → 添加插件** 中选择本地目录并启用 **小队群聊**。也可以通过终端安装已构建的目录。

```sh
dsh plugin --profile web add <path-to-this-repository>
```

1. 在侧栏打开 **小队群聊**，创建房间。默认使用**聚合**模式。
2. 添加成员。给每名成员设置唯一的 handle，选择后端和连接方式，按需填写角色、角色说明、工作目录、模型和可用的权限选项。
3. 输入 `@` 并选择收件人，或直接点击成员标签。可以先连续选择多人，再输入共同的任务。
4. 按 Enter 发送，按 Shift+Enter 换行。每条请求下方会显示分组回执。长连接支持流式草稿，CLI 只发布最终结果。

例如，先选择 `@kimi` 和 `@codex`，输入“评审这次修改”，再选择一次 `@codex`，输入“运行测试”。这条消息会生成两组任务、三张回执。Codex 按顺序执行自己的两个任务，不同成员可以并行。

面板只识别已确认的收件人标签。首个标签之前的文字不会发送，粘贴的 handle 按普通文本处理。`@all` 仅将当前片段的收件人扩展到发送时的全体成员。同一条消息中收件人集合相同的片段会合并，每名收件人执行一次。

### 成员转交与仅本轮回复

成员回复中的普通 `@` 只表示提及。“没有替 @codex 和 @kimi 发言”不会唤醒任何人。需要协作时，成员可以在完整回复中另起一行，写出明确的转交指令。

```text
/delegate @codex 评审 @kimi 的方案
/delegate @kimi 补充回归测试
```

每条指令从行首开始，只转交本行的任务。第一行只派给 Codex，正文里的 `@kimi` 不会追加收件人。可以连续点名多人，也可以用 `@all` 指定除自己外的全体成员。未知收件人、空任务、引用行和代码块里的指令不执行。草稿、失败、取消、中断、拒绝和截断结果不会触发转交。

自我介绍、状态汇报等场景，可以在发送前勾选**仅本轮回复**。本条消息的各组收件人照常回复，不能通过指令或群聊工具继续派发任务。被拦截的转交会在回复上标记**未转交**。开关默认关闭，每个房间单独保存草稿。发送成功后自动关闭，发送失败时保留勾选。已发送任务排队、重试和恢复后仍遵守原设置。

### 成员收到的提示

新会话会收到自己的身份、角色说明、协作规则和转交示例。每次任务都会说明当前上下文模式和转交对象能看到的内容。全量模式实际省略历史时，提示中会注明。其他成员的名单和角色在首次投递及名单变更后提供，角色说明仅发给本人。

Codex App Server 在新建线程时接收开发者指令。Kimi 和 MiniMax 的 ACP、三种 CLI 以及 DSH Native 把固定说明放在会话首次输入前。已有会话在下次任务中补上新版规则，无需重建房间或重发历史任务。

### 环境检查

从已构建的源码目录运行 `npm run doctor`，安装插件包后也可使用 `dsh-harness-room-doctor`。命令会检查当前终端里的 DSH、Node.js、SQLite、三种外部命令和 Codex 共享服务。找不到 DSH 或已知 DSH 版本与当前 Node 不兼容时返回非零退出码。不同连接可以独立使用，缺少某个可选后端不会阻止其他后端。

在房间侧栏点击**环境检查**可查看实际 Web 宿主的环境、当前存储和 Native 服务注册情况。桌面启动的进程可能使用不同的 PATH。此检查仅供本机登录的 owner 主动运行，不创建成员、会话或模型请求。

Codex CLI 和 App Server 分别报告默认账号状态。自定义 Provider 可能不需要此账号。Kimi 和 MiniMax 缺少独立的只读登录检查时显示“未确认”，由正常连接报告是否需要登录。检查不会读取或复制凭证文件，也不会尝试替用户登录。

## 后端

| 成员 | 连接方式 | 准备工作与权限 |
| --- | --- | --- |
| DSH Native | 宿主管理的 Agent 会话 | 使用部署默认模型，或配置 Provider、模型和可选预设。权限由宿主管理，省略 `permission` |
| Codex | 连接已有 App Server，每名成员独立使用一条 Thread | 确保宿主可访问 `CODEX_HOME` 或 `~/.codex` 下的服务。沙箱默认 `read-only`，可选 `workspace-write` |
| Kimi Code | 每名成员独占一个 `kimi acp` 进程 | 确保宿主能找到 `kimi` 并已使用对应账号登录。工具请求默认 `reject`，选择 `read-only` 或 `allow` 时只对符合条件的请求单次授权 |
| MiniMax Code | 每名成员独占一个 `mcode acp` 进程 | `permissionMode` 可选 `default`、`auto` 或 `bypassPermissions`。留空沿用后端配置 |
| Codex | CLI | `sandbox` 可选 `read-only`、`workspace-write` 或 `danger-full-access` |
| Kimi Code | CLI | 无可选权限。提示词通过进程参数传递，本机用户可能看到这些参数 |
| MiniMax Code | CLI | `permission` 可选 `smart`、`full` 或 `off` |

Codex 的模型 ID 区分大小写。可以留空沿用后端默认值。使用 App Server 时，若填写的是目录中唯一匹配的显示名，且与模型 ID 仅大小写不同，插件会在连接时使用对应的 ID。目录不完整、名称有歧义或使用自定义别名时，保留原值。不会自动重发失败的请求。

请确保 DSH 宿主能在 PATH 中找到对应的命令，并以运行 DSH 的系统账号登录。打开表单只读取能力目录，不启动模型。CLI 每轮启动新进程，可沿用成员保存的会话。任务失败后不会切换连接方式重跑。

Runtime 通过独立 Worker 管理各类外部后端。移除成员会释放其会话资源。卸载插件时，自有 Worker 和子进程会退出，外部 Codex 服务继续运行。不支持的产品、传输方式和权限会被拒绝。面板和工具均不能提交可执行文件路径、凭证或私有会话 ID。

旧版保存的 DSH Native 成员如果带有显式 `permission`，房间会保留它的历史和会话绑定，标记为 `unsupported` 并停止执行。其他成员可继续工作。需要新会话时，添加一名省略该字段的 Native 成员即可。

### 选择模型和推理强度

在 **添加成员** 中先选后端和连接方式，再选 **Provider**（如有）、**模型** 和 **推理强度**。下拉菜单使用当前后端提供的原生选项，保存时提交模型 ID。更换 Provider 或模型会清空原来的推理强度。留空表示使用后端默认设置。

- **DSH Native** 使用宿主目录。Provider 和模型需要一起指定或一起留空。更改只影响这名成员。
- **Codex** 从现有 App Server 读取目录，CLI 也可使用该目录。私有网关的模型可能未列出，可点 **自定义 ID** 手填。未验证的 ID 会保留原值。会话绑定后可切换模型和强度。要更换 Provider，请等队列清空后确认重置会话，再于下一次任务前选择。重置会开始一段新对话。
- **Kimi Code 和 MiniMax Code** 可点击 **读取模型**。已有的 ACP 会话可提供当前选项。需要预览其他选项时，插件会复用临时 ACP 会话，不发送提示词。后端可能保留空会话记录。Kimi CLI 不提供推理强度选择。

已有成员可点名字旁的 **模型**，修改后点 **保存模型设置**。新设置从下一次任务开始生效。当前任务和历史回复保持原样，失败的任务需手动重试。成员标签优先显示后端报告值，只有配置值时会标记为未确认。目录中的模型是否可用仍取决于宿主的账号和服务配置。

### 在 Kimi Web 中查看群聊会话

Kimi Code 2.10.1 默认仅向 ACP 客户端列出 ACP 会话。需要在 Kimi Web 中查看时，可在 DSH 的 `web` 配置中为群聊插件启用 `shareKimiWithWeb`。默认关闭。如果已经有 `harness-room` 配置，请把这个字段加入现有的 `config`。

```yaml
- id: harness-room
  name: dsh-harness-room
  config:
    shareKimiWithWeb: true
```

开启后，**新建的 Kimi ACP 成员会话及其项目入口**也会在同一 Kimi 数据目录下的 CLI 和 Web 中可见。能访问这些客户端的用户可能看到该会话中的提示词、群聊上下文和工具记录。该设置不批量导入历史会话，模型目录预览也不会触发导入。关闭设置只影响今后创建的会话。

插件通过 Kimi 自带的临时本机服务申请共享，再用原 ID 加载同一会话。成员旁出现 **Kimi Web** 表示创建时已确认共享。**Web 未确认** 表示未能核实导入，ACP 仍可继续使用。已有会话可能没有状态标记。若列表未更新，请刷新 Kimi Web 并选择该成员的工作目录。建议从群聊发起操作，避免两端同时写入。列表可见性不保证实时同步。

### 修改成员权限

点击成员旁的**权限**可修改设置或恢复默认。对照**期望设置**和**上次确认生效**，可以查看后端是否已经应用变更。Kimi ACP 的本地审批策略立即生效。Codex App Server 会在下一轮开始前重新连接该成员的会话并应用设置。MiniMax ACP 和可改权的 CLI 从下一轮开始应用。当前任务会继续执行。

如果后端拒绝设置或无法确认结果，该成员的后续任务会暂停。请重新选择权限或恢复默认。若其他管理者同时修改了同一成员，请核对最新版本后重新提交。

### 控制任务

在任务回执上取消排队或执行中的任务。取消请求送达后先显示“正在取消”，确认停止后才显示“已取消”。可重试的回执会保留原任务并启动一次新执行。重试前请检查前一次操作是否已产生外部影响。

结果不明时，先在成员栏核对原会话。成功恢复只放行排队项，不会重发旧任务。CLI 中断和从磁盘恢复的历史中断不能直接重试。重置会放弃原绑定并保留尚未开始的任务，无法保证外部任务已经停止。

DSH Web 接口要求使用本机已登录的 owner 会话。仅访问回环地址不能取得管理或控制权限。HTTP 控制操作包括 `/task/cancel`、`/task/retry`、`/member/recover` 和 `/member/reset`，均使用 POST。以最新快照的流 ID、对象版本和可用操作为准。

### 进度、审批与追问

点击回执的**详情**查看当前执行和最近的尝试。工具、工作区相对路径和用量只在后端提供可核对信息时显示。后端报告重试时间后才显示倒计时。连续两分钟没有业务活动会显示提示，不会自动取消或重发任务。

- Kimi ACP 可选择 `ask` 本地策略。对能确认工作区目标且包含单次授权选项的读取和编辑请求，面板提供**允许一次**和**拒绝**。默认策略仍为 `reject`。此设置只处理后端实际发给 ACP 客户端的审批请求。Kimi 的原生模式可能直接执行工作目录内的操作。请使用可信的工作区。
- Codex App Server 的 `approvalPolicy` 默认 `never`。选择 `on-request` 后，仅对能核实范围的文件变更和少量可明确描述的查询命令开放一次性审批。成员创建时可另行打开非敏感追问，仅对该成员的 Thread 请求启用。支持范围取决于本机 Codex 版本和后端实际发出的结构化请求。
- 通过请求卡片回答。普通聊天、点名或修改成员权限不会代替你批准请求。无法明确授权范围、需要持久授权或涉及机密输入的请求会被拒绝。不要在回答中填写密码或密钥。
- 离开面板不会终止任务。重新登录后按快照查看仍有效的请求。若显示送达不明，请先核对原始执行，系统不会自动重新授权。

### 并发和共享工作区

同一成员按接收顺序执行，其他成员默认可并行。插件配置可设置 `scheduling.maxRunning` 和 `scheduling.maxRunningPerRoom` 两个正整数，分别限制当前 Runtime 和单个房间的并发执行数。省略时不限。共享工作区会显示提示，实际文件冲突仍需自行协调。

等待审批、后端重试、取消确认或核对中断时会保留执行名额。容量不足时可以取消排队任务。结果未核实时请先恢复原会话，或在核对外部任务后确认重置，再移除受影响的成员或归档房间。

## 上下文与存储

| 模式 | 成员在后续请求中收到的历史 |
| --- | --- |
| 聚合 `group` | 本成员参与的分组消息、组内回复及转交给其他成员后的返回结果 |
| 独立 `direct` | 直接点名本成员的片段 |
| 全量 `full` | 房间讨论，排除该成员自己的回复，可配置增量历史的上限 |

当前请求始终按收件人分组。房间只补充该成员上次进度之后、本次请求之前的可见消息。独立和聚合模式送齐全部可见增量，不限制历史条数和长度。长连接仍会保留自己的对话记忆。

### 设置全量模式的增量历史

新建房间时选择**全量**，或在已有全量房间点击标题下方的**增量历史**。新建全量房间默认不截断。没有保存过设置的旧全量房间沿用 15 条和 14,000 字两项上限，均可修改或取消。

| 选项 | 投递规则 |
| --- | --- |
| 不截断 | 发送本次全部可见增量 |
| 按消息条数 | 取最近 N 条可见消息，保留每条的完整正文 |
| 按正文长度 | 取最近 N 个 Unicode 字符，边界落在一条消息中时保留末尾并标记为片段 |
| 按条数和长度 | 从最新消息往前计算，达到任一上限即停止 |

消息按原顺序发送。长度按可见正文计算，包含正文中的点名、空格和换行，排除打包用的 JSON 字段和转义开销。当前请求始终单独发送，不占历史额度。仅在实际省略历史时，任务回执才显示**历史已截取**。原始聊天记录保持完整，已跳过的历史不会在后续成功投递后自动补发。

修改设置只影响之后首次准备输入的任务，已准备的输入和重试保持原样。设置不会清除 Agent 已有的记忆。长历史可能增加模型用量，仍受后端上下文窗口及系统传输能力限制。Kimi CLI 通过命令行传递提示词，超出系统参数长度时会明确报错。

### 房间存储

插件在 `$DSH_HOME/dsh-harness-room` 中保存房间和归档历史。新目录默认使用 `runtime-v3.sqlite`。`DSH_HOME` 默认是 `~/.dsh`。插件配置可指定 `dataDir`、用于绑定校验的非敏感身份标识 `identityRef`，以及由管理员维护的 [Runtime Kimi 配置](runtime/README.md) `kimiProfiles`。请妥善保护数据目录。多名成员可以共享工作目录。

在侧栏的**环境检查**里可以确认当前存储。已有 `runtime-v2.json` 的目录继续使用 JSON，只有显式迁移才会切换。需要创建兼容目录时可设置 `storage: json`。不同 DSH profile 可能共用默认数据目录，单独试用请另设 `dataDir`。

归档房间会保留历史，释放活动会话绑定。插件只打开当前存储，原有的 `state.json` 文件保持原样。重启后恢复成员和正式消息，结果不明的执行保留中断标记，等待核对。JSON 模式下，尚未执行的队列和已完成的回执只保存在内存中。面板断线重连后会读取最新快照。

SQLite 模式下，重启后打开**核对队列**，检查原始任务和当前权限，再选择**只继续第一项**或**继续所列任务**。不打算执行的任务可在原回执取消。结果待核对的执行会占用并发名额，直至核对成功或用户确认重置。已发出的审批和追问答案不会自动重发。

### 离线备份、还原与迁移

先停止 DSH 和所有写入该目录的进程。可用独立终端命令 `agent-room`，也可在安装好的插件根目录用 `node dist/vendor/agent-room-runtime/standalone/main.js` 替换下面的 `agent-room`。示例中的目录名请替换为绝对路径，备份和还原的目标目录应是已有私有目录下尚未使用的新路径。

```sh
agent-room --data-dir DIR --backup NEW-BACKUP
agent-room --verify-backup NEW-BACKUP
agent-room --restore NEW-BACKUP --data-dir NEW-DIR
```

备份只保存当前生效的房间数据，包括正式消息和私有会话引用。后端自行管理的原生会话、账号配置和工作区文件需另行保管。摘要可以检查文件是否损坏，请仅还原来源可信的备份。还原会保留存储格式，切换前请核对统计并确保只启用一份房间数据。

已有 V2 JSON 目录可先执行 `agent-room --preflight --data-dir DIR`，完成并验证备份后再执行 `agent-room --migrate --data-dir DIR`。有新写入后，请继续使用支持 SQLite 的宿主，避免旧版写入历史 JSON。

### 查看历史

在 SQLite 房间打开**历史记录**，或从侧栏的**归档记录**选择已归档房间。**正式消息**显示当时的聊天内容，**执行过程**可按任务或原始问题追溯转交、重试、审批和结算。历史页不会创建 Agent、重发消息或再次授权。原生会话 ID、用户答案和凭据不会出现在历史页。

## 工具和面板接口

面板与七个 `harness_room_*` 工具共用同一个 Runtime。

| 工具后缀 | 操作 |
| --- | --- |
| `create` | 创建房间，可指定 `contextMode` |
| `add_member`、`remove_member` | 管理房间成员 |
| `roster` | 查看公开成员信息 |
| `say` | 使用当前调用者身份发送带点名的文本 |
| `history`、`wait` | 读取可见消息或等待新消息 |

房间管理需要可信的人类调用身份。成员调用 `harness_room_say` 时绑定到当前执行，文本同样使用 `/delegate @成员 任务`。人类调用者可通过 `singleRound: true` 限制本次回复。归档入口位于面板中。

工具添加成员时，`kind` 可选 `dsh`、`codex`、`kimi` 或 `mcode`。DSH 省略 `transport`。Codex 长连接使用 `app-server`，Kimi 和 MiniMax 长连接使用 `acp`，单次执行使用 `cli`。

[RoomHost v2 契约](contracts/room-ui/v2.d.ts) 定义了面板使用的数据。HTTP 前缀为 `/dsh-harness-room/api/v2`。面板通过 GET 读取 `/rooms`、`/backends?room=…`、`/state`、`/history` 和 `/events`（SSE），通过 GET 查询 `/task` 的受控详情，通过 POST 调用 `/room`、`/room/archive`、`/member`、`/member/remove`、`/member/permissions`、`/task/cancel`、`/task/retry`、`/member/recover`、`/member/reset`、`/interaction/respond` 和 `/say`。宿主声明能力后，可通过 GET 读取 `/archives` 和 `/timeline`，通过 POST `/member/continue` 继续确认过的队列。发送消息时提交房间 ID 和带收件人 ID 的结构化片段。支持发送回执时可附带 `requestId`，丢失响应后使用 GET `/send-receipt` 核对。修改权限时提交成员的 `expectedRevision`，通过快照或成员事件确认生效结果。

房间的 `GET /state` 返回 `capabilities.singleRound: true` 后，`POST /say` 可以携带布尔字段 `singleRound`。省略或传 `false` 时允许显式转交。改变开关需要使用新的 `requestId`。正式消息和时间线可携带 `singleRound: true`（用户请求）或 `delegationBlocked: true`（成员回复）。

宿主声明 `capabilities.historyPolicy` 后，全量房间可在创建时设置 `historyPolicy`，并通过 `POST /room/history-policy` 修改。提交 `room`、从快照 `room.historyRevision` 取得的 `expectedRevision` 和完整的 `historyPolicy`。`maxMessages` 和 `maxCharacters` 均为可选正整数，空对象表示不截断。

## 开发

使用 Node.js 22 或 24。先构建独立 Runtime，再构建插件。安装包包含编译后的宿主集成与 Runtime。修改浏览器端 TypeScript 后需要重新生成 `client.js`。

```sh
npm --prefix runtime ci
npm --prefix runtime run build
npm ci
npm run build:client
npm run check
npm --prefix runtime test
npm test
npm pack --dry-run
```

离线测试使用本地模拟后端。依次运行 `npm run setup:ui` 和 `npm run preview:ui`，打开 `.local/mock/panel.html` 即可使用[模拟房间目录](contracts/room-ui/mock-panel.ts)预览实际面板。`.local/mock/v2.html` 展示分组和上下文诊断。运行 `npm run mock:ui` 可导出固定的 JSON 示例。

## 许可证

MIT，见 [LICENSE](LICENSE)。
