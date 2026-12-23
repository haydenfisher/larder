import { useState } from 'react'
import { addDays, fromIso, monday, parseIngredient, scale, today, uid, type Meal } from './lib.ts'
import { pickFor, suggestWeek, whereIn, type Suggestion as Idea } from './meals.ts'
import { set, useStore } from './store.ts'
import { BuySheet } from './Recipes.tsx'
import { Check, Dish, dishBg, go, Icon, Sheet, Stepper } from './ui.tsx'

const f = (d: string, o: Intl.DateTimeFormatOptions) => fromIso(d).toLocaleDateString('en-GB', o)
export function Plan() {
  const { plan, recipes } = useStore()
  const [wk, setWk] = useState(monday(today())), [add, setAdd] = useState(''), [edit, setEdit] = useState(''), [buy, setBuy] = useState(false), [ideas, setIdeas] = useState(false)
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i))
  const rec = (m: Meal) => recipes.find(r => r.id === m.recipeId)
  // Shop only for what is still to come.
  const ahead = plan.filter(m => days.includes(m.date) && m.date >= today() && rec(m))
  const free = days.filter(d => d >= today() && !plan.some(m => m.date === d))
  const cur = plan.find(m => m.id === edit)
  const upd = (c: Partial<Meal>) => set({ plan: plan.map(m => m.id === edit ? { ...m, ...c } : m) })
  return <>
    <header className="top">
      <h1>Meal plan</h1>
      <div className="week"><button className="ico" aria-label="Previous week" onClick={() => setWk(addDays(wk, -7))}><Icon n="back" /></button>
        <b>{wk === monday(today()) ? 'This week' : wk === addDays(monday(today()), 7) ? 'Next week' : `${f(wk, { day: 'numeric', month: 'short' })} to ${f(days[6], { day: 'numeric', month: 'short' })}`}</b>
        <button className="ico" aria-label="Next week" onClick={() => setWk(addDays(wk, 7))}><Icon n="next" /></button></div>
      <button className="yellow pill wide" disabled={!ahead.length} onClick={() => setBuy(true)}>{ahead.length ? `Shop for ${ahead.length} ${ahead.length === 1 ? 'meal' : 'meals'}` : 'No recipes left to shop for'}</button>
      {free.length > 0 && recipes.length > 0 && <button className="pill soft wide" onClick={() => setIdeas(true)}>Suggest our week</button>}
    </header>
    <main><ol className="plan">{days.map(d => <li key={d} className={d === today() ? 'now' : d < today() ? 'past' : ''}>
      <div className="date"><b>{f(d, { weekday: 'short' })}</b><span>{f(d, { day: 'numeric' })}</span></div>
      <div className="meals">{plan.filter(m => m.date === d).map(m => { const r = rec(m); return <button key={m.id} className="meal" onClick={() => setEdit(m.id)}>
        {r ? <i style={{ background: dishBg(r) }}><Dish of={r} /></i> : <i className="txt"><Icon n="pen" s={20} /></i>}
        <span><b>{r?.title ?? m.text}</b>{r && <small>{r.mins > 0 && `${r.mins} min, `}{m.servings} {m.servings === 1 ? 'serving' : 'servings'}{whereIn(r) && <><br />{whereIn(r)}</>}</small>}</span></button> })}
        <button className="addmeal" onClick={() => setAdd(d)}><Icon n="plus" s={18} />Add{plan.some(m => m.date === d) ? '' : ' a meal'}</button></div>
    </li>)}</ol></main>
    {add && <AddMeal date={add} close={() => setAdd('')} />}
    {cur && <Sheet title={rec(cur)?.title ?? cur.text ?? 'Meal'} onClose={() => setEdit('')}>
      {rec(cur) && <Stepper value={cur.servings} set={n => upd({ servings: n })} label="Servings" />}
      <label className="field">Day<select value={cur.date} onChange={e => upd({ date: e.target.value })}>{[...new Set([...days, ...Array.from({ length: 14 }, (_, i) => addDays(monday(today()), i)), cur.date])].sort().map(d => <option key={d} value={d}>{f(d, { weekday: 'long', day: 'numeric', month: 'short' })}</option>)}</select></label>
      <div className="acts">{rec(cur) && <button className="btn" onClick={() => go(`recipe/${cur.recipeId}/${cur.servings}`)}>Open recipe</button>}
        <button className="btn quiet danger" onClick={() => { set({ plan: plan.filter(m => m.id !== edit) }, 'Removed from the plan'); setEdit('') }}>Remove</button></div>
    </Sheet>}
    {ideas && <Suggest days={days} close={() => setIdeas(false)} />}
    {buy && <BuySheet close={() => setBuy(false)} ings={ahead.flatMap(m => rec(m)!.ings.map(parseIngredient).map(i => scale(i, m.servings / rec(m)!.serves)))} />}
  </>
}

function AddMeal({ date, close }: { date: string; close: () => void }) {
  const { recipes, plan } = useStore()
  const [q, setQ] = useState('')
  const put = (m: Partial<Meal>) => { set({ plan: [...plan, { id: uid(), date, servings: 2, ...m }] }); close() }
  const hits = recipes.filter(r => (r.title + r.ings.join() + whereIn(r)).toLowerCase().includes(q.trim().toLowerCase()))
  return <Sheet title={f(date, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={close}>
    <label className="field">Search recipes, or type anything<input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Dinner at Mum's" /></label>
    {q.trim() && <button className="btn quiet wide" onClick={() => put({ text: q.trim() })}>Add "{q.trim()}" as a note</button>}
    <div className="found">{hits.map(r => <button key={r.id} className="meal" onClick={() => put({ recipeId: r.id, servings: r.serves })}><i style={{ background: dishBg(r) }}><Dish of={r} /></i><span><b>{r.title}</b><small>{[r.mins > 0 && `${r.mins} min`, whereIn(r)].filter(Boolean).join(', ')}</small></span></button>)}</div>
  </Sheet>
}

/** Meals for the empty days, to accept, swap or leave out. */
function Suggest({ days, close }: { days: string[]; close: () => void }) {
  const { recipes, stock, plan } = useStore(), kitchen = { recipes, stock, plan }
  const [picks, setPicks] = useState(() => suggestWeek(days, today(), kitchen)), [off, setOff] = useState(new Set<string>()), [seen, setSeen] = useState<Record<string, string[]>>({})
  const swap = (p: Idea) => {
    const others = picks.filter(x => x !== p), past = [...seen[p.date] ?? [], ...(p.recipe ? [p.recipe.id] : [])]
    let next = pickFor(p.date, kitchen, others, new Set(past)), kept = past
    if (!next) { kept = p.recipe ? [p.recipe.id] : []; next = pickFor(p.date, kitchen, others, new Set(kept)) } // been through them all, so start again
    if (!next) return
    setSeen({ ...seen, [p.date]: kept }); setPicks(picks.map(x => x === p ? next : x))
  }
  const spare = recipes.length > picks.filter(p => p.recipe).length
  const on = picks.filter(p => !off.has(p.date))
  const flip = (d: string) => { const s = new Set(off); s.has(d) ? s.delete(d) : s.add(d); setOff(s) }
  const save = () => { set({ plan: [...plan, ...on.map(p => ({ id: uid(), date: p.date, recipeId: p.recipe?.id, text: p.text, servings: p.recipe?.serves ?? 2 }))] }, `${on.length} ${on.length === 1 ? 'meal' : 'meals'} planned`); close() }
  return <Sheet title="Suggest our week" onClose={close}>
    {picks.length ? <><p>Only the empty days. Untick any you don't want.</p>
      <ul className="rows suggest">{picks.map(p => <li key={p.date}><Check on={!off.has(p.date)} onChange={() => flip(p.date)}><span><small>{f(p.date, { weekday: 'long', day: 'numeric' })}</small><b>{p.recipe?.title ?? p.text}</b><small>{p.why}</small></span></Check>
        {spare && <button className="btn quiet" aria-label={`Swap ${f(p.date, { weekday: 'long' })}`} onClick={() => swap(p)}>Swap</button>}</li>)}</ul>
      <button className="btn wide" disabled={!on.length} onClick={save}>{on.length ? `Add ${on.length} to the plan` : 'Nothing ticked'}</button></>
      : <p>None of your recipes look like a main meal yet. Add a few more and try again.</p>}
  </Sheet>
}
