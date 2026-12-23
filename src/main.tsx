import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/gabarito'
import '@fontsource-variable/figtree'
import './style.css'
import { useStore, useToast } from './store.ts'
import { Shop } from './Shop.tsx'
import { EditRecipe, RecipePage, Recipes } from './Recipes.tsx'
import { Plan } from './Plan.tsx'
import { Kitchen } from './Kitchen.tsx'
import { Cook } from './Cook.tsx'
import { Icon, Timers, useRoute } from './ui.tsx'

const TABS = [['list', 'Shopping', 'list'], ['recipes', 'Recipes', 'book'], ['plan', 'Plan', 'cal'], ['kitchen', 'Kitchen', 'jar']]
function App() {
  const route = useRoute(), [page, id, n] = route.split('/'), toast = useToast(), left = useStore().list.filter(i => !i.done).length
  useEffect(() => { scrollTo(0, 0) }, [route])
  const tab = page === 'recipe' || page === 'edit' ? 'recipes' : page
  const cook = page === 'cook'
  return <div className={cook ? 'app full' : 'app'}>
    <div className="view">{cook ? <Cook key={id} id={id} servings={+n} /> : page === 'recipe' ? <RecipePage key={route} id={id} servings={+n} /> : page === 'edit' ? <EditRecipe key={id} id={id} />
      : page === 'recipes' ? <Recipes /> : page === 'plan' ? <Plan /> : page === 'kitchen' ? <Kitchen /> : <Shop />}</div>
    {!cook && <div className="foot"><Timers /><nav className="tabs" aria-label="Main">{TABS.map(([to, t, ic]) => <a key={to} href={`#/${to}`} aria-current={tab === to ? 'page' : undefined}><Icon n={ic} />{t}{to === 'list' && left > 0 && <em aria-label={`${left} items`}>{left}</em>}</a>)}</nav></div>}
    {toast && <div className="toast" role="status" key={toast.n}><span>{toast.msg}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}</div>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App />)
