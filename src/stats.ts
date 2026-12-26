// What the owner's dashboard shows. Totals only: nothing here may carry a household's own lists, notes or private recipes.
/** One household's answer to the owner's. "saved" holds ids of shared recipes it copied, only used to add up copies. */
export type HouseStats = { recipes: number; bytes: number; first: string | null; last: string | null; days: Record<string, number>; saved: string[] }
export type Spent = { used: number; limit: number; until: number | null }
export type SharedStat = { id: string; title: string; by: string; mine: boolean; copies: number }
export type Stats = {
  readings: Spent; friends: Spent; days: string[]; reads: number[]; active: number[]; first: string | null
  households: { name: string; mine: boolean; shared: number; totals: { recipes: number; last: string | null; bytes: number; today: number; month: number } | null }[]
  shared: number; newest: SharedStat[]; saved: SharedStat[]
}
/** The last n days in UTC, oldest first, as 2026-12-26. */
export const lastDays = (n: number, now = Date.now()) => Array.from({ length: n }, (_, i) => new Date(now - (n - 1 - i) * 864e5).toISOString().slice(0, 10))
/** A round number at or above the largest value, for the top of a chart. */
export function top(values: number[]) {
  const m = Math.max(...values, 1), p = 10 ** Math.floor(Math.log10(m))
  return [1, 2, 4, 5, 10].map(k => k * p).find(x => x >= m)!
}
export const size = (bytes: number) => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`
