// Reads the recipe data most sites embed for search engines (schema.org JSON-LD). Pure; covered by recipe.test.ts.
export type Imported = { title: string; serves: number; mins: number; tags: string[]; ings: string[]; steps: string[]; source: string; page?: number }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '–', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', ucirc: 'û', oelig: 'œ' }
const decode = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, n) => {
  const cp = d ? +d : h ? parseInt(h, 16) : 0
  return cp ? (cp <= 0x10ffff ? String.fromCodePoint(cp) : '') : ENT[n] ?? m
})
export const clean = (x: unknown): string => typeof x === 'string' || typeof x === 'number'
  ? decode(decode(String(x)).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() : ''
const list = (x: unknown): unknown[] => Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]
type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)

function find(x: unknown, depth = 0): Obj | undefined {
  if (depth > 6) return
  if (Array.isArray(x)) { for (const y of x) { const r = find(y, depth + 1); if (r) return r } return }
  if (!isObj(x)) return
  if (list(x['@type']).some(t => /(^|\/)Recipe$/.test(String(t)))) return x
  return find(x['@graph'], depth + 1) ?? find(x.mainEntity, depth + 1) ?? find(x.mainEntityOfPage, depth + 1)
}
export function minutes(x: unknown): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i.exec(String(x ?? ''))
  return m ? (+(m[1] ?? 0)) * 1440 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0) : 0
}
function steps(x: unknown): string[] {
  return list(x).flatMap((s): string[] => {
    if (isObj(s)) return s.itemListElement ? steps(s.itemListElement) : [clean(s.text ?? s.name)]
    // One long string: break it at lines, or at tags that end a line.
    return String(s).replace(/<\/(p|li|div)>|<br\s*\/?>/gi, '\n').split(/\n+/).map(clean)
  }).map(s => s.replace(/^(?:step\s*)?\d+[.):]\s+/i, '')).filter(Boolean)
}

export function fromHtml(html: string, source: string): Imported | null {
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown
    const raw = m[1].replace(/^\s*(?:<!--|\/\*<!\[CDATA\[\*\/)|(?:-->|\/\*\]\]>\*\/)\s*$/g, '')
    try { data = JSON.parse(raw) } catch { try { data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')) } catch { continue } }
    const r = find(data)
    if (!r) continue
    const ings = list(r.recipeIngredient ?? r.ingredients).map(clean).filter(Boolean), how = steps(r.recipeInstructions)
    if (!ings.length) continue
    const text = [clean(r.suitableForDiet), ...list(r.suitableForDiet).map(clean), ...list(r.keywords).map(clean), ...list(r.recipeCategory).map(clean)].join(' ')
    const mins = minutes(r.totalTime) || minutes(r.prepTime) + minutes(r.cookTime) || 30
    return tidy({ title: clean(r.name), serves: +(list(r.recipeYield).map(clean).join(' ').match(/\d+/)?.[0] ?? 4), mins,
      tags: [...(/vegetarian|vegan|végétarien/i.test(text) ? ['Vegetarian'] : []), ...(mins <= 30 ? ['Quick'] : [])], ings, steps: how, source })
  }
  return null
}

/** Force anything imported into sensible limits before it reaches the app. */
export function tidy(r: Imported): Imported {
  const n = (x: number, lo: number, hi: number, or: number) => Number.isFinite(x) && x >= lo ? Math.min(Math.round(x), hi) : or
  const strs = (x: unknown, max: number) => list(x).map(clean).filter(Boolean).slice(0, max).map(s => s.slice(0, 1500))
  return { title: clean(r.title).replace(/\s+recipe$/i, '').slice(0, 200) || 'Untitled recipe', serves: n(r.serves, 1, 20, 4), mins: n(r.mins, 1, 5000, 30), tags: strs(r.tags, 8), ings: strs(r.ings, 80), steps: strs(r.steps, 60), source: clean(r.source).slice(0, 200),
    ...(Number.isInteger(r.page) && r.page! > 0 && r.page! < 2000 ? { page: r.page } : {}) }
}
export const pageText = (html: string) => clean(html.replace(/<(script|style|svg|nav|footer|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|li|h\d|div|tr)>/gi, ' ; '))
