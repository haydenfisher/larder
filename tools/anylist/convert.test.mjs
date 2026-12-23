import test from 'node:test'
import assert from 'node:assert/strict'
import { convert, toFile } from './convert.mjs'
import { validOps } from '../../src/sync.ts'
const soup = { identifier: 'abc123def456abc123def456abc123de', name: 'Leek soup ', servings: 'Serves 4-6', prepTime: 600, cookTime: 1200, rating: 5, sourceUrl: 'https://example.com/soup', note: 'Good cold',
  ingredients: [{ rawIngredient: '3 leeks', note: 'sliced' }, { rawIngredient: '# For the top' }, { name: 'cream', quantity: '100 ml' }, { rawIngredient: '' }], preparationSteps: ['1. Fry the leeks.\n2. Add water.', 'To serve:', 'Blend for 2 minutes.'] }
test('converts an AnyList recipe', () => {
  const r = convert(soup)
  assert.deepEqual([r.title, r.serves, r.mins, r.fav, r.tags], ['Leek soup', 4, 30, true, ['Quick']])
  assert.deepEqual(r.ings, ['3 leeks, sliced', '100 ml cream']); assert.deepEqual(r.steps, ['Fry the leeks.', 'Add water.', 'Blend for 2 minutes.'])
})
test('copes with gaps, and the app accepts the result', () => {
  const f = toFile([soup, { identifier: 'x', name: '', sourceUrl: 'https://example.com' }, { identifier: 'y' }])
  assert.equal(f.recipes[1].steps[0], 'See the original recipe: https://example.com'); assert.equal(f.recipes[2].title, 'Untitled recipe')
  assert.ok(f.recipes.every(v => validOps([{ c: 'recipes', id: v.id, v }])))
})
