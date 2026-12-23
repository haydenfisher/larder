import { useState } from 'react'
import { addDays, addToList, findStock, fmt, fmtAll, fromIso, have, missing, parseIngredient, scale, today, uid, type Ingredient, type Recipe } from './lib.ts'
import { IMPORTS } from './data.ts'
import { addItems, set, useStore } from './store.ts'
import { Check, Dish, dishBg, go, Icon, Sheet, Stepper } from './ui.tsx'

const FILTERS = ['All', 'Ready to cook', 'Favourites', 'Quick', 'Vegetarian']
let draft: Recipe | null = null // an import waiting to be checked

export function Recipes() {
  const { recipes, stock } = useStore()
  const [q, setQ] = useState(''), [f, setF] = useState('All'), [adding, setAdding] = useState(false)
  const gap = (r: Recipe) => missing(r, stock).length
  let shown = recipes.filter(r => (r.title + ' ' + r.ings.join(' ')).toLowerCase().includes(q.trim().toLowerCase()))
  if (f === 'Favourites') shown = shown.filter(r => r.fav)
  else if (f === 'Quick') shown = shown.filter(r => r.mins <= 30)
  else if (f === 'Ready to cook') shown = shown.filter(r => gap(r) <= 2).sort((a, b) => gap(a) - gap(b))
  else if (f !== 'All') shown = shown.filter(r => r.tags.includes(f))
  return <>
    <header className="top">
      <div className="line"><h1>Recipes</h1><button className="yellow pill" onClick={() => setAdding(true)}><Icon n="plus" s={20} />Add recipe</button></div>
      <div className="add"><input id="find-recipe" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or ingredient" aria-label="Search recipes" /></div>
      <div className="chips">{FILTERS.map(x => <button key={x} aria-pressed={x === f} onClick={() => setF(x)}>{x}</button>)}</div>
    </header>
    <main>
      {!shown.length && <div className="empty"><h2>{recipes.length ? 'No recipes match' : 'No recipes yet'}</h2><p>{recipes.length ? 'Try another word or filter.' : 'Add one from a link, a cookbook page or by typing it in.'}</p></div>}
      <div className="cards">{shown.map(r => { const n = gap(r); return <a key={r.id} className="card" href={`#/recipe/${r.id}`}>
        <div className="pic" style={{ background: dishBg(r.art) }}><Dish art={r.art} />{r.fav && <span className="fav"><Icon n="heart" s={18} fill /></span>}</div>
        <h3>{r.title}</h3><p>{r.mins} min · {n ? `${n} to buy` : <b className="ok">Have everything</b>}</p>
      </a> })}</div>
    </main>
    {adding && <AddRecipe close={() => setAdding(false)} />}
  </>
}

function AddRecipe({ close }: { close: () => void }) {
  const [url, setUrl] = useState(''), [link, setLink] = useState(false)
  const open = (r: Recipe | null) => { draft = r; close(); go('edit/new') }
  return <Sheet title="Add a recipe" onClose={close}>
    {link ? <form onSubmit={e => { e.preventDefault(); let source = url; try { source = new URL(url).hostname.replace(/^www\./, '') } catch { /* keep as typed */ } open({ ...IMPORTS.link, source }) }}>
      <label className="field">Recipe link<input type="url" required autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" /></label>
      <p className="demo">In this preview any link loads the same example recipe. Reading real pages comes with the shared database.</p>
      <button className="btn wide">Get recipe</button>
    </form> : <>
      <div className="ways">
        <button onClick={() => setLink(true)}><Icon n="link" s={28} /><b>From a link</b><span>Paste a web address</span></button>
        <label><input type="file" accept="image/*" capture="environment" onChange={e => { if (e.target.files?.length) open(IMPORTS.scan) }} /><Icon n="camera" s={28} /><b>Scan a cookbook</b><span>Photograph the page</span></label>
        <button onClick={() => open(null)}><Icon n="pen" s={28} /><b>Type it in</b><span>Start from blank</span></button>
      </div>
      <p className="demo">In this preview a scan loads an example recipe. Your photo isn't read or sent anywhere.</p>
    </>}
  </Sheet>
}

export function EditRecipe({ id }: { id: string }) {
  const { recipes, plan } = useStore()
  const old = recipes.find(r => r.id === id), imported = !old && draft
  const [r, setR] = useState(() => {
    const b: Recipe = old ?? draft ?? { id: '', title: '', serves: 2, mins: 30, tags: [], ings: [], steps: [], source: '', notes: '', fav: false, art: Math.floor(Math.random() * 8) }
    return { ...b, i: b.ings.join('\n'), s: b.steps.join('\n\n'), t: b.tags.join(', ') }
  })
  const up = (c: Partial<typeof r>) => setR({ ...r, ...c })
  const save = () => {
    const { i, s, t, ...rest } = r
    const lines = (x: string) => x.split('\n').map(l => l.trim()).filter(Boolean)
    const n: Recipe = { ...rest, id: old?.id ?? uid(), title: r.title.trim(), ings: lines(i), steps: lines(s), tags: t.split(',').map(x => x.trim()).filter(Boolean) }
    draft = null
    set({ recipes: old ? recipes.map(x => x.id === n.id ? n : x) : [n, ...recipes] }, 'Recipe saved')
    location.replace(`#/recipe/${n.id}`)
  }
  return <div className="page">
    <nav className="bar"><button className="ico" aria-label="Back" onClick={() => { draft = null; history.length > 1 ? history.back() : go('recipes') }}><Icon n="back" /></button><h1>{old ? 'Edit recipe' : imported ? 'Check the recipe' : 'New recipe'}</h1></nav>
    <form className="form" onSubmit={e => { e.preventDefault(); save() }}>
      {imported && <p className="demo">Example import. Check the amounts, then save.</p>}
      <label className="field">Name<input required value={r.title} onChange={e => up({ title: e.target.value })} /></label>
      <div className="two">
        <label className="field">Servings<input type="number" min="1" max="20" required value={r.serves || ''} onChange={e => up({ serves: +e.target.value })} /></label>
        <label className="field">Minutes<input type="number" min="1" required value={r.mins || ''} onChange={e => up({ mins: +e.target.value })} /></label>
      </div>
      <label className="field">Ingredients, one per line<textarea rows={8} required value={r.i} onChange={e => up({ i: e.target.value })} placeholder={'200 g pasta\n1 tin tomatoes'} /></label>
      <label className="field">Method, one step per line<textarea rows={11} required value={r.s} onChange={e => up({ s: e.target.value })} placeholder="Boil the pasta for 10 minutes." /></label>
      <p className="hint">Times such as "10 minutes" become timers in cooking mode.</p>
      <label className="field">Tags<input value={r.t} onChange={e => up({ t: e.target.value })} placeholder="Vegetarian, Quick" /></label>
      <label className="field">Source<input value={r.source} onChange={e => up({ source: e.target.value })} placeholder="Book and page, or website" /></label>
      <label className="field">Our notes<textarea rows={3} value={r.notes} onChange={e => up({ notes: e.target.value })} /></label>
      <button className="btn wide">Save recipe</button>
      {old && <button type="button" className="btn quiet danger wide" onClick={() => { set({ recipes: recipes.filter(x => x.id !== id), plan: plan.filter(m => m.recipeId !== id) }, 'Recipe deleted'); location.replace('#/recipes') }}>Delete recipe</button>}
    </form>
  </div>
}

export function RecipePage({ id, servings }: { id: string; servings?: number }) {
  const { recipes, stock, plan } = useStore()
  const r = recipes.find(x => x.id === id)
  const [n, setN] = useState(servings || r?.serves || 2), [buy, setBuy] = useState(false), [day, setDay] = useState(false)
  if (!r) return <div className="empty"><h2>That recipe is gone</h2><a className="btn" href="#/recipes">All recipes</a></div>
  const ings = r.ings.map(parseIngredient).map(i => scale(i, n / r.serves))
  return <div className="page recipe">
    <div className="hero" style={{ background: dishBg(r.art) }}>
      <button className="ico solid" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('recipes')}><Icon n="back" /></button>
      <span><button className="ico solid" aria-label="Favourite" aria-pressed={r.fav} onClick={() => set({ recipes: recipes.map(x => x.id === id ? { ...x, fav: !x.fav } : x) })}><Icon n="heart" fill={r.fav} /></button>
        <a className="ico solid" aria-label="Edit recipe" href={`#/edit/${id}`}><Icon n="pen" /></a></span>
      <Dish art={r.art} />
    </div>
    <div className="body">
      <h1>{r.title}</h1>
      <p className="meta"><Icon n="clock" s={18} />{r.mins} min{r.tags.map(t => <span key={t}>{t}</span>)}</p>
      <div className="acts"><a className="btn" href={`#/cook/${id}/${n}`}>Start cooking</a><button className="btn quiet" onClick={() => setDay(true)}>Plan it</button></div>
      <div className="split">
        <section><div className="line"><h2>Ingredients</h2><Stepper value={n} set={setN} label="Servings" /></div>
          <ul className="ings">{ings.map((i, k) => { const s = findStock(stock, i.name); return <li key={k}><b>{fmt(i)}</b><span>{i.name}{i.note && <small>, {i.note}</small>}</span>{have(stock, i.name) ? <em className={s?.level === 'low' ? 'low' : 'ok'}>{s?.level === 'low' ? 'Low' : 'Have it'}</em> : <em>Buy</em>}</li> })}</ul>
          <button className="btn quiet wide" onClick={() => setBuy(true)}>Add to shopping list</button></section>
        <section><h2>Method</h2><ol className="steps">{r.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
          {r.notes && <div className="note"><h3>Our notes</h3><p>{r.notes}</p></div>}
          <p className="hint">{[r.source, r.cooked && `Last cooked ${fromIso(r.cooked).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`].filter(Boolean).join('. ')}</p></section>
      </div>
    </div>
    {buy && <BuySheet ings={ings} close={() => setBuy(false)} />}
    {day && <Sheet title="Which day?" onClose={() => setDay(false)}><div className="days">{Array.from({ length: 10 }, (_, k) => addDays(today(), k)).map(d => {
      const on = plan.filter(m => m.date === d)
      return <button key={d} onClick={() => { set({ plan: [...plan, { id: uid(), date: d, recipeId: id, servings: n }] }, `Planned for ${fromIso(d).toLocaleDateString('en-GB', { weekday: 'long' })}`); setDay(false) }}>
        <b>{d === today() ? 'Today' : fromIso(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric' })}</b><span>{on.map(m => m.text ?? recipes.find(x => x.id === m.recipeId)?.title).join(', ') || 'Free'}</span></button>
    })}</div></Sheet>}
  </div>
}

/** Review what a recipe or a week needs before it goes on the list. */
export function BuySheet({ ings, close }: { ings: Ingredient[]; close: () => void }) {
  const { stock } = useStore()
  const all = addToList([], ings.filter(i => i.name && i.name.toLowerCase() !== 'water').map(i => ({ name: i.name, amounts: [{ qty: i.qty, unit: i.unit }] })))
  const [on, setOn] = useState(() => new Set(all.filter(i => findStock(stock, i.name)?.level !== 'plenty').map(i => i.name)))
  const flip = (n: string) => { const s = new Set(on); s.has(n) ? s.delete(n) : s.add(n); setOn(s) }
  const group = (title: string, items: typeof all) => items.length > 0 && <><h3>{title}</h3><ul className="rows">{items.map(i => <li key={i.name}><Check on={on.has(i.name)} onChange={() => flip(i.name)}><span>{i.name}</span></Check><span className="amt">{fmtAll(i.amounts)}</span></li>)}</ul></>
  const got = (n: string) => findStock(stock, n)?.level === 'plenty'
  return <Sheet title="Add to shopping list" onClose={close}>
    <div className="buy">{group('To buy', all.filter(i => !got(i.name)))}{group('Already in the kitchen', all.filter(i => got(i.name)))}</div>
    <button className="btn wide" disabled={!on.size} onClick={() => { addItems(all.filter(i => on.has(i.name))); close() }}>{on.size ? `Add ${on.size} ${on.size === 1 ? 'item' : 'items'}` : 'Nothing selected'}</button>
  </Sheet>
}
