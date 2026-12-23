import test from 'node:test'
import assert from 'node:assert/strict'
import { parseIngredient as p, fmt, addToList, key, listed, stepIngredients, stepTimers, scale, monday, addDays, aisleFor, clock, parseRecipeText, canMake, have, today, upsertFood, foodId, aisleOf } from './lib.ts'

test('parses amounts, units and notes', () => {
  assert.deepEqual(p('200 g plain flour, sifted'), { qty: 200, unit: 'g', name: 'plain flour', note: 'sifted' })
  assert.deepEqual(p('1.5kg potatoes'), { qty: 1500, unit: 'g', name: 'potatoes', note: '' })
  assert.deepEqual(p('2 garlic cloves'), { qty: 2, unit: '', name: 'garlic cloves', note: '' })
  assert.deepEqual(p('3 cloves of garlic'), { qty: 3, unit: 'clove', name: 'garlic', note: '' })
  assert.equal(p('1½ tsp cumin').qty, 1.5)
  assert.equal(p('1 1/2 tsp cumin').qty, 1.5)
  assert.equal(p('½ lemon').qty, .5)
  assert.equal(p('2-3 carrots').qty, 3)
  assert.deepEqual(p('Salt'), { qty: null, unit: '', name: 'Salt', note: '' })
  assert.equal(p('2 large eggs').unit, '')
})
test('formats scaled amounts', () => {
  assert.equal(fmt(scale(p('1 lemon'), .5)), '½')
  assert.equal(fmt(scale(p('3 cloves garlic'), 1.5)), '4½ cloves')
  assert.equal(fmt({ qty: 1500, unit: 'g' }), '1.5 kg')
  assert.equal(fmt({ qty: .97, unit: 'tsp' }), '1 tsp')
})
test('merges the same food and keeps different units apart', () => {
  let l = addToList([], [{ name: 'tomatoes', amounts: [{ qty: 2, unit: '' }] }])
  l = addToList(l, [{ name: 'Tomato', amounts: [{ qty: 3, unit: '' }, { qty: 400, unit: 'g' }] }])
  assert.equal(l.length, 1)
  assert.deepEqual(l[0].amounts, [{ qty: 5, unit: '' }, { qty: 400, unit: 'g' }])
  assert.notEqual(key('coconut milk'), key('milk'))
  assert.equal(key('large eggs'), key('egg'))
})
test('reads cooking steps', () => {
  const ings = ['600 g chicken thighs', '300 ml chicken stock', '1 lemon', '2 tbsp olive oil'].map(p)
  assert.deepEqual(stepIngredients(ings, 'Brown the thighs in the oil.').map(i => i.name), ['chicken thighs', 'olive oil'])
  assert.deepEqual(stepTimers('Simmer for 10-12 minutes, then rest 1 hour.'), [600, 3600])
  assert.equal(clock(3725), '1:02:05')
})
test('dates and aisles', () => {
  assert.equal(monday('2026-12-27'), '2026-12-21')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(aisleFor('Coconut milk'), 'Tins, pasta and rice')
  assert.equal(aisleFor('Cherry tomatoes'), 'Fruit and veg')
})
test('every sample ingredient has an aisle', async () => {
  const { RECIPES, IMPORTS } = await import('./data.ts')
  const none = [...RECIPES, ...Object.values(IMPORTS)].flatMap(r => r.ings).map(l => p(l).name).filter(n => aisleFor(n) === 'Other')
  assert.deepEqual(none, [])
})
test('sorts pasted text into a recipe', () => {
  const a = parseRecipeText('**Leek soup**\nServes: 4\nTotal time: 1 h 10 min\n\nIngredients\n- 3 leeks, sliced\n1 l stock\nSalt\n\nMethod\n1. Cook the leeks\nfor 10 minutes.\n2. Add the stock.')
  assert.deepEqual([a.title, a.serves, a.mins, a.ings, a.steps], ['Leek soup', 4, 70, ['3 leeks, sliced', '1 l stock', 'Salt'], ['Cook the leeks for 10 minutes.', 'Add the stock.']])
  const b = parseRecipeText('Toast\n2 slices bread\n10 g butter\nToast the bread until golden on both sides, then spread with butter.')
  assert.deepEqual([b.title, b.ings.length, b.steps.length], ['Toast', 2, 1])
})
test('copes with how real recipes are written', () => {
  assert.deepEqual(p('1 heaped tsp hot chilli powder (or 1 level tbsp if mild)'), { qty: 1, unit: 'tsp', name: 'hot chilli powder', note: 'or 1 level tbsp if mild' })
  assert.deepEqual(p("2 cuillères à soupe d'huile d'olive"), { qty: 2, unit: 'tbsp', name: "huile d'olive", note: '' })
  assert.equal(p('1 c. à café de sel').unit, 'tsp')
  assert.equal(key('2 garlic cloves'.slice(2)), key('garlic'))
  assert.deepEqual(p('400g tin tomatoes').unit, 'g')
})
test('guesses aisles in English and French', () => {
  const want: Record<string, string> = {
    'Fruit and veg': 'Spring onions|Red peppers|2 sweet potatoes|Green beans|Pommes de terre|Poireaux|Lemon|Fresh ginger|Haricots verts|Garlic cloves',
    Bakery: 'Bread rolls|Baguette|Pain de campagne|Garlic bread', 'Meat and fish': 'Chicken thighs|Beef mince|Jambon|Smoked salmon|Saucisses',
    'Dairy and eggs': 'Eggs|Oeufs|Greek yoghurt|Crème fraîche|Beurre|Goats cheese', 'Tins, pasta and rice': 'Butter beans|Chopped tomatoes|Lait de coco|Basmati rice|Pâtes|Egg noodles',
    'Oils, sauces and spices': 'Olive oil|Chicken stock|Tomato purée|Black pepper|Huile d\'olive|Chilli flakes|Soy sauce', Baking: 'Plain flour|Baking powder|Caster sugar|Farine',
    'Breakfast and snacks': 'Peanut butter|Oats|Honey|Crisps|Confiture de fraises', Frozen: 'Frozen peas|Ice cream|Petits pois surgelés', Drinks: 'Orange juice|Jus de pomme|Red wine|Oat milk|Coffee',
    Toiletries: 'Toothpaste|Shampoo', Household: 'Kitchen roll|Bin bags|Papier toilette|Dishwasher tablets',
  }
  const wrong = Object.entries(want).flatMap(([a, l]) => l.split('|').filter(n => aisleFor(n) !== a).map(n => `${n}: ${aisleFor(n)}, not ${a}`))
  assert.deepEqual(wrong, [])
})
test('remembers an aisle the household chose', () => {
  const foods = upsertFood([], 'Tofu', { aisle: 'Fruit and veg' })
  assert.equal(aisleFor('fresh tofu', foods), 'Fruit and veg')
  assert.equal(addToList([], [{ name: 'tofu', amounts: [] }], foods)[0].aisle, 'Fruit and veg')
  assert.equal(aisleOf({ id: '1', name: 'Olive oil', amounts: [], aisle: 'Cupboard', done: false }, []), 'Oils, sauces and spices')
  assert.match(foodId('Crème fraîche'), /^[\w-]{1,40}$/); assert.equal(foodId('Eggs'), foodId('large egg'))
  assert.deepEqual(p('2 x 400g tins cannellini beans, drained'), { qty: 2, unit: 'tin', name: 'cannellini beans', note: 'drained' })
})
test('suggests what can be made, using up food first', () => {
  const st = (name: string, extra = {}) => ({ id: name, name, place: 'Fridge', level: 'plenty' as const, staple: false, ...extra })
  const r = (title: string, ...ings: string[]) => ({ id: title, title, serves: 2, mins: 20, tags: [], ings, steps: [], source: '', notes: '', fav: false, art: 0 })
  const stock = [st('Red onions'), st('Extra virgin olive oil'), st('Spinach', { useBy: addDays(today(), 1) }), st('Eggs'), st('Red pepper')]
  assert.ok(have(stock, 'onion')); assert.ok(have(stock, 'sea salt')); assert.ok(have(stock, 'Salt and freshly ground pepper')); assert.ok(!have(stock, 'garlic')); assert.ok(!have([st('Coconut milk')], 'milk')); assert.ok(!have([st('Red wine')], 'white wine'))
  const got = canMake([r('Omelette', '4 eggs', '1 tbsp olive oil', 'salt'), r('Spinach eggs', '2 eggs', '100 g spinach', '1 onion', '50 g feta'), r('Beef stew', '1 kg beef', '3 carrots', '1 onion')], stock)
  assert.deepEqual(got.map(g => [g.r.title, g.need, g.uses.length]), [['Omelette', [], 0], ['Spinach eggs', ['feta'], 1]])
})
test('hears a dictated list', () => {
  assert.deepEqual(listed("We've got two tins of coconut milk, some eggs and a jar of pesto. Then three onions\nbasmati rice, 1.5 kg flour"), ['coconut milk', 'eggs', 'pesto', 'onions', 'basmati rice', 'flour'])
  assert.deepEqual(listed('Apples, iceberg lettuce, one'), ['Apples', 'iceberg lettuce', 'one'])
})
