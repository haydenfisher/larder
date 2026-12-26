import { useEffect, useRef, useState } from 'react'
import { Icon } from './ui.tsx'

type Box = { x: number; y: number; r: number; b: number } // edges as fractions of the photo
const FULL: Box = { x: .03, y: .03, r: .97, b: .97 }

function draw(img: HTMLCanvasElement | ImageBitmap, max: number, turn = false, box: Box = { x: 0, y: 0, r: 1, b: 1 }) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  const w = (box.r - box.x) * img.width, h = (box.b - box.y) * img.height, k = Math.min(1, max / Math.max(w, h))
  c.width = Math.round((turn ? h : w) * k); c.height = Math.round((turn ? w : h) * k)
  if (turn) { g.translate(0, c.height); g.rotate(-Math.PI / 2) }
  g.drawImage(img, box.x * img.width, box.y * img.height, w, h, 0, 0, w * k, h * k)
  return c
}

/** Turn a photo upright and frame the part that matters: sideways or tiny print makes the reader guess. */
export function Frame({ file, hint, turns = 0, tight, use, skip }: { file: File; hint: string; tight?: boolean; turns?: number; use: (photo: string, turns: number) => void; skip: (bad: boolean) => void }) {
  const [img, setImg] = useState<HTMLCanvasElement | null>(null), [src, setSrc] = useState(''), [box, setBox] = useState(FULL), [warn, setWarn] = useState(false)
  const area = useRef<HTMLDivElement>(null), turned = useRef(turns)
  useEffect(() => {
    let on = true
    createImageBitmap(file, { imageOrientation: 'from-image' }).then(b => { let c = draw(b, 4000); b.close(); for (let i = 0; i < turns; i++) c = draw(c, 4000, true); if (on) setImg(c) }, () => { if (on) skip(true) })
    return () => { on = false }
  }, [file])
  useEffect(() => { if (img) setSrc(draw(img, 1100).toDataURL('image/jpeg', .8)) }, [img])
  const move = (h: 'x' | 'r', v: 'y' | 'b', px: number, py: number) => setBox(o => {
    const n = { ...o, [h]: Math.min(1, Math.max(0, px)), [v]: Math.min(1, Math.max(0, py)) }
    return n.r - n.x < .12 || n.b - n.y < .12 ? o : n
  })
  const drag = (h: 'x' | 'r', v: 'y' | 'b') => (e: React.PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const q = area.current!.getBoundingClientRect(); move(h, v, (e.clientX - q.left) / q.width, (e.clientY - q.top) / q.height)
  }
  const nudge = (h: 'x' | 'r', v: 'y' | 'b') => (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02] }[e.key]
    if (d) { e.preventDefault(); move(h, v, box[h] + d[0], box[v] + d[1]) }
  }
  // A whole two-page spread makes the print too small: amounts and steps come out wrong.
  const wide = !!tight && !!img && box === FULL && img.width > img.height
  const pc = (n: number) => `${n * 100}%`
  return <>
    <p>{hint}</p>
    <div className="frame">{src && <div ref={area}><img src={src} alt="Your photo" draggable={false} />
      <div className="crop" style={{ left: pc(box.x), top: pc(box.y), right: pc(1 - box.r), bottom: pc(1 - box.b) }} />
      {(['x', 'r'] as const).flatMap(h => (['y', 'b'] as const).map(v => <button key={h + v} type="button" className="corner" aria-label={`${v === 'y' ? 'Top' : 'Bottom'} ${h === 'x' ? 'left' : 'right'} corner`}
        style={{ left: pc(box[h]), top: pc(box[v]) }} onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag(h, v)} onKeyDown={nudge(h, v)} />))}</div>}</div>
    {warn && wide && <p className="err" role="alert">This looks like the whole spread. Drag the corners in to just the recipe, or amounts may be misread.</p>}
    <div className="acts"><button type="button" className="btn" disabled={!img} onClick={() => wide && !warn ? setWarn(true) : use(draw(img!, 2200, false, box).toDataURL('image/jpeg', .88), turned.current)}>{warn && wide ? 'Use it anyway' : 'Use photo'}</button>
      <button type="button" className="btn quiet" disabled={!img} onClick={() => { turned.current = (turned.current + 1) % 4; setImg(draw(img!, 4000, true)); setBox(FULL) }}>Turn</button></div>
    <button type="button" className="btn quiet wide" onClick={() => skip(false)}>Leave this photo out</button>
  </>
}

export const upload = (photo: string) => ({ type: 'image/jpeg', data: photo.split(',')[1] })

/** Framed photos so far, with a slot for another. Tap one to take it out. */
export function Pages({ pages, set, add, busy }: { pages: string[]; set: (p: string[]) => void; add: (f: File[]) => void; busy: boolean }) {
  return <div className="pages">{pages.map((p, k) => <button key={k} type="button" disabled={busy} aria-label={`Remove photo ${k + 1}`} onClick={() => set(pages.filter((_, n) => n !== k))}><img src={p} alt={`Photo ${k + 1}`} /><Icon n="x" s={16} /></button>)}
    {pages.length < 4 && !busy && <label><input type="file" accept="image/*" multiple onChange={e => { add([...e.target.files ?? []].slice(0, 4 - pages.length)); e.target.value = '' }} /><Icon n="camera" />{pages.length ? 'Add another' : 'Photo'}</label>}</div>
}
