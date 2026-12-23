import { addDays, addToList, monday, parseIngredient, today, uid, upsertFood, type Food, type Level, type Meal, type Recipe, type Stock } from './lib.ts'

const r = (id: string, art: number, title: string, serves: number, mins: number, tags: string[], ings: string, steps: string[], extra: Partial<Recipe> = {}): Recipe =>
  ({ id, art, title, serves, mins, tags, ings: ings.split('\n').map(s => s.trim()).filter(Boolean), steps, source: 'Sample recipe', notes: '', fav: false, ...extra })

export const RECIPES: Recipe[] = [
  r('stew', 0, 'Tomato and butter bean stew', 2, 30, ['Vegetarian', 'Quick'], `2 tbsp olive oil
    1 onion, finely sliced
    3 cloves garlic, sliced
    1 tsp smoked paprika
    1 tin chopped tomatoes
    1 tin butter beans, drained
    100 g spinach
    50 g feta, crumbled`, [
    'Warm the olive oil in a wide pan over a medium heat. Add the onion with a pinch of salt and cook for 8 minutes, until soft.',
    'Stir in the garlic and paprika and cook for 1 minute, until it smells good.',
    'Tip in the tinned tomatoes and the butter beans. Simmer for 15 minutes, until thick.',
    'Fold in the spinach until it wilts. Taste for salt.',
    'Spoon into bowls and scatter over the feta.'], { fav: true, notes: 'Good with toasted bread rubbed with garlic.' }),
  r('traybake', 1, 'Lemon chicken traybake', 4, 55, ['Oven'], `8 chicken thighs, bone in
    800 g potatoes, in wedges
    2 lemons, quartered
    2 red onions, in wedges
    3 tbsp olive oil
    1 tbsp dried oregano
    100 g green olives`, [
    'Heat the oven to 200°C fan. Boil the potatoes for 8 minutes, then drain and let them steam dry.',
    'In a large tray, toss the potatoes, onions and lemons with the olive oil and oregano.',
    'Season the chicken thighs well and sit them on top, skin side up.',
    'Roast for 35 minutes, until the skin is crisp and the juices run clear.',
    'Scatter over the olives and return to the oven for 5 minutes. Rest briefly, then serve.']),
  r('risotto', 2, 'Mushroom risotto', 2, 40, ['Vegetarian'], `250 g mushrooms, sliced
    40 g butter
    1 onion, finely chopped
    160 g risotto rice
    100 ml white wine
    700 ml vegetable stock, hot
    40 g parmesan, grated`, [
    'Fry the mushrooms in half the butter over a high heat for 6 minutes, until golden. Set aside.',
    'In the same pan, soften the onion in the remaining butter for 6 minutes.',
    'Add the rice and stir for 1 minute, then pour in the wine and let it bubble away.',
    'Add the hot stock a ladle at a time, stirring often, for about 18 minutes. The rice should be tender with a little bite.',
    'Take off the heat. Beat in the parmesan and fold through the mushrooms. Rest for 2 minutes before serving.']),
  r('noodles', 3, 'Soy salmon noodles', 2, 20, ['Quick'], `2 salmon fillets
    3 tbsp soy sauce
    1 tbsp honey
    200 g egg noodles
    2 pak choi, halved
    20 g ginger, in matchsticks
    1 tbsp sesame seeds`, [
    'Mix the soy sauce with the honey. Spoon half over the salmon and leave for 5 minutes.',
    'Cook the noodles as the packet says, adding the pak choi for the last 2 minutes. Drain.',
    'Sear the salmon in a hot pan for 3 minutes on each side.',
    'Add the ginger and remaining sauce to the pan and let it bubble for 1 minute.',
    'Toss with the noodles, top with the salmon and finish with sesame seeds.'], { fav: true }),
  r('dal', 4, 'Red lentil dal', 4, 35, ['Vegetarian', 'Freezes well'], `250 g red lentils, rinsed
    1 tin coconut milk
    1 onion, chopped
    4 cloves garlic, grated
    20 g ginger, grated
    2 tsp cumin seeds
    1 tsp turmeric
    2 tbsp sunflower oil
    1 lime`, [
    'Put the lentils, turmeric and 700 ml water in a pan. Simmer for 15 minutes, stirring now and then.',
    'Meanwhile, fry the onion in the sunflower oil for 10 minutes, until deep golden.',
    'Add the cumin seeds, garlic and ginger to the onion and fry for 2 minutes.',
    'Stir the onion mixture into the lentils with the coconut milk. Simmer for 8 minutes.',
    'Squeeze in the lime, season well and serve.']),
  r('pasta', 5, 'Sausage and fennel pasta', 2, 30, [], `4 pork sausages
    1 fennel bulb, finely sliced
    2 cloves garlic, sliced
    1 tin chopped tomatoes
    200 g rigatoni
    30 g parmesan, grated`, [
    'Squeeze the sausages out of their skins into a hot pan. Break up and fry for 8 minutes, until browned.',
    'Add the fennel and cook for 6 minutes, then stir in the garlic for 1 minute.',
    'Pour in the tomatoes and simmer for 12 minutes.',
    'Meanwhile, cook the rigatoni in salted water until just tender. Save a cupful of the water.',
    'Toss everything together with a splash of the water, then top with the parmesan.']),
  r('pancakes', 6, 'Banana oat pancakes', 2, 15, ['Quick', 'Breakfast'], `2 bananas, very ripe
    2 eggs
    80 g oats
    1 tsp baking powder
    10 g butter
    100 g blueberries
    1 tbsp honey`, [
    'Blend the bananas, eggs, oats and baking powder until smooth. Leave to stand for 5 minutes.',
    'Melt a little of the butter in a pan over a medium heat. Pour in small rounds of batter.',
    'Cook for 2 minutes, until bubbles show, then flip and cook for 1 minute more.',
    'Stack up and serve with the blueberries and honey.']),
  r('greens', 7, 'Courgette and mint salad', 2, 15, ['Vegetarian', 'Quick'], `2 courgettes
    1 lemon
    2 tbsp olive oil
    1 bunch mint
    50 g feta
    30 g almonds, toasted`, [
    'Shave the courgettes into long ribbons with a peeler.',
    'Grate over the lemon zest, then dress with the juice and the olive oil. Leave for 5 minutes to soften.',
    'Tear in the mint, crumble over the feta and finish with the almonds.']),
]

/** Stand-ins for what the real import will read from a link or a photo. */
export const IMPORTS: Record<'link' | 'scan', Recipe> = {
  link: r('', 4, 'Chickpea and coconut curry', 4, 30, ['Vegetarian'], `2 tbsp sunflower oil
    1 onion, chopped
    3 cloves garlic, grated
    2 tbsp curry paste
    2 tins chickpeas, drained
    1 tin coconut milk
    200 g spinach
    1 lime`, ['Fry the onion in the oil for 8 minutes, until soft.', 'Add the garlic and curry paste and cook for 2 minutes.',
    'Stir in the chickpeas and coconut milk. Simmer for 12 minutes.', 'Fold in the spinach, squeeze over the lime and serve.'], { source: 'Example link import' }),
  scan: r('', 7, 'Leek and potato soup', 4, 40, ['Vegetarian', 'Freezes well'], `40 g butter
    3 leeks, sliced
    500 g potatoes, diced
    1 l vegetable stock
    100 ml cream`, ['Melt the butter in a large pan. Add the leeks and cook gently for 10 minutes, without browning.',
    'Add the potatoes and stock. Simmer for 20 minutes, until very tender.', 'Blend until smooth, stir in the cream and season to taste.'], { source: '', book: 'Example cookbook', page: 84 }),
}

export type State = { recipes: Recipe[]; list: ReturnType<typeof addToList>; plan: Meal[]; stock: Stock[]; foods: Food[] }

export function seed(): State {
  const t = today(), mon = monday(t)
  const s = (name: string, place: string, level: Level = 'plenty', days?: number, staple = false): Stock =>
    ({ id: uid(), name, place, level, staple, useBy: days === undefined ? undefined : addDays(t, days) })
  const meal = (d: number, recipeId?: string, text?: string): Meal =>
    ({ id: uid(), date: addDays(mon, d), recipeId, text, servings: RECIPES.find(x => x.id === recipeId)?.serves ?? 2 })
  const list = addToList([], ['6 eggs', '1 baguette', '2 lemons', '250 g mushrooms', '2 salmon fillets', '2 pak choi', '1 tin coconut milk', 'Kitchen roll', '1 l milk']
    .map(parseIngredient).map(i => ({ name: i.name, amounts: [{ qty: i.qty, unit: i.unit }] })))
  list[1].done = true
  const foods = ['2 l milk', '6 eggs', '1 loaf bread', '6 bananas', '4 yoghurts', '1 pack coffee'].map(parseIngredient)
    .reduce<Food[]>((f, i) => upsertFood(f, i.name[0].toUpperCase() + i.name.slice(1), { weekly: [{ qty: i.qty, unit: i.unit }] }), [])
  return {
    recipes: RECIPES, list, foods,
    plan: [meal(0, 'stew'), meal(1, 'noodles'), meal(2, 'risotto'), meal(3, 'traybake'), meal(4, undefined, 'Leftovers'), meal(5, 'pasta'), meal(6, 'pancakes'), meal(6, 'dal'), meal(7, 'greens'), meal(9, 'stew')],
    stock: [
      s('Spinach', 'Fridge', 'plenty', 1), s('Feta', 'Fridge', 'plenty', 3), s('Parmesan', 'Fridge', 'plenty', 24, true), s('Butter', 'Fridge', 'low', 16, true),
      s('Courgettes', 'Fridge', 'plenty', 2), s('Onions', 'Cupboard', 'plenty', undefined, true), s('Garlic', 'Cupboard', 'plenty', undefined, true),
      s('Pork sausages', 'Freezer'), s('Frozen peas', 'Freezer', 'low'),
      s('Olive oil', 'Cupboard', 'plenty', undefined, true), s('Smoked paprika', 'Cupboard'), s('Chopped tomatoes', 'Cupboard', 'plenty', undefined, true),
      s('Butter beans', 'Cupboard'), s('Risotto rice', 'Cupboard'), s('Red lentils', 'Cupboard'), s('Rigatoni', 'Cupboard'), s('Soy sauce', 'Cupboard', 'low', undefined, true),
      s('Honey', 'Cupboard'), s('Oats', 'Cupboard'), s('Turmeric', 'Cupboard'), s('Cumin seeds', 'Cupboard'), s('Coffee', 'Cupboard', 'out', undefined, true),
    ],
  }
}
