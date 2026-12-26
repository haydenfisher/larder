import { useState } from 'react'
import { uid, type Recipe } from './lib.ts'
import { bookOf, books, spellBook } from './meals.ts'
import { demo, say, set, useStore } from './store.ts'
import { ShareSwitch } from './Sharing.tsx'
import { Dish, dishBg, go, Icon, Sheet } from './ui.tsx'

export const bookLink = (name: string) => `books/${encodeURIComponent(name)}`
const title = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
const count = (n: number) => `${n} ${n === 1 ? 'recipe' : 'recipes'}`

/** A book's name, with the ones already used a tap away. */
export function BookField({ value, set, hint = '' }: { value: string; set: (b: string) => void; hint?: string }) {
  const all = books(useStore().recipes).map(b => b.name), typed = value.trim().toLowerCase()
  const near = all.some(b => b.toLowerCase() === typed) ? [] : all.filter(b => b.toLowerCase().includes(typed)).slice(0, 6)
  return <div className="bookfield"><label className="field">Cookbook<input value={value} onChange={e => set(e.target.value)} placeholder={hint} autoComplete="off" /></label>
    {near.length > 0 && <div className="chips often" role="group" aria-label="Your cookbooks">{near.map(b => <button key={b} type="button" onClick={() => set(b)}>{b}</button>)}</div>}</div>
}
export const PageField = ({ value, set }: { value?: number; set: (n?: number) => void }) =>
  <label className="field">Page<input type="number" inputMode="numeric" min="1" max="9999" value={value ?? ''} onChange={e => set(+e.target.value || undefined)} /></label>

/** Note where a recipe is without copying it out. */
export function QuickBook({ book: from = '', done }: { book?: string; done: () => void }) {
  const { recipes } = useStore()
  const [book, setBook] = useState(from), [page, setPage] = useState<number>(), [name, setName] = useState(''), [ings, setIngs] = useState(''), [shared, setShared] = useState(false)
  const save = (more: boolean) => {
    const lines = ings.split(ings.includes('\n') ? '\n' : ',').map(s => s.trim()).filter(Boolean)
    const r: Recipe = { id: uid(), title: name.trim(), serves: 2, mins: 0, tags: [], ings: lines, steps: [], source: '', notes: '', fav: false, art: Math.floor(Math.random() * 8), book: spellBook(recipes, book), page, ...(shared ? { shared } : {}) }
    set({ recipes: [r, ...recipes] }, `${r.title} saved`)
    if (more) { setPage(undefined); setName(''); setIngs(''); document.getElementById('quick-name')?.focus() } else { done(); go(`recipe/${r.id}`) }
  }
  return <form onSubmit={e => { e.preventDefault(); save((e.nativeEvent as SubmitEvent).submitter?.id === 'quick-more') }}>
    <BookField value={book} set={setBook} />
    <div className="named"><label className="field">Recipe name<input id="quick-name" required value={name} onChange={e => setName(e.target.value)} /></label><PageField value={page} set={setPage} /></div>
    <label className="field">Main ingredients<textarea rows={2} value={ings} onChange={e => setIngs(e.target.value)} placeholder="Chicken thighs, lemons, rice" /></label>
    <p className="hint">Ingredients are optional. They let this recipe show up in "What can we make?" and go on the shopping list.</p>
    {!demo && <ShareSwitch on={shared} set={setShared} />}
    <button className="btn wide" disabled={!book.trim()}>Save</button><button id="quick-more" className="btn quiet wide" disabled={!book.trim()}>Save and add another</button>
  </form>
}

const Row = ({ r }: { r: Recipe }) => { const { page } = bookOf(r); return <li><a href={`#/recipe/${r.id}`}><i style={{ background: dishBg(r) }}><Dish of={r} /></i><span><b>{r.title}</b>{r.mins > 0 && <small>{r.mins} min</small>}</span><small className="pageno">{page ? `p. ${page}` : 'No page'}</small></a></li> }

export function Books({ name = '' }: { name?: string }) {
  const { recipes } = useStore(), all = books(recipes), want = title(name), b = all.find(x => x.name.toLowerCase() === want.toLowerCase())
  const [adding, setAdding] = useState(false), [rename, setRename] = useState<string | null>(null)
  const saveName = () => {
    const to = rename!.trim(), ids = new Set(b!.recipes.map(r => r.id)); if (!to) return
    const book = to.toLowerCase() === b!.name.toLowerCase() ? to : spellBook(recipes, to)
    set({ recipes: recipes.map(r => ids.has(r.id) ? { ...r, ...bookOf(r), book, source: r.book === undefined ? '' : r.source } : r) }); say('Cookbook renamed')
    setRename(null); location.replace('#/' + bookLink(book))
  }
  return <div className="page"><nav className="bar"><button className="ico" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go(name ? 'books' : 'recipes')}><Icon n="back" /></button><h1>{name ? b?.name ?? want : 'Cookbooks'}</h1></nav>
    <div className="form">
      {!name && (all.length ? <ul className="ideas">{all.map(x => <li key={x.name}><a href={`#/${bookLink(x.name)}`}><i style={{ background: dishBg(x.recipes[0]) }}><Dish of={x.recipes[0]} /></i><span><b>{x.name}</b><small>{count(x.recipes.length)}</small></span><Icon n="next" s={20} /></a></li>)}</ul>
        : <div className="empty"><h2>No cookbooks yet</h2><p>Add the book when you scan a recipe, or note down where a favourite is.</p></div>)}
      {name && (b ? <ul className="ideas">{b.recipes.map(r => <Row key={r.id} r={r} />)}</ul> : <div className="empty"><h2>No recipes from this book</h2></div>)}
      <button className="btn wide" onClick={() => setAdding(true)}>{name ? 'Add a recipe from this book' : 'Note a recipe in a book'}</button>
      {b && name && <button className="btn quiet wide" onClick={() => setRename(b.name)}>Rename this book</button>}
    </div>
    {adding && <Sheet title="Recipe in a book" onClose={() => setAdding(false)}><QuickBook book={b?.name ?? want} done={() => setAdding(false)} /></Sheet>}
    {rename !== null && <Sheet title="Rename this book" onClose={() => setRename(null)}><form onSubmit={e => { e.preventDefault(); saveName() }}><label className="field">Name<input required value={rename} onChange={e => setRename(e.target.value)} /></label><button className="btn wide">Save</button></form></Sheet>}
  </div>
}
