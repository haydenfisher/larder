import { useEffect, useState } from 'react'
import { fmt, parseIngredient, scale, uid, type Recipe } from './lib.ts'
import { whereIn } from './meals.ts'
import { ourCopy, webLink, type Shared } from './shared.ts'
import { demo, house, isOwner, loadShared, named, nameUs, pooled, say, set, share, useStore } from './store.ts'
import { Check, Dish, dishBg, go, Icon, Sheet, Stepper } from './ui.tsx'

const msg = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Try again.'
const count = (n: number) => `${n} ${n === 1 ? 'recipe' : 'recipes'}`

/** The owner's household has no name until it first shares something. */
function useNamed() {
  const [then, setThen] = useState<(() => void) | null>(null), [name, setName] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const first = (f: () => void) => named() ? f() : setThen(() => f)
  const save = async () => { setBusy(true); setErr(''); try { await nameUs(name); then!(); setThen(null) } catch (e) { setErr(msg(e)) } setBusy(false) }
  // Not a form: this can open from inside one.
  return { first, sheet: then && <Sheet title="Name your household" onClose={() => setThen(null)}><p>Friends see this name next to recipes you share.</p>
    <label className="field">Household name<input maxLength={40} autoFocus value={name} placeholder="The Smiths" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (name.trim() && !busy) void save() } }} /></label>
    {err && <p className="err" role="alert">{err}</p>}<button type="button" className="btn wide" disabled={!name.trim() || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save name'}</button></Sheet> }
}

/** The choice shown while adding or editing a recipe. */
export function ShareSwitch({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  const { first, sheet } = useNamed()
  return <><label className="switch"><input type="checkbox" checked={on} onChange={e => e.target.checked ? first(() => set(true)) : set(false)} /><span><b>Share with friends</b><small>Every household on Two Spoons can see and copy it. Your notes and ratings stay private.</small></span></label>{sheet}</>
}

export function ShareButton({ r }: { r: Recipe }) {
  const [open, setOpen] = useState(false), { first, sheet } = useNamed()
  if (demo || r.from) return null
  return <><button className="btn quiet" onClick={() => setOpen(true)}>{r.shared ? 'Shared with friends' : 'Share with friends'}</button>{sheet}
    {open && <Sheet title={r.shared ? 'Shared with friends' : 'Share this recipe?'} onClose={() => setOpen(false)}>
      {r.shared ? <p>Every household on Two Spoons can see this. If you edit it, they see the new version. Stopping doesn't remove copies they have already saved.</p>
        : <p>Every household on Two Spoons will see the ingredients, method, drawing and where it's from. Your notes, ratings and cooking history stay private.</p>}
      <button className={r.shared ? 'btn quiet wide' : 'btn wide'} onClick={() => { setOpen(false); r.shared ? share([r.id], false, 'No longer shared') : first(() => share([r.id], true, 'Shared with friends')) }}>{r.shared ? 'Stop sharing' : 'Share'}</button></Sheet>}</>
}
export const From = ({ r }: { r: Recipe }) => r.from ? <p className="hint">From {r.from}</p> : null
/** Where a recipe came from, as a link if it is a web address. */
export function Source({ text }: { text: string }) {
  const u = webLink(text)
  return !text ? null : u ? <p><a className="inline" href={u.href} target="_blank" rel="noopener noreferrer">Original at {u.hostname.replace(/^www\./, '')}</a></p> : <p className="hint">{text}</p>
}

/** Tick many of our recipes at once. */
export function ShareSeveral() {
  const { recipes } = useStore(), ours = recipes.filter(r => !r.from), { first, sheet } = useNamed()
  const [on, setOn] = useState(() => new Set(ours.filter(r => r.shared).map(r => r.id))), [q, setQ] = useState('')
  const shown = ours.filter(r => `${r.title} ${whereIn(r)}`.toLowerCase().includes(q.trim().toLowerCase())), all = shown.length > 0 && shown.every(r => on.has(r.id))
  const add = ours.filter(r => on.has(r.id) && !r.shared), stop = ours.filter(r => !on.has(r.id) && r.shared)
  const flip = (ids: string[], to: boolean) => setOn(s => { const n = new Set(s); for (const i of ids) to ? n.add(i) : n.delete(i); return n })
  const save = () => { set({ recipes: recipes.map(r => add.includes(r) ? { ...r, shared: true } : stop.includes(r) ? { ...r, shared: undefined } : r) }, 'Sharing updated'); go('shared') }
  return <div className="page"><nav className="bar"><button className="ico" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('shared')}><Icon n="back" /></button><h1>Share our recipes</h1></nav>
    <div className="form"><p>Every household on Two Spoons can see ticked recipes. Notes, ratings and cooking history stay private.</p>
      <label className="field">Search<input type="search" value={q} onChange={e => setQ(e.target.value)} /></label>
      {shown.length > 0 && <button className="btn quiet" onClick={() => flip(shown.map(r => r.id), !all)}>{all ? `Untick these ${shown.length}` : `Tick ${shown.length === ours.length ? 'all' : 'these'} ${shown.length}`}</button>}
      <ul className="rows">{shown.map(r => <li key={r.id}><Check on={on.has(r.id)} onChange={() => flip([r.id], !on.has(r.id))}><span>{r.title}{whereIn(r) && <small className="where">{whereIn(r)}</small>}</span></Check></li>)}</ul>
      {!shown.length && <p>{ours.length ? 'No recipes match.' : 'You have no recipes of your own yet.'}</p>}
      <div className="stick"><button className="btn wide" disabled={!add.length && !stop.length} onClick={() => add.length ? first(save) : save()}>{[add.length && `Share ${count(add.length)}`, stop.length && `${add.length ? 'stop' : 'Stop'} sharing ${add.length ? stop.length : count(stop.length)}`].filter(Boolean).join(', ') || 'No changes'}</button></div></div>{sheet}</div>
}

/** What other households share, and one recipe from it. */
export function SharedPage({ id }: { id?: string }) {
  const { recipes } = useStore(), [all, setAll] = useState(pooled()), [err, setErr] = useState(''), [q, setQ] = useState(''), [who, setWho] = useState('')
  const load = () => { setErr(''); loadShared().then(setAll, e => setErr(msg(e))) }
  useEffect(load, [])
  const one = id && all?.find(s => s.id === id)
  if (one) return <SharedRecipe key={one.id} s={one} />
  const others = all?.filter(s => !s.mine) ?? [], names = [...new Set(others.map(s => s.by))].sort((a, b) => a.localeCompare(b)), ours = recipes.filter(r => r.shared).length
  const shown = others.filter(s => (!who || s.by === who) && [s.recipe.title, s.recipe.book, s.by, ...s.recipe.ings, ...s.recipe.tags].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  return <><header className="top"><div className="line"><h1>Friends' recipes</h1></div>
    {others.length > 0 && <div className="add"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, ingredient or book" aria-label="Search friends' recipes" /></div>}
    {names.length > 1 && <div className="chips">{['', ...names].map(n => <button key={n} aria-pressed={n === who} onClick={() => setWho(n)}>{n || 'Everyone'}</button>)}</div>}</header>
    <main><a className="btn quiet wide" href="#/share">{ours ? `You share ${count(ours)}` : 'Share some of ours'}</a>
      {err ? <div className="empty" role="alert"><h2>{all ? 'This may be out of date' : "Couldn't open the collection"}</h2><p>{err}</p><button className="btn" onClick={load}>Try again</button></div>
        : !all ? <p role="status">Opening the collection…</p>
        : id ? <div className="empty"><h2>That recipe is no longer shared</h2><a className="btn" href="#/shared">Friends' recipes</a></div>
        : !others.length && <div className="empty"><h2>Nothing from friends yet</h2><p>When another household shares a recipe, it shows up here.</p></div>}
      {!id && others.length > 0 && !shown.length && <div className="empty"><h2>No recipes match</h2><p>Try another word or household.</p></div>}
      {!id && <ul className="ideas">{shown.map(s => <li key={s.id}><a href={`#/shared/${s.id}`}><i style={{ background: dishBg(s.recipe) }}><Dish of={s.recipe} /></i><span><b>{s.recipe.title}</b><small>{[s.by, s.recipe.mins > 0 && `${s.recipe.mins} min`].filter(Boolean).join(', ')}</small>{recipes.some(r => r.fromId === s.id) && <em>In your recipes</em>}</span></a></li>)}</ul>}</main></>
}

function SharedRecipe({ s }: { s: Shared }) {
  const { recipes } = useStore(), r = s.recipe, have = recipes.find(x => x.fromId === s.id), [n, setN] = useState(r.serves), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const save = () => { const c = ourCopy(s, uid()); set({ recipes: [c, ...recipes] }, `${r.title} saved`); location.replace(`#/recipe/${c.id}`) }
  const remove = async () => { setBusy(true); setErr(''); try { await house('friends/unshare', { id: s.id }); say('Removed from the collection'); location.replace('#/shared') } catch (e) { setErr(msg(e)); setBusy(false) } }
  const where = whereIn({ ...r, id: '', notes: '', fav: false }), ings = r.ings.map(parseIngredient).map(i => scale(i, n / r.serves))
  return <div className="page recipe"><div className="hero" style={{ background: dishBg(r) }}><button className="ico solid" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('shared')}><Icon n="back" /></button><Dish of={r} /></div>
    <div className="body"><h1>{r.title}</h1><p className="meta">From {s.mine ? 'us' : s.by}{r.mins > 0 && <span>{r.mins} min</span>}{r.tags.map(t => <span key={t}>{t}</span>)}</p>
      {where && <p className="inbook"><Icon n="book" s={20} /><span>{where}</span></p>}
      <div className="acts">{s.mine ? null : have ? <a className="btn" href={`#/recipe/${have.id}`}>Open our copy</a> : <button className="btn" onClick={save}>Save to ours</button>}
        {isOwner() && !s.mine && <button className="btn quiet danger" onClick={() => setSure(true)}>Remove from collection</button>}</div>
      <div className="split"><section><div className="line"><h2>Ingredients</h2>{ings.length > 0 && <Stepper value={n} set={setN} label="Servings" />}</div>
        {ings.length ? <ul className={ings.some(i => i.qty !== null) ? 'ings' : 'ings plain'}>{ings.map((i, k) => <li key={k}><b>{fmt(i)}</b><span>{i.name}{i.note && <small>, {i.note}</small>}</span></li>)}</ul> : <p>None noted.</p>}</section>
        <section><h2>Method</h2>{r.steps.length ? <ol className="steps">{r.steps.map((t, k) => <li key={k}>{t}</li>)}</ol> : <p>{where ? 'This one is cooked from the book.' : 'No method saved.'}</p>}<Source text={r.book === undefined && where ? '' : r.source} /></section></div></div>
    {sure && <Sheet title="Remove from the collection?" onClose={() => setSure(false)}><p>Nobody will see this in Friends' recipes any more. {s.by} keep their recipe, and copies people have saved stay.</p>{err && <p className="err" role="alert">{err}</p>}<button className="btn quiet danger wide" disabled={busy} onClick={() => void remove()}>{busy ? 'Removing…' : 'Remove'}</button></Sheet>}</div>
}
