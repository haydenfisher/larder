import { useSyncExternalStore } from 'react'
import { addToList, aisleOf, findStock, foodId, isFood, placeFor, uid, upsertFood, type Amount, type Level, type Stock } from './lib.ts'
import { cooksOf, withCooks } from './meals.ts'
import type { Shared } from './shared.ts'
import type { Look } from './look.ts'
import { RECIPES, seed, type State } from './data.ts'
import { apply, COLLECTIONS, diff, enqueue, refill, validOps, type Op, type Queued } from './sync.ts'

// Changes show at once and are saved on the phone. In the shared app they also queue until the server confirms them.
export const demo = __DEMO__
const KEY = demo ? 'larder-v1' : 'two-spoons-v1', QUEUE = 'two-spoons-queue', SINCE = 'two-spoons-since-3', HOUSE = 'two-spoons-house', BEFORE = 'two-spoons-before'
const read = <T,>(k: string, or: () => T): T => { try { return JSON.parse(localStorage.getItem(k)!) ?? or() } catch { return or() } }
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))
const empty = (): State => ({ recipes: [], list: [], plan: [], stock: [], foods: [] })
let state: State = { ...empty(), ...read(KEY, demo ? seed : empty) } // fills in anything older versions lacked
let toast: { msg: string; undo?: () => void; n: number } | null = null
let n = 0, hide = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const save = () => write(KEY, state)
save()
// Another tab signed in to a different household, or signed out: start again from what it left.
addEventListener('storage', e => { if (e.key === HOUSE && e.oldValue && e.newValue !== e.oldValue) location.reload() })
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { state = { ...empty(), ...JSON.parse(e.newValue) }; emit() } })

export const get = () => state
export const useStore = () => useSyncExternalStore(sub, get)
export const useToast = () => useSyncExternalStore(sub, () => toast)
export const clearToast = () => { toast = null; emit() }
export function say(msg: string, undo?: () => void) {
  toast = { msg, undo, n: ++n }; clearTimeout(hide); hide = window.setTimeout(clearToast, 5000); emit()
}
function commit(ops: Op[]) {
  state = apply(state, ops); save()
  if (!demo && ops.length) { write(QUEUE, enqueue(queue(), ops.map(o => ({ ...o, k: uid() })))); flush() }
}
/** Apply a change. With a message, show it with an Undo button that reverses this change only. */
export function set(change: Partial<State>, msg?: string) {
  const before = state, after = { ...state, ...change }
  commit(diff(before, after))
  if (msg) say(msg, () => { commit(diff(after, before)); clearToast() }); else emit()
}
export const reset = (clear = false) => set(clear ? empty() : seed(), clear ? 'Everything cleared' : 'Sample data restored')
export const addSamples = () => set({ recipes: [...state.recipes, ...RECIPES.filter(r => !state.recipes.some(x => x.id === r.id))] }, 'Sample recipes added')

// ---- connection to the shared household ----
export type Net = 'starting' | 'login' | 'offline' | 'live' | 'setup'
let net: Net = 'starting', scanner = 'Cloudflare', owner = localStorage.getItem('two-spoons-house') === 'home'
export const isOwner = () => owner
let ourName = ''
export const named = () => !owner || !!ourName
export const useNet = () => useSyncExternalStore(sub, () => net)
export const scannedBy = () => scanner
const setNet = (x: Net) => { if (net !== x) { net = x; emit() } }
const queue = (): Queued[] => read(QUEUE, () => [])
export const unsent = () => queue().length
let ws: WebSocket | undefined, ready = false, wait = 1000, timer = 0, busy = false, pong = 0

function flush() {
  if (!ready || ws?.readyState !== WebSocket.OPEN) return
  const q = queue().slice(0, 100)
  if (q.length) ws.send(JSON.stringify({ t: 'ops', ks: q.map(o => o.k), ops: q.map(({ c, id, v }) => ({ c, id, v })) }))
}
function receive(e: MessageEvent) {
  if (e.data === 'pong') { clearTimeout(pong); return }
  const m = JSON.parse(e.data) as { t: string; ops?: Op[]; ks?: string[]; seq?: number; fresh?: boolean }
  if (m.fresh) { write(BEFORE, state); state = refill(empty(), [], queue()) } // keeps the replaced copy, just in case
  if (m.t === 'ops') {
    const mine = queue() // a record with an unsent change here keeps that change
    state = apply(state, m.ops!.filter(o => !mine.some(q => q.c === o.c && q.id === o.id))); save()
    if (ready && m.seq) write(SINCE, m.seq)
  } else if (m.t === 'ready') { ready = true; wait = 1000; save(); write(SINCE, m.seq); setNet('live'); flush() }
  else if (m.t === 'ack' || m.t === 'bad') {
    write(QUEUE, queue().filter(q => !m.ks!.includes(q.k)))
    if (m.seq) write(SINCE, m.seq)
    if (m.t === 'bad') say("One change couldn't be shared")
    if (queue().length) flush()
  }
  emit()
}
function retry() { clearTimeout(timer); timer = window.setTimeout(connect, wait); wait = Math.min(wait * 2, 30_000) }
export async function connect() {
  if (demo || busy || (ws && ws.readyState <= WebSocket.OPEN)) return
  busy = true; clearTimeout(timer)
  try {
    const r = await fetch('/api/me', { signal: AbortSignal.timeout(8000) })
    if (r.status === 401) return setNet('login')
    if (r.status === 503) return setNet('setup')
    if (!r.ok) throw 0
    const me = await r.json() as { reader?: string; build?: string; house?: string; name?: string }
    // Never mix households: what was saved here for another one is dropped before anything is sent. Phones from before there were several are the owner's.
    const now = me.house ?? 'home', was = localStorage.getItem(HOUSE) ?? 'home'
    if (now !== was) forget()
    localStorage.setItem(HOUSE, now); owner = now === 'home'; ourName = me.name ?? ''
    scanner = me.reader ?? scanner; newest = me.build ?? newest; update()
    const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/sync`)
    ready = false
    s.onopen = () => s.send(JSON.stringify({ t: 'hello', since: read(SINCE, () => 0), cs: COLLECTIONS }))
    s.onmessage = e => { if (s === ws) receive(e) }
    s.onclose = () => { if (s !== ws) return; ws = undefined; ready = false; if (net !== 'login') { setNet('offline'); retry() } }
  } catch { setNet('offline'); retry() } finally { busy = false }
}
/** Move an open app to the newest version, but never while someone is typing or cooking. */
const build = document.querySelector<HTMLScriptElement>('script[type=module][src*="index-"]')?.src.split('/').pop()
let newest = build
/** Set by the batch scanner: whether photos would be lost by reloading, and how to forget them on sign-out. */
export const hold = { busy: () => false, clear: () => {} }
function update() {
  if (!build || !newest || newest === build || sessionStorage.getItem('tried') === newest) return
  if (hold.busy() || document.querySelector('dialog[open]') || /^#\/(edit|cook)/.test(location.hash) || (document.activeElement as HTMLInputElement | null)?.value) return
  sessionStorage.setItem('tried', newest); location.reload()
}
/** Phones often leave a dead connection open after sleeping, so check it answers. */
function check() {
  if (document.visibilityState !== 'visible') return
  update()
  if (ws?.readyState === WebSocket.OPEN) {
    const s = ws; clearTimeout(pong); s.send('ping')
    pong = window.setTimeout(() => { if (s === ws) { ws = undefined; ready = false; s.close(); setNet('offline'); wait = 1000; void connect() } }, 5000)
  } else if (net !== 'login' && net !== 'setup') { wait = 1000; void connect() }
}
if (!demo) {
  void connect()
  document.addEventListener('visibilitychange', check); addEventListener('online', check); setInterval(check, 30_000)
}
const post = (path: string, body: unknown, ms = 15_000) =>
  fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) })
export async function login(code: string): Promise<string | null> {
  try {
    const r = await post('/api/login', { code })
    if (!r.ok) return (await r.json()).error
    setNet('starting'); void connect(); return null
  } catch { return "Couldn't connect. Check your signal and try again." }
}
/** Remove everything this phone holds for the household. */
function forget() {
  state = empty(); for (const k of [KEY, QUEUE, SINCE, HOUSE, BEFORE]) localStorage.removeItem(k)
  hold.clear(); setMe(''); pool = null
}
export async function logout() {
  try { await post('/api/logout', {}) } catch { return say("Couldn't sign out while offline") }
  const s = ws; ws = undefined; ready = false; s?.close(); clearTimeout(timer)
  forget()
  setNet('login'); emit()
}
/** Ask the server about households. Errors are worded for showing. */
export async function house<T>(path: string, body?: object): Promise<T> {
  let r: Response
  try { r = body ? await post('/api/' + path, body) : await fetch('/api/' + path, { signal: AbortSignal.timeout(15_000) }) } catch { throw new Error("Couldn't connect. Check your signal and try again.") }
  const d = await r.json().catch(() => ({ error: 'Something went wrong. Try again.' }))
  if (r.status === 401) setNet('login')
  if (!r.ok) throw new Error(d.error)
  return d
}
export const nameUs = async (name: string) => { ourName = (await house<{ name: string }>('house/name', { name })).name }
// ---- recipes shared between households ----
let pool: Shared[] | null = null
export const pooled = () => pool
export const loadShared = async () => pool = (await house<{ recipes: Shared[] }>('shared')).recipes
/** The record carries the choice, so it syncs, undoes and works offline like any other change. */
export const share = (ids: string[], on: boolean, msg?: string) => set({ recipes: state.recipes.map(r => ids.includes(r.id) && !!r.shared !== on ? { ...r, shared: on || undefined } : r) }, msg)
export const enter = () => { setNet('starting'); void connect() }
async function ask<T>(kind: string, body: unknown): Promise<T> {
  let r: Response
  try { r = await post('/api/import/' + kind, body, 120_000) } catch { throw new Error("Couldn't connect. Check your signal and try again.") }
  const d = await r.json().catch(() => ({ error: 'Something went wrong. Try again.' }))
  if (r.status === 401) setNet('login')
  if (!r.ok) throw new Error(d.error)
  return d
}
export type Imported = { title: string; serves: number; mins: number; tags: string[]; ings: string[]; steps: string[]; source: string; book?: string; page?: number }
export const importRecipe = async (kind: 'link' | 'scan', body: unknown) => (await ask<{ recipe: Imported }>(kind, body)).recipe
export const readShelves = async (images: object[]) => (await ask<{ items: { name: string; place: string }[] }>('kitchen', { images })).items
export const drawDish = async (image: object, title: string, ings: string) => (await ask<{ look: Look }>('drawing', { images: [image], title, ings })).look

export function addItems(items: { name: string; amounts: Amount[] }[], quiet = false) {
  if (!items.length) return
  set({ list: addToList(state.list, items, state.foods) }, quiet ? undefined : `${items.length === 1 ? items[0].name : items.length + ' items'} added to the list`)
}

/** Changing a level also puts a staple on the list once it runs low. */
export function setLevels(changes: Record<string, Level>, done?: string, also: Partial<State> = {}, extra: Stock[] = []) {
  const stock = state.stock.map(s => changes[s.id] ? { ...s, level: changes[s.id], useBy: changes[s.id] === 'out' ? undefined : s.useBy } : s)
  const need = state.stock.filter(s => s.staple && s.level === 'plenty' && changes[s.id] && changes[s.id] !== 'plenty')
  const msg = need.length ? `${need.map(s => s.name).join(', ')} added to the list` : done
  set({ ...also, stock: [...stock, ...extra], list: addToList(state.list, need.map(s => ({ name: s.name, amounts: [] })), state.foods) }, msg)
}
/** A meal was cooked: note the date, what ran down and any leftovers, all undone together. */
export const cooked = (id: string, date: string, levels: Record<string, Level>, left?: Stock) =>
  setLevels(levels, left ? 'Meal and leftovers saved' : 'Meal saved', { recipes: state.recipes.map(r => r.id === id ? withCooks(r, [...cooksOf(r), date]) : r) }, left ? [left] : [])

// ---- whose phone this is, for ratings ----
const ME = 'two-spoons-me'
let me = localStorage.getItem(ME) ?? ''
export const useMe = () => useSyncExternalStore(sub, () => me)
export const setMe = (name: string) => { me = name.trim(); localStorage.setItem(ME, me); emit() }

/** Move ticked shopping into the kitchen. Household items are just cleared. */
export function putAway() {
  const done = state.list.filter(i => i.done)
  const food = done.filter(i => isFood(aisleOf(i, state.foods)))
  let stock = [...state.stock]
  for (const i of food) {
    const s = findStock(stock, i.name)
    stock = s ? stock.map(x => x.id === s.id ? { ...x, level: 'plenty' as const, useBy: undefined } : x)
      : [...stock, { id: uid(), name: i.name, place: placeFor(aisleOf(i, state.foods)), level: 'plenty', staple: false }]
  }
  let foods = state.foods // count what is bought, to suggest weekly items
  for (const i of done) foods = upsertFood(foods, i.name, { bought: (foods.find(f => f.id === foodId(i.name))?.bought ?? 0) + 1 })
  set({ stock, foods, list: state.list.filter(i => !i.done) }, food.length ? `${food.length} put away in the kitchen` : 'Ticked items cleared')
}

// ---- timers: kept by end time, so they stay right if the phone sleeps ----
export type Timer = { id: string; label: string; end: number; rang?: boolean }
const TK = 'larder-timers'
let timers: Timer[] = (() => { try { return JSON.parse(localStorage.getItem(TK)!) ?? [] } catch { return [] } })()
const setTimers = (t: Timer[]) => { timers = t; localStorage.setItem(TK, JSON.stringify(t)); emit() }
export const useTimers = () => useSyncExternalStore(sub, () => timers)
let audio: AudioContext | undefined
export function startTimer(label: string, secs: number) {
  audio ??= new AudioContext(); void audio.resume() // phones only allow sound after a tap
  setTimers([...timers, { id: uid(), label, end: Date.now() + secs * 1000 }])
}
export const stopTimer = (id: string) => setTimers(timers.filter(t => t.id !== id))
function beep() {
  navigator.vibrate?.([300, 150, 300])
  if (!audio) return
  for (let i = 0; i < 6; i++) {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * .35
    o.frequency.value = i % 2 ? 880 : 660; g.gain.setValueAtTime(.25, at); g.gain.exponentialRampToValueAtTime(.001, at + .3)
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .3)
  }
}
setInterval(() => {
  if (timers.some(t => !t.rang && t.end <= Date.now())) { beep(); setTimers(timers.map(t => t.end <= Date.now() ? { ...t, rang: true } : t)) }
}, 500)

// ---- backup file ----
export const backupFile = () => new File([JSON.stringify({ app: 'two-spoons', saved: new Date().toISOString(), ...state }, null, 1)], `two-spoons-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' })
/** Put back everything in a backup. Things added since are kept. */
export async function restore(file: File) {
  const d = await file.text().then(JSON.parse).catch(() => null)
  const ops = d?.app === 'two-spoons' ? COLLECTIONS.flatMap(c => (Array.isArray(d[c]) ? d[c] : []).map((v: { id: string }) => ({ c, id: v?.id, v }))) : []
  if (!ops.length || !ops.every(o => validOps([o]))) return say("That isn't a Two Spoons backup")
  // What is shared now stays as it is: an old backup must not share something again.
  for (const o of ops) if (o.c === 'recipes') o.v = { ...o.v, shared: state.recipes.find(r => r.id === o.id)?.shared } as typeof o.v
  set(apply(state, ops), 'Backup restored')
}
/** A drawing that finished after its recipe was saved. */
export const lateLook = (id: string, look: Look) => set({ recipes: state.recipes.map(r => r.id === id ? { ...r, look } : r) }, 'Drawing finished')
