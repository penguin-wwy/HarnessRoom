# Changelog

## Unreleased

- Open Markdown file links in member replies and active room history in
  DSH's right sidebar. Resolve paths from the room directory and pass
  source line numbers to the native preview.
- Follow DSH's Chinese or English language setting in the room panel and
  sidebar. Switching languages keeps drafts and open forms in place.
- Open DSH's native file tree, previews and terminal from the room's right
  sidebar. On first use, a dedicated blank DSH session starts in the room
  directory. Switching rooms or changing the directory hides the old tools.
- Collapse the room sidebar for more chat space. The panel remembers
  the choice locally and keeps unfinished room forms and message drafts
  in place while the sidebar is hidden.
- Jump to user messages from the room's navigation marks, preview linked
  replies and return to the latest messages with the down arrow.
- Show room shortcuts in the DSH workspace sidebar when exactly one
  workspace matches the room directory. Directory edits move the shortcut
  and archiving a room removes it.
- Let owners change a room's default working directory from the panel or
  standalone terminal. Existing members and coordinator sessions retain
  their directories, including members that have never received a task.

- Add automatic approval, human review on validation failures (default)
  and strict rejection for AI plans and edits. Review missing recipients
  and proposed tasks before dispatch. Keep pending and rejected requests,
  clarifications and related transfers out of subsequent model context.
- Add Antigravity CLI (`agy`) as a persistent ACP member or coordinator and
  a one-shot CLI member. ACP supports forking saved CLI conversations,
  streaming replies and reviewing eligible one-time tool requests.
- Extend Antigravity ACP one-time approval to commands, external files
  and other tools. Show full commands and working directories, verify link
  targets again before granting, and distinguish unavailable approvals
  from denied tools and empty replies.
- Let Antigravity ACP and CLI members opt into a terminal sandbox or
  automatic tool approval independently. Require explicit confirmation
  in the panel and preserve the conversation when launch flags change.
- Keep failed user coordination requests in the room transcript and out of
  subsequent member prompts, member tool reads and coordinator history.
  Start a fresh coordinator session after a rejected user request.

## 0.1.0 (2026-12-27)

### Developer preview

Run DSH Native, Codex, Kimi Code and MiniMax Code in one DSH Web room.
This first preview includes the following features.

- Assign different tasks in one message with `@`. Use Full, Group or
  Direct context to control which discussions reach each member.
- Follow streaming replies from persistent sessions or use one-shot CLI
  tasks. Configure models, reasoning effort and permissions where supported.
- Start a member from a fork of a DSH Native or Codex App Server conversation.
- Enable AI orchestration for sequences, parallel tasks, conditions and
  bounded loops. Pause dispatch, review progress and adjust future steps.
- Keep room history in SQLite and make offline backups. The plugin ships
  its Runtime, a diagnostic command and TypeScript declarations for the
  plugin entry and RoomHost v2.

### Install or upgrade

Use a DSH Web profile with a configured model. The example targets DSH
0.3.0-rc.3 and Node.js 24.24.0. Run the following from the directory
containing both release files, then restart the profile.

```sh
shasum -a 256 -c SHA256SUMS && dsh plugin --profile web add "$PWD/dsh-harness-room-0.1.0.tgz"
```

Start with a disposable workspace and read-only access where available.
Selected backends receive visible history. The coordinator can also
receive individually addressed messages. Model calls may incur charges.

Before upgrading a development checkout, stop all writers and back up the
room store. Enabling orchestration can upgrade an older SQLite database.
To roll back, use the earlier plugin with a restored copy of its backup
in a separate directory. Existing JSON rooms require an explicit import
to use SQLite. Direct rooms do not support AI orchestration.

This preview is source-available under MITNC-1.1. See the bundled
`LICENSE` and `SECURITY.md` for terms and private reporting instructions.

### 中文说明

首个开发预览版支持在同一个 DSH Web 群聊中使用 DSH Native、Codex、Kimi Code 和 MiniMax Code。

- 用 `@` 在一条消息里分配多个任务，按全量、聚合或独立模式分享上下文。
- 支持长连接流式回复和单次 CLI 任务。可用的模型、推理强度和权限取决于后端。
- 可从已有 DSH Native 或 Codex App Server 会话创建分支并加入房间。
- AI 编排支持串行、并行、条件和有次数上限的循环。可以暂停派发、查看进度、调整后续步骤。
- 支持 SQLite 房间历史和离线备份。安装包内含 Runtime、诊断命令、插件入口和 RoomHost v2 的 TypeScript 声明。

准备好已配置模型的 DSH Web。在安装包和校验文件所在目录执行上面的命令，再重启对应的 profile。示例使用 DSH 0.3.0-rc.3 和 Node.js 24.24.0。首次使用建议选择临时工作目录和只读权限。可见历史会发送给所选后端，管理员也可能收到单独点名的消息。模型调用可能产生费用。

从开发版升级前，请停止所有写入进程并离线备份房间数据。启用编排可能升级旧版 SQLite 数据库。回退时，请将升级前的备份还原到单独目录，再用旧版插件打开。已有 JSON 房间需要显式导入才能使用 SQLite。独立模式不支持 AI 编排。

本版本使用 MITNC-1.1 源码可用许可。完整条款和私密反馈方式见包内的 `LICENSE` 和 `SECURITY.md`。
