/**
 * Test-only AgentServer process. Run the existing protocol implementations
 * against fixed local fixtures, never arbitrary executables from the parent.
 */
import { fileURLToPath } from 'node:url'
import { AcpSession } from '../../src/acp-session.js'
import { CodexSession } from '../../src/codex-session.js'

const kind = process.argv[2]
const profiles = {
  kimi: [AcpSession, 'fake-acp-agent.js', { FAKE_ACP_REPLY_TEXT: '@codex review' }],
  codex: [CodexSession, 'fake-codex-app-server.js', {}],
}
const [Session, fixture, env] = profiles[kind]
const sessions = new Map()
const send = message => {
  if (process.connected) process.send(message)
}

function openSession(memberId, sessionId) {
  const member = {
    id: memberId,
    adapter: {
      kind, sessionId, env, cwd: process.cwd(),
      command: process.execPath,
      args: [fileURLToPath(new URL('../fixtures/' + fixture, import.meta.url))],
    },
  }
  return new Session({
    member,
    onSessionId: id => send({ type: 'session.updated', memberId, id }),
  })
}

process.on('disconnect', () => {
  for (const session of sessions.values()) session.dispose()
})

process.on('message', async ({ memberId, sessionId, executionId, prompt }) => {
  const emit = (type, text) => send({ executionId, type, text })
  let session = sessions.get(memberId)
  if (!session || session.dead) {
    session = openSession(memberId, sessionId)
    sessions.set(memberId, session)
  }
  try {
    // Bounded fixture run so a broken test cannot hang the suite.
    const result = await session.prompt(prompt, 4000, text => emit('text.delta', text))
    if (kind === 'kimi' && result.stopReason !== 'end_turn') throw new Error('incomplete')
    emit('task.result', result.text)
  } catch {
    emit('task.failed')
  }
})
