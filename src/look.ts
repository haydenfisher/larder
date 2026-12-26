// A dish drawing described as data, so the photo reader can compose one in the house style. Shared by the app and the Worker.
export const SHAPES = ['disc', 'leaf', 'stick', 'ring', 'wedge', 'bean', 'slab', 'chunk', 'strand', 'grain'] as const
export type Bit = [shape: typeof SHAPES[number], color: string, n: number, size: number]
export type Look = { bg: string; plate: string; base: string; tray?: boolean; bits: Bit[] }
const BACKGROUNDS = { sand: '#eed9ae', sage: '#a9c3b0', rose: '#ead0cb', blue: '#a8bfcb', clay: '#dfb8a2', mist: '#cddbe0', honey: '#e9cfa6', moss: '#cfdcc3' }
export const PLATES = { white: '#ffffff', blue: '#5f7f95', terracotta: '#c98a72', grey: '#b9b8b0', dark: '#45484a', wood: '#b98d5f' }

const hex = (x: unknown) => typeof x === 'string' && /^#[\da-f]{6}$/i.test(x) ? x.toLowerCase() : null
const within = (x: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(x)) || lo))
/** A background that sets the food off, varied from dish to dish. */
function backdrop(base: string, plate: string, n: number) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(base.slice(i, i + 2), 16)), B = BACKGROUNDS
  const options = g > r ? [B.rose, B.sand, B.clay] : r + g + b > 600 ? [B.clay, B.blue, B.sage] : r > g * 1.7 ? [B.sage, B.mist, B.honey] : [B.blue, B.moss, B.rose]
  return options.filter(x => !(plate === PLATES.blue && x === B.blue))[n % 2]
}
/** Turn a reader's description into a safe, tidy drawing, or null if it makes no sense. */
export function toLook(x: unknown): Look | null {
  const r = x as { plate?: keyof typeof PLATES; vessel?: string; base?: unknown; toppings?: { shape?: Bit[0]; color?: unknown; count?: unknown; size?: unknown }[] } | null
  const base = hex(r?.base), bits: Bit[] = []
  if (!r || !base || !Array.isArray(r.toppings)) return null
  for (const t of r.toppings.slice(0, 7)) {
    const c = hex(t?.color)
    if (c && SHAPES.includes(t.shape!)) bits.push([t.shape!, c, within(t.count, 1, 26), within(t.size, 2, 30)])
  }
  const plate = PLATES[r.plate!] ?? '#ffffff'
  return bits.length ? { bg: backdrop(base, plate, bits.reduce((t, b) => t + b[2], 0)), plate, base, bits, ...(r.vessel === 'tray' ? { tray: true } : {}) } : null
}
/** A drawing that came from another household, or null unless every part is as expected. */
export function safeLook(x: unknown): Look | null {
  const l = x as Partial<Look> | null, bg = hex(l?.bg), plate = hex(l?.plate), base = hex(l?.base)
  if (!l || !bg || !plate || !base || !Array.isArray(l.bits) || !l.bits.length || l.bits.length > 7) return null
  if (!l.bits.every(b => Array.isArray(b) && SHAPES.includes(b[0]) && hex(b[1]) && Number.isFinite(b[2]) && Number.isFinite(b[3]))) return null
  return { bg, plate, base, bits: l.bits.map(([s, c, n, z]): Bit => [s, c, within(n, 1, 26), within(z, 2, 30)]), ...(l.tray === true ? { tray: true } : {}) }
}
