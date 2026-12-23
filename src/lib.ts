// Pure helpers: no DOM, no React. Covered by lib.test.ts.
export type Amount = { qty: number | null; unit: string }
export type Ingredient = Amount & { name: string; note: string }
export type Recipe = {
  id: string; title: string; serves: number; mins: number; tags: string[]
  ings: string[]; steps: string[]; source: string; notes: string; fav: boolean; art: number; cooked?: string
}
export type ListItem = { id: string; name: string; amounts: Amount[]; aisle: string; done: boolean }
export type Meal = { id: string; date: string; recipeId?: string; text?: string; servings: number }
export type Level = 'plenty' | 'low' | 'out'
export type Stock = { id: string; name: string; place: string; level: Level; useBy?: string; staple: boolean }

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

export function addToList(list: ListItem[], add: { name: string; amounts: Amount[] }[]): ListItem[] {
  const out = list.map(i => ({ ...i, amounts: i.amounts.map(a => ({ ...a })) }))
  for (const { name, amounts } of add) {
    let it = out.find(i => !i.done && key(i.name) === key(name))
    if (!it) out.push(it = { id: uid(), name: name[0].toUpperCase() + name.slice(1), amounts: [], aisle: aisleFor(name), done: false })
    for (const a of amounts) {
      if (a.qty === null) continue
      const same = it.amounts.find(x => x.unit === a.unit)
      if (same) same.qty! += a.qty; else it.amounts.push({ qty: a.qty, unit: a.unit })
    }
  }
  return out
}

export const findStock = (stock: Stock[], name: string) => stock.find(s => key(s.name) === key(name))
export const have = (stock: Stock[], name: string) => {
  const s = findStock(stock, name)
  return key(name) === 'water' || (!!s && s.level !== 'out')
}
export const missing = (r: Recipe, stock: Stock[]) => r.ings.map(parseIngredient).filter(i => !have(stock, i.name))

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
export const AISLES = ['Fruit and veg', 'Meat and fish', 'Dairy and eggs', 'Bakery', 'Cupboard', 'Frozen', 'Drinks', 'Household', 'Other']
export const PLACES = ['Fridge', 'Freezer', 'Cupboard']
const GUESS: [string, string][] = [
  ['Frozen', 'frozen ice'],
  ['Household', 'soap detergent foil bleach sponge shampoo toothpaste toilet kitchen roll bag tablet'],
  ['Cupboard', 'tin tinned oregano olive almond peanut powder curry spice sesame syrup jam chocolate stock paste sauce oil vinegar coconut lentil bean chickpea noodle spaghetti pasta rigatoni rice flour sugar honey salt cumin turmeric paprika cinnamon seed baking oat mustard soy cereal nut passata'],
  ['Meat and fish', 'chicken beef pork lamb sausage bacon ham salmon cod tuna prawn fish mince turkey lardon'],
  ['Dairy and eggs', 'milk butter cheese parmesan feta mozzarella yoghurt yogurt cream egg comté'],
  ['Bakery', 'bread baguette bun wrap pitta croissant loaf brioche'],
  ['Drinks', 'wine beer juice coffee tea lemonade cider'],
  ['Fruit and veg', 'tomato onion garlic potato carrot lemon lime apple banana spinach courgette mushroom pepper chilli fennel leek celery cucumber lettuce avocado ginger parsley basil coriander thyme rosemary dill mint kale broccoli aubergine berry blueberry orange pear shallot salad pak choi'],
]
export const aisleFor = (name: string) => {
  const w = words(name)
  return GUESS.find(([, k]) => { const ks = k.split(' '); return w.some(x => ks.includes(x)) })?.[0] ?? 'Other'
}
export const placeFor = (aisle: string) =>
  aisle === 'Frozen' ? 'Freezer' : ['Fruit and veg', 'Meat and fish', 'Dairy and eggs'].includes(aisle) ? 'Fridge' : 'Cupboard'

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
