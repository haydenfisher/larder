import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/gabarito'
import '@fontsource-variable/figtree'
import './style.css'
import { demo, login, useNet, useStore, useToast } from './store.ts'
import { Shop } from './Shop.tsx'
import { EditRecipe, Make, RecipePage, Recipes } from './Recipes.tsx'
import { Books } from './Books.tsx'
import { BatchPage } from './Batch.tsx'
import { Plan } from './Plan.tsx'
import { Kitchen } from './Kitchen.tsx'
import { Cook } from './Cook.tsx'
import { ShareSeveral, SharedPage } from './Sharing.tsx'
import { Dashboard } from './Dashboard.tsx'
import { HouseholdPage, Join } from './Household.tsx'
import { Icon, Timers, useRoute } from './ui.tsx'

const TABS = [['list', 'Shopping', 'list'], ['recipes', 'Recipes', 'book'], ['plan', 'Plan', 'cal'], ['kitchen', 'Kitchen', 'jar']]
function Gate({ setup }: { setup: boolean }) {
  const [code, setCode] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false)
  return <main className="gate"><img src="./icon.svg" alt="" /><h1>Two Spoons</h1>{setup ? <p>Nearly there. The household code still needs to be set in Cloudflare.</p> : <>
    <p>Enter your household code. This phone will remember it.</p>
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); setErr(await login(code)); setBusy(false) }}>
      <label className="field">Household code<input type="password" autoComplete="current-password" required value={code} onChange={e => setCode(e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}<button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Open'}</button></form></>}</main>
}

function App() {
  const route = useRoute(), [page, id, n] = route.split('/'), toast = useToast(), net = useNet(), left = useStore().list.filter(i => !i.done).length
  const [invite, setInvite] = useState('')
  useEffect(() => { scrollTo(0, 0) }, [route])
  // Take the invite out of the address, or a Home Screen icon made from it would reopen a used invite for ever.
  useEffect(() => { if (!demo && page === 'join') { setInvite(id); history.replaceState(null, '', '#/list') } }, [page, id])
  if (!demo && (invite || page === 'join')) return <Join token={invite || id} done={() => setInvite('')} />
  if (!demo && (net === 'login' || net === 'setup')) return <Gate setup={net === 'setup'} />
  const tab = page === 'recipe' || page === 'edit' || page === 'make' || page === 'batch' || page === 'books' || page === 'shared' || page === 'share' ? 'recipes' : page === 'household' || page === 'dashboard' ? 'kitchen' : page
  const cook = page === 'cook'
  return <div className={cook ? 'app full' : 'app'}>
    <div className="view">{cook ? <Cook key={id} id={id} servings={+n} /> : page === 'recipe' ? <RecipePage key={route} id={id} servings={+n} /> : page === 'edit' ? <EditRecipe key={id} id={id} />
      : page === 'recipes' ? <Recipes /> : page === 'make' ? <Make /> : page === 'batch' ? <BatchPage /> : page === 'books' ? <Books key={route} name={id} /> : page === 'plan' ? <Plan /> : page === 'shared' && !demo ? <SharedPage key={route} id={id} /> : page === 'share' && !demo ? <ShareSeveral /> : page === 'dashboard' && !demo ? <Dashboard /> : page === 'household' && !demo ? <HouseholdPage /> : page === 'kitchen' ? <Kitchen /> : <Shop />}</div>
    {!cook && <div className="foot">{demo && <p className="net">Preview with sample data. This copy does not sync.</p>}{!demo && net === 'offline' && <p className="net" role="status">Offline. Changes are saved here and shared later.</p>}<Timers /><nav className="tabs" aria-label="Main">{TABS.map(([to, t, ic]) => <a key={to} href={`#/${to}`} aria-current={tab === to ? 'page' : undefined}><Icon n={ic} />{t}{to === 'list' && left > 0 && <em aria-label={`${left} items`}>{left}</em>}</a>)}</nav></div>}
    {toast && <div className="toast" role="status" key={toast.n}><span>{toast.msg}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}</div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App />)
if (!demo && import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js')
