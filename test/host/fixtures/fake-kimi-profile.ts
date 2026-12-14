/**
 * Fake Kimi ACP backend for legacy profile tests.
 *
 * It reports only categorical environment checks and permission outcomes. The
 * configured expectation variables are installed by the prepared command, never
 * by the member's stored settings, so a wrong profile selection cannot pass.
 */
import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

const expected = process.env.KIMI_FAKE_PROFILE ?? 'unknown'
let sessionId: string = randomUUID()
let checking: { id: number; results: string[] } | undefined
const lines = createInterface({ input: process.stdin })

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function send(frame: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n')
}

function chunk(text: string, session = sessionId): void {
  send({ method: 'session/update', params: { sessionId: session, update: {
    sessionUpdate: 'agent_message_chunk', content: { type: 'text', text },
  } } })
}

function trace(method: string, extra: Record<string, unknown> = {}): void {
  appendFileSync('trace', JSON.stringify({ method, profile: expected, sessionId, ...extra }) + '\n')
}

function promptText(prompt: unknown): string {
  return Array.isArray(prompt)
    ? prompt.map(fields).filter(block => block.type === 'text').map(block => String(block.text ?? '')).join('')
    : ''
}

lines.on('line', raw => {
  const message = fields(JSON.parse(raw))
  const { method, params, id, result } = message
  if (method === undefined) {
    if (typeof id === 'number' && checking !== undefined && id >= 901 && id <= 904) {
      const outcome = fields(fields(result).outcome)
      checking.results.push(typeof outcome.optionId === 'string' ? outcome.optionId
        : typeof outcome.outcome === 'string' ? outcome.outcome : 'missing')
      if (checking.results.length === 5) {
        chunk(checking.results.join(','))
        send({ id: checking.id, result: { stopReason: 'end_turn' } })
        checking = undefined
      }
    }
    return
  }
  const input = fields(params)
  const reply = (value: Record<string, unknown>): void => send({ id, result: value })
  switch (method) {
    case 'initialize':
      trace('initialize')
      reply({ protocolVersion: 1, agentCapabilities: { loadSession: true } })
      return
    case 'session/new':
      sessionId = randomUUID()
      trace('session/new', { bound: sessionId })
      reply({ sessionId })
      return
    case 'session/load':
      if (typeof input.sessionId === 'string') sessionId = input.sessionId
      trace('session/load', { bound: sessionId })
      reply({})
      return
    case 'session/set_model':
      trace('session/set_model', { model: input.modelId })
      reply({})
      return
    case 'session/prompt': {
      const text = promptText(input.prompt)
      trace('session/prompt', { check: text.includes('check-profile') })
      if (text.includes('check-profile')) {
        let label = 'unexpected environment'
        const name = process.env.ROOM_TEST_NAME
        if (name === 'red' || name === 'blue') {
          const other = name === 'red' ? 'blue' : 'red'
          const isolated = name === expected
            && process.env.KIMI_CODE_HOME === process.env.KIMI_FAKE_HOME
            && process.env['ONLY_' + name] === 'PRIVATE_VALUE_' + name
            && process.env['ONLY_' + other] === undefined
            && process.env.AGENT_ROOM_PRIVATE_KIMI_PROFILES === undefined
          if (isolated) label = name
        }
        checking = { id: typeof id === 'number' ? id : -1, results: [label] }
        for (const [index, kind] of ['read', 'edit', 'read', 'read'].entries()) {
          send({ id: 901 + index, method: 'session/request_permission', params: {
            sessionId: index === 2 ? 'foreign' : sessionId,
            toolCall: { kind },
            options: [{ kind: 'allow_always', optionId: 'persistent' },
              ...(index === 3 ? [] : [{ kind: 'allow_once', optionId: 'once' }])],
          } })
        }
        return
      }
      chunk('replied')
      reply({ stopReason: 'end_turn' })
      return
    }
    default:
      if (id !== undefined) reply({})
  }
})
