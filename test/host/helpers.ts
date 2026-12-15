import { setTimeout as delay } from 'node:timers/promises'

export async function waitUntil(check: () => boolean | Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await delay(10)
  }
  throw new Error('timed out waiting for condition')
}
