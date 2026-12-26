import { useEffect, useRef, useState } from 'react'
import { addDays, addToList, CLAUDE_PROMPT, canMake, inKitchen, fmt, fmtAll, fromIso, have, missing, parseIngredient, parseRecipeText, scale, today, uid, type Ingredient, type Recipe } from './lib.ts'
import { bookOf, rating, spellBook, whereIn } from './meals.ts'
import { BookField, bookLink, PageField, QuickBook } from './Books.tsx'
import { AfterCooking, History, Score, Stars } from './Cooked.tsx'
import { IMPORTS } from './data.ts'
import { addItems, demo, drawDish, importRecipe, lateLook, say, scannedBy, set, useStore } from './store.ts'
import { batch, BatchNote } from './Batch.tsx'
import { From, ShareButton, ShareSwitch, Source } from './Sharing.tsx'
import { Frame, Pages, upload } from './Photo.tsx'
import { Check, Dish, dishBg, go, Icon, Sheet, Stepper } from './ui.tsx'

const FILTERS = ['All', 'Favourites', 'Top rated', 'Quick', 'Vegetarian']
const BY_HAND = /^(cookbook scan|sample recipe)$/i
let shareNext = false // while checking a batch, the last choice carries on to the next one
let draft: Recipe | null = null // an import waiting to be checked
let draftPages: string[] = [] // the framed photos it was read from
let lastPhoto: File | null = null // the scanned page often shows the dish too

export function Recipes() {
  const { recipes, stock } = useStore()
  const [q, setQ] = useState(''), [f, setF] = useState('All'), [adding, setAdding] = useState(false)
  const gap = (r: Recipe) => missing(r, stock).length
  let shown = recipes.filter(r => (r.title + ' ' + r.ings.join(' ') + ' ' + bookOf(r).book).toLowerCase().includes(q.trim().toLowerCase()))
  if (f === 'Favourites') shown = shown.filter(r => r.fav)
  else if (f === 'Quick') shown = shown.filter(r => r.mins > 0 && r.mins <= 30)
  else if (f === 'Top rated') shown = shown.filter(r => rating(r) >= 4).sort((a, b) => rating(b) - rating(a))
  else if (f !== 'All') shown = shown.filter(r => r.tags.includes(f))
  return <>
    <header className="top">
      <div className="line"><h1>Recipes</h1><button className="yellow pill" onClick={() => setAdding(true)}><Icon n="plus" s={20} />Add recipe</button></div>
      <div className="add"><input id="find-recipe" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, ingredient or book" aria-label="Search recipes" /></div>
      <div className="chips"><a href="#/make">What can we make?</a><a href="#/books">Cookbooks</a>{!demo && <a href="#/shared">Friends' recipes</a>}{FILTERS.map(x => <button key={x} aria-pressed={x === f} onClick={() => setF(x)}>{x}</button>)}</div>
    </header>
    <main>
      <BatchNote />
      {!shown.length && <div className="empty"><h2>{recipes.length ? 'No recipes match' : 'No recipes yet'}</h2><p>{recipes.length ? 'Try another word or filter.' : 'Add one from a link, a cookbook page or by typing it in.'}</p></div>}
      <div className="cards">{shown.map(r => { const n = gap(r); return <a key={r.id} className="card" href={`#/recipe/${r.id}`}>
        <div className="pic" style={{ background: dishBg(r) }}><Dish of={r} />{r.fav && <span className="fav"><Icon n="heart" s={18} fill /></span>}</div>
        <h3>{r.title}</h3><p><Score r={r} />{r.mins > 0 && <span>{r.mins} min</span>}{r.ings.length > 0 ? n ? <span>{n} to buy</span> : <b className="ok">Have everything</b> : <span>{whereIn(r)}</span>}</p>
      </a> })}</div>
    </main>
    {adding && <AddRecipe close={() => setAdding(false)} />}
  </>
}

function AddRecipe({ close }: { close: () => void }) {
  const [way, setWay] = useState<'' | 'link' | 'paste' | 'scan' | 'book'>(''), [text, setText] = useState(''), [pages, setPages] = useState<string[]>([]), [todo, setTodo] = useState<File[]>([])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [copied, setCopied] = useState(false), live = useRef(true)
  useEffect(() => { live.current = true; lastPhoto = null; return () => { live.current = false } }, [])
  const open = (r: Omit<Recipe, 'id' | 'notes' | 'fav' | 'art'> | null, from: string[] = []) => { draftPages = from; draft = r && { ...r, id: '', notes: '', fav: false, art: Math.floor(Math.random() * 8) }; close(); go('edit/new') }
  const fetchIt = async (kind: 'link' | 'scan', body: unknown) => {
    if (demo) return open(IMPORTS[kind])
    setBusy(true); setErr('')
    try { const r = await importRecipe(kind, body); if (live.current) open(r, kind === 'scan' ? pages : []) } catch (e) { if (live.current) { setErr((e as Error).message); setBusy(false) } }
  }
  const back = () => { setWay(''); setErr(''); setText(''); setTodo([]) }
  return <Sheet title={{ '': 'Add a recipe', link: 'From a link', paste: 'Paste text', book: 'Recipe in a book', scan: todo.length ? 'Frame the recipe' : 'Scan a cookbook' }[way]} onClose={close}>
    {way === '' && <div className="ways">
      <button onClick={() => setWay('link')}><Icon n="link" s={28} /><b>From a link</b><span>Paste a web address</span></button>
      <button onClick={() => setWay('scan')}><Icon n="camera" s={28} /><b>Scan a cookbook</b><span>Photograph the page</span></button>
      <button onClick={() => setWay('book')}><Icon n="book" s={28} /><b>Note where it is</b><span>Just the book, page and main ingredients</span></button>
      <button onClick={() => setWay('paste')}><Icon n="list" s={28} /><b>Paste text</b><span>Copied from a photo, message or Claude</span></button>
      <button onClick={() => open(null)}><Icon n="pen" s={28} /><b>Type it in</b><span>Start from blank</span></button>
    </div>}
    {way === 'link' && <form onSubmit={e => { e.preventDefault(); void fetchIt('link', { url: text.trim() }) }}>
      <label className="field">Recipe link<input type="url" required autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="https://" /></label>
      {demo && <p className="demo">In this preview any link loads the same example recipe.</p>}
      <button className="btn wide" disabled={busy}>{busy ? 'Reading the page…' : 'Get recipe'}</button>
    </form>}
    {way === 'book' && <QuickBook done={close} />}
    {way === 'paste' && <form onSubmit={e => { e.preventDefault(); open(parseRecipeText(text)) }}>
      <label className="field">Recipe text<textarea rows={9} required autoFocus value={text} onChange={e => setText(e.target.value)} placeholder={'Leek soup\nServes 4\nIngredients\n3 leeks, sliced\nMethod\nCook the leeks for 10 minutes.'} /></label>
      <button className="btn wide">Sort into a recipe</button>
      <p className="hint">In the Claude app, attach a photo of the page with this request, then paste the answer above.</p>
      <button type="button" className="btn quiet wide" onClick={() => navigator.clipboard.writeText(CLAUDE_PROMPT).then(() => setCopied(true), () => setErr("Couldn't copy on this phone."))}>{copied ? 'Request copied' : 'Copy the request for Claude'}</button>
    </form>}
    {way === 'scan' && todo.length > 0 && <Frame key={pages.length + '-' + todo.length} file={todo[0]} tight hint="Turn the photo until the words are upright, then drag the corners close around just the recipe. Small print is misread if the whole spread is left in. Include the page number." use={p => { lastPhoto ??= todo[0]; setPages([...pages, p]); setTodo(todo.slice(1)) }}
      skip={bad => { if (bad) setErr("That photo couldn't be opened. Try taking it again."); setTodo(todo.slice(1)) }} />}
    {way === 'scan' && !todo.length && <>
      <Pages pages={pages} set={setPages} busy={busy} add={f => { setErr(''); setTodo(f) }} />
      <p className="hint">{demo ? "In this preview a scan loads an example recipe. Your photo isn't sent anywhere." : `Up to 4 photos of one recipe. They are sent to ${scannedBy()} to be read, and the app does not keep them.`}</p>
      <button className="btn wide" disabled={!pages.length || busy} onClick={() => fetchIt('scan', { images: pages.map(upload) })}>{busy ? 'Reading, about ten seconds…' : 'Read recipe'}</button>
      {!pages.length && <button className="btn quiet wide" onClick={() => { close(); go('batch') }}>Scan several recipes</button>}
    </>}
    {err && <p className="err" role="alert">{err}</p>}
    {way !== '' && !busy && !todo.length && <button className="btn quiet wide" onClick={back}>Other ways to add</button>}
  </Sheet>
}

type Form = Recipe & { i: string; s: string; t: string }
export function EditRecipe({ id }: { id: string }) {
  const { recipes, plan } = useStore()
  const [scan] = useState(() => { const s = batch.items.find(i => 'scan-' + i.id === id && i.recipe); if (s) lastPhoto = s.file ?? null; return s })
  const [shots] = useState(() => scan ? scan.pages : id === 'new' ? draftPages : [])
  const waiting = scan ? batch.items.filter(i => i.state === 'ready' && i.id !== scan.id) : []
  const old = recipes.find(r => r.id === id), imported = !old && (scan || draft)
  const lost = id.startsWith('scan-') && !scan
  useEffect(() => { if (lost) location.replace('#/batch') }, [lost])
  const [r, setR] = useState((): Form => {
    const b: Recipe = old ?? (scan ? { ...scan.recipe!, id: '', notes: '', fav: false, art: Math.floor(Math.random() * 8) } : draft) ?? { id: '', title: '', serves: 2, mins: 30, tags: [], ings: [], steps: [], source: '', notes: '', fav: false, art: Math.floor(Math.random() * 8) }
    const from = bookOf(b) // books saved as a source move to their own box
    return { ...b, ...from, source: b.book === undefined && (from.book || BY_HAND.test(b.source)) ? '' : b.source, i: b.ings.join('\n'), s: b.steps.join('\n\n'), t: b.tags.join(', '), ...(scan && shareNext ? { shared: true } : {}) }
  })
  const saved = useRef('') // set once saved, so a drawing still under way can catch up
  const up = (c: Partial<typeof r>) => setR(x => ({ ...x, ...c }))
  const save = () => {
    const { i, s, t, ...rest } = r
    const lines = (x: string) => x.split('\n').map(l => l.trim()).filter(Boolean)
    const n: Recipe = { ...rest, id: old?.id ?? uid(), title: r.title.trim(), book: spellBook(recipes, r.book ?? ''), page: r.book?.trim() ? r.page : undefined, ings: lines(i), steps: lines(s), tags: t.split(',').map(x => x.trim()).filter(Boolean) }
    draft = lastPhoto = null; saved.current = n.id; shareNext = !!scan && waiting.length > 0 && !!r.shared
    set({ recipes: old ? recipes.map(x => x.id === n.id ? n : x) : [n, ...recipes] }, 'Recipe saved')
    if (!scan) return location.replace(`#/recipe/${n.id}`)
    batch.remove(scan.id)
    location.replace(waiting.length ? `#/edit/scan-${waiting[0].id}` : batch.items.length ? '#/batch' : '#/recipes') // straight on to the next one
  }
  if (lost) return null
  const inBook = !!r.book?.trim()
  return <div className="page">
    <nav className="bar"><button className="ico" aria-label="Back" onClick={() => { draft = lastPhoto = null; history.length > 1 ? history.back() : go('recipes') }}><Icon n="back" /></button><h1>{old ? 'Edit recipe' : imported ? 'Check the recipe' : 'New recipe'}</h1></nav>
    <form className="form" onSubmit={e => { e.preventDefault(); save() }}>
      {imported && <p className="demo">Check every amount against the original, then save. Small print can be misread.{waiting.length > 0 && ` ${waiting.length} more ready after this.`}</p>}
      {imported && shots.length > 0 && <details className="compare"><summary>Compare with the photo</summary>{shots.map((p, k) => <img key={k} src={p} alt={`Page ${k + 1}`} />)}</details>}
      {imported && shots.length > 0 && <Reread pages={shots} r={r} up={up} />}
      <Drawing r={r} ings={r.i} saved={saved} up={up} />
      <label className="field">Name<input required value={r.title} onChange={e => up({ title: e.target.value })} /></label>
      <div className="named"><BookField value={r.book ?? ''} set={book => up({ book })} /><PageField value={r.page} set={page => up({ page })} /></div>
      {scan && r.book && !r.page && <p className="hint">The page number wasn't in the photo. Add it here if you like.</p>}
      <div className="two">
        <label className="field">Servings<input type="number" min="1" max="100" required value={r.serves || ''} onChange={e => up({ serves: +e.target.value })} /></label>
        <label className="field">Minutes<input type="number" min="1" required={!inBook} value={r.mins || ''} onChange={e => up({ mins: +e.target.value })} /></label>
      </div>
      <label className="field">Ingredients, one per line<textarea rows={8} required={!inBook} value={r.i} onChange={e => up({ i: e.target.value })} placeholder={'200 g pasta\n1 tin tomatoes'} /></label>
      <label className="field">Method, one step per line<textarea rows={inBook && !r.s ? 4 : 11} required={!inBook} value={r.s} onChange={e => up({ s: e.target.value })} placeholder="Boil the pasta for 10 minutes." /></label>
      {inBook && <p className="hint">For a recipe you cook from the book, the time, ingredients and method can stay empty.</p>}
      <p className="hint">Times such as "10 minutes" become timers in cooking mode.</p>
      <label className="field">Tags<input value={r.t} onChange={e => up({ t: e.target.value })} placeholder="Vegetarian, Quick" /></label>
      <label className="field">Source<input value={r.source} onChange={e => up({ source: e.target.value })} placeholder="A website, or who it came from" /></label>
      <label className="field">Our notes<textarea rows={3} value={r.notes} onChange={e => up({ notes: e.target.value })} /></label>
      {!demo && !r.from && <ShareSwitch on={!!r.shared} set={on => up({ shared: on || undefined })} />}
      <button className="btn wide">{waiting.length ? 'Save and check next' : 'Save recipe'}</button>
      {old && <button type="button" className="btn quiet danger wide" onClick={() => { set({ recipes: recipes.filter(x => x.id !== id), plan: plan.filter(m => m.recipeId !== id) }, 'Recipe deleted'); location.replace('#/recipes') }}>Delete recipe</button>}
    </form>
  </div>
}

export function RecipePage({ id, servings }: { id: string; servings?: number }) {
  const { recipes, stock, plan } = useStore()
  const r = recipes.find(x => x.id === id)
  const [n, setN] = useState(servings || r?.serves || 2), [buy, setBuy] = useState(false), [day, setDay] = useState(false), [ate, setAte] = useState(false)
  if (!r) return <div className="empty"><h2>That recipe is gone</h2><a className="btn" href="#/recipes">All recipes</a></div>
  const ings = r.ings.map(parseIngredient).map(i => scale(i, n / r.serves)), { book, page } = bookOf(r), source = r.book === undefined && book ? '' : r.source
  return <div className="page recipe">
    <div className="hero" style={{ background: dishBg(r) }}>
      <button className="ico solid" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('recipes')}><Icon n="back" /></button>
      <span><button className="ico solid" aria-label="Favourite" aria-pressed={r.fav} onClick={() => set({ recipes: recipes.map(x => x.id === id ? { ...x, fav: !x.fav } : x) })}><Icon n="heart" fill={r.fav} /></button>
        <a className="ico solid" aria-label="Edit recipe" href={`#/edit/${id}`}><Icon n="pen" /></a></span>
      <Dish of={r} />
    </div>
    <div className="body">
      <h1>{r.title}</h1>
      {book && <a className="inbook" href={`#/${bookLink(book)}`}><Icon n="book" s={20} /><span>{book}</span>{page && <b>Page {page}</b>}</a>}
      <p className="meta">{r.mins > 0 && <><Icon n="clock" s={18} />{r.mins} min</>}{r.tags.map(t => <span key={t}>{t}</span>)}</p>
      <div className="acts">{r.steps.length > 0 && <a className="btn" href={`#/cook/${id}/${n}`}>Start cooking</a>}<button className={r.steps.length ? 'btn quiet' : 'btn'} onClick={() => setAte(true)}>We cooked this</button><button className="btn quiet" onClick={() => setDay(true)}>Plan it</button><ShareButton r={r} /></div>
      <From r={r} /><Stars r={r} />
      <div className="split">
        <section><div className="line"><h2>Ingredients</h2>{ings.length > 0 && <Stepper value={n} set={setN} label="Servings" />}</div>
          <ul className={ings.some(i => i.qty !== null) ? 'ings' : 'ings plain'}>{ings.map((i, k) => { const s = inKitchen(stock, i.name); return <li key={k}><b>{fmt(i)}</b><span>{i.name}{i.note && <small>, {i.note}</small>}</span>{have(stock, i.name) ? <em className={s?.level === 'low' ? 'low' : 'ok'}>{s?.level === 'low' ? 'Low' : 'Have it'}</em> : <em>Buy</em>}</li> })}</ul>
          {ings.length ? <button className="btn quiet wide" onClick={() => setBuy(true)}>Add to shopping list</button> : <p>None noted. <a className="inline" href={`#/edit/${id}`}>Add the main ones</a> to use this in shopping and suggestions.</p>}</section>
        <section><h2>Method</h2>{r.steps.length ? <ol className="steps">{r.steps.map((s, k) => <li key={k}>{s}</li>)}</ol> : <p>{book ? `Cook this one from the book${page ? `, page ${page}` : ''}.` : 'No method saved.'}</p>}
          {r.notes && <div className="note"><h3>Our notes</h3><p>{r.notes}</p></div>}
          <Source text={source} /><History r={r} /></section>
      </div>
    </div>
    {buy && <BuySheet ings={ings} close={() => setBuy(false)} />}
    {ate && <AfterCooking r={r} pickDate close={() => setAte(false)} done={() => setAte(false)} />}
    {day && <Sheet title="Which day?" onClose={() => setDay(false)}><div className="days">{Array.from({ length: 10 }, (_, k) => addDays(today(), k)).map(d => {
      const on = plan.filter(m => m.date === d)
      return <button key={d} onClick={() => { set({ plan: [...plan, { id: uid(), date: d, recipeId: id, servings: n }] }, `Planned for ${fromIso(d).toLocaleDateString('en-GB', { weekday: 'long' })}`); setDay(false) }}>
        <b>{d === today() ? 'Today' : fromIso(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric' })}</b><span>{on.map(m => m.text ?? recipes.find(x => x.id === m.recipeId)?.title).join(', ') || 'Free'}</span></button>
    })}</div></Sheet>}
  </div>
}

/** A second look by the slower, more careful reader. The first reading, with any changes made to it, can be put back. */
function Reread({ pages, r, up }: { pages: string[]; r: Form; up: (c: Partial<Form>) => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [before, setBefore] = useState<Partial<Form> | null>(null), now = useRef(r)
  now.current = r
  if (demo || scannedBy() === 'Claude') return null
  const read = async () => {
    setBusy(true); setErr('')
    try {
      const n = await importRecipe('scan', { images: pages.map(upload), careful: true }), { title, serves, mins, page, i, s, t } = now.current
      setBefore({ title, serves, mins, page, i, s, t })
      up({ title: n.title, serves: n.serves, mins: n.mins, page: n.page ?? page, i: n.ings.join('\n'), s: n.steps.join('\n\n'), t: n.tags.join(', ') })
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  return <div className="reread">{before ? <p role="status">Read again carefully. Still check it against the original.</p> : <p className="hint">If something looks wrong, a slower reader can try again. It uses as much of the day's allowance as four scans.</p>}
    {before ? <button type="button" className="btn quiet wide" onClick={() => { up(before); setBefore(null) }}>Put the first reading back</button>
      : <button type="button" className="btn quiet wide" disabled={busy} onClick={() => void read()}>{busy ? 'Reading carefully, up to a minute…' : 'Read again carefully'}</button>}
    {err && <p className="err" role="alert">{err}</p>}</div>
}

/** The recipe's picture: drawn from a photo of the dish, or one of the standard ones. */
function Drawing({ r, ings, saved, up }: { r: Recipe; ings: string; saved: { current: string }; up: (c: Partial<Recipe>) => void }) {
  const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const draw = async (photo: string) => {
    setFile(null); setBusy(true); setErr('')
    try { const look = await drawDish(upload(photo), r.title, ings.split('\n').map(l => parseIngredient(l).name).join(', ')); if (saved.current) lateLook(saved.current, look); else up({ look }) }
    catch (e) { if (saved.current) say("The drawing didn't work. Try again from Edit."); else setErr((e as Error).message) }
    setBusy(false)
  }
  return <div className="drawing"><div className="pic" style={{ background: dishBg(r) }}><Dish of={r} /></div>
    <div>{busy ? <p role="status">Drawing the dish… You can save without waiting.</p> : <>
      {!demo && lastPhoto && !r.look && <button type="button" className="btn" onClick={() => setFile(lastPhoto)}>Draw from the page</button>}
      {!demo && <label className="btn quiet file">{r.look ? 'Another photo' : 'Draw from a photo'}<input type="file" accept="image/*" onChange={e => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>}
      <button type="button" className="btn quiet" onClick={() => up({ look: undefined, art: r.art + 1 })}>Standard picture</button></>}
      {err && <p className="err" role="alert">{err}</p>}</div>
    {file && <Sheet title="Frame the dish" onClose={() => setFile(null)}><Frame file={file} hint="Drag the corners to fit just the food." use={p => void draw(p)} skip={bad => { setFile(null); if (bad) setErr("That photo couldn't be opened.") }} /></Sheet>}
  </div>
}

/** Review what a recipe or a week needs before it goes on the list. */
export function BuySheet({ ings, close }: { ings: Ingredient[]; close: () => void }) {
  const { stock } = useStore()
  const all = addToList([], ings.filter(i => i.name && i.name.toLowerCase() !== 'water').map(i => ({ name: i.name, amounts: [{ qty: i.qty, unit: i.unit }] })))
  const [on, setOn] = useState(() => new Set(all.filter(i => inKitchen(stock, i.name)?.level !== 'plenty').map(i => i.name)))
  const flip = (n: string) => { const s = new Set(on); s.has(n) ? s.delete(n) : s.add(n); setOn(s) }
  const group = (title: string, items: typeof all) => items.length > 0 && <><h3>{title}</h3><ul className="rows">{items.map(i => <li key={i.name}><Check on={on.has(i.name)} onChange={() => flip(i.name)}><span>{i.name}</span></Check><span className="amt">{fmtAll(i.amounts)}</span></li>)}</ul></>
  const got = (n: string) => inKitchen(stock, n)?.level === 'plenty'
  return <Sheet title="Add to shopping list" onClose={close}>
    <div className="buy">{group('To buy', all.filter(i => !got(i.name)))}{group('Already in the kitchen', all.filter(i => got(i.name)))}</div>
    <button className="btn wide" disabled={!on.size} onClick={() => { addItems(all.filter(i => on.has(i.name))); close() }}>{on.size ? `Add ${on.size} ${on.size === 1 ? 'item' : 'items'}` : 'Nothing selected'}</button>
  </Sheet>
}

/** What can we make? Recipes that need little or no shopping. */
export function Make() {
  const { recipes, stock } = useStore(), ideas = canMake(recipes, stock)
  const group = (title: string, from: number, to: number) => { const it = ideas.filter(i => i.need.length >= from && i.need.length <= to); return it.length > 0 && <section key={title}><h2>{title}</h2>
    <ul className="ideas">{it.map(({ r, need, uses }) => <li key={r.id}><a href={`#/recipe/${r.id}`}><i style={{ background: dishBg(r) }}><Dish of={r} /></i><span><b>{r.title}</b>
      {uses.length > 0 && <em>Uses up {uses.map(u => u.name.toLowerCase()).join(' and ')}</em>}<small>{need.length ? `Buy ${need.join(', ').toLowerCase()}` : r.mins > 0 && `${r.mins} min`}{whereIn(r) && <><br />{whereIn(r)}</>}</small></span></a></li>)}</ul></section> }
  return <><header className="top"><div className="line"><h1>What can we make?</h1></div></header><main>
    {!stock.some(s => s.level !== 'out') ? <div className="empty"><h2>The kitchen is empty</h2><p>Add what you have at home, and this will show the recipes you can cook with it.</p><a className="btn" href="#/kitchen">Go to the kitchen</a></div>
      : !ideas.length ? <div className="empty"><h2>Nothing close yet</h2><p>None of your recipes can be made with four or fewer things to buy. Add more of what you have at home, or more recipes.</p><a className="btn" href="#/recipes">All recipes</a></div>
      : <div className="cols">{group('You have everything', 0, 0)}{group('One or two things to buy', 1, 2)}{group('A little more to buy', 3, 4)}</div>}</main></>
}
