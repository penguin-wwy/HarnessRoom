import type { NativeFailure } from '../../contracts/room-ui/v2.js'

const labels: Record<NativeFailure['reason'], [string, string]> = {
  'writer-active': [
    '会话仍被占用，等会话释放后再重试。若另一个 DSH 实例也在使用它，请等任务结束后关闭那个实例。',
    'The session is in use. Retry shortly. If another DSH instance is using it, let its task finish and close that instance before retrying.',
  ],
  'ownership-lost': [
    '当前 DSH 已无法写入此会话。请确认只有一个 DSH 实例在使用它，再重新连接该成员。',
    'DSH lost write access. Check that only one DSH instance is using this session, then reconnect the member.',
  ],
  'agent-already-registered': [
    '会话已打开，DSH 无法确认能否安全复用。请检查私聊和房间是否使用同一 DSH 实例及原会话，再重试。',
    'DSH could not verify the open Agent. Check that the private chat and room use the same DSH instance and original session, then retry.',
  ],
  'agent-running': [
    '此 Agent 正在执行其他任务。请等当前任务结束后再重试。',
    'This Agent is already running a task. Wait for it to finish before retrying.',
  ],
  'registry-unavailable': [
    'DSH Agent 注册服务不可用。请检查宿主是否启用了 Agent 和 Agent Loop 插件。',
    'The DSH agent registry is unavailable. Check the Agent and Agent Loop plugins on the host.',
  ],
  'registration-failed': [
    'DSH 注册或启动 Agent 失败。请用执行 ID 查看宿主日志，再重试。',
    'DSH could not register or start the Agent. Check the host log for this execution ID before retrying.',
  ],
  'persistence-unavailable': [
    'DSH 会话存储服务不可用。请检查宿主的会话持久化配置。',
    'Session storage is unavailable. Check the DSH session persistence configuration.',
  ],
  'session-missing': [
    '找不到原会话。请检查 DSH 数据目录和账号。确认无法恢复后，可重置成员以新建会话。',
    'The saved session was not found. Check the DSH data directory and account. Reset the member only if the session cannot be recovered.',
  ],
  'session-unreadable': [
    'DSH 无法读取原会话。请检查存储格式和数据完整性，必要时从备份恢复。',
    'DSH cannot read the saved session. Check its format and integrity, and restore a backup if necessary.',
  ],
  'binding-mismatch': [
    '无法核实原会话的归属。请核对会话绑定。重置成员会放弃原会话。',
    'Session ownership could not be verified. Check the binding. Resetting the member abandons the original conversation.',
  ],
  'open-failed': [
    '无法打开原会话。请检查 DSH 会话存储和读写权限，再重试。',
    'Could not open the saved session. Check DSH session storage and read/write permissions before retrying.',
  ],
  'preset-unavailable': [
    '找不到可用的 Agent 预设。请检查成员指定的预设或 DSH 默认预设。',
    'No Agent preset was available. Check the member preset or the DSH default preset.',
  ],
  'preset-mismatch': [
    '当前会话的 Agent 预设与成员设置不一致。请在 DSH 中核对原会话的预设后重试。',
    'The session’s Agent preset differs from the member configuration. Check the original session’s preset in DSH, then retry.',
  ],
  'mount-failed': [
    '挂载 Agent 预设失败。请检查该预设及其依赖插件。',
    'Could not mount the Agent preset. Check the preset and its required plugins.',
  ],
  'route-incomplete': [
    '模型路由不完整。请同时设置 Provider 和模型，或配置 DSH 默认模型。',
    'The model route is incomplete. Set both provider and model or configure a DSH default model.',
  ],
  'resolve-failed': [
    'DSH 无法解析模型配置。请核对 Provider、模型和推理强度。',
    'DSH could not resolve the model configuration. Check the provider, model and reasoning effort.',
  ],
  'select-unsupported': [
    '当前 Agent 不支持切换模型。请检查 DSH 版本和 Agent 预设。',
    'This Agent cannot switch models. Check the DSH version and Agent preset.',
  ],
  'select-failed': [
    'DSH 无法读取或应用成员的模型选择。请检查该会话的模型设置。',
    'DSH could not read or apply the member’s model selection. Check the model settings for this session.',
  ],
  'selection-mismatch': [
    '会话返回的模型设置与成员设置不一致。请核对模型和推理强度后重试。',
    'The session reported different model settings. Check the model and reasoning effort before retrying.',
  ],
  'initialization-failed': [
    '初始化 DSH 会话失败。请用执行 ID 查看宿主日志。',
    'Could not initialize the DSH session. Look up the execution ID in the host log.',
  ],
}

export function nativeLabels(locale: 'zh' | 'en'): Record<string, string> {
  return Object.fromEntries(Object.entries(labels).map(([key, pair]) => ['native.' + key, pair[locale === 'zh' ? 0 : 1]]))
}
