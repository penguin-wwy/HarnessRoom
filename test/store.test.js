import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/store.js'
import { delay, silentLogger } from './helpers.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'harness-room-store-'))
}

test('creates rooms, members and sequenced messages', () => {
  const dir = tempDir()
  try {
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: 'demo', cwd: '/tmp' })
    const member = store.addMember(room.id, { name: 'Kimi', kind: 'kimi', transport: 'acp', role: 'review' })
    assert.equal(member.handle, 'kimi')
    assert.equal(member.adapter.transport, 'acp')
    const first = store.appendMessage(room.id, { from: { kind: 'human' }, text: 'hi' })
    const second = store.appendMessage(room.id, { from: { kind: 'human' }, text: 'again' })
    assert.equal(first.seq, 1)
    assert.equal(second.seq, 2)
    assert.equal(store.messages(room.id, 1).length, 1)
    assert.equal(store.members(room.id).length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rejects transports a backend does not support', () => {
  const dir = tempDir()
  try {
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: 'validation', cwd: '/tmp' })
    assert.throws(() => store.addMember(room.id, { name: 'Codex', kind: 'codex', transport: 'acp' }), /not supported/)
    assert.throws(() => store.addMember(room.id, { name: 'Kimi', kind: 'kimi', transport: 'app-server' }), /not supported/)
    assert.throws(() => store.addMember(room.id, { name: 'DSH', kind: 'dsh', transport: 'acp' }), /not supported/)
    const codex = store.addMember(room.id, { name: 'Codex', kind: 'codex', transport: 'app-server' })
    const mcode = store.addMember(room.id, { name: 'MiniMax', kind: 'mcode', transport: 'acp' })
    assert.equal(codex.adapter.transport, 'app-server')
    assert.equal(mcode.adapter.transport, 'acp')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rejects a duplicate handle in one room', () => {
  const dir = tempDir()
  try {
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: 'handles', cwd: '/tmp' })
    store.addMember(room.id, { name: 'Kimi', kind: 'kimi', transport: 'acp' })
    assert.throws(
      () => store.addMember(room.id, { name: 'Kimi Two', handle: 'kimi', kind: 'kimi', transport: 'acp' }),
      /already taken/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('persists rooms, members and messages across a reopen', async () => {
  const dir = tempDir()
  try {
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: 'persist', cwd: '/tmp' })
    const member = store.addMember(room.id, { name: 'MiniMax', kind: 'mcode', transport: 'acp' })
    store.appendMessage(room.id, { from: { kind: 'human', name: 'user' }, text: 'hello' })
    await delay(250)
    const reopened = createStore(dir, silentLogger)
    assert.equal(reopened.listRooms().length, 1)
    assert.equal(reopened.getRoom(room.id).name, 'persist')
    assert.equal(reopened.findMember(room.id, member.handle).name, 'MiniMax')
    assert.equal(reopened.messages(room.id).length, 1)
    assert.equal(reopened.members(room.id)[0].status, 'idle')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('removes members and rooms', () => {
  const dir = tempDir()
  try {
    const store = createStore(dir, silentLogger)
    const room = store.createRoom({ name: 'remove', cwd: '/tmp' })
    const member = store.addMember(room.id, { name: 'Kimi', kind: 'kimi', transport: 'acp' })
    assert.equal(store.removeMember(room.id, member.handle), true)
    assert.equal(store.findMember(room.id, member.handle), undefined)
    assert.equal(store.removeRoom(room.id), true)
    assert.equal(store.getRoom(room.id), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
