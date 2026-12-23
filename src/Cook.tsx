import { useEffect, useRef, useState } from 'react'
import { clock, fmt, parseIngredient, scale, stepIngredients, stepTimers, type Ingredient } from './lib.ts'
import { startTimer, useStore } from './store.ts'
import { Check, go, Icon, Sheet, Timers } from './ui.tsx'
import { AfterCooking } from './Cooked.tsx'

export function Cook({ id, servings }: { id: string; servings: number }) {
  const { recipes } = useStore()
  const r = recipes.find(x => x.id === id), KEY = `larder-cook-${id}`
  const [at, setAt] = useState(() => Math.min(+(sessionStorage.getItem(KEY) ?? 0) || 0, r?.steps.length ?? 0))
  const [got, setGot] = useState<Set<number>>(new Set()), [all, setAll] = useState(false), [fin, setFin] = useState(false)
  const x0 = useRef<number | null>(null), head = useRef<HTMLHeadingElement>(null)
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
  const finish = () => { sessionStorage.removeItem(KEY); location.replace(`#/recipe/${id}`) }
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
    {fin && <AfterCooking r={r} close={() => setFin(false)} done={finish} />}
  </div>
}
