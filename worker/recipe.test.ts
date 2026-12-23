import test from 'node:test'
import assert from 'node:assert/strict'
import { fromHtml, minutes, pageText, tidy } from './recipe.ts'
const page = (d: unknown) => `<html><script type="application/ld+json">${JSON.stringify(d)}</script></html>`

test('reads a recipe nested in a graph with sections', () => {
  const r = fromHtml(page({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Recipe', 'NewsArticle'], name: 'Mac &amp; cheese', recipeYield: ['4', '4 servings'], prepTime: 'PT10M', cookTime: 'PT1H5M',
    recipeIngredient: ['200 g pasta', '&frac12; tsp salt'], recipeInstructions: [{ '@type': 'HowToSection', itemListElement: [{ '@type': 'HowToStep', text: '<p>Boil.</p>' }, { '@type': 'HowToStep', text: 'Bake.' }] }], keywords: 'vegetarian, easy' }] }), 'example.com')!
  assert.deepEqual(r, { title: 'Mac & cheese', serves: 4, mins: 75, tags: ['Vegetarian'], ings: ['200 g pasta', '½ tsp salt'], steps: ['Boil.', 'Bake.'], source: 'example.com' })
})
test('splits a method given as one block', () => {
  const r = fromHtml(page([{ '@type': 'Recipe', name: 'Soup', totalTime: 'PT20M', recipeIngredient: ['1 leek'], recipeInstructions: '1. Chop.\n2. Simmer for 10 minutes.' }]), 'x')!
  assert.deepEqual(r.steps, ['Chop.', 'Simmer for 10 minutes.']); assert.deepEqual(r.tags, ['Quick'])
})
test('skips broken data and pages without a recipe', () => {
  assert.equal(fromHtml('<script type="application/ld+json">{oops</script>', 'x'), null)
  assert.equal(fromHtml(page({ '@type': 'Article', name: 'News' }), 'x'), null)
  assert.equal(minutes('P1DT2H'), 1560)
  assert.equal(tidy({ title: '', serves: 900, mins: NaN, tags: [], ings: ['a'], steps: [], source: '' }).serves, 20)
  assert.equal(pageText('<nav>Menu</nav><p>Hi <b>there</b></p><script>x</script>').includes('Menu'), false)
})
