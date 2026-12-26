import { useEffect, useState, type ReactNode } from 'react'
import { enter, house, isOwner, say, useNet } from './store.ts'
import { go, Icon, Sheet } from './ui.tsx'

type Friend = { id: string; name: string; since: number }
type Invite = { id: number; name: string; until: number }
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
const msg = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Try again.'

/** Something to pass on: shared through the phone's own menu, or copied. */
function PassOn({ show, text }: { show: string; text: string }) {
  const [did, setDid] = useState('Copy') // shown on the button: a message would be hidden behind an open sheet
  const copy = async () => { try { await navigator.clipboard.writeText(show); setDid('Copied') } catch { setDid('Press and hold it to copy') } }
  const send = async () => { try { await navigator.share({ text }) } catch { /* closed */ } }
  return <><output className="code">{show}</output><div className="acts">{typeof navigator.share === 'function' && <button type="button" className="btn" onClick={() => void send()}>Send</button>}<button type="button" className="btn quiet" aria-live="polite" onClick={() => void copy()}>{did}</button></div></>
}
const codeText = (code: string) => `Two Spoons: open ${location.origin} and enter our household code: ${code}`

/** Runs one request at a time and shows what went wrong. */
function useAsk() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(msg(e)) } finally { setBusy(false) } }
  return { busy, run, clear: () => setErr(''), error: err && <p className="err" role="alert">{err}</p> }
}

export function HouseholdPage() {
  const net = useNet(), owner = isOwner()
  return <div className="page"><nav className="bar"><button className="ico" aria-label="Back" onClick={() => history.length > 1 ? history.back() : go('kitchen')}><Icon n="back" /></button><h1>{owner ? 'Friends and family' : 'Your household'}</h1></nav>
    <div className="form">{net === 'starting' ? <p>Connecting…</p> : net === 'offline' ? <p>This needs a connection. Try again when you are back online.</p> : owner ? <Friends /> : <Ours />}</div></div>
}

function Ours() {
  const [d, setD] = useState<{ name: string; code: string }>(), { run, error } = useAsk()
  useEffect(() => { void run(async () => setD(await house('house'))) }, [])
  return <>{error}{d && <><h2>{d.name}</h2><p>Everyone at home signs in with this code and sees the same lists and recipes. Only give it to people you live with.</p>
    <PassOn show={d.code} text={codeText(d.code)} /><p className="hint">Keep a copy somewhere safe. If you lose it, whoever invited you can make a new one.</p>
    <p className="hint">Whoever invited you runs this app. They can see your household's name, when it was last used, how much it stores, how many recipes and photo readings it has, and how often shared recipes are saved. The app doesn't show them your lists or private recipes.</p></>}</>
}

type Open = { what: 'invite' } | { what: 'link'; name: string; link: string; days: number } | { what: 'friend' | 'remove' | 'recode'; f: Friend } | { what: 'code'; f: Friend; code: string }
function Friends() {
  const [d, setD] = useState<{ friends: Friend[]; invites: Invite[] }>(), [open, setOpen] = useState<Open | null>(null), [name, setName] = useState('')
  const page = useAsk(), act = useAsk()
  const load = async () => setD(await house('house'))
  const show = (o: Open | null) => { act.clear(); setOpen(o) }
  useEffect(() => { void page.run(load) }, [])
  const invite = () => act.run(async () => { const r = await house<{ link: string; days: number }>('friends/invite', { name }); setOpen({ what: 'link', name: name.trim(), ...r }); setName(''); await load() })
  const cancel = (i: Invite) => page.run(async () => { await house('friends/cancel', { id: i.id }); await load(); say('Invite cancelled') })
  const remove = (f: Friend) => act.run(async () => { await house('friends/remove', { id: f.id }); setOpen(null); await load(); say(`${f.name} removed`) })
  const recode = (f: Friend) => act.run(async () => { const r = await house<{ code: string }>('friends/code', { id: f.id }); setOpen({ what: 'code', f, ...r }) })
  const sheet = (title: string, body: ReactNode) => <Sheet key={open!.what} title={title} onClose={() => show(null)}>{body}{act.error}</Sheet>
  return <>
    <p>Invite people to have their own Two Spoons. Each household has its own lists, recipes, plan and kitchen, and can't see yours. Recipes you choose to share go into one collection that every household can see.</p>
    <button className="btn wide" onClick={() => show({ what: 'invite' })}>Invite a household</button>
    {page.error}
    {d && d.friends.length > 0 && <section><h2>Households</h2><ul className="rows">{d.friends.map(f => <li key={f.id}><button className="name" onClick={() => show({ what: 'friend', f })}><b>{f.name}</b><small>Joined {day(f.since)}</small></button><Icon n="next" s={20} /></li>)}</ul></section>}
    {d && d.invites.length > 0 && <section><h2>Waiting to join</h2><ul className="rows">{d.invites.map(i => <li key={i.id}><span className="name"><b>{i.name}</b><small>Link works until {day(i.until)}</small></span><button className="btn quiet small" disabled={page.busy} aria-label={`Cancel the invite for ${i.name}`} onClick={() => void cancel(i)}>Cancel</button></li>)}</ul></section>}
    <p className="hint">For someone in your own home, share your own household code instead.</p>
    {open?.what === 'invite' && sheet('Invite a household', <form onSubmit={e => { e.preventDefault(); void invite() }}><label className="field">Who is it for?<input required maxLength={40} autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Sam and Alex" /></label><button className="btn wide" disabled={act.busy}>{act.busy ? 'Making the link…' : 'Make an invite link'}</button></form>)}
    {open?.what === 'link' && sheet(`Invite for ${open.name}`, <><p>Send this link. It works once, for {open.days} days, and isn't shown again.</p><PassOn show={open.link} text={`Here's your invite to Two Spoons, for shopping lists, recipes and meal plans: ${open.link}`} /></>)}
    {open?.what === 'friend' && sheet(open.f.name, <div className="acts"><button className="btn quiet" onClick={() => show({ what: 'recode', f: open.f })}>They lost their code</button><button className="btn quiet danger" onClick={() => show({ what: 'remove', f: open.f })}>Remove household</button></div>)}
    {open?.what === 'recode' && sheet('Make a new code?', <><p>{open.f.name} will be signed out on every phone, and will need the new code to get back in. Nothing they saved is lost.</p><button className="btn wide" disabled={act.busy} onClick={() => void recode(open.f)}>{act.busy ? 'Making it…' : 'Make a new code'}</button></>)}
    {open?.what === 'code' && sheet(`New code for ${open.f.name}`, <><p>Send them this. It isn't shown to you again, but they can always find it in their Kitchen menu.</p><PassOn show={open.code} text={codeText(open.code)} /></>)}
    {open?.what === 'remove' && sheet(`Remove ${open.f.name}?`, <><p>This permanently deletes all their recipes, lists, plans and kitchen. It can't be undone. Ask them to save a backup first.</p><div className="acts"><button className="btn quiet" onClick={() => show(null)}>Keep it</button><button className="btn quiet danger" disabled={act.busy} onClick={() => void remove(open.f)}>{act.busy ? 'Removing…' : 'Delete everything'}</button></div></>)}
  </>
}

/** Where an invite link leads. */
export function Join({ token, done }: { token: string; done: () => void }) {
  const net = useNet(), [name, setName] = useState(''), [made, setMade] = useState<{ name: string; code: string }>(), { busy, run, error } = useAsk()
  const start = () => { enter(); done() }
  return <main className="gate"><img src="./icon.svg" alt="" /><h1>Two Spoons</h1>
    {made ? <><p>Welcome, {made.name}. This is your household code. Keep it safe, and give it to anyone you live with.</p><div className="passon"><PassOn show={made.code} text={codeText(made.code)} /></div>
        <p>On an iPhone, add this page to your Home Screen first, then open it there and enter the code.</p><button className="btn" onClick={start}>Start</button></>
      : net === 'login' ? <><p>You've been invited to share shopping, recipes, meal plans and your kitchen with the people you live with.</p>
        <form onSubmit={e => { e.preventDefault(); void run(async () => setMade(await house('join', { token, name }))) }}><label className="field">Name your household<input required maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="The Smiths" /></label>
          {error}<button className="btn" disabled={busy}>{busy ? 'Setting up…' : 'Create our household'}</button></form>
        <p className="hint">Whoever invited you runs this app. They can see your household's name, when it was last used, how much it stores, how many recipes and photo readings it has, and how often shared recipes are saved. The app doesn't show them your lists or private recipes, although everything is stored in their account.</p></>
      : net === 'starting' ? <p>Opening your invite…</p>
      : net === 'offline' ? <p>This needs a connection. It will open when you are back online.</p>
      : net === 'setup' ? <p>This app isn't ready yet. Ask whoever invited you.</p>
      : <><p>This phone already belongs to a household, so the invite hasn't been used. Send the link to the person it's for, or sign out here first.</p><button className="btn" onClick={done}>Open Two Spoons</button></>}</main>
}
