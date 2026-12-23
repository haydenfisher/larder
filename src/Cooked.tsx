import { useState } from 'react'
import { findStock, fromIso, parseIngredient, today, uid, type Level, type Recipe } from './lib.ts'
import { cooksOf, keepUntil, leftover, raters, rating, withCooks, withRating } from './meals.ts'
import { LEVELS } from './Kitchen.tsx'
import { cooked, get, set, setMe, useMe, useStore } from './store.ts'
import { Icon, Pick, Sheet } from './ui.tsx'

const long = (d: string) => fromIso(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) })

/** One rating each. The first time, the phone asks whose it is. */
export function Stars({ r }: { r: Recipe }) {
  const { recipes } = useStore(), me = useMe()
  const [asking, setAsking] = useState<number | null>(null), [name, setName] = useState('')
  const mine = me ? r.ratings?.[me] ?? 0 : 0, others = Object.entries(r.ratings ?? {}).filter(([w]) => w !== me)
  const rate = (who: string, n: number) => { if (n) set({ recipes: get().recipes.map(x => x.id === r.id ? withRating(x, who, n === x.ratings?.[who] ? 0 : n) : x) }) }
  const iAm = (who: string) => { if (!who.trim()) return; setMe(who); rate(who.trim(), asking!); setAsking(null); setName('') }
  return <div className="stars">
    <div className="starline"><div role="group" aria-label="Your rating">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} aria-pressed={n === mine} onClick={() => me ? rate(me, n) : setAsking(n)}><Icon n="star" s={28} fill={n <= (asking || mine)} /></button>)}</div>
      {others.map(([w, n]) => <span key={w}>{w}: {n}<Icon n="star" s={15} fill /></span>)}</div>
    {asking === null ? me && <button type="button" className="who" onClick={() => setAsking(0)}>Rating as {me}. Change</button>
      : <div className="asking"><label className="field">Who uses this phone?<input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); iAm(name) } }} placeholder="Your name" autoComplete="off" /></label>
        <div className="chips often">{raters(recipes).filter(w => w !== me).map(w => <button key={w} type="button" onClick={() => iAm(w)}>{w}</button>)}</div>
        <div className="acts"><button type="button" className="btn" disabled={!name.trim()} onClick={() => iAm(name)}>That's me</button><button type="button" className="btn quiet" onClick={() => setAsking(null)}>Cancel</button></div></div>}
  </div>
}

/** After a meal: the date, a rating, what ran down and any leftovers. */
export function AfterCooking({ r, pickDate, close, done }: { r: Recipe; pickDate?: boolean; close: () => void; done: () => void }) {
  const { stock } = useStore()
  const [date, setDate] = useState(today()), [lv, setLv] = useState<Record<string, Level>>({})
  const [portions, setPortions] = useState(0), [place, setPlace] = useState('Fridge'), [until, setUntil] = useState('')
  const used = r.ings.map(i => findStock(stock, parseIngredient(i).name)).filter((s, k, a) => !!s && s.level !== 'out' && a.indexOf(s) === k)
  const useBy = until || keepUntil(r, place, date)
  const save = () => { cooked(r.id, date, lv, portions ? leftover(r, uid(), portions, place, useBy) : undefined); done() }
  return <Sheet title={pickDate ? 'We cooked this' : 'How was it?'} onClose={close}>
    {pickDate && <label className="field">When<input type="date" required max={today()} value={date} onChange={e => { if (e.target.value) setDate(e.target.value) }} /></label>}
    <div><h3>Your rating</h3><Stars r={r} /></div>
    <div className="leftovers"><h3>Leftovers</h3><div className="stepper" role="group" aria-label="Portions left over"><button type="button" aria-label="Fewer portions" disabled={!portions} onClick={() => setPortions(portions - 1)}>−</button><output>{portions ? `${portions} ${portions === 1 ? 'portion' : 'portions'}` : 'None'}</output><button type="button" aria-label="More portions" disabled={portions > 19} onClick={() => setPortions(portions + 1)}>+</button></div></div>
    {portions > 0 && <><Pick label="Where the leftovers go" options={['Fridge', 'Freezer']} value={place} set={p => { setPlace(p); setUntil('') }} /><label className="field">Use by<input type="date" value={useBy} onChange={e => setUntil(e.target.value)} /></label></>}
    {used.length > 0 && <div><h3>What's left in the kitchen?</h3><p>Change only what ran down. Staples go on the shopping list.</p>
      <div className="left">{used.map(s => <div key={s!.id}><b>{s!.name}</b><Pick label={s!.name} options={LEVELS} value={lv[s!.id] ?? s!.level} set={l => setLv({ ...lv, [s!.id]: l })} /></div>)}</div></div>}
    <button className="btn wide" onClick={save}>Save</button></Sheet>
}

/** Every time it was cooked, with a way to take back a mistake. */
export function History({ r }: { r: Recipe }) {
  const { recipes } = useStore(), dates = [...cooksOf(r)].reverse()
  if (!dates.length) return null
  return <details className="history"><summary>Cooked {dates.length === 1 ? `on ${long(dates[0])}` : `${dates.length} times, last on ${long(dates[0])}`}</summary>
    <ul className="rows">{dates.map(d => <li key={d}><span>{fromIso(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><button className="ico" aria-label={`Remove ${long(d)}`} onClick={() => set({ recipes: recipes.map(x => x.id === r.id ? withCooks(x, cooksOf(x).filter(y => y !== d)) : x) }, 'Date removed')}><Icon n="x" s={20} /></button></li>)}</ul></details>
}
export const Score = ({ r }: { r: Recipe }) => { const n = rating(r); return n ? <span className="score" aria-label={`Rated ${+n.toFixed(1)} out of 5`}><Icon n="star" s={14} fill />{+n.toFixed(1)}</span> : null }
