import test from 'node:test'
import assert from 'node:assert/strict'
import { ourCopy, publicRecipe, webLink } from './shared.ts'
const look = { bg: '#eed9ae', plate: '#ffffff', base: '#aa7733', bits: [['disc', '#ffffff', 5, 5]] }
const mine = { id: 'r1', title: 'Leek soup', serves: 4, mins: 20, tags: ['Quick'], ings: ['3 leeks'], steps: ['Cook.'], source: 'https://example.com/a', book: 'Feast', page: 84, art: 3, look,
  notes: 'SECRET', fav: true, cooked: '2026-12-01', cooks: ['2026-12-01'], ratings: { SECRET: 5 }, shared: true, from: 'SECRET', fromId: 'SECRET', later: 'SECRET' }
test('shares the whole recipe and nothing private', () => {
  const p = publicRecipe(mine)!
  assert.deepEqual(p, { title: 'Leek soup', serves: 4, mins: 20, tags: ['Quick'], ings: ['3 leeks'], steps: ['Cook.'], source: 'https://example.com/a', book: 'Feast', page: 84, art: 3, look })
  assert.ok(!JSON.stringify(p).includes('SECRET'))
})
test('makes odd or hostile recipes safe to show', () => {
  assert.equal(publicRecipe({ title: ' ' }), null); assert.equal(publicRecipe(null), null)
  const p = publicRecipe({ title: 'X', serves: 'lots', mins: -4, tags: 'no', ings: ['a', 5, null, { b: 1 }], steps: undefined, art: 1e9, look: { ...look, base: 'url(https://example.com)' } })!
  assert.deepEqual(p, { title: 'X', serves: 2, mins: 0, tags: [], ings: ['a'], steps: [], source: '', art: 1000 })
  assert.equal(publicRecipe({ title: 'X', look: { ...look, bits: [['script', '#ffffff', 1, 1]] } })!.look, undefined)
})
test('a saved copy is ours, and says whose it was', () => {
  const c = ourCopy({ id: 's1', by: 'The Smiths', mine: false, recipe: publicRecipe(mine)! }, 'new')
  assert.deepEqual([c.id, c.from, c.fromId, c.notes, c.fav, c.shared], ['new', 'The Smiths', 's1', '', false, undefined])
})
test('only opens web addresses', () => {
  assert.equal(webLink('https://www.example.com/a')?.hostname, 'www.example.com')
  for (const bad of ['javascript:alert(1)', 'example.com', 'Aunt Jo', '']) assert.equal(webLink(bad), null)
})
