import { useState } from 'react'
import { AISLES, aisleFor, aisleOf, fmtAll, foodId, key, parseIngredient, upsertFood, type Food, type ListItem } from './lib.ts'
import { addItems, putAway, set, useStore } from './store.ts'
import { Check, Icon, Sheet } from './ui.tsx'

export function Shop() {
  const { list, stock, foods } = useStore()
  const [weekly, setWeekly] = useState(false), [text, setText] = useState(''), [edit, setEdit] = useState<ListItem | null>(null)
  const todo = list.filter(i => !i.done), done = list.filter(i => i.done)
  const toggle = (id: string) => set({ list: list.map(i => i.id === id ? { ...i, done: !i.done } : i) })
  const add = (t: string) => {
    const i = parseIngredient(t); if (!i.name) return
    addItems([{ name: i.name, amounts: [{ qty: i.qty, unit: i.unit }] }], true); setText('')
  }
  const typed = parseIngredient(text).name.toLowerCase()
  const known = [...new Set([...foods, ...stock.filter(s => !s.portions)].map(s => s.name))].filter(n => typed.length > 1 && n.toLowerCase().includes(typed) && n.toLowerCase() !== typed).slice(0, 4)
  const row = (i: ListItem) => <li key={i.id}>
    <Check on={i.done} onChange={() => toggle(i.id)}><span>{i.name}</span></Check>
    <button className="amt" onClick={() => setEdit(i)} aria-label={`Edit ${i.name}`}>{fmtAll(i.amounts) || <Icon n="more" s={20} />}</button>
  </li>
  return <>
    <header className="top">
      <div className="line"><h1>Shopping</h1><button className="pill soft" onClick={() => setWeekly(true)}><Icon n="cal" s={20} />Weekly items</button></div>
      <p>{todo.length ? `${todo.length} to get` : 'Nothing left to get'}{done.length > 0 && `, ${done.length} in the basket`}</p>
      <form className="add" onSubmit={e => { e.preventDefault(); add(text) }}>
        <input id="add-item" value={text} onChange={e => setText(e.target.value)} placeholder="Add an item, e.g. 6 eggs" aria-label="Add an item" autoComplete="off" enterKeyHint="done" />
        <button className="yellow" aria-label="Add"><Icon n="plus" /></button>
      </form>
      {known.length > 0 && <div className="chips">{known.map(k => <button key={k} onClick={() => add(k)}>{k}</button>)}</div>}
    </header>
    <main>
      {!list.length && <div className="empty"><h2>The list is empty</h2><p>Type an item above, or add ingredients from a recipe or your week's meals.</p><div className="acts"><button className="btn" onClick={() => setWeekly(true)}>Add weekly items</button><a className="btn quiet" href="#/plan">Open the meal plan</a></div></div>}
      <div className="cols">{AISLES.map(a => { const it = todo.filter(i => aisleOf(i, foods) === a); return it.length > 0 && <section key={a}><h2>{a}</h2><ul className="rows">{it.map(row)}</ul></section> })}</div>
      {done.length > 0 && <section className="basket"><h2>In the basket</h2><ul className="rows">{done.map(row)}</ul>
        <button className="btn wide" onClick={putAway}>Put away in the kitchen</button></section>}
    </main>
    {weekly && <Weekly close={() => setWeekly(false)} />}
    {edit && <EditItem item={edit} close={() => setEdit(null)} />}
  </>
}

function EditItem({ item, close }: { item: ListItem; close: () => void }) {
  const { list, foods } = useStore(), was = aisleOf(item, foods), food = foods.find(f => f.id === foodId(item.name))
  const [name, setName] = useState(item.name), [amt, setAmt] = useState(fmtAll(item.amounts)), [aisle, setAisle] = useState(was), [every, setEvery] = useState(!!food?.weekly)
  const save = () => {
    const amounts = amt.split('+').map(s => s.trim()).filter(Boolean).map(s => { const p = parseIngredient(s + ' x'); return { qty: p.qty, unit: p.unit } }).filter(a => a.qty !== null)
    const title = name.trim() || item.name, chosen = aisle !== was
    let known = foods
    if (chosen) known = upsertFood(known, title, { aisle })
    if (every !== !!food?.weekly || (every && title !== item.name)) known = upsertFood(known, title, { weekly: every ? amounts : null })
    set({ foods: known, list: list.map(i => i.id === item.id ? { ...i, name: title, amounts, aisle: chosen ? aisle : title === item.name ? was : aisleFor(title, foods) } : i) }, chosen ? `${title} will go in ${aisle} from now on` : undefined); close()
  }
  return <Sheet title="Edit item" onClose={close}><form onSubmit={e => { e.preventDefault(); save() }}>
    <label className="field">Item<input value={name} onChange={e => setName(e.target.value)} /></label>
    <label className="field">Amount<input value={amt} onChange={e => setAmt(e.target.value)} placeholder="e.g. 2 or 400 g" /></label>
    <label className="field">Aisle<select value={aisle} onChange={e => setAisle(e.target.value)}>{AISLES.map(a => <option key={a}>{a}</option>)}</select></label>
    <label className="switch"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} /><span><b>Weekly item</b><small>Offered each week with your other regulars</small></span></label>
    <div className="acts"><button className="btn">Save</button><button type="button" className="btn quiet danger" onClick={() => { set({ list: list.filter(i => i.id !== item.id) }, `${item.name} removed`); close() }}>Remove</button></div>
  </form></Sheet>
}

/** The regular shop: tick what is needed this week and add it in one go. */
function Weekly({ close }: { close: () => void }) {
  const { foods, list, stock } = useStore()
  const regular = foods.filter(f => f.weekly).sort((a, b) => AISLES.indexOf(aisleFor(a.name, foods)) - AISLES.indexOf(aisleFor(b.name, foods)) || a.name.localeCompare(b.name))
  const often = foods.filter(f => !f.weekly && f.weekly !== null && (f.bought ?? 0) >= 3).sort((a, b) => b.bought! - a.bought!).slice(0, 6)
  const listed = (f: Food) => list.some(i => !i.done && key(i.name) === key(f.name))
  const [off, setOff] = useState<Set<string>>(new Set()), [text, setText] = useState(''), [editing, setEditing] = useState(false)
  const pick = regular.filter(f => !listed(f) && !off.has(f.id))
  const flip = (id: string) => { const s = new Set(off); s.has(id) ? s.delete(id) : s.add(id); setOff(s) }
  const save = (name: string, weekly: Food['weekly']) => set({ foods: upsertFood(foods, name, { weekly }) })
  const add = () => { const i = parseIngredient(text); if (!i.name) return; save(i.name[0].toUpperCase() + i.name.slice(1), i.qty === null ? [] : [{ qty: i.qty, unit: i.unit }]); setText('') }
  return <Sheet title="Weekly items" onClose={close}>
    <form className="sub" onSubmit={e => { e.preventDefault(); add() }}><input id="add-weekly" aria-label="Add a weekly item" placeholder="Add a regular, e.g. 2 l milk" value={text} onChange={e => setText(e.target.value)} autoComplete="off" /><button className="btn quiet">Add</button></form>
    {!regular.length && <p>Add the things you buy most weeks. Then one tap puts them all on the list.</p>}
    {regular.length > 0 && <ul className="rows weekly">{regular.map(f => <li key={f.id}>
      {listed(f) ? <span className="check"><span>{f.name}<br /><small>Already on the list</small></span></span>
        : <Check on={!off.has(f.id)} onChange={() => flip(f.id)}><span>{f.name}{stock.some(s => key(s.name) === key(f.name) && s.level === 'plenty') && <><br /><small>Plenty in the kitchen</small></>}</span></Check>}
      {editing ? <button className="ico" aria-label={`Remove ${f.name} from weekly items`} onClick={() => save(f.name, null)}><Icon n="x" s={20} /></button> : <span className="amt">{fmtAll(f.weekly ?? [])}</span>}</li>)}</ul>}
    {often.length > 0 && <div><p className="foodnote">You buy these often. Make them weekly?</p><div className="chips often">{often.map(f => <button key={f.id} onClick={() => save(f.name, [])}>{f.name}</button>)}</div></div>}
    {regular.length > 0 && <div className="acts"><button className="btn" disabled={!pick.length} onClick={() => { addItems(pick.map(f => ({ name: f.name, amounts: f.weekly ?? [] }))); close() }}>{pick.length ? `Add ${pick.length} to the list` : 'Nothing to add'}</button>
      <button className="btn quiet" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button></div>}
  </Sheet>
}
