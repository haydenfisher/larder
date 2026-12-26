import { useEffect, useState, useSyncExternalStore } from 'react'
import { Batch, type Item } from './batch.ts'
import { IMPORTS } from './data.ts'
import { BookField } from './Books.tsx'
import { uid } from './lib.ts'
import { Frame, upload } from './Photo.tsx'
import { demo, hold, importRecipe, say, scannedBy, useStore } from './store.ts'
import { Icon, Sheet } from './ui.tsx'

const KEY = 'two-spoons-batch', subs = new Set<() => void>()
const save = () => { if (!demo) localStorage.setItem(KEY, batch.keep()); subs.forEach(f => f()) }
export const batch: Batch = new Batch(async pages => demo ? IMPORTS.scan : importRecipe('scan', { images: pages.map(upload) }), save, uid, demo ? null : localStorage.getItem(KEY))
hold.busy = () => batch.items.some(i => i.pages.length > 0)
hold.clear = () => { batch.book = ''; batch.put([]); localStorage.removeItem(KEY) }
const useBatch = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => batch.items)
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Shown on the recipes page while scans are being read or waiting to be checked. */
export function BatchNote() {
  const items = useBatch(), ready = items.filter(i => i.state === 'ready').length, going = items.filter(i => i.state === 'waiting' || i.state === 'reading').length
  if (!items.length) return null
  return <a className="batch-note" href="#/batch"><Icon n="camera" s={20} /><span>{[ready && `${count(ready, 'recipe')} to check`, going && `${going} being read`, items.length > ready + going && `${items.length - ready - going} not read`].filter(Boolean).join(', ')}</span><Icon n="next" s={20} /></a>
}

let turns = 0 // photos of one book usually lie the same way

/** Many photos from one cookbook: frame each, let them be read, then check one after another. */
export function BatchPage() {
  const items = useBatch(), { recipes } = useStore()
  const [todo, setTodo] = useState<File[]>([]), [of, setOf] = useState(0), [joins, setJoins] = useState(false), [redo, setRedo] = useState<Item | null>(null), [book, setBook] = useState(batch.book)
  const going = items.some(i => i.state === 'waiting' || i.state === 'reading'), ready = items.filter(i => i.state === 'ready')
  useEffect(() => { // a phone that locks itself cuts the reading short
    if (!going) return
    let lock: WakeLockSentinel | undefined, on = true
    const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(l => { if (on) lock = l; else void l.release() }, () => {}) }
    ask(); document.addEventListener('visibilitychange', ask)
    return () => { on = false; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [going])
  const step = () => { const rest = todo.slice(1); setTodo(rest); setJoins(false); if (!rest.length) batch.release() }
  const stop = () => { say(`${count(todo.length, 'photo')} left out`); setTodo([]); setJoins(false); batch.release() }
  return <div className="page">
    <nav className="bar"><a className="ico" aria-label="Back to recipes" href="#/recipes"><Icon n="back" /></a><h1>Scan several recipes</h1></nav>
    <div className="form">
      <BookField value={book} set={b => { setBook(b); batch.setBook(b) }} hint="Optional, saved with each recipe" />
      <label className={`btn file${ready.length ? ' quiet' : ''}`}>{items.length ? 'Add more photos' : 'Choose photos'}<input type="file" accept="image/*" multiple onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; setOf(f.length); setTodo(f) }} /></label>
      <p className="hint">{demo ? "In this preview every photo loads the same example recipe. Your photos aren't sent anywhere." : `Photos are sent to ${scannedBy()} to be read, and the app does not keep them. The free allowance covers up to 80 recipes a day.`}</p>
      {ready.length > 0 && <a className="btn" href={`#/edit/scan-${ready[0].id}`}>{ready.length === 1 ? 'Check 1 recipe' : `Check ${ready.length} recipes`}</a>}
      {going && <p role="status">Reading, about ten seconds each. Keep the app open until they're done.</p>}
      <ul className="rows batch">{items.map((i, k) => <li key={i.id}>
        {i.pages[0] ? <img src={i.pages[0]} alt="" /> : <i><Icon n="book" /></i>}
        <span><b>{i.recipe?.title ?? `Recipe ${k + 1}`}</b>
          <small className={i.state === 'failed' ? 'bad' : ''}>{i.state === 'ready' ? recipes.some(r => r.title.trim().toLowerCase() === i.recipe!.title.trim().toLowerCase()) ? 'Ready to check. You already have one with this name.' : 'Ready to check' : i.state === 'reading' ? 'Reading…' : i.state === 'failed' ? i.err : 'Waiting'}{i.pages.length > 1 && ` (${i.pages.length} photos)`}</small></span>
        {i.state === 'ready' && <a className="btn quiet" href={`#/edit/scan-${i.id}`} aria-label={`Check ${i.recipe!.title}`}>Check</a>}
        {i.state === 'failed' && i.pages.length > 0 && (i.file && i.pages.length === 1 && /read\. Try|No recipe/.test(i.err!) // the framing is the likely fault
          ? <button className="btn quiet" onClick={() => setRedo(i)}>Frame again</button> : <button className="btn quiet" onClick={() => batch.retry(i.id)}>Try again</button>)}
        {i.state !== 'reading' && <button className="ico" aria-label={`Remove ${i.recipe?.title ?? `recipe ${k + 1}`}`} onClick={() => { batch.remove(i.id); say('Scan removed', () => { batch.put([...batch.items, i]); batch.pump() }) }}><Icon n="x" s={20} /></button>}
      </li>)}</ul>
    </div>
    {redo && <Sheet title="Frame the recipe" onClose={() => setRedo(null)}><Frame file={redo.file!} turns={turns} tight hint="Words upright, corners close around just one recipe. Small print is misread if the whole spread is left in. Include the page number." skip={() => { batch.remove(redo.id); setRedo(null) }}
      use={(p, t) => { turns = t; batch.edit(redo.id, { pages: [p] }); batch.retry(redo.id); setRedo(null) }} /></Sheet>}
    {todo.length > 0 && <Sheet title={of > 1 ? `Photo ${of - todo.length + 1} of ${of}` : 'Frame the recipe'} onClose={stop}>
      {batch.open() && <label className="join"><input type="checkbox" checked={joins} onChange={e => setJoins(e.target.checked)} />Same recipe as the last photo</label>}
      <Frame key={todo.length} file={todo[0]} turns={turns} tight hint="Words upright, corners close around just one recipe. Small print is misread if the whole spread is left in. Include the page number." skip={bad => { if (bad) say("That photo couldn't be opened"); step() }}
        use={(p, t) => { turns = t; batch.addPage(p, todo[0], joins); step() }} /></Sheet>}
  </div>
}
