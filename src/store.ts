import { useSyncExternalStore } from 'react'
import { addToList, aisleFor, findStock, placeFor, uid, type Amount, type Level } from './lib.ts'
import { seed, type State } from './data.ts'

// Clickable version: everything lives in this browser. The shared database will replace load/save/subscribe here.
const KEY = 'larder-v1'
const load = (): State => { try { return JSON.parse(localStorage.getItem(KEY)!) ?? seed() } catch { return seed() } }
let state = load()
let toast: { msg: string; undo?: () => void; n: number } | null = null
let n = 0, hide = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const save = () => localStorage.setItem(KEY, JSON.stringify(state))
save()
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); emit() } })

export const get = () => state
export const useStore = () => useSyncExternalStore(sub, get)
export const useToast = () => useSyncExternalStore(sub, () => toast)
export const clearToast = () => { toast = null; emit() }
export function say(msg: string, undo?: () => void) {
  toast = { msg, undo, n: ++n }; clearTimeout(hide); hide = window.setTimeout(clearToast, 5000); emit()
}
/** Apply a change. With a message, show it with an Undo button. */
export function set(change: Partial<State>, msg?: string) {
  const before = state
  state = { ...state, ...change }; save()
  if (msg) say(msg, () => { state = before; save(); clearToast() }); else emit()
}
export const reset = (empty = false) => set(empty ? { recipes: [], list: [], plan: [], stock: [] } : seed(), empty ? 'Everything cleared' : 'Sample data restored')

export function addItems(items: { name: string; amounts: Amount[] }[], quiet = false) {
  if (!items.length) return
  set({ list: addToList(state.list, items) }, quiet ? undefined : `${items.length === 1 ? items[0].name : items.length + ' items'} added to the list`)
}

/** Changing a level also puts a staple on the list once it runs low. */
export function setLevels(changes: Record<string, Level>, done?: string) {
  const stock = state.stock.map(s => changes[s.id] ? { ...s, level: changes[s.id], useBy: changes[s.id] === 'out' ? undefined : s.useBy } : s)
  const need = state.stock.filter(s => s.staple && s.level === 'plenty' && changes[s.id] && changes[s.id] !== 'plenty')
  const msg = need.length ? `${need.map(s => s.name).join(', ')} added to the list` : done
  set({ stock, list: addToList(state.list, need.map(s => ({ name: s.name, amounts: [] }))) }, msg)
}

/** Move ticked shopping into the kitchen. Household items are just cleared. */
export function putAway() {
  const done = state.list.filter(i => i.done)
  const food = done.filter(i => i.aisle !== 'Household')
  let stock = [...state.stock]
  for (const i of food) {
    const s = findStock(stock, i.name)
    stock = s ? stock.map(x => x.id === s.id ? { ...x, level: 'plenty' as const, useBy: undefined } : x)
      : [...stock, { id: uid(), name: i.name, place: placeFor(i.aisle ?? aisleFor(i.name)), level: 'plenty', staple: false }]
  }
  set({ stock, list: state.list.filter(i => !i.done) }, food.length ? `${food.length} put away in the kitchen` : 'Ticked items cleared')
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
