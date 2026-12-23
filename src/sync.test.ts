import test from 'node:test'
import assert from 'node:assert/strict'
import { refill,  apply, diff, enqueue, validOps, type Queued } from './sync.ts'
import { seed } from './data.ts'

test('a change on one phone reproduces on the other', () => {
  const a = seed(), b = structuredClone(a)
  const next = { ...a, list: a.list.slice(1).map((i, n) => n ? i : { ...i, done: !i.done }), recipes: [{ ...a.recipes[0], id: 'new' }, ...a.recipes] }
  const ops = diff(a, next)
  assert.equal(ops.length, 3)
  assert.deepEqual(apply(b, ops), next)
})
test('undo reverses only its own change', () => {
  const a = seed(), mine = { ...a, list: a.list.map((i, n) => n ? i : { ...i, done: true }) }
  const theirs = apply(mine, [{ c: 'list', id: 'x', v: { id: 'x' } }])
  const undone = apply(theirs, diff(mine, a))
  assert.equal(undone.list[0].done, false)
  assert.ok(undone.list.some(i => i.id === 'x'))
})
test('the queue keeps the latest change per record', () => {
  const q = (k: string, id: string): Queued => ({ k, c: 'list', id, v: null })
  assert.deepEqual(enqueue([q('1', 'a'), q('2', 'b')], [q('3', 'a')]).map(x => x.k), ['2', '3'])
})
test('rejects malformed changes', () => {
  assert.ok(validOps([{ c: 'list', id: 'a', v: { id: 'a' } }]))
  for (const bad of [{}, [{ c: 'nope', id: 'a', v: null }], [{ c: 'list', id: 'a', v: { id: 'b' } }], [{ c: 'list', id: '', v: null }]]) assert.ok(!validOps(bad))
})
test('a full download drops what was deleted elsewhere but keeps unsent changes', () => {
  const none: Parameters<typeof refill>[0] = { recipes: [], list: [], plan: [], stock: [], foods: [] }, item = (id: string) => ({ c: 'list' as const, id, v: { id, name: id } })
  const after = refill(none, [item('kept')], [item('typed-offline')]) // 'deleted' was on this phone and is in neither
  assert.deepEqual(after.list.map(i => i.id).sort(), ['kept', 'typed-offline'])
  assert.deepEqual(refill(none, [item('a')], [{ c: 'list', id: 'a', v: null }]).list, [])
})
