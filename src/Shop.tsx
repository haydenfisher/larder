import { useState } from 'react'
import { AISLES, aisleFor, fmtAll, parseIngredient, type ListItem } from './lib.ts'
import { addItems, putAway, set, useStore } from './store.ts'
import { Check, Icon, Sheet } from './ui.tsx'

export function Shop() {
  const { list, stock } = useStore()
  const [text, setText] = useState(''), [edit, setEdit] = useState<ListItem | null>(null)
  const todo = list.filter(i => !i.done), done = list.filter(i => i.done)
  const toggle = (id: string) => set({ list: list.map(i => i.id === id ? { ...i, done: !i.done } : i) })
  const add = (t: string) => {
    const i = parseIngredient(t); if (!i.name) return
    addItems([{ name: i.name, amounts: [{ qty: i.qty, unit: i.unit }] }], true); setText('')
  }
  const typed = parseIngredient(text).name.toLowerCase()
  const known = [...new Set(stock.map(s => s.name))].filter(n => typed.length > 1 && n.toLowerCase().includes(typed) && n.toLowerCase() !== typed).slice(0, 4)
  const row = (i: ListItem) => <li key={i.id}>
    <Check on={i.done} onChange={() => toggle(i.id)}><span>{i.name}</span></Check>
    <button className="amt" onClick={() => setEdit(i)} aria-label={`Edit ${i.name}`}>{fmtAll(i.amounts) || <Icon n="more" s={20} />}</button>
  </li>
  return <>
    <header className="top">
      <h1>Shopping</h1>
      <p>{todo.length ? `${todo.length} to get` : 'Nothing left to get'}{done.length > 0 && `, ${done.length} in the basket`}</p>
      <form className="add" onSubmit={e => { e.preventDefault(); add(text) }}>
        <input id="add-item" value={text} onChange={e => setText(e.target.value)} placeholder="Add an item, e.g. 6 eggs" aria-label="Add an item" autoComplete="off" enterKeyHint="done" />
        <button className="yellow" aria-label="Add"><Icon n="plus" /></button>
      </form>
      {known.length > 0 && <div className="chips">{known.map(k => <button key={k} onClick={() => add(k)}>{k}</button>)}</div>}
    </header>
    <main>
      {!list.length && <div className="empty"><h2>The list is empty</h2><p>Type an item above, or add ingredients from a recipe or your week's meals.</p><a className="btn" href="#/plan">Open the meal plan</a></div>}
      <div className="cols">{AISLES.map(a => { const it = todo.filter(i => i.aisle === a); return it.length > 0 && <section key={a}><h2>{a}</h2><ul className="rows">{it.map(row)}</ul></section> })}</div>
      {done.length > 0 && <section className="basket"><h2>In the basket</h2><ul className="rows">{done.map(row)}</ul>
        <button className="btn wide" onClick={putAway}>Put away in the kitchen</button></section>}
    </main>
    {edit && <EditItem item={edit} close={() => setEdit(null)} />}
  </>
}

function EditItem({ item, close }: { item: ListItem; close: () => void }) {
  const { list } = useStore()
  const [name, setName] = useState(item.name), [amt, setAmt] = useState(fmtAll(item.amounts)), [aisle, setAisle] = useState(item.aisle)
  const save = () => {
    const amounts = amt.split('+').map(s => s.trim()).filter(Boolean).map(s => { const p = parseIngredient(s + ' x'); return { qty: p.qty, unit: p.unit } }).filter(a => a.qty !== null)
    set({ list: list.map(i => i.id === item.id ? { ...i, name: name.trim() || item.name, amounts, aisle: aisle === item.aisle && name !== item.name ? aisleFor(name) : aisle } : i) }); close()
  }
  return <Sheet title="Edit item" onClose={close}><form onSubmit={e => { e.preventDefault(); save() }}>
    <label className="field">Item<input value={name} onChange={e => setName(e.target.value)} /></label>
    <label className="field">Amount<input value={amt} onChange={e => setAmt(e.target.value)} placeholder="e.g. 2 or 400 g" /></label>
    <label className="field">Aisle<select value={aisle} onChange={e => setAisle(e.target.value)}>{AISLES.map(a => <option key={a}>{a}</option>)}</select></label>
    <div className="acts"><button className="btn">Save</button><button type="button" className="btn quiet danger" onClick={() => { set({ list: list.filter(i => i.id !== item.id) }, `${item.name} removed`); close() }}>Remove</button></div>
  </form></Sheet>
}
