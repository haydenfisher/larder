import { useState } from 'react'
import { addDays, fromIso, monday, parseIngredient, scale, today, uid, type Meal } from './lib.ts'
import { set, useStore } from './store.ts'
import { BuySheet } from './Recipes.tsx'
import { Dish, dishBg, go, Icon, Sheet, Stepper } from './ui.tsx'

const f = (d: string, o: Intl.DateTimeFormatOptions) => fromIso(d).toLocaleDateString('en-GB', o)
export function Plan() {
  const { plan, recipes } = useStore()
  const [wk, setWk] = useState(monday(today())), [add, setAdd] = useState(''), [edit, setEdit] = useState(''), [buy, setBuy] = useState(false)
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i))
  const rec = (m: Meal) => recipes.find(r => r.id === m.recipeId)
  // Shop only for what is still to come.
  const ahead = plan.filter(m => days.includes(m.date) && m.date >= today() && rec(m))
  const cur = plan.find(m => m.id === edit)
  const upd = (c: Partial<Meal>) => set({ plan: plan.map(m => m.id === edit ? { ...m, ...c } : m) })
  return <>
    <header className="top">
      <h1>Meal plan</h1>
      <div className="week"><button className="ico" aria-label="Previous week" onClick={() => setWk(addDays(wk, -7))}><Icon n="back" /></button>
        <b>{wk === monday(today()) ? 'This week' : wk === addDays(monday(today()), 7) ? 'Next week' : `${f(wk, { day: 'numeric', month: 'short' })} to ${f(days[6], { day: 'numeric', month: 'short' })}`}</b>
        <button className="ico" aria-label="Next week" onClick={() => setWk(addDays(wk, 7))}><Icon n="next" /></button></div>
      <button className="yellow pill wide" disabled={!ahead.length} onClick={() => setBuy(true)}>{ahead.length ? `Shop for ${ahead.length} ${ahead.length === 1 ? 'meal' : 'meals'}` : 'No recipes left to shop for'}</button>
    </header>
    <main><ol className="plan">{days.map(d => <li key={d} className={d === today() ? 'now' : d < today() ? 'past' : ''}>
      <div className="date"><b>{f(d, { weekday: 'short' })}</b><span>{f(d, { day: 'numeric' })}</span></div>
      <div className="meals">{plan.filter(m => m.date === d).map(m => { const r = rec(m); return <button key={m.id} className="meal" onClick={() => setEdit(m.id)}>
        {r ? <i style={{ background: dishBg(r.art) }}><Dish art={r.art} /></i> : <i className="txt"><Icon n="pen" s={20} /></i>}
        <span><b>{r?.title ?? m.text}</b>{r && <small>{r.mins} min, {m.servings} servings</small>}</span></button> })}
        <button className="addmeal" onClick={() => setAdd(d)}><Icon n="plus" s={18} />Add{plan.some(m => m.date === d) ? '' : ' a meal'}</button></div>
    </li>)}</ol></main>
    {add && <AddMeal date={add} close={() => setAdd('')} />}
    {cur && <Sheet title={rec(cur)?.title ?? cur.text ?? 'Meal'} onClose={() => setEdit('')}>
      {rec(cur) && <Stepper value={cur.servings} set={n => upd({ servings: n })} label="Servings" />}
      <label className="field">Day<select value={cur.date} onChange={e => upd({ date: e.target.value })}>{[...new Set([...days, ...Array.from({ length: 14 }, (_, i) => addDays(monday(today()), i)), cur.date])].sort().map(d => <option key={d} value={d}>{f(d, { weekday: 'long', day: 'numeric', month: 'short' })}</option>)}</select></label>
      <div className="acts">{rec(cur) && <button className="btn" onClick={() => go(`recipe/${cur.recipeId}/${cur.servings}`)}>Open recipe</button>}
        <button className="btn quiet danger" onClick={() => { set({ plan: plan.filter(m => m.id !== edit) }, 'Removed from the plan'); setEdit('') }}>Remove</button></div>
    </Sheet>}
    {buy && <BuySheet close={() => setBuy(false)} ings={ahead.flatMap(m => rec(m)!.ings.map(parseIngredient).map(i => scale(i, m.servings / rec(m)!.serves)))} />}
  </>
}

function AddMeal({ date, close }: { date: string; close: () => void }) {
  const { recipes, plan } = useStore()
  const [q, setQ] = useState('')
  const put = (m: Partial<Meal>) => { set({ plan: [...plan, { id: uid(), date, servings: 2, ...m }] }); close() }
  const hits = recipes.filter(r => (r.title + r.ings.join()).toLowerCase().includes(q.trim().toLowerCase()))
  return <Sheet title={f(date, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={close}>
    <label className="field">Search recipes, or type anything<input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Dinner at Mum's" /></label>
    {q.trim() && <button className="btn quiet wide" onClick={() => put({ text: q.trim() })}>Add "{q.trim()}" as a note</button>}
    <div className="found">{hits.map(r => <button key={r.id} className="meal" onClick={() => put({ recipeId: r.id, servings: r.serves })}><i style={{ background: dishBg(r.art) }}><Dish art={r.art} /></i><span><b>{r.title}</b><small>{r.mins} min</small></span></button>)}</div>
  </Sheet>
}
