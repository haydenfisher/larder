import { useState } from 'react'
import { aisleFor, today, daysUntil, key, missing, parseIngredient, placeFor, PLACES, uid, type Level, type Stock } from './lib.ts'
import { keepUntil } from './meals.ts'
import { addItems, addSamples, backupFile, demo, isOwner, logout, reset, restore, say, set, setLevels, unsent, useNet, useStore } from './store.ts'
import { StockUp } from './StockUp.tsx'
import { Icon, Pick, Sheet } from './ui.tsx'

export const LEVELS: [Level, string][] = [['plenty', 'Plenty'], ['low', 'Low'], ['out', 'Out']]
const when = (d: string) => { const n = daysUntil(d); return n < 0 ? 'Past its date' : n === 0 ? 'Use today' : n === 1 ? 'Use by tomorrow' : `${n} days left` }

export function Kitchen() {
  const { stock, recipes } = useStore(), net = useNet()
  const [place, setPlace] = useState('All'), [edit, setEdit] = useState<Stock | null>(null), [menu, setMenu] = useState(false), [lots, setLots] = useState(false)
  const soon = stock.filter(s => s.useBy && s.level !== 'out' && daysUntil(s.useBy) <= 3).sort((a, b) => a.useBy!.localeCompare(b.useBy!))
  const ideas = recipes.map(r => ({ r, uses: soon.filter(s => r.ings.some(i => key(parseIngredient(i).name) === key(s.name))), n: missing(r, stock).length })).filter(x => x.uses.length).sort((a, b) => b.uses.length - a.uses.length || a.n - b.n).slice(0, 3)
  const eat = (s: Stock) => set({ stock: s.portions! > 1 ? stock.map(x => x.id === s.id ? { ...x, portions: s.portions! - 1 } : x) : stock.filter(x => x.id !== s.id) }, s.portions! > 1 ? `${s.portions! - 1} left` : 'All eaten')
  const blank = (): Stock => ({ id: '', name: '', place: place === 'All' ? 'Fridge' : place, level: 'plenty', staple: false })
  return <>
    <header className="top">
      <div className="line"><h1>Kitchen</h1><span className="line"><button className="yellow pill" onClick={() => setEdit(blank())}><Icon n="plus" s={20} />Add food</button><button className="ico" aria-label="More options" onClick={() => setMenu(true)}><Icon n="more" /></button></span></div>
      <div className="two quick"><button className="btn quiet" onClick={() => setLots(true)}>Photos or dictate</button><a className="btn quiet" href="#/make">What can we make?</a></div>
      <div className="chips">{['All', ...PLACES].map(p => <button key={p} aria-pressed={p === place} onClick={() => setPlace(p)}>{p}</button>)}</div>
    </header>
    <main>
      {soon.length > 0 && place === 'All' && <section className="soon"><h2>Use these soon</h2>
        <ul>{soon.map(s => <li key={s.id}><button onClick={() => setEdit(s)}><b>{s.name}</b><span>{when(s.useBy!)}</span></button></li>)}</ul>
        {ideas.map(({ r, uses, n }) => <a key={r.id} href={`#/recipe/${r.id}`}><span><b>{r.title}</b> uses {uses.map(u => u.name.toLowerCase()).join(' and ')}</span><small>{n ? `${n} to buy` : 'Have everything'}</small></a>)}
      </section>}
      {!stock.length && <div className="empty"><h2>Nothing here yet</h2><p>Photograph your shelves to fill this quickly. Shopping you put away lands here too.</p></div>}
      <div className="cols">{PLACES.filter(p => place === 'All' || p === place).map(p => { const it = stock.filter(s => s.place === p).sort((a, b) => a.name.localeCompare(b.name)); return it.length > 0 && <section key={p}><h2>{p}</h2><ul className="rows stock">{it.map(s => <li key={s.id}>
        <button className="name" onClick={() => setEdit(s)}><b>{s.name}</b>{(s.useBy || s.staple || s.portions) && <small>{[s.portions && `${s.portions} ${s.portions === 1 ? 'portion' : 'portions'}`, s.useBy && when(s.useBy), s.staple && 'Staple'].filter(Boolean).join(', ')}</small>}</button>
        {s.portions ? <button className="btn quiet eat" aria-label={`Eat one portion of ${s.name}`} onClick={() => eat(s)}>Eat one</button> : <button className={`lvl ${s.level}`} aria-label={`${s.name}: ${s.level}. Tap to change`} onClick={() => setLevels({ [s.id]: s.level === 'plenty' ? 'low' : s.level === 'low' ? 'out' : 'plenty' })}><i /><i />{LEVELS.find(l => l[0] === s.level)![1]}</button>}</li>)}</ul></section> })}</div>
    </main>
    {edit && <EditStock s={edit} close={() => setEdit(null)} />}
    {lots && <StockUp close={() => setLots(false)} />}
    {menu && <Sheet title={demo ? 'Preview options' : 'Two Spoons'} onClose={() => setMenu(false)}>{demo
      ? <><p>This preview keeps its data in this browser only.</p><div className="acts"><button className="btn" onClick={() => { reset(); setMenu(false) }}>Restore samples</button><button className="btn quiet danger" onClick={() => { reset(true); setMenu(false) }}>Start empty</button></div></>
      : <><p>{net === 'live' && !unsent() ? 'Everything is shared.' : unsent() ? `${unsent()} ${unsent() === 1 ? 'change is' : 'changes are'} waiting to be shared.` : 'Offline. Showing what was last saved here.'}</p>
        <a className="btn quiet wide" href="#/household">{isOwner() ? 'Friends and family' : 'Your household code'}</a>{isOwner() && <a className="btn quiet wide" href="#/dashboard">Dashboard</a>}
        <div className="acts"><button className="btn quiet" onClick={() => { addSamples(); setMenu(false) }}>Add sample recipes</button><button className="btn quiet danger" disabled={unsent() > 0} onClick={() => { void logout(); setMenu(false) }}>Sign out</button></div></>}<Backup done={() => setMenu(false)} /></Sheet>}
  </>
}

function EditStock({ s, close }: { s: Stock; close: () => void }) {
  const { stock, list, foods, recipes } = useStore()
  const [v, setV] = useState(s), [moved, setMoved] = useState(false)
  const up = (c: Partial<Stock>) => setV({ ...v, ...c })
  const save = () => {
    const n = { ...v, name: v.name.trim(), useBy: v.useBy || undefined }
    if (s.id) set({ stock: stock.map(x => x.id === s.id ? n : x) })
    else { const dup = stock.find(x => key(x.name) === key(n.name)); set({ stock: dup ? stock.map(x => x.id === dup.id ? { ...n, id: dup.id } : x) : [...stock, { ...n, id: uid() }] }, `${n.name} added`) }
    close()
  }
  return <Sheet title={s.id ? s.name : 'Add food'} onClose={close}><form onSubmit={e => { e.preventDefault(); save() }}>
    <label className="field">Name<input required value={v.name} autoFocus={!s.id} onChange={e => up({ name: e.target.value, ...(!s.id && !moved ? { place: placeFor(aisleFor(e.target.value, foods)) } : {}) })} /></label>
    <div className="field">Where<Pick label="Where" options={v.portions !== undefined ? PLACES.slice(0, 2) : PLACES} value={v.place} set={p => { setMoved(true); up({ place: p, ...(v.portions && p !== v.place ? { useBy: keepUntil(recipes.find(r => r.id === v.recipeId), p, today()) } : {}) }) }} /></div>
    {v.portions !== undefined ? <label className="field">Portions<input type="number" min="1" max="20" required value={v.portions || ''} onChange={e => up({ portions: +e.target.value })} /></label> : <div className="field">How much<Pick label="How much" options={LEVELS} value={v.level} set={l => up({ level: l })} /></div>}
    <label className="field">Use by (optional)<input type="date" value={v.useBy ?? ''} onChange={e => up({ useBy: e.target.value })} /></label>
    {!s.portions && <label className="switch"><input type="checkbox" checked={v.staple} onChange={e => up({ staple: e.target.checked })} /><span><b>Staple</b><small>Goes on the shopping list when it runs low</small></span></label>}
    <div className="acts"><button className="btn">Save</button>{s.id && <>{!s.portions && !list.some(i => !i.done && key(i.name) === key(s.name)) && <button type="button" className="btn quiet" onClick={() => { addItems([{ name: s.name, amounts: [] }]); close() }}>Add to list</button>}
      <button type="button" className="btn quiet danger" onClick={() => { set({ stock: stock.filter(x => x.id !== s.id) }, `${s.name} removed`); close() }}>Remove</button></>}</div>
  </form></Sheet>
}

function Backup({ done }: { done: () => void }) {
  const save = async () => {
    const f = backupFile()
    if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }) } catch { return } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000) }
    done(); say('Backup saved')
  }
  return <div><h3>Backup</h3><p>Saves your recipes, lists, plan and kitchen to one file.</p>
    <div className="acts"><button className="btn quiet" onClick={() => void save()}>Save a backup</button>
      <label className="btn quiet file">Restore<input type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; if (f) { void restore(f); done() } }} /></label></div></div>
}
