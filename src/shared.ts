// What other households get when a recipe is shared. Pure; covered by shared.test.ts.
import type { Recipe } from './lib.ts'
import { safeLook } from './look.ts'
export type PublicRecipe = Pick<Recipe, 'title' | 'serves' | 'mins' | 'tags' | 'ings' | 'steps' | 'source' | 'art' | 'look' | 'book' | 'page'>
export type Shared = { id: string; by: string; mine: boolean; recipe: PublicRecipe }

const text = (x: unknown, max: number) => typeof x === 'string' ? x.slice(0, max) : ''
const texts = (x: unknown, n: number, max: number) => Array.isArray(x) ? x.map(s => text(s, max).trim()).filter(Boolean).slice(0, n) : []
const whole = (x: unknown, lo: number, hi: number, or: number) => Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x as number))) : or
/** Built up from named parts, never by removing private ones, so anything added to recipes later stays private unless listed here. */
export function publicRecipe(x: unknown): PublicRecipe | null {
  const r = x as Partial<Recipe> | null, title = text(r?.title, 200).trim()
  if (!r || !title) return null
  const look = safeLook(r.look), page = whole(r.page, 0, 9999, 0)
  return { title, serves: whole(r.serves, 1, 100, 2), mins: whole(r.mins, 0, 5000, 0), tags: texts(r.tags, 12, 40), ings: texts(r.ings, 120, 500), steps: texts(r.steps, 100, 4000), source: text(r.source, 500), art: whole(r.art, 0, 1000, 0),
    ...(look ? { look } : {}), ...(typeof r.book === 'string' ? { book: text(r.book, 200) } : {}), ...(page ? { page } : {}) }
}
/** Our own copy of a friend's recipe. */
export const ourCopy = (s: Shared, id: string): Recipe => ({ ...s.recipe, id, notes: '', fav: false, from: s.by, fromId: s.id })
/** A web address safe to open, or null. */
export function webLink(source: string): URL | null {
  try { const u = new URL(source.trim()); return /^https?:$/.test(u.protocol) ? u : null } catch { return null }
}
