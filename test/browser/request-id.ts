import type { TestContext } from 'node:test'

export const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function withoutRandomUUID(t: TestContext): void {
  const crypto = window.crypto
  const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID')
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
  t.after(() => {
    if (original) Object.defineProperty(crypto, 'randomUUID', original)
    else Reflect.deleteProperty(crypto, 'randomUUID')
  })
}
