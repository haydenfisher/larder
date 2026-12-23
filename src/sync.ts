// Record-level changes, shared by the app and the Worker. Pure; covered by sync.test.ts.
import type { State } from './data.ts'
export const COLLECTIONS = ['recipes', 'list', 'plan', 'stock', 'foods'] as const
export type Collection = typeof COLLECTIONS[number]
export type Op = { c: Collection; id: string; v: { id: string } | null }
export type Queued = Op & { k: string }

/** What changed between two states, one entry per record. */
export function diff(a: State, b: State): Op[] {
  const ops: Op[] = []
  for (const c of COLLECTIONS) {
    if (a[c] === b[c]) continue
    const old = new Map<string, unknown>(a[c].map(r => [r.id, r]))
    for (const r of b[c]) {
      const o = old.get(r.id); old.delete(r.id)
      if (o !== r && JSON.stringify(o) !== JSON.stringify(r)) ops.push({ c, id: r.id, v: r })
    }
    for (const id of old.keys()) ops.push({ c, id, v: null })
  }
  return ops
}

export function apply(s: State, ops: Op[]): State {
  const out = { ...s } as Record<Collection, { id: string }[]>
  for (const { c, id, v } of ops) {
    const at = out[c].findIndex(r => r.id === id)
    if (!v) { if (at >= 0) out[c] = out[c].filter(r => r.id !== id) }
    else if (at >= 0) out[c] = out[c].map(r => r.id === id ? v : r)
    else out[c] = c === 'recipes' ? [v, ...out[c]] : [...out[c], v] // newest recipe first
  }
  return out as unknown as State
}

/** A full download replaces what is here, except changes not yet sent: anything else missing was deleted elsewhere. */
export const refill = (empty: State, ops: Op[], unsent: Op[]) => apply(apply(empty, unsent), ops.filter(o => !unsent.some(q => q.c === o.c && q.id === o.id)))

/** Keep only the latest unsent change for each record. */
export const enqueue = (queue: Queued[], add: Queued[]) =>
  [...queue.filter(q => !add.some(a => a.c === q.c && a.id === q.id)), ...add]

export function validOps(x: unknown): x is Op[] {
  return Array.isArray(x) && x.length <= 200 && x.every(o => o && COLLECTIONS.includes(o.c) && typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) &&
    (o.v === null || (typeof o.v === 'object' && o.v.id === o.id && JSON.stringify(o.v).length < 60000)))
}
