# Contributing to dsh-harness-room

[中文](#参与贡献) · [Developer guide](docs/development.md) · [Community guidelines](CODE_OF_CONDUCT.md)

If a report could expose private messages, credentials or unintended access,
follow the [security policy](SECURITY.md) before opening an issue or pull request.
For a public bug report, include a minimal example with fictional members,
the room mode, backend, connection type and expected result.

## Where to start

| Change | Files | Focused check from the repository root |
| --- | --- | --- |
| Room UI or translations | `browser/src/`, `locale/` | `npm run build:client` then `npm run test:browser` |
| DSH integration or packaging | `src/integrations/dsh/`, `package.json` | `npm run test:host` |
| RoomHost messages or actions | `contracts/room-ui/` | `npm run test:ui` and the affected host and browser tests |
| Routing, workers or storage | `runtime/src/` | `npm --prefix runtime test` then `npm test` |

Use Node.js 24.24.0 for the following steps. The tests use simulated
backends. They need local child processes and sockets, but no model account.

```sh
npm --prefix runtime ci --ignore-scripts
npm --prefix runtime run build
npm ci --ignore-scripts
npm run check
npm test
```

Keep DSH-specific behavior in the integration layer. Edit `browser/src/`
and regenerate `client.js` when changing the panel. Use `npm run preview:ui`
and open `.local/mock/panel.html` to capture examples with simulated data.
For changes to the published documentation, check both languages and run
`npm run test:host` to verify links in the installed package.

## Sending a change

Explain what a user will see and how to reproduce it. Include the checks
you ran and any gaps. Mention changes to message visibility, permissions
or stored data. Check the [license](LICENSE) and include only material you
have permission to share. Keep personal room data, local notes and logs
out of the diff.

## 参与贡献

[开发指南](docs/development.zh.md) · [社区行为准则](CODE_OF_CONDUCT.md#社区行为准则)

涉及消息泄露、凭证或越权访问时，请按[安全政策](SECURITY.md#安全政策)私下报告。公开反馈请用虚构成员和消息复现，说明房间模式、后端、连接方式和预期结果。

先在仓库根目录运行[上面的安装和测试命令](#where-to-start)。推荐 Node.js 24.24.0。测试使用模拟后端，需要能创建本地子进程和套接字，无需登录模型账号。

- 修改面板时编辑 `browser/src/`，用 `npm run build:client` 重新生成 `client.js`，再运行 `npm run test:browser`。需要截图时运行 `npm run preview:ui`，用浏览器打开 `.local/mock/panel.html`。
- DSH 专用逻辑放在 `src/integrations/dsh/`。修改集成、打包或公开文档后运行 `npm run test:host`，检查安装包内的中英文链接和截图。
- 调整 `contracts/room-ui/` 后运行 `npm run test:ui`，并检查受影响的宿主和浏览器行为。修改 `runtime/src/` 后先运行 `npm --prefix runtime test`，再运行 `npm test`。

提交 PR 时请说明用户能观察到的变化、复现步骤、已完成和未完成的验证。涉及消息可见范围、权限或存储时，请说明影响。提交前阅读[许可证](LICENSE)，确认有权分享相关材料，并移除真实群聊数据、个人笔记和日志。
