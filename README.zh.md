# dsh-harness-room

[English](README.md) · [离线体验](#离线体验) · [安装](#安装到-dsh) · [连接方式对照](docs/backends.zh.md#连接方式对照) · [MITNC-1.1 源码可用许可](#许可证)

**老板从来都只需要一个群聊，从不多开窗口**

小队群聊是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）Web 的社区插件，目前处于开发预览阶段。你可以让多种 Agent（Codex、DSH Native、Kimi Code、MiniMax Code、Antigravity CLI）在同一个群里聊天、安排任务，相互评审、提醒。就像一个真正的老板那样，只需要一个群聊就可以完成所有任务。

![全量房间“五点立项，六点发布”。老板用一条消息让 Kimi 调研竞品、Codex 开发原型、MiniMax 写发布稿。右侧执行计划显示三步均已完成。](docs/assets/room.zh.png)

*17:00，老板发了一条消息。17:59，连发布稿都写好了。图为模拟群聊，由 DSH Native 担任管理员。*

## 离线体验

准备好 Node.js（推荐 24.24.0）和项目源码，在仓库根目录运行以下命令。装好依赖后即可离线查看面板，无需启动 DSH 或登录模型账号。

```sh
npm ci
npm run preview:ui
```

用浏览器打开 `.local/mock/panel.html`。选择顶部的**插入测试**，再打开**执行计划**。这个示例里，修复已完成，回归测试正在执行，复审尚未开始。

## 安装到 DSH

使用已配置模型的 DSH Web 即可开始，外部助手可以之后再加。以下示例使用 Node.js 24.24.0 和名为 `web` 的 profile。若你的 profile 名称不同，请替换命令中的 `web`。从开发版升级前请先[备份房间数据](docs/context.zh.md#离线备份还原与迁移)。

**使用 DSH 0.4 时请从源码安装。** 原 `v0.1.0` 发布包尚未包含此次兼容更新。[最低支持版本](docs/backends.zh.md#连接方式对照)仍是 DSH `0.2.3-alpha.4`。

**使用安装包。** 将[同一版本](CHANGELOG.md)的 `dsh-harness-room-0.1.0.tgz` 和 `SHA256SUMS` 放在同一个目录，在该目录运行以下命令。安装包已包含构建好的插件和 Runtime，首次安装时 DSH 需要从 npm 获取依赖。

```sh
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-harness-room-0.1.0.tgz"
```

**从源码安装。** 在仓库根目录运行以下命令。DSH 使用本地链接期间，请保留该目录。

```sh
npm --prefix runtime ci
npm --prefix runtime run build
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

重新启动该 profile，打开侧栏的**小队群聊**。遇到问题时运行 `npm run doctor`，或查看面板里的[环境检查](docs/backends.zh.md#环境检查)。

**首次使用前**，请准备临时工作目录，优先使用只读权限。消息和可见历史会发给所选后端。启用 AI 编排后，管理员也可能收到单独点名的消息。工具可能改动共享文件，成员和管理员调用模型都可能产生费用。[安全使用建议](SECURITY.md#安全政策)

## 第一次协作

1. 点击**新建房间**，在**房间工作目录**填写项目的绝对路径，将**上下文模式**设为**全量**。添加两名 DSH Native 成员，Handle 分别设为 `dev` 和 `review`。两人的工作目录均可留空，默认使用房间目录。
2. 输入 `@`，从列表中只选 `dev`，发送“用户付款成功后页面超时，直接重试有什么风险？请用一句话回答，不调用工具。”直接粘贴 `@dev` 只会插入普通文本。
3. 等 `dev` 回复后，只点名 `review`，发送“针对刚才的风险设计一个回归测试，给出通过标准。不调用工具。”全量模式会把前面的问答一起发给 `review`，无需复制或复述。

**想让成员自动交接？** 在 **AI 编排** 里选择管理员后端并启用编排。连续选中两名成员，发送“先让 dev 提出修复方案，再由 review 对照刚才的测试检查方案。不调用工具。”打开**执行计划**查看进度。

暂停计划会阻止后续任务下发，正在执行的任务仍可完成。成员回复里的普通 `@` 不会触发新任务，显式转交使用 [`/delegate`](docs/rooms.zh.md#成员转交与仅本轮回复)。**仅本轮回复**限制继续转交，工具权限保持不变。

## 谁能看到哪些历史

**全量**模式会补充房间讨论，可按条数或长度限制历史，如果你的token充足推荐使用该方式。
**聚合**模式下，同一收件组的成员能在后续任务中看到彼此的回复。可有效降低大量任务并发时的上下文开销，但是要付出一定的编排成本。
**独立**模式只补充直接点名该成员的片段。
三种模式都按成员进度增量发送。

可以从已有的 [DSH Native、Codex 或 Antigravity CLI 会话创建分支](docs/rooms.zh.md#从已有会话分支)。分支会继承原对话，模型可能在群聊回复中引用它。

## 进一步了解

[房间与编排](docs/rooms.zh.md) · [后端与权限](docs/backends.zh.md) · [上下文、存储与备份](docs/context.zh.md) · [开发与接口](docs/development.zh.md)

希望接入其他前端？可以从[独立 Runtime](runtime/README.md) 和 [RoomHost 协议](contracts/room-ui/v2.d.ts) 开始。提交改动前可查看[贡献指南](CONTRIBUTING.md#参与贡献)。安全问题请[私下报告](SECURITY.md#安全政策)。

## 许可证

项目采用 [MIT + No Capture License（MITNC-1.1）](LICENSE)，标识符为 `LicenseRef-MITNC-1.1`。这是源码可用许可，对部分主体和用途有限制，不符合 OSI 的开源定义。使用和再分发前请阅读完整条款。

第三方组件沿用各自的许可证。随包发布的 [client.js](client.js) 保留了 Marked 和 entities 的许可声明。
