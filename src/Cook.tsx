import { useEffect, useRef, useState } from 'react'
import { clock, findStock, fmt, parseIngredient, scale, stepIngredients, stepTimers, today, type Ingredient, type Level } from './lib.ts'
import { set, setLevels, startTimer, get, useStore } from './store.ts'
import { Check, go, Icon, Pick, Sheet, Timers } from './ui.tsx'
import { LEVELS } from './Kitchen.tsx'

export function Cook({ id, servings }: { id: string; servings: number }) {
  const { recipes, stock } = useStore()
  const r = recipes.find(x => x.id === id), KEY = `larder-cook-${id}`
  const [at, setAt] = useState(() => Math.min(+(sessionStorage.getItem(KEY) ?? 0) || 0, r?.steps.length ?? 0))
  const [got, setGot] = useState<Set<number>>(new Set()), [all, setAll] = useState(false), [fin, setFin] = useState(false)
  const [lv, setLv] = useState<Record<string, Level>>({}), x0 = useRef<number | null>(null), head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { sessionStorage.setItem(KEY, String(at)); head.current?.focus({ preventScroll: true }); scrollTo(0, 0) }, [at, KEY])
  useEffect(() => { // keep the screen on; the lock drops whenever the app is hidden, so take it again
    let lock: WakeLockSentinel | undefined, off = false
    const on = async () => { if (document.visibilityState === 'visible') try { lock = await navigator.wakeLock?.request('screen'); if (off) void lock?.release() } catch { /* not supported or battery saver */ } }
    void on(); document.addEventListener('visibilitychange', on)
    return () => { off = true; document.removeEventListener('visibilitychange', on); void lock?.release() }
  }, [])
  if (!r) return <div className="empty"><h2>That recipe is gone</h2><a className="btn" href="#/recipes">All recipes</a></div>
  const ings = r.ings.map(parseIngredient).map(i => scale(i, (servings || r.serves) / r.serves))
  const last = r.steps.length, step = r.steps[at - 1]
  const move = (d: number) => { const n = at + d; if (n > last) setFin(true); else if (n >= 0) setAt(n) }
  const line = (i: Ingredient, k: number) => <li key={k}><b>{fmt(i)}</b><span>{i.name}{i.note && <small>, {i.note}</small>}</span></li>
  const used = ings.map(i => findStock(stock, i.name)).filter((s, k, a) => !!s && s.level !== 'out' && a.indexOf(s) === k)
  const finish = () => {
    sessionStorage.removeItem(KEY)
    set({ recipes: get().recipes.map(x => x.id === id ? { ...x, cooked: today() } : x) })
    setLevels(lv, 'Kitchen updated. Enjoy your meal'); location.replace(`#/recipe/${id}`)
  }
  return <div className="cook" onTouchStart={e => { x0.current = e.touches[0].clientX }} onTouchEnd={e => { if (fin || all || x0.current === null) return; const d = e.changedTouches[0].clientX - x0.current; if (Math.abs(d) > 80) move(d < 0 ? 1 : -1) }}>
    <header><button className="ico" aria-label="Stop cooking" onClick={() => go(`recipe/${id}`)}><Icon n="x" /></button><b>{r.title}</b><button className="pill" onClick={() => setAll(true)}>Ingredients</button></header>
    <div className="prog" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}>{r.steps.map((_, k) => <i key={k} className={k < at ? 'on' : ''} />)}</div>
    <Timers />
    <main key={at}>
      <h1 ref={head} tabIndex={-1}>{at ? `Step ${at} of ${last}` : 'Get everything out'}</h1>
      {at === 0 ? <ul className="rows">{ings.map((i, k) => <li key={k}><Check on={got.has(k)} onChange={() => { const s = new Set(got); s.has(k) ? s.delete(k) : s.add(k); setGot(s) }}><span>{i.name}{i.note && <small>, {i.note}</small>}</span></Check><span className="amt">{fmt(i)}</span></li>)}</ul>
        : <><p className="say">{step}</p>
          <div className="tm">{stepTimers(step).map((s, k) => <button key={k} onClick={() => startTimer(`Step ${at}`, s)}><Icon n="clock" />Start {clock(s)}</button>)}</div>
          {stepIngredients(ings, step).length > 0 && <ul className="ings">{stepIngredients(ings, step).map(line)}</ul>}</>}
    </main>
    <footer><button className="btn quiet" disabled={!at} onClick={() => move(-1)}>Back</button><button className="btn" onClick={() => move(1)}>{at === 0 ? 'Start' : at === last ? 'Finish' : 'Next step'}</button></footer>
    {all && <Sheet title="Ingredients" onClose={() => setAll(false)}><ul className="ings">{ings.map(line)}</ul></Sheet>}
    {fin && <Sheet title="What's left?" onClose={() => setFin(false)}><p>Change only what ran down. Staples go on the shopping list.</p>
      <div className="left">{used.map(s => <div key={s!.id}><b>{s!.name}</b><Pick label={s!.name} options={LEVELS} value={lv[s!.id] ?? s!.level} set={l => setLv({ ...lv, [s!.id]: l })} /></div>)}</div>
      <button className="btn wide" onClick={finish}>Done</button></Sheet>}
  </div>
}
