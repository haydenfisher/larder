// Turn AnyList recipes into a file that Two Spoons can restore. Pure; tested in convert.test.mjs.
const clean = s => String(s ?? '').replace(/\r/g, '').trim()
const heading = s => /^#/.test(s) || /^[^.\d]{2,40}:$/.test(s)

export function convert(r, n = 0) {
  const ings = (r.ingredients ?? []).map(i => {
    const raw = clean(i.rawIngredient), note = clean(i.note)
    const line = raw || [clean(i.quantity), clean(i.name)].filter(Boolean).join(' ')
    return (note && !line.includes(note) ? `${line}, ${note}` : line).replace(/\s+/g, ' ')
  }).filter(l => l && !heading(l))
  const steps = (r.preparationSteps ?? []).flatMap(s => clean(s).split(/\n+/)).map(s => s.replace(/^\s*(?:step\s*)?\d+[.):]\s+/i, '').trim()).filter(s => s && !heading(s))
  const url = clean(r.sourceUrl), mins = Math.round(((r.cookTime || 0) + (r.prepTime || 0)) / 60)
  const serves = +(/\d+/.exec(clean(r.servings))?.[0] ?? 0)
  const notes = [clean(r.note), clean(r.nutritionalInfo) && `Nutrition: ${clean(r.nutritionalInfo)}`].filter(Boolean).join('\n\n')
  return {
    id: 'al-' + clean(r.identifier).replace(/[^\w-]/g, '').slice(0, 37), title: clean(r.name) || 'Untitled recipe',
    serves: serves > 0 && serves <= 100 ? serves : 4, mins: mins > 0 ? mins : 30, tags: mins > 0 && mins <= 30 ? ['Quick'] : [],
    ings, steps: steps.length ? steps : [url ? `See the original recipe: ${url}` : 'No method was saved in AnyList.'],
    source: url || clean(r.sourceName), notes, fav: r.rating >= 5, art: n % 8,
  }
}
export const toFile = recipes => ({ app: 'two-spoons', saved: new Date().toISOString(), recipes: recipes.map(convert) })
