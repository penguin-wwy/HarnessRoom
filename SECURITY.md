# Security policy

[中文](#安全政策)

## Report a vulnerability privately

Email the maintainer at [940375606@qq.com](mailto:940375606@qq.com).
Use the subject `[Security] dsh-harness-room` and keep the subject free
of sensitive details. Reports in English or Chinese are welcome.

Please keep suspected vulnerabilities out of public issues, pull
requests and discussions. If you are unsure whether a problem affects
security, start with email.

Include the following when available.

- The affected version or commit, DSH and Node.js versions, operating
  system, backend and connection mode.
- What you expected, what happened and who could be affected. Examples
  include private replies reaching a room, cross-room access, unexpected
  tool permissions or access to a room backup.
- Minimal steps using a disposable workspace, synthetic conversations
  and accounts you control. Verify that the example contains no real
  credentials or customer data.

**Do not send** passwords, keys, cookies, login URLs, complete environment
dumps, real prompts, private session or thread IDs, room databases,
backups, or unredacted logs and screenshots. This applies to email too.
If credentials were exposed, revoke or rotate them with the provider
before reporting. If a public post needs removal, send its location
privately without repeating the sensitive material.

## Supported versions and response

During the development preview, security fixes target the current
`main` branch of the plugin and the Runtime in this repository. Older
snapshots have no separate maintenance branch. Please report issues
found in any version and include the exact revision if possible.

The maintainer will review the report privately, follow up by email as
needed and coordinate a fix and disclosure with the reporter. Response
times are best effort. Please allow time to investigate before publishing
details. For a problem in DSH or a model provider, report it privately
to that project as well. Share only what each recipient needs.

## Using rooms safely

- Start with a disposable workspace and the least access the backend
  supports. A room's visibility settings govern chat context. Members
  sharing a directory can still read or change files as their tools allow.
  **One round only** limits delegation. It does not disable tools.
- Start DSH with a trusted executable search path and a minimal
  environment. External CLI processes can inherit environment variables
  from the host. Keep unrelated credentials out of that environment.
- The Kimi CLI adapter passes the prompt, including visible history, as
  a command-line argument. Local process listings may expose it. Choose
  Kimi ACP to keep prompt text out of command-line arguments.
- Addressed messages and visible history go to the selected backends.
  AI orchestration can also send individually addressed messages to
  the coordinator. A reused session or fork can carry private context
  into later model replies. Use separate sessions for sensitive work.
- Keep DSH on loopback when possible. For remote access use a trusted,
  encrypted connection. Restrict access at any reverse proxy. Keep the
  owner login link and browser session private.
- Keep DSH profiles, room stores and backups outside source checkouts
  and agent workspaces. Access to these files can expose conversations
  and session bindings. Archiving a room does not erase that data.

## 安全政策

**请通过 [940375606@qq.com](mailto:940375606@qq.com) 私下报告安全问题。**
邮件标题使用 `[Security] dsh-harness-room`，请勿在标题中写入敏感信息。支持中英文。无法判断是否涉及安全问题时，也请先发邮件，避免在公开 Issue、PR 或讨论区披露细节。

请说明受影响的版本或提交、DSH 和 Node.js 版本、操作系统、后端及连接方式，描述预期行为、实际结果和影响范围。请在自己有权使用的临时工作区中，用虚构的消息提供最小复现步骤。

**邮件中也请勿附上**密钥、密码、Cookie、登录链接、完整环境变量、真实对话、私有会话或线程 ID、数据库、备份、未脱敏的日志或截图。如果凭据已泄露，请先撤销或轮换。需要清理已公开的内容时，请私下提供其所在位置，避免再次转发敏感信息。

开发预览期间，插件和 Runtime 的安全修复以当前 `main` 分支为目标，旧快照没有单独的维护分支。欢迎报告任意版本的问题。维护者会私下核查，按需通过邮件跟进，并与报告者协调修复和披露时间。维护者会尽快回复，暂不承诺固定响应时限。如涉及 DSH 或模型服务商，请同时通过相应项目的私密渠道报告。

### 安全使用建议

- 优先选择临时工作区和最小权限。消息可见范围不会隔离共享目录的文件，「仅本轮回复」也不会禁用工具。
- 外部 CLI 可能继承宿主的环境变量，启动 DSH 时请使用可信的命令搜索路径，移除无关凭据。
- Kimi CLI 会把提示词和可见历史放进命令行参数，本机进程列表可能显示这些内容。选用 Kimi ACP 可以避免这类暴露。
- 消息和可见历史会发送给所选后端。开启 AI 编排后，负责编排的后端可能收到单独点名的消息。复用会话或创建分支时，模型仍可能在新回复中提及此前的私聊内容。敏感工作请使用独立会话。
- 优先使用本机回环地址，远程访问时请使用可信的加密连接并限制代理访问。请妥善保管登录链接和浏览器会话。
- 请将 DSH 配置、会话数据和备份保存在源码仓库与成员工作目录之外。归档房间会保留数据。
