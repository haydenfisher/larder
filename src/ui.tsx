import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { clock } from './lib.ts'
import type { Bit, Look } from './look.ts'
import { stopTimer, useTimers } from './store.ts'

const PATHS: Record<string, string> = {
  list: 'M4 6.5l1.5 1.5L8 5M4 16.5L5.5 18 8 15M12 7h8M12 17h8', book: 'M12 6c-2-1.6-5-2-8-1.6v14c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6v-14C17 4 14 4.400 12 6zM12 6v14',
  cal: 'M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4', jar: 'M7 4h10v3H7zM7 7c-2 1-2.500 2.500-2.500 4v7a2 2 0 002 2h11a2 2 0 002-2v-7c0-1.500-.5-3-2.500-4M4.500 13h15',
  plus: 'M12 5v14M5 12h14', back: 'M14.500 5l-7 7 7 7', next: 'M9.500 5l7 7-7 7', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.500l4.500 4.500L19 7.500',
  more: 'M5 12h.01M12 12h.01M19 12h.01', heart: 'M12 20S4 15 4 9.200A4.200 4.200 0 0112 7.500 4.200 4.200 0 0120 9.200C20 15 12 20 12 20z',
  clock: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 1.500', people: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3.500 19c0-3 2.500-5 5.500-5s5.500 2 5.500 5M16 5.500a3 3 0 010 5.500M17.500 14.500c2 .7 3 2.300 3 4.500',
  link: 'M10 14a4 4 0 005.700 0l3-3A4 4 0 0013 5.300l-1 1M14 10a4 4 0 00-5.700 0l-3 3A4 4 0 0011 18.700l1-1', camera: 'M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10a3.200 3.200 0 100 6.400 3.200 3.200 0 000-6.400z',
  mic: 'M12 3.500a3 3 0 00-3 3V11a3 3 0 006 0V6.500a3 3 0 00-3-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21', star: 'M12 4l2.400 5.200 5.600.7-4.100 3.900 1.100 5.600-5-2.800-5 2.800 1.100-5.600L4 9.900l5.600-.7z', pen: 'M5 19l1-4L16 5l3 3L9 18z', search: 'M11 5a6 6 0 100 12 6 6 0 000-12zM15.500 15.500L20 20',
}
export const Icon = ({ n, s = 24, fill }: { n: string; s?: number; fill?: boolean }) =>
  <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={n === 'more' ? 3.2 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>

export const go = (to: string) => { location.hash = '/' + to }
export const useRoute = () => useSyncExternalStore(f => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, () => location.hash.slice(2) || 'list')

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === ref.current) onClose() }}>
    <div className="sheet-in">
      <header><h2>{title}</h2><button type="button" className="ico" aria-label="Close" onClick={onClose}><Icon n="x" /></button></header>
      {children}
    </div>
  </dialog>
}

export const Check = ({ on, onChange, label, children }: { on: boolean; onChange: () => void; label?: string; children?: ReactNode }) =>
  <label className="check"><input type="checkbox" checked={on} onChange={onChange} aria-label={label} /><i><Icon n="check" s={18} /></i>{children}</label>

export const Stepper = ({ value, set, label }: { value: number; set: (n: number) => void; label: string }) =>
  <div className="stepper" role="group" aria-label={label}>
    <button aria-label="Fewer servings" disabled={value <= 1} onClick={() => set(value - 1)}>−</button>
    <output>{value} {value === 1 ? 'serving' : 'servings'}</output>
    <button aria-label="More servings" disabled={value >= 100} onClick={() => set(value + 1)}>+</button>
  </div>

export function Pick<T extends string>({ options, value, set, label }: { options: readonly (T | [T, string])[]; value: T; set: (v: T) => void; label: string }) {
  return <div className="pick" role="group" aria-label={label}>{options.map(o => {
    const [v, t] = Array.isArray(o) ? o : [o, o]
    return <button type="button" key={v} aria-pressed={v === value} data-v={v} onClick={() => set(v)}>{t}</button>
  })}</div>
}

export function Timers() {
  const timers = useTimers()
  const [, tick] = useState(0)
  useEffect(() => { if (!timers.length) return; const t = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(t) }, [timers.length])
  if (!timers.length) return null
  return <div className="timers">{timers.map(t => <div key={t.id} className={t.rang ? 'rang' : ''} role={t.rang ? 'alert' : undefined}>
    <span>{t.label}</span><b>{t.rang ? 'Done' : clock((t.end - Date.now()) / 1000)}</b>
    <button aria-label={`Stop timer: ${t.label}`} onClick={() => stopTimer(t.id)}><Icon n="x" s={18} /></button>
  </div>)}</div>
}

// ---- dish pictures, drawn from a small spec so every recipe gets one ----
const DISHES: Look[] = [
  { bg: '#eed9ae', plate: '#fff', base: '#c4583f', bits: [['bean', '#fbeed0', 13, 13], ['leaf', '#4c8560', 8, 12], ['disc', '#fff', 9, 4]] },
  { bg: '#a9c3b0', plate: '#fff', base: '#f3dfae', bits: [['wedge', '#ecc266', 8, 17], ['slab', '#c9742b', 5, 21], ['ring', '#94506f', 5, 9], ['disc', '#7f9a35', 7, 5]] },
  { bg: '#ead0cb', plate: '#5f7f95', base: '#f4e6c4', bits: [['wedge', '#9a6240', 13, 12], ['disc', '#fff8e4', 14, 3], ['leaf', '#3d8f4d', 6, 8]] },
  { bg: '#a8bfcb', plate: '#fff', base: '#e9b75c', bits: [['ring', '#f8d58c', 14, 17], ['leaf', '#4c8560', 7, 18], ['slab', '#ec8f74', 3, 25], ['disc', '#fff6dc', 16, 2]] },
  { bg: '#dfb8a2', plate: '#fff', base: '#dfa84a', bits: [['disc', '#ffc95a', 18, 7], ['leaf', '#4c8560', 9, 9], ['wedge', '#a8d15a', 3, 15]] },
  { bg: '#cddbe0', plate: '#fff', base: '#bf5a42', bits: [['stick', '#f8d88b', 16, 24], ['disc', '#8a4a2c', 9, 8], ['leaf', '#8fc26a', 7, 9], ['disc', '#fff8e4', 10, 3]] },
  { bg: '#e9cfa6', plate: '#fff', base: '#fff', bits: [['disc', '#c98238', 1, 46], ['disc', '#e3a552', 1, 40], ['slab', '#ffe27a', 1, 13], ['disc', '#56618f', 12, 7]] },
  { bg: '#cfdcc3', plate: '#c98a72', base: '#e7f3c9', bits: [['stick', '#6fae4b', 14, 28], ['disc', '#fff', 9, 7], ['leaf', '#44805c', 8, 11], ['bean', '#d79a5b', 6, 7]] },
]
const shape = (s: Bit[0], c: string, z: number) => {
  switch (s) {
    case 'disc': return <><circle r={z} fill={c} /><path d={`M${-z * .55} ${-z * .35}A${z * .65} ${z * .65} 0 0 1 ${z * .2} ${-z * .62}`} stroke="#fff" strokeOpacity=".45" strokeWidth={z * .14} fill="none" strokeLinecap="round" /></>
    case 'ring': return <><circle r={z} fill="none" stroke={c} strokeWidth={z * .26} /><circle r={z * .5} fill="none" stroke={c} strokeWidth={z * .2} /></>
    case 'leaf': return <><path d={`M0 ${-z}C${z * .95} ${-z * .4} ${z * .7} ${z * .7} 0 ${z}C${-z * .7} ${z * .7} ${-z * .95} ${-z * .4} 0 ${-z}Z`} fill={c} /><path d={`M0 ${-z * .6}V${z * .8}`} stroke="#fff" strokeOpacity=".4" strokeWidth="1.200" /></>
    case 'stick': return <><rect x={-z / 2} y={-z * .16} width={z} height={z * .32} rx={z * .1} fill={c} /><path d={`M${-z * .4} 0H${z * .4}`} stroke="#000" strokeOpacity=".13" strokeWidth="1.500" /></>
    case 'wedge': return <><path d={`M${-z} 0A${z} ${z} 0 0 1 ${z} 0Q0 ${z * .55} ${-z} 0Z`} fill={c} /><path d={`M${-z * .7} ${-z * .1}A${z * .7} ${z * .7} 0 0 1 ${z * .7} ${-z * .1}`} stroke="#fff" strokeOpacity=".5" strokeWidth="1.500" fill="none" /></>
    case 'bean': return <><ellipse rx={z} ry={z * .62} fill={c} /><path d={`M${-z * .5} ${-z * .18}Q0 ${-z * .5} ${z * .5} ${-z * .18}`} stroke="#fff" strokeOpacity=".7" strokeWidth="1.500" fill="none" /></>
    case 'chunk': return <><path d={`M${-z} ${-z * .2}Q${-z * .7} ${-z} ${z * .1} ${-z * .8}T${z} ${-z * .1}Q${z * .8} ${z * .8} 0 ${z * .75}T${-z} ${-z * .2}Z`} fill={c} /><path d={`M${-z * .5} ${-z * .3}Q${-z * .2} ${-z * .6} ${z * .3} ${-z * .45}`} stroke="#fff" strokeOpacity=".4" strokeWidth={Math.max(1, z * .13)} fill="none" strokeLinecap="round" /></>
    case 'strand': return <path d={`M${-z} 0C${-z * .5} ${-z * .8} ${-z * .1} ${z * .8} ${z * .3} 0S${z * .8} ${-z * .4} ${z} ${z * .2}`} stroke={c} strokeWidth={Math.max(1.8, z * .15)} fill="none" strokeLinecap="round" />
    case 'grain': return <ellipse rx={z} ry={z * .5} fill={c} />
    case 'slab': return <><rect x={-z} y={-z * .6} width={z * 2} height={z * 1.2} rx={z * .4} fill={c} /><path d={`M${-z * .5} ${-z * .3}L${-z * .7} ${z * .25}M0 ${-z * .3}L${-z * .2} ${z * .25}M${z * .5} ${-z * .3}L${z * .3} ${z * .25}`} stroke="#fff" strokeOpacity=".45" strokeWidth="2" strokeLinecap="round" /></>
  }
}
type Pictured = { art: number; look?: Look }
export const dishBg = (r: Pictured) => (r.look ?? DISHES[r.art % DISHES.length]).bg
export function Dish({ of: { art, look } }: { of: Pictured }) {
  const d = look ?? DISHES[art % DISHES.length]
  let seed = art * 97 + 13
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return <svg className="dish" viewBox="0 0 200 200" aria-hidden="true">
    {d.tray ? <><rect x="27" y="34" width="160" height="152" rx="24" fill="#000" opacity=".17" /><rect x="20" y="24" width="160" height="152" rx="22" fill={d.plate} /><rect x="32" y="36" width="136" height="128" rx="14" fill="#000" opacity=".08" /><rect x="36" y="40" width="128" height="120" rx="11" fill={d.base} /></>
      : <><ellipse cx="107" cy="110" rx="84" ry="84" fill="#000" opacity=".17" /><circle cx="100" cy="100" r="84" fill={d.plate} /><circle cx="100" cy="100" r="66" fill="#000" opacity=".08" /><circle cx="100" cy="100" r="62" fill={d.base} /></>}
    {d.bits.flatMap(([s, c, n, z], b) => Array.from({ length: n }, (_, i) => {
      const a = i * 2.4 + b * 1.3 + rnd() * .5, R = n === 1 ? 0 : Math.sqrt((i + .5) / n) * (60 - z * .75)
      const x = 100 + Math.cos(a) * R, y = 100 + Math.sin(a) * R, t = rnd() * 360
      return <g key={`${b}-${i}`}><g transform={`translate(${x + 1.5} ${y + 2.5}) rotate(${t})`} opacity=".18">{shape(s, '#000', z)}</g>
        <g transform={`translate(${x} ${y}) rotate(${t})`}>{shape(s, c, z)}</g></g>
    }))}
  </svg>
}
