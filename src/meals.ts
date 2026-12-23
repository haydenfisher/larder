// Cookbooks, cooking history, ratings, leftovers and week suggestions. Pure; covered by meals.test.ts.
import { addDays, aisleFor, fromIso, have, inKitchen, key, parseIngredient, type Meal, type Recipe, type Stock } from './lib.ts'

// ---- cookbooks ----
const NOT_A_BOOK = /^(cookbook scan|sample recipe|example .*|)$|:\/\/|^\S+\.[a-z]{2,}(\/\S*)?$/i
/** The book a recipe is from. Older recipes only have it in their source, such as "Feast, p. 84". */
export function bookOf(r: Pick<Recipe, 'book' | 'page' | 'source'>): { book: string; page?: number } {
  if (r.book !== undefined) return r.book ? { book: r.book, page: r.page } : { book: '' }
  const s = r.source.trim(), m = /^(.*?)[\s,;:(-]*\b(?:pages?|pp?)\.?\s*(\d{1,4})(?:\s*[-–]\s*\d+)?\)?\.?$/i.exec(s)
  if (m && !NOT_A_BOOK.test(s) && !NOT_A_BOOK.test(m[1].trim())) return { book: m[1].trim(), page: +m[2] }
  if (m && !m[1].trim()) return { book: '' }
  return { book: NOT_A_BOOK.test(s) ? '' : s, page: r.page }
}
export const whereIn = (r: Recipe) => { const { book, page } = bookOf(r); return book && page ? `${book}, p. ${page}` : book }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** Every book, most recently added first, each with its recipes in page order. */
export function books(recipes: Recipe[]): { name: string; recipes: Recipe[] }[] {
  const out: { name: string; recipes: Recipe[] }[] = []
  for (const r of recipes) {
    const { book } = bookOf(r); if (!book) continue
    const b = out.find(x => same(x.name, book)); if (b) b.recipes.push(r); else out.push({ name: book, recipes: [r] })
  }
  for (const b of out) b.recipes.sort((x, y) => (bookOf(x).page ?? 9999) - (bookOf(y).page ?? 9999) || x.title.localeCompare(y.title))
  return out
}
/** Use the spelling already saved, so one book doesn't become two. */
export const spellBook = (recipes: Recipe[], name: string) => books(recipes).find(b => same(b.name, name))?.name ?? name.trim()

// ---- history and ratings ----
export const cooksOf = (r: Recipe) => r.cooks ?? (r.cooked ? [r.cooked] : [])
export const withCooks = (r: Recipe, dates: string[]): Recipe => { const cooks = [...new Set(dates)].sort(); return { ...r, cooks, cooked: cooks.at(-1) } }
export const rating = (r: Recipe) => { const v = Object.values(r.ratings ?? {}); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 }
export const withRating = (r: Recipe, who: string, n: number): Recipe => { const ratings = { ...r.ratings }; if (n) ratings[who] = n; else delete ratings[who]; return { ...r, ratings } }
export const raters = (recipes: Recipe[]) => [...new Set(recipes.flatMap(r => Object.keys(r.ratings ?? {})))].sort()

// ---- leftovers ----
const names = (r: Recipe) => r.ings.map(l => parseIngredient(l).name).filter(Boolean)
/** Usual advice: two days in the fridge, one if there is rice in it. Three months frozen keeps its quality. */
export const keepUntil = (r: Pick<Recipe, 'ings' | 'title'> | undefined, place: string, from: string) =>
  addDays(from, place === 'Freezer' ? 90 : r && [r.title, ...r.ings].some(t => /\b(rice|risotto)\b(?! (noodle|vinegar|wine|flour|paper))/i.test(t)) ? 1 : 2)
export const leftover = (r: Recipe, id: string, portions: number, place: string, useBy: string): Stock =>
  ({ id, name: `${r.title} (leftovers)`, place, level: 'plenty', staple: false, portions, recipeId: r.id, useBy })

// ---- suggesting a week ----
export type Suggestion = { date: string; recipe?: Recipe; text?: string; why: string }
type Kitchen = { recipes: Recipe[]; stock: Stock[]; plan: Meal[] }
const SWEET = /\b(cakes?|cheesecakes?|cupcakes?|brownies?|blondies?|cookies?|biscuits?|muffins?|scones?|flapjacks?|puddings?|crumbles?|pancakes?|waffles?|granola|porridge|smoothies?|jam|chutney|ice cream|sorbet|meringues?|bread|loaf|fudge|mousse|custard)$/i
const SAVOURY = /\b(fish|crab|salmon|potato) cakes?$/i
export const isDinner = (r: Recipe) => !r.tags.some(t => /^(desserts?|breakfasts?|baking|snacks?|drinks?|sides?|sauces?)$/i.test(t)) && (!SWEET.test(r.title.trim()) || SAVOURY.test(r.title.trim()))
const gap = (a: string, b: string) => Math.abs(Math.round((+fromIso(a) - +fromIso(b)) / 864e5))
const mains = (r: Recipe) => new Set(names(r).filter(n => aisleFor(n) === 'Meat and fish').map(n => key(n).split(' ')[0]))
const jitter = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973 } // so equal recipes take turns from week to week

/** The best recipe for one day, given what else is planned or suggested. */
export function pickFor(date: string, { recipes, stock, plan }: Kitchen, others: Suggestion[], skip: Set<string>): Suggestion | null {
  const taken = new Set(others.map(p => p.recipe?.id)), meals: { date: string; recipeId?: string }[] = [...plan, ...others.map(p => ({ date: p.date, recipeId: p.recipe?.id }))]
  const used = others.filter(p => p.recipe).map(p => new Set(names(p.recipe!).map(key)))
  const soon = stock.filter(s => s.useBy && !s.portions && s.level !== 'out' && s.useBy >= date && gap(s.useBy, date) <= 7 && !used.some(u => u.has(key(s.name))))
  const beside = meals.filter(m => gap(m.date, date) === 1).map(m => recipes.find(r => r.id === m.recipeId)).filter(r => !!r)
  let best: Suggestion | null = null, top = -Infinity
  for (const r of recipes) {
    if (taken.has(r.id) || skip.has(r.id) || !isDinner(r)) continue
    const ings = names(r), stars = rating(r), last = cooksOf(r).at(-1), uses = soon.filter(s => ings.some(n => inKitchen([s], n)))
    const near = Math.min(...[...cooksOf(r), ...meals.filter(m => m.recipeId === r.id).map(m => m.date)].map(d => gap(d, date)), 999)
    const meat = mains(r), day = fromIso(date).getDay()
    const score = (r.fav ? 3 : 0) + (stars ? (stars - 3) * 1.5 : 0) + (near < 14 ? -8 : near < 28 ? -2 : 1) + (uses.length ? 2 + Math.min(uses.length, 2) * 2 : 0)
      - Math.min(ings.filter(n => !have(stock, n)).length, 8) * .3 - (day > 0 && day < 6 && r.mins > 60 ? 2 : 0)
      - (beside.some(b => [...mains(b)].some(m => meat.has(m))) ? 2 : 0) + jitter(r.id + date)
    if (score <= top) continue
    top = score
    best = { date, recipe: r, why: uses.length ? `Uses up ${uses.slice(0, 2).map(u => u.name.toLowerCase()).join(' and ')}` : near < 14 ? 'You had this recently' : r.fav ? 'A favourite' : stars >= 4 ? 'You rated this highly'
      : last ? `Last cooked ${fromIso(last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : 'Not cooked yet' }
  }
  return best
}
/** Fill the empty days: leftovers while they are good, then recipes. */
export function suggestWeek(days: string[], from: string, k: Kitchen): Suggestion[] {
  let free = days.filter(d => d >= from && !k.plan.some(m => m.date === d))
  const out: Suggestion[] = []
  for (const s of k.stock.filter(s => (s.portions ?? 0) >= 2 && s.place !== 'Freezer' && s.useBy).sort((a, b) => a.useBy!.localeCompare(b.useBy!))) {
    const day = free.filter(d => d <= s.useBy!).at(-1)
    if (!day || k.plan.some(m => m.text === s.name && m.date >= from)) continue
    out.push({ date: day, text: s.name, why: `${s.portions} portions to eat` }); free = free.filter(d => d !== day)
  }
  for (const d of free) { const p = pickFor(d, k, out, new Set()); if (p) out.push(p) }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
