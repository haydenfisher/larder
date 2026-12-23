import { useEffect, useRef, useState } from 'react'
import { aisleFor, findStock, isFood, listed, placeFor, PLACES, uid, type Stock } from './lib.ts'
import { Dictate } from './Dictate.tsx'
import { Frame, Pages, upload } from './Photo.tsx'
import { demo, readShelves, scannedBy, set, useStore } from './store.ts'
import { Check, Sheet } from './ui.tsx'

type Row = { id: string; name: string; place: string; on: boolean }
const tidy = (n: string) => n[0].toUpperCase() + n.slice(1)

/** Fill the kitchen quickly: photos of shelves or receipts, or a typed or dictated list, checked before saving. */
export function StockUp({ close }: { close: () => void }) {
  const { stock, foods } = useStore()
  const [text, setText] = useState(''), [pages, setPages] = useState<string[]>([]), [todo, setTodo] = useState<File[]>([])
  const [rows, setRows] = useState<Row[] | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), live = useRef(true), box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const review = (found: { name: string; place?: string }[]) => setRows(found.map(f => ({ id: uid(), name: tidy(f.name), place: f.place ?? placeFor(aisleFor(f.name, foods)), on: findStock(stock, f.name)?.level !== 'plenty' })))
  const typed = () => {
    const names = listed(text)
    if (names.length) review(names.map(name => ({ name })).filter(f => isFood(aisleFor(f.name, foods)))); else setErr('Type at least one food.')
  }
  const read = async () => {
    setBusy(true); setErr('')
    try { const found = await readShelves(pages.map(upload)); if (live.current) review(found) } catch (e) { if (live.current) setErr((e as Error).message) }
    if (live.current) setBusy(false)
  }
  const edit = (id: string, c: Partial<Row>) => setRows(rows!.map(r => r.id === id ? { ...r, ...c } : r))
  const picked = rows?.filter(r => r.on && r.name.trim()) ?? []
  const save = () => {
    let next: Stock[] = [...stock]
    for (const { name, place } of picked) {
      const old = findStock(next, name)
      next = old ? next.map(s => s === old ? { ...s, place, level: 'plenty' } : s) : [...next, { id: uid(), name: name.trim(), place, level: 'plenty', staple: false }]
    }
    set({ stock: next }, `${picked.length} ${picked.length === 1 ? 'food' : 'foods'} added to the kitchen`); close()
  }
  if (rows) return <Sheet title="Check the list" onClose={close}>
    <p>Untick anything wrong, and fix names by tapping them.</p>
    <ul className="rows review">{rows.map(r => <li key={r.id}><Check on={r.on} onChange={() => edit(r.id, { on: !r.on })} label={r.name} />
      <span><input aria-label="Name" value={r.name} onChange={e => edit(r.id, { name: e.target.value })} />{findStock(stock, r.name)?.level === 'plenty' && <small>Already in the kitchen</small>}</span>
      <select aria-label={`Where ${r.name} goes`} value={r.place} onChange={e => edit(r.id, { place: e.target.value })}>{PLACES.map(p => <option key={p}>{p}</option>)}</select></li>)}</ul>
    <button className="btn wide" disabled={!picked.length} onClick={save}>{picked.length ? `Add ${picked.length} to the kitchen` : 'Nothing ticked'}</button>
    <button className="btn quiet wide" onClick={() => { setRows(null); setPages([]) }}>Back</button>
  </Sheet>
  if (todo.length) return <Sheet title="Frame the food" onClose={close}><Frame key={pages.length + '-' + todo.length} file={todo[0]} hint="Turn it upright, then drag the corners around the shelf or receipt."
    use={p => { setPages([...pages, p]); setTodo(todo.slice(1)) }} skip={bad => { if (bad) setErr("That photo couldn't be opened."); setTodo(todo.slice(1)) }} /></Sheet>
  return <Sheet title="Stock the kitchen" onClose={close}>
    {demo ? <p className="demo">Photos work in the shared app. In this preview, type a list instead.</p> : <>
      <div><h3>From photos</h3><p>One shelf at a time, labels facing you, or a shop receipt.</p></div>
      <Pages pages={pages} set={setPages} busy={busy} add={f => { setErr(''); setTodo(f) }} />
      {pages.length > 0 && <button className="btn wide" disabled={busy} onClick={() => void read()}>{busy ? 'Reading, up to a minute…' : pages.length === 1 ? 'Read photo' : `Read ${pages.length} photos`}</button>}
      <p className="hint">Photos are sent to {scannedBy()} to be read, and the app does not keep them.</p></>}
    {!pages.length && <form onSubmit={e => { e.preventDefault(); typed() }}><div><h3>By voice or typing</h3><p>Say or type what you have, such as "rice, chopped tomatoes and eggs".</p></div>
      <Dictate text={text} set={setText} box={box} />
      <label className="field">Your list<textarea ref={box} rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Rice, chopped tomatoes, eggs" /></label><button className="btn quiet wide" disabled={!text.trim()}>Check the list</button></form>}
    {err && <p className="err" role="alert">{err}</p>}
  </Sheet>
}
