import test from 'node:test'
import assert from 'node:assert/strict'
import { Batch, type Read } from './batch.ts'
const recipe = (title: string): Read => ({ title, serves: 2, mins: 10, tags: [], ings: ['1 egg'], steps: ['Boil.'], source: 'Cookbook scan' })
const tick = () => new Promise(r => setTimeout(r, 5))
function setup(kept?: string) {
  const calls: { pages: string[]; ok: (r: Read) => void; no: (e: Error) => void }[] = []; let n = 0
  return { calls, b: new Batch(pages => new Promise((ok, no) => calls.push({ pages, ok, no })), () => {}, () => 'i' + ++n, kept) }
}
test('joins pages, reads two at a time and names the book', async () => {
  const { b, calls } = setup(); b.setBook('Feast ')
  b.addPage('a1', undefined, false); b.addPage('a2', undefined, true); assert.equal(calls.length, 0) // may still have more pages
  b.addPage('b', undefined, false); b.addPage('c', undefined, false); b.release()
  assert.deepEqual(calls.map(c => c.pages), [['a1', 'a2'], ['b']])
  calls[0].ok(recipe('A')); await tick()
  assert.deepEqual(b.items.map(i => i.state), ['ready', 'reading', 'reading']); assert.equal(b.items[0].recipe!.source, 'Feast')
})
test('one failure leaves the rest going, and can be tried again', async () => {
  const { b, calls } = setup(); for (const p of 'abc') b.addPage(p, undefined, false); b.release()
  calls[0].no(Error('Blurry')); await tick()
  assert.deepEqual(b.items.map(i => i.state), ['failed', 'reading', 'reading'])
  b.retry('i1'); assert.equal(b.items[0].state, 'waiting'); calls[1].ok(recipe('B')); await tick(); assert.deepEqual(calls[3].pages, ['a'])
})
test('stops when the daily allowance runs out', async () => {
  const { b, calls } = setup(); for (const p of 'abcd') b.addPage(p, undefined, false); b.release()
  calls[0].no(Error("Today's free photo reading is used up.")); await tick()
  assert.deepEqual(b.items.map(i => i.state), ['failed', 'reading', 'failed', 'failed']); assert.equal(calls.length, 2)
})
test('keeps what was read, and owns up to photos lost, after a restart', async () => {
  const { b, calls } = setup(); b.addPage('a', undefined, false); b.addPage('b', undefined, false); b.release(); calls[0].ok(recipe('A')); await tick()
  const again = setup(b.keep()).b
  assert.deepEqual(again.items.map(i => [i.state, i.recipe?.title, i.pages.length]), [['ready', 'A', 0], ['failed', undefined, 0]]); assert.ok(!b.keep().includes('"pages"'))
})
