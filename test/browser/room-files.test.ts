import assert from 'node:assert/strict'
import test from 'node:test'
import { fileAddress, resolveRoomFile } from '../../browser/src/host/room-files.js'

test('local file links resolve within the current room and encode once for DSH', () => {
  const cwd = '/project/示例/'
  const file = resolveRoomFile(cwd, './docs/../report/my%20chart%23a%3Fb%25.html')
  assert.deepEqual(file, { path: '/project/示例/report/my chart#a?b%.html' })
  assert.equal(fileAddress('room-tools-1', file!),
    'dsh-resource://file/session/room-tools-1//project/%E7%A4%BA%E4%BE%8B/report/my%20chart%23a%3Fb%25.html')
  assert.deepEqual(resolveRoomFile(cwd, '/project/示例/README.md#usage'), { path: cwd + 'README.md' })
  assert.deepEqual(resolveRoomFile('/', 'docs/README.md'), { path: '/docs/README.md' })
  const windows = resolveRoomFile('C:\\My Project', 'c:/MY%20PROJECT/docs\\main.ts#L14')
  assert.deepEqual(windows, { path: 'C:/My Project/docs/main.ts', line: 14 })
  assert.equal(fileAddress('s', windows!), 'dsh-resource://file/session/s/C:/My%20Project/docs/main.ts')
})

test('line, column and line range links share one tab and retain encoded filename punctuation', () => {
  for (const suffix of ['#L12', '#L12-L16', ':12', ':12:5', ':12-16']) {
    const file = resolveRoomFile('/project', 'main.ts' + suffix)
    assert.deepEqual(file, { path: '/project/main.ts', line: 12 })
    assert.equal(fileAddress('s', file!), 'dsh-resource://file/session/s//project/main.ts')
  }
  for (const suffix of ['#L0', '#L16-L12', '#L9999999999999999999999', ':0']) {
    assert.deepEqual(resolveRoomFile('/project', 'main.ts' + suffix), { path: '/project/main.ts' })
  }
  assert.deepEqual(resolveRoomFile('/project', './docs/a%3A12'), { path: '/project/docs/a:12' })
})

test('a link cannot supply its own scheme, execution host or another workspace', () => {
  for (const href of [
    '', '.', '#fragment', '?path=secret', './a?host=other', '%ff', './a%00b', '%0afile',
    'https://example.org', 'data:text/html,test', 'javascript:1', 'jav%61script%3Aalert(0)',
    'file:///project/x', 'dsh-resource://file/session/other/secret.txt', 'mailto:person@example.org',
    '//server/share', '%2f%2fserver/share', '\\\\server\\share', 'D:/secret', '/other/doc',
    '/project-2/file', '../file', 'docs/../../file', '/project/../file', '%2e%2e%2fsecret', '..%5Csecret',
  ]) assert.equal(resolveRoomFile('/project', href), undefined, href)
  assert.equal(resolveRoomFile('', './a.md'), undefined)
  assert.equal(resolveRoomFile('C:\\project', 'C:\\project-old\\a.md'), undefined)
})
