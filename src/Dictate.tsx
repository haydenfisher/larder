import { useEffect, useRef, useState } from 'react'
import { Icon } from './ui.tsx'

type Heard = { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
type Speech = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
const Maker = () => { const w = window as unknown as Record<string, (new () => Speech) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition }
const join = (...parts: string[]) => parts.map(p => p.trim().replace(/[.,;]+$/, '')).filter(Boolean).join(', ')

/** Speak a list: each pause starts a new item. Where the phone doesn't allow it, points to the keyboard's own microphone. */
export function Dictate({ text, set, box }: { text: string; set: (t: string) => void; box: { current: HTMLTextAreaElement | null } }) {
  const [on, setOn] = useState(false), [err, setErr] = useState(''), rec = useRef<Speech | null>(null), want = useRef(false), now = useRef(text)
  now.current = text
  useEffect(() => () => { want.current = false; if (rec.current) { rec.current.onresult = rec.current.onend = rec.current.onerror = null; rec.current.abort() } }, [])
  const stop = () => { want.current = false; setOn(false); rec.current?.stop() }
  const byKeyboard = () => { stop(); setErr("This phone doesn't let the app listen. Tap the box, then the microphone on your keyboard, and say \"and\" between foods."); box.current?.focus() }
  const start = () => {
    const S = Maker(); if (!S) return byKeyboard()
    const r = rec.current = new S(), before = now.current; let heard = false
    r.lang = 'en-GB'; r.continuous = true; r.interimResults = true
    r.onresult = e => { heard = true; set(now.current = join(before, ...Array.from(e.results, x => x[0].transcript))) }
    r.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      if (e.error === 'not-allowed') { stop(); setErr('The microphone is blocked. Allow it for this site in your browser settings, or use the microphone on your keyboard.') }
      else if (e.error === 'network') { stop(); setErr("Couldn't connect. Check your signal and try again.") }
      else byKeyboard()
    }
    r.onend = () => { if (want.current && heard) start(); else { want.current = false; setOn(false) } } // phones stop at a long pause, so carry on
    try { r.start(); want.current = true; setOn(true); setErr('') } catch { byKeyboard() }
  }
  return <>
    <button type="button" className={`btn wide mic${on ? ' on' : ''}`} aria-pressed={on} onClick={on ? stop : start}><Icon n="mic" s={22} />{on ? 'Listening. Tap to stop' : 'Dictate a list'}</button>
    {on && <p role="status">Pause between foods, or say "and".</p>}
    {err && <p className="err" role="alert">{err}</p>}
  </>
}
