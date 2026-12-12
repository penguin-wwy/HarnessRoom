/**
 * Shared test helpers: polling and a quiet logger for the Host services.
 */
import { setTimeout as delay } from 'node:timers/promises'

export { delay }

/**
 * Poll until a condition holds or the bound expires.
 * @param {() => boolean | Promise<boolean>} check - the condition.
 * @param {number} [timeoutMs] - bound in milliseconds.
 * @returns {Promise<void>} resolves when the condition holds.
 */
export async function waitUntil(check, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await delay(10)
  }
  throw new Error('timed out waiting for condition')
}

/** Logger that keeps test output quiet. */
export const silentLogger = {
  info() {},
  warn() {},
}
