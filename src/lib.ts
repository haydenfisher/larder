// Pure helpers: no DOM, no React. Covered by lib.test.ts.
import type { Look } from './look.ts'
export type Amount = { qty: number | null; unit: string }
export type Ingredient = Amount & { name: string; note: string }
export type Recipe = {
  id: string; title: string; serves: number; mins: number; tags: string[]
  ings: string[]; steps: string[]; source: string; notes: string; fav: boolean; art: number; look?: Look
  book?: string; page?: number // undefined book: saved before books had their own box, see bookOf
  cooked?: string; cooks?: string[] // the last date, and every date
  ratings?: Record<string, number> // 1 to 5, by name
  shared?: boolean // in the collection all households see
  from?: string; fromId?: string // copied from another household's shared recipe
}
export type ListItem = { id: string; name: string; amounts: Amount[]; aisle: string; done: boolean }
export type Meal = { id: string; date: string; recipeId?: string; text?: string; servings: number }
export type Level = 'plenty' | 'low' | 'out'
export type Stock = { id: string; name: string; place: string; level: Level; useBy?: string; staple: boolean; portions?: number; recipeId?: string } // portions: leftovers

export const uid = () => Math.random().toString(36).slice(2, 10)

// ---- dates (local time, never UTC) ----
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const fromIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d) }
export const today = () => iso(new Date())
export const monday = (s: string) => addDays(s, -((fromIso(s).getDay() + 6) % 7))
export const daysUntil = (s: string) => Math.round((+fromIso(s) - +fromIso(today())) / 864e5)

// ---- ingredients ----
const FRAC: Record<string, number> = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3 }
const UNITS: Record<string, string> = {}
for (const [u, names] of Object.entries({
  g: 'g gram grams', kg: 'kg', ml: 'ml', l: 'l litre litres liter liters', cl: 'cl', tsp: 'tsp teaspoon teaspoons',
  tbsp: 'tbsp tablespoon tablespoons', cup: 'cup cups', tin: 'tin tins can cans', clove: 'clove cloves gousse gousses', bunch: 'bunch bunches',
  handful: 'handful handfuls', pack: 'pack packs packet packets', slice: 'slice slices', sprig: 'sprig sprigs', pinch: 'pinch pinches',
  jar: 'jar jars', oz: 'oz ounce ounces', lb: 'lb lbs pound pounds',
})) for (const n of names.split(' ')) UNITS[n] = u

const num = (s: string) => {
  let t = 0
  for (const p of s.replace(/([½¼¾⅓⅔])/g, ' $1').trim().split(/\s+/)) {
    if (FRAC[p]) t += FRAC[p]
    else if (p.includes('/')) { const [a, b] = p.split('/').map(Number); t += b ? a / b : 0 }
    else t += Number(p.replace(',', '.'))
  }
  return t
}

export function parseIngredient(line: string): Ingredient {
  let s = line.trim().replace(/^[-•*]\s*/, '')
    .replace(/(?:cuill(?:è|e)res?|c\.?)\s*(?:à|a)\s*(?:soupe|s\b\.?)/i, 'tbsp').replace(/(?:cuill(?:è|e)res?|c\.?)\s*(?:à|a)\s*(?:café|c\b\.?)/i, 'tsp')
  let qty: number | null = null, unit = ''
  const packs = s.match(/^(\d+)\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:g|kg|ml|cl|l)\b\s*/i)
  if (packs) s = `${packs[1]} ${s.slice(packs[0].length)}`
  const N = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔])'
  const m = s.match(new RegExp(`^(${N})(?:\\s*(?:-|–|to)\\s*(${N}))?\\s*`))
  if (m) { qty = num(m[2] ?? m[1]); s = s.slice(m[0].length) } // a range buys the larger amount
  if (qty !== null) s = s.replace(/^(?:heaped|level|rounded|scant)\s+/i, '')
  const u = s.match(/^([a-z]+)\.?(?=\s|$)/i)
  if (u && UNITS[u[1].toLowerCase()] && s.length > u[0].length) {
    unit = UNITS[u[1].toLowerCase()]; s = s.slice(u[0].length).trim().replace(/^(?:of\s+|de\s+|d['’])/i, '')
    qty ??= 1
  }
  if (qty !== null && unit === 'kg') { qty *= 1000; unit = 'g' }
  if (qty !== null && unit === 'l') { qty *= 1000; unit = 'ml' }
  if (qty !== null && unit === 'cl') { qty *= 10; unit = 'ml' }
  const aside = s.match(/\(([^)]*)\)/) // "flour (sifted)" is about flour
  if (aside && s.replace(aside[0], '').trim()) s = s.replace(aside[0], '').replace(/\s+/g, ' ').replace(/\s+,/g, ',')
  const [name, ...rest] = s.split(',')
  return { qty, unit, name: name.trim(), note: [...rest.map(x => x.trim()), aside?.[1]].filter(Boolean).join(', ') }
}

const SPOKEN = 'one two three four five six seven eight nine ten eleven twelve'.split(' ')
/** Foods in a typed or dictated list: "we've got two tins of coconut milk and some eggs". */
export const listed = (text: string) => [...new Set(text.split(/[\n,;.]+(?!\d)|\band\b/i).map(t => parseIngredient(t.trim()
  .replace(/^(?:(?:we|i)(?:'ve|’ve| have)?(?: also)?(?: got| have)?|there(?:'s|’s| is| are)|also|then|um+|er+)\s+/i, '')
  .replace(/^(?:some|a (?:few|couple of|bit of|lot of)|lots of|plenty of|half a|the)\s+/i, '').replace(/^an?\s+/i, '1 ')
  .replace(/^[a-z]+(?=\s)/i, w => { const n = SPOKEN.indexOf(w.toLowerCase()); return n < 0 ? w : String(n + 1) })).name).filter(Boolean))]

const PLURAL = new Set(['tin', 'clove', 'slice', 'sprig', 'pack', 'jar', 'cup', 'handful'])
export function fmt({ qty, unit }: Amount): string {
  if (qty === null) return ''
  if (unit === 'g' && qty >= 1000) return `${+(qty / 1000).toFixed(2)} kg`
  if (unit === 'ml' && qty >= 1000) return `${+(qty / 1000).toFixed(2)} l`
  if (unit === 'g' || unit === 'ml') return `${qty < 10 ? +qty.toFixed(1) : Math.round(qty)} ${unit}`
  let whole = Math.floor(qty + 1e-6)
  const r = qty - whole
  let f = ''
  if (r > .06) {
    const [k, v] = Object.entries(FRAC).concat([['1', 1]]).sort((a, b) => Math.abs(a[1] - r) - Math.abs(b[1] - r))[0]
    if (v === 1) whole++; else f = k
  }
  const n = `${whole || (f ? '' : '0')}${f}`
  if (!unit) return n
  const many = qty > 1.01
  return `${n} ${unit === 'bunch' || unit === 'pinch' ? unit + (many ? 'es' : '') : unit + (many && PLURAL.has(unit) ? 's' : '')}`
}
export const fmtAll = (a: Amount[]) => a.map(fmt).filter(Boolean).join(' + ')
export const scale = (i: Ingredient, k: number): Ingredient => ({ ...i, qty: i.qty === null ? null : i.qty * k })

const DESCR = new Set(('fresh freshly chopped sliced diced grated crushed large small medium ripe finely roughly boneless skinless ' +
  'ground dried whole plain extra virgin free range unsalted salted good quality a of the to taste and for serving').split(' '))
const singular = (w: string) =>
  w.length < 4 || /(ss|us|is)$/.test(w) ? w : /ies$/.test(w) ? w.slice(0, -3) + 'y' : /(oes|ches|shes)$/.test(w) ? w.slice(0, -2) : /s$/.test(w) ? w.slice(0, -1) : w
const words = (s: string) => (s.toLowerCase().match(/\p{L}+/gu) ?? []).map(singular)
/** Two names with the same key are treated as the same food. */
export const key = (name: string) => {
  const all = words(name.replace(/\bgarlic cloves?\b/i, 'garlic')), w = all.filter(x => !DESCR.has(x))
  return (w.length ? w : all).join(' ')
}

export function addToList(list: ListItem[], add: { name: string; amounts: Amount[] }[], foods: Food[] = []): ListItem[] {
  const out = list.map(i => ({ ...i, amounts: i.amounts.map(a => ({ ...a })) }))
  for (const { name, amounts } of add) {
    let it = out.find(i => !i.done && key(i.name) === key(name))
    if (!it) out.push(it = { id: uid(), name: name[0].toUpperCase() + name.slice(1), amounts: [], aisle: aisleFor(name, foods), done: false })
    for (const a of amounts) {
      if (a.qty === null) continue
      const same = it.amounts.find(x => x.unit === a.unit)
      if (same) same.qty! += a.qty; else it.amounts.push({ qty: a.qty, unit: a.unit })
    }
  }
  return out
}

export const findStock = (stock: Stock[], name: string) => stock.find(s => key(s.name) === key(name))
// "Red onions" at home will do for "onion" in a recipe, but red pepper is not black pepper.
const VARIETY = new Set('red yellow green brown baby leaf flat unwaxed greek natural light mature sea semi skimmed smoked cherry plum vine golden british fine thick cut loose tinned canned tin'.split(' '))
const KEEP = new Set('pepper wine lentil cabbage bean vinegar curry rice sugar flour chocolate chilli salmon miso'.split(' '))
const broad = (name: string) => { const w = key(name).split(' '), v = w.filter(x => !VARIETY.has(x)); return v.length && !v.some(x => KEEP.has(x)) ? v.join(' ') : w.join(' ') }
/** The food at home that would do for this ingredient. */
export const inKitchen = (stock: Stock[], name: string) => findStock(stock, name) ?? stock.find(s => broad(s.name) === broad(name))
const BASIC = /^(water|(sea )?salt( flake)?|(black |white )?pepper|(sea )?salt (black |white )?pepper)$/
/** Water, salt and pepper are assumed unless marked as out. */
export const have = (stock: Stock[], name: string) => {
  const s = inKitchen(stock, name)
  return s ? s.level !== 'out' : BASIC.test(key(name))
}
export const missing = (r: Recipe, stock: Stock[]) => r.ings.map(parseIngredient).filter(i => !have(stock, i.name))

export type Idea = { r: Recipe; need: string[]; uses: Stock[] }
/** Recipes worth cooking with what is at home: fewest things to buy first, helped along by food that needs using. */
export function canMake(recipes: Recipe[], stock: Stock[]): Idea[] {
  const soon = stock.filter(s => s.useBy && s.level !== 'out' && daysUntil(s.useBy) <= 4)
  const score = (i: Idea) => i.need.length - Math.min(i.uses.length, 2) * .75
  return recipes.map(r => {
    const ings = r.ings.map(l => parseIngredient(l).name).filter(Boolean)
    return { r, all: ings.length, need: [...new Set(ings.filter(n => !have(stock, n)))], uses: soon.filter(s => ings.some(n => inKitchen([s], n))) }
  }).filter(i => i.all > 0 && i.need.length <= 4 && i.need.length < i.all / 2 + .01).sort((a, b) => score(a) - score(b) || (a.r.mins || 999) - (b.r.mins || 999))
}

// ---- cooking steps ----
/** Which of the recipe's ingredients does this step mention? */
export function stepIngredients(ings: Ingredient[], step: string): Ingredient[] {
  const text = new Set(words(step))
  const keys = ings.map(i => key(i.name).split(' '))
  return ings.filter((_, n) => keys[n].some((w, pos) => {
    if (w.length < 3 || !text.has(w)) return false
    if (pos === keys[n].length - 1) return true
    return !keys.some((k, m) => m !== n && k.includes(w)) // "chicken" is ambiguous if there is also chicken stock
  }))
}
export function stepTimers(step: string): number[] {
  const out: number[] = []
  for (const m of step.matchAll(/(\d+)(?:\s*(?:-|–|to)\s*\d+)?\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/gi))
    out.push(+m[1] * (/^h/i.test(m[2]) ? 3600 : /^s/i.test(m[2]) ? 1 : 60))
  return out
}
export const clock = (s: number) => {
  s = Math.max(0, Math.ceil(s))
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`
}

// ---- shop and kitchen ----
export const AISLES = ['Fruit and veg', 'Bakery', 'Meat and fish', 'Dairy and eggs', 'Tins, pasta and rice', 'Oils, sauces and spices', 'Baking', 'Breakfast and snacks', 'Frozen', 'Drinks', 'Toiletries', 'Household', 'Other']
export const PLACES = ['Fridge', 'Freezer', 'Cupboard']

/** What the household has taught the app about a food: its aisle, whether it is a weekly buy, how often it is bought. */
export type Food = { id: string; name: string; aisle?: string; weekly?: Amount[] | null; bought?: number }
export const foodId = (name: string) => key(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').slice(0, 40) || 'x'
export const upsertFood = (foods: Food[], name: string, change: Partial<Food>): Food[] => {
  const id = foodId(name), old = foods.find(f => f.id === id)
  return old ? foods.map(f => f === old ? { ...f, ...change } : f) : [...foods, { id, name, ...change }]
}

// Phrases that would mislead a word-by-word guess come first.
const PHRASES: [RegExp, string][] = [
  [/\b(frozen|surgel\S*|congel\S*|ice cream|ice lolly|ice cubes?|sorbet|glaces?|fish fingers?|oven chips)\b/i, 'Frozen'],
  [/\b(kitchen roll|toilet (roll|paper)|bin (bag|liner)s?|washing up|washing[- ]powder|dishwasher|cling ?film|baking (paper|parchment)|cat (food|litter)|dog food|papier (toilette|cuisson)|essuie[- ]tout|sacs? poubelle|liquide vaisselle|light bulbs?)\b/i, 'Household'],
  [/\b(peanut butter|almond butter|granola bars?|cereal bars?|rice cakes?|tortilla chips|beurre de cacahu\S*)\b/i, 'Breakfast and snacks'],
  [/\b(coconut (milk|cream)|lait de coco|chopped tomatoes|tinned|canned|en conserve|butter beans?|kidney beans?|baked beans?|black beans?|tomates concassées|egg noodles|rice noodles)\b/i, 'Tins, pasta and rice'],
  [/\b(tomato (pur[ée]e|paste|ketchup)|garlic (powder|granules)|chill?i (flakes|powder|oil|sauce)|black pepper|white pepper|ground \w+|dried (herbs?|oregano|thyme|basil|mint|chill?i\w*)|(fish|oyster|soy) sauce|curry (paste|powder)|(vegetable|chicken|beef|fish) stock|stock cubes?|bouillon|onion powder|sesame (oil|seeds?)|maple syrup|lemon juice bottle|sauce tomate)\b/i, 'Oils, sauces and spices'],
  [/\b(vanilla|baking powder|bicarbonate|bicarb|cream of tartar|dark chocolate|cocoa|ground almonds|icing sugar|sucre glace|condensed milk|evaporated milk|levure|fécule)\b/i, 'Baking'],
  [/\b(orange juice|apple juice|tomato juice|jus d\S*|oat milk|soya? milk|almond milk|rice milk|ginger beer|sparkling water|eau gazeuse|herbal tea)\b/i, 'Drinks'],
  [/\b(crème fraîche|creme fraiche|sour cream|cream cheese|cottage cheese|fromage (blanc|râpé|frais)|petits[- ]suisses)\b/i, 'Dairy and eggs'],
  [/\b(sweet potato\w*|spring onions?|pommes? de terre|bell peppers?|red peppers?|green peppers?|yellow peppers?|green beans?|haricots verts|broad beans?|runner beans?|bean ?sprouts?|butternut|garlic( cloves?)?$|cloves? (of )?garlic|corn on the cob|fresh (herbs?|ginger)|pak choi|bok choy)\b/i, 'Fruit and veg'],
  [/\b(crab sticks?|smoked salmon|saumon fumé|minced? (beef|pork|lamb)|viande hachée|stewing steak)\b/i, 'Meat and fish'],
]
const WORDS: Record<string, string> = {}
for (const [aisle, list] of Object.entries({
  'Fruit and veg': 'tomato onion garlic potato carrot lemon lime apple banana spinach courgette zucchini mushroom pepper chilli fennel leek celery celeriac cucumber lettuce avocado ginger parsley basil coriander cilantro thyme rosemary dill mint chive sage tarragon kale broccoli cauliflower cabbage aubergine eggplant berry blueberry strawberry raspberry blackberry cherry grape orange clementine satsuma mandarin grapefruit pear peach nectarine plum apricot mango pineapple melon watermelon kiwi fig pomegranate papaya rhubarb shallot salad rocket watercress radish beetroot turnip parsnip swede squash pumpkin asparagus artichoke pea mangetout sprout endive chicory herb fruit vegetable veg scallion lemongrass tomate oignon ail carotte citron pomme banane épinard champignon poivron fenouil poireau poireaux céleri concombre laitue salade avocat gingembre persil basilic coriandre thym romarin menthe chou brocoli courge potiron fraise framboise myrtille cerise raisin poire pêche prune abricot mangue ananas échalote radis betterave navet asperge herbe légume roquette mâche',
  Bakery: 'bread baguette bun roll wrap pitta pita croissant loaf brioche bagel naan crumpet muffin focaccia ciabatta sourdough tortilla flatbread scone pastry pain viennoiserie',
  'Meat and fish': 'chicken beef pork lamb sausage bacon ham salmon cod tuna prawn shrimp fish mince turkey lardon steak duck veal chorizo salami prosciutto pancetta trout haddock mackerel sardine mussel squid crab burger meatball thigh drumstick poulet boeuf bœuf porc agneau saucisse jambon saumon cabillaud thon crevette poisson dinde canard veau steak merguez saucisson moule truite lieu',
  'Dairy and eggs': 'milk butter margarine cheese cheddar parmesan feta mozzarella halloumi ricotta mascarpone brie camembert pecorino gruyère gruyere emmental comté comte reblochon roquefort raclette yoghurt yogurt cream egg kefir skyr tofu hummus houmous lait beurre fromage yaourt crème oeuf œuf',
  'Tins, pasta and rice': 'tin can noodle spaghetti pasta penne rigatoni fusilli macaroni lasagne linguine tagliatelle orzo gnocchi rice risotto couscous quinoa bulgur barley polenta lentil bean chickpea sweetcorn passata soup pâte riz lentille haricot semoule boulgour maïs soupe conserve nouille',
  'Oils, sauces and spices': 'oil vinegar sauce ketchup mayonnaise mayo mustard pesto salsa gravy stock paste spice salt cumin turmeric paprika cinnamon nutmeg oregano bay cardamom clove saffron harissa tahini miso sriracha tabasco soy olive caper gherkin pickle chutney seasoning marinade dressing peppercorn huile vinaigre moutarde sel poivre épice cannelle curcuma muscade laurier bouillon cornichon câpre safran',
  Baking: 'flour sugar yeast baking cornflour cornstarch marzipan icing sprinkle gelatine almond walnut pecan hazelnut raisin sultana currant date syrup treacle molasses farine sucre amande noix noisette',
  'Breakfast and snacks': 'cereal oat porridge muesli granola honey jam marmalade nutella crisp cracker biscuit cookie chocolate sweet nut cashew pistachio peanut popcorn pretzel snack cornflake céréale avoine miel confiture chips gâteau chocolat bonbon cacahuète',
  Drinks: 'wine beer juice coffee tea lemonade cider cola coke water squash gin vodka rum whisky whiskey tonic champagne prosecco smoothie vin bière jus café thé eau cidre sirop',
  Toiletries: 'shampoo conditioner toothpaste toothbrush deodorant razor shower moisturiser sunscreen tampon plaster paracetamol ibuprofen nappy tissue floss cotton shampooing dentifrice déodorant rasoir couche mouchoir',
  Household: 'soap detergent foil bleach sponge battery candle bulb kitchen bag cleaner softener glove cloth liner napkin matches savon lessive éponge javel pile bougie serviette aluminium',
})) for (const w of list.split(' ')) WORDS[w] ??= aisle

/** Best guess from the words, unless the household has already said where it goes. */
export function aisleFor(name: string, foods: Food[] = []): string {
  const known = foods.find(f => f.id === foodId(name))?.aisle
  if (known && AISLES.includes(known)) return known
  const phrase = PHRASES.find(([r]) => r.test(name))
  if (phrase) return phrase[1]
  const w = words(name.replace(/\([^)]*\)/g, '')), lower = name.toLowerCase()
  // English names end with the food ("chicken stock"); French ones start with it ("jus de pomme").
  const order = /\s(de|du|des|à|au|aux)\s|\s[dl]['’]/.test(lower) ? w : [...w].reverse()
  for (const x of order) { const a = WORDS[x] ?? WORDS[x.replace(/s$/, '')]; if (a) return a }
  return 'Other'
}
/** Older lists used broader aisles; place those items again. */
export const aisleOf = (i: ListItem, foods: Food[]) => AISLES.includes(i.aisle) ? i.aisle : aisleFor(i.name, foods)
export const placeFor = (aisle: string) =>
  aisle === 'Frozen' ? 'Freezer' : ['Fruit and veg', 'Meat and fish', 'Dairy and eggs'].includes(aisle) ? 'Fridge' : 'Cupboard'
export const isFood = (aisle: string) => aisle !== 'Household' && aisle !== 'Toiletries'

// ---- recipes pasted as text ----
export type Draft = { title: string; serves: number; mins: number; tags: string[]; ings: string[]; steps: string[]; source: string }
/** Sort pasted text into a recipe. Works best with Ingredients and Method headings, but manages without. */
export function parseRecipeText(text: string): Draft {
  const lines = text.split(/\r?\n/).map(l => l.replace(/[*_#]{1,3}/g, '').trim()).filter(Boolean)
  const out: Draft = { title: '', serves: 2, mins: 30, tags: [], ings: [], steps: [], source: '' }
  const ING = /^(ingredients?|ingrédients?|you will need|what you need)\b.{0,30}$/i, HOW = /^(method|directions?|instructions?|steps?|préparation|preparation|étapes)\s*:?$/i
  const s = text.match(/(?:serves|servings?|pour|makes)\s*:?\s*(\d+)/i) ?? text.match(/(\d+)\s*(?:servings|people|personnes)/i)
  if (s) out.serves = Math.min(20, Math.max(1, +s[1]))
  const t = text.match(/(?:total(?: time)?|time|ready in|takes)\s*:?\s*(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m)?/i)
  if (t && (t[1] || t[2])) out.mins = +(t[1] ?? 0) * 60 + +(t[2] ?? 0)
  const headed = lines.some(l => ING.test(l)) || lines.some(l => HOW.test(l))
  let part: 'top' | 'ings' | 'steps' = 'top'
  for (const raw of lines) {
    if (ING.test(raw)) { part = 'ings'; continue }
    if (HOW.test(raw)) { part = 'steps'; continue }
    const numbered = /^(?:step\s*)?\d+\s*[.):]\s+/i.test(raw), line = raw.replace(/^[-•–]\s*/, '')
    if (!out.title && part === 'top') { out.title = line.replace(/^title\s*:\s*/i, ''); continue }
    if (/^(serves|servings?|pour \d|makes \d|total|time|prep|cook(ing)? time|ready in|tags?|source)\b.{0,40}$/i.test(line) && part === 'top') continue
    if (!headed) part = !numbered && line.length < 60 && !/[.!]$/.test(line) && (parseIngredient(line).qty !== null || !out.steps.length) ? 'ings' : 'steps'
    if (part === 'ings') {
      const last = out.ings.length - 1
      if (last >= 0 && (/,$/.test(out.ings[last]) || /^\(/.test(line))) out.ings[last] += ' ' + line; else out.ings.push(line)
    } else if (part === 'steps') {
      const last = out.steps.length - 1 // photos of text break lines mid-sentence
      if (last >= 0 && !numbered && !/[.!?:]$/.test(out.steps[last])) out.steps[last] += ' ' + line
      else out.steps.push(line.replace(/^(?:step\s*)?\d+\s*[.):]\s+/i, ''))
    }
  }
  return out
}
export const CLAUDE_PROMPT = `Copy the recipe in this photo as plain text, in English, in exactly this layout:

Title
Serves: number
Total time: number min
Ingredients
one per line, amount first, metric units, e.g. 200 g plain flour, sifted
Method
1. one step per line

Don't invent anything. Write [unreadable] where you can't read it.`
