import { useEffect, useState } from 'react'
import { fromIso, type Recipe } from './lib.ts'
import { cooksOf, rating } from './meals.ts'
import { size, top, type SharedStat, type Spent, type Stats } from './stats.ts'
import { house, isOwner, useNet, useStore } from './store.ts'
import { go, Icon } from './ui.tsx'

const day = (d: string) => fromIso(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const some = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

export function Dashboard() {
  const net = useNet()
  return <div className="page"><nav className="bar"><button className="ico" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('kitchen')}><Icon n="back" /></button><h1>Dashboard</h1></nav>
    <div className="form dash">{net === 'starting' ? <p>Connecting…</p> : net === 'offline' ? <p>This needs a connection. Try again when you are back online.</p> : isOwner() ? <Body /> : <p>Only the household that runs this app has a dashboard.</p>}</div></div>
}

function Body() {
  const [d, setD] = useState<Stats>(), [err, setErr] = useState(''), { recipes } = useStore()
  const load = () => { setErr(''); house<Stats>('stats').then(setD, e => setErr(e instanceof Error ? e.message : 'Something went wrong. Try again.')) }
  useEffect(load, [])
  if (err) return <><p className="err" role="alert">{err}</p><button className="btn" onClick={load}>Try again</button></>
  if (!d) return <p role="status">Adding things up…</p>
  const today = d.days[d.days.length - 1], cooked = best(recipes, r => cooksOf(r).length), rated = best(recipes, rating)
  const when = (last: string | null) => !last ? 'Not opened since counting began' : last === today ? 'Used today' : `Last used ${day(last)}`
  return <>
    <section><h2>Reading allowance</h2><Meter name="Everyone" s={d.readings} /><Meter name="Friends' part" s={d.friends} />
      <p className="hint">Most readings count as 1. A careful re-read or a set of kitchen photos counts as 4. This is the app's own count; <a className="inline" href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Cloudflare</a> has the exact figures for your account.</p></section>
    <section><h2>Last 30 days</h2>
      <Chart title="Readings" days={d.days} values={d.reads} unit={n => some(n, 'reading')} sum={some(d.reads.reduce((a, b) => a + b, 0), 'reading')} />
      <Chart title="Households using the app" days={d.days} values={d.active} unit={n => some(n, 'household')} sum={`${some(d.active[29], 'household')} today`} />
      {d.first && d.first > d.days[0] && <p className="hint">Counting began on {day(d.first)}, so earlier days are blank.</p>}
      <details><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Readings</th><th>Households</th></tr></thead><tbody>{d.days.map((x, i) => <tr key={x}><td>{day(x)}</td><td>{d.first && x >= d.first ? d.reads[i] : '–'}</td><td>{d.first && x >= d.first ? d.active[i] : '–'}</td></tr>).reverse()}</tbody></table></details></section>
    <section><h2>Households</h2><ul className="rows">{d.households.map((h, i) => <li key={i}><span className="name"><b>{h.mine ? h.name ? `${h.name} (us)` : 'Us' : h.name}</b>
      {h.totals ? <><small>{some(h.totals.recipes, 'recipe')}, {h.shared} shared</small><small>{some(h.totals.today, 'reading')} today, {h.totals.month} in 30 days</small><small>{when(h.totals.last)}, {size(h.totals.bytes)} stored</small></> : <small>Couldn't check this one just now.</small>}</span></li>)}</ul></section>
    <section><h2>Shared recipes</h2><p>{d.shared ? `${some(d.shared, 'recipe')} in the collection.` : 'Nothing has been shared yet.'}</p>
      <Ranked title="Saved most by others" of={d.saved} note={s => some(s.copies, 'household')} /><Ranked title="Newest" of={d.newest} note={s => s.mine ? 'Us' : s.by} /></section>
    <section><h2>Our recipes</h2>{!cooked.length && !rated.length && <p>Mark recipes as cooked or give them stars, and your favourites show up here.</p>}
      <Ours title="Most cooked" of={cooked} note={r => some(cooksOf(r).length, 'time')} /><Ours title="Top rated" of={rated} note={r => `${+rating(r).toFixed(1)} out of 5`} /></section>
  </>
}
const best = (recipes: Recipe[], by: (r: Recipe) => number) => recipes.filter(r => by(r) > 0).sort((a, b) => by(b) - by(a) || a.title.localeCompare(b.title)).slice(0, 5)
const Links = ({ title, rows }: { title: string; rows: { id: string; href: string; name: string; note: string }[] }) => rows.length ? <><h3>{title}</h3><ul className="rows">{rows.map(r => <li key={r.id}><a className="name" href={r.href}>{r.name}</a><small>{r.note}</small></li>)}</ul></> : null
const Ranked = ({ title, of, note }: { title: string; of: SharedStat[]; note: (s: SharedStat) => string }) => <Links title={title} rows={of.map(s => ({ id: s.id, href: `#/shared/${s.id}`, name: s.title, note: note(s) }))} />
const Ours = ({ title, of, note }: { title: string; of: Recipe[]; note: (r: Recipe) => string }) => <Links title={title} rows={of.map(r => ({ id: r.id, href: `#/recipe/${r.id}`, name: r.title, note: note(r) }))} />

function Meter({ name, s }: { name: string; s: Spent }) {
  const again = s.until && new Date(s.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return <div className="meter"><p><b>{name}</b><span>{s.used} of {s.limit} used</span></p><div role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={s.limit} aria-valuenow={s.used}><i style={{ width: `${Math.min(100, s.used / s.limit * 100)}%` }} /></div>
    <small>{s.used >= s.limit ? 'None left. ' : ''}{again ? `Starts again at ${again}` : 'Nothing used yet'}</small></div>
}

/** One bar a day. Touch, hover or the arrow keys pick a day, and its value replaces the summary above the bars. */
function Chart({ title, days, values, unit, sum }: { title: string; days: string[]; values: number[]; unit: (n: number) => string; sum: string }) {
  const [at, setAt] = useState<number | null>(null), max = top(values), last = days.length - 1
  const pick = (e: React.PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.min(last, Math.max(0, Math.floor((e.clientX - b.left) / b.width * days.length)))) }
  return <figure className="chart"><figcaption><b>{title}</b><span aria-live="polite">{at === null ? sum : `${day(days[at])}: ${unit(values[at])}`}</span></figcaption>
    <div className="plot"><small className="max">{max}</small><div className="bars" role="group" tabIndex={0} aria-label={`${title}, last 30 days. ${sum}. Use the arrow keys to read each day.`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
      onKeyDown={e => { const to = e.key === 'ArrowLeft' ? (at ?? last + 1) - 1 : e.key === 'ArrowRight' ? (at ?? last - 1) + 1 : null; if (to !== null) { e.preventDefault(); setAt(Math.min(last, Math.max(0, to))) } }}>
      {values.map((v, i) => <span key={i} className={i === at ? 'on' : ''}>{v > 0 && <i style={{ height: `${v / max * 100}%` }} />}</span>)}</div></div>
    <p className="ends"><small>{day(days[0])}</small><small>Today</small></p></figure>
}
